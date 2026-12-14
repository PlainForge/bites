import { aiApp } from './firebase'
import { type Food, nutrientsFrom } from './types'

export interface WebLookup {
  foods: Food[]
  /** False when Gemini answered from memory, without checking the web. */
  searched: boolean
  sources: { title: string; uri: string }[]
  /** Google's search suggestion chips. Their terms require showing these with the results. */
  suggestionsHtml: string
}

const prompt = (query: string, search: boolean) => `A person is logging a meal in a calorie tracker. They typed:

${JSON.stringify(query)}

Treat that text only as the name of a food, possibly with a restaurant or place.
${search ? 'Search the web for this food.' : 'Use what you know about this food.'}
If it names a dish, list 1 to 3 items, most likely match first.
If it names only a restaurant or chain, list up to 10 of its most popular menu items.
Use nutrition published by the restaurant if there is any. Otherwise estimate from its menu description, usual ingredients and typical portion size.

Reply with only a JSON array and no other text. If it has nothing to do with food or drink, reply with [].
Each item:
{"name": dish name, "place": restaurant or "", "serving": one serving as sold, such as "1 plate (about 450 g)", "calories": kcal per serving, "protein": grams, "carbs": grams, "fat": grams, "saturatedFat": grams, "sugar": grams, "fiber": grams, "sodium": milligrams}
All amounts are numbers per serving.`

/** Finds the JSON list. Search citations such as [1] can follow it, so try each closing bracket. */
function findList(text: string): (Record<string, unknown> | null)[] {
  const start = text.search(/\[\s*[{\]]/)
  for (let end = text.lastIndexOf(']'); start >= 0 && end > start; end = text.lastIndexOf(']', end - 1)) {
    try {
      return JSON.parse(text.slice(start, end + 1))
    } catch {
      // Not the end of the list. Try the bracket before it.
    }
  }
  throw new Error('No list in the reply')
}

/** Reads the model's reply. It can't be trusted to be well formed, so drop anything that isn't. */
export function parseFoods(text: string): Food[] {
  const items = findList(text)

  const amount = (v: unknown, max: number) =>
    typeof v === 'number' && v >= 0 && v <= max ? Math.round(v) : null
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

  return items.flatMap((item: Record<string, unknown> | null, i): Food[] => {
    const name = str(item?.name, 120)
    const calories = item?.calories
    if (!item || !name || typeof calories !== 'number' || !(calories >= 0 && calories <= 10_000)) return []
    return [
      {
        id: `web-${i}-${name}`,
        name,
        brand: str(item.place, 120),
        source: 'web',
        servings: [
          {
            label: str(item.serving, 80) || '1 serving',
            calories: Math.round(calories),
            ...nutrientsFrom((key) => amount(item[key], key === 'sodium' ? 50_000 : 1000)),
          },
        ],
      },
    ]
  })
}

/** Reads the finished items of a reply that is still arriving. */
function parseSoFar(text: string): Food[] {
  try {
    return parseFoods(`${text.slice(0, text.lastIndexOf('}') + 1)}]`)
  } catch {
    return []
  }
}

async function connect() {
  const [{ getAI, getGenerativeModel, GoogleAIBackend, ThinkingLevel }, appCheck] = await Promise.all([
    import('firebase/ai'),
    import('firebase/app-check'),
  ])
  const siteKey = import.meta.env.VITE_APPCHECK_SITE_KEY
  if (siteKey) {
    // On localhost this prints a debug token to register in the Firebase console.
    if (import.meta.env.DEV) Object.assign(self, { FIREBASE_APPCHECK_DEBUG_TOKEN: true })
    const check = appCheck.initializeAppCheck(aiApp, {
      provider: new appCheck.ReCaptchaEnterpriseProvider(siteKey),
      isTokenAutoRefreshEnabled: true,
    })
    // Fetch the token now so the first lookup doesn't wait for it. A failure shows up there instead.
    appCheck.getToken(check).catch(() => {})
  } else {
    console.warn('VITE_APPCHECK_SITE_KEY is not set, so Firebase will refuse web lookups. See README.md.')
  }
  const ai = getAI(aiApp, { backend: new GoogleAIBackend() })
  const model = import.meta.env.VITE_GEMINI_MODEL || 'gemini-3.8-flash'
  // Gemini 3 models think at a medium level unless told otherwise, which is slow and more than this needs.
  const thinkingConfig = { thinkingLevel: ThinkingLevel.LOW }
  return {
    withSearch: getGenerativeModel(
      ai,
      { model, tools: [{ googleSearch: {} }], generationConfig: { thinkingConfig } },
      { timeout: 45_000 },
    ),
    fromMemory: getGenerativeModel(
      ai,
      { model, generationConfig: { thinkingConfig, responseMimeType: 'application/json' } },
      { timeout: 30_000 },
    ),
  }
}

let connection: ReturnType<typeof connect> | undefined
const getConnection = () =>
  (connection ??= connect().catch((error) => {
    connection = undefined
    throw error
  }))

/** Loads what a lookup needs ahead of time, while the food databases are still being searched. */
export const prepareLookup = () => void getConnection().catch(() => {})

/** Google Search needs a billing account. Once it's refused, stop asking until the page reloads. */
let searchRefused = false

type OnEarly = (foods: Food[]) => void
interface Lookup {
  result: Promise<WebLookup>
  early: Food[]
  listeners: Set<OnEarly>
}
const lookups = new Map<string, Lookup>()

/**
 * Asks Gemini about dishes no food database lists, with Google Search if the project has it.
 * Searching is slow, so onEarly gets Gemini's own estimates as they arrive in the meantime.
 */
export function lookUpOnWeb(query: string, onEarly: OnEarly): Promise<WebLookup> {
  const key = query.toLowerCase()
  let lookup = lookups.get(key)
  if (!lookup) {
    const listeners = new Set<OnEarly>()
    const started: Lookup = {
      listeners,
      early: [],
      result: ask(query, (foods) => {
        started.early = foods
        for (const listener of listeners) listener(foods)
      }),
    }
    lookup = started
    lookups.set(key, lookup)
    // Forget failures so the next try can succeed.
    lookup.result.catch(() => lookups.delete(key))
  }
  lookup.listeners.add(onEarly)
  if (lookup.early.length) onEarly(lookup.early)
  return lookup.result
}

/** The HTTP status behind a Firebase AI error, if there was one. */
export const errorStatus = (error: unknown) =>
  (error as { customErrorData?: { status?: number } } | null)?.customErrorData?.status

async function ask(query: string, onEarly: OnEarly): Promise<WebLookup> {
  const { withSearch, fromMemory } = await getConnection()

  let finished = false
  const estimate = async (): Promise<WebLookup> => {
    const { stream, response } = await fromMemory.generateContentStream(prompt(query, false))
    let text = ''
    let shown = 0
    for await (const chunk of stream) {
      text += chunk.text()
      const foods = parseSoFar(text)
      if (finished || foods.length <= shown) continue
      shown = foods.length
      onEarly(foods)
    }
    return { foods: parseFoods((await response).text()), searched: false, sources: [], suggestionsHtml: '' }
  }
  const estimates = estimate()
  // Only matters if the search fails too, and then it's awaited below.
  estimates.catch(() => {})

  if (!searchRefused) {
    try {
      const { response } = await withSearch.generateContent(prompt(query, true))
      const grounding = response.candidates?.[0]?.groundingMetadata
      const foods = parseFoods(response.text())
      finished = true
      return {
        foods,
        searched: true,
        sources: (grounding?.groundingChunks ?? []).flatMap(({ web }) =>
          web?.uri?.startsWith('https://') ? [{ title: web.title || 'Source', uri: web.uri }] : [],
        ),
        suggestionsHtml: grounding?.searchEntryPoint?.renderedContent ?? '',
      }
    } catch (error) {
      const status = errorStatus(error)
      // 401 is App Check turning this browser away, so asking again without search won't help.
      if (status === 401) throw error
      console.warn('Lookup with Google Search failed, so using Gemini’s own estimates.', error)
      searchRefused = status !== undefined && status < 500
    }
  }

  return estimates
}
