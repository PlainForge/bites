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

async function connect() {
  const [{ getAI, getGenerativeModel, GoogleAIBackend }, appCheck] = await Promise.all([
    import('firebase/ai'),
    import('firebase/app-check'),
  ])
  const siteKey = import.meta.env.VITE_APPCHECK_SITE_KEY
  if (siteKey) {
    // On localhost this prints a debug token to register in the Firebase console.
    if (import.meta.env.DEV) Object.assign(self, { FIREBASE_APPCHECK_DEBUG_TOKEN: true })
    appCheck.initializeAppCheck(aiApp, {
      provider: new appCheck.ReCaptchaEnterpriseProvider(siteKey),
      isTokenAutoRefreshEnabled: true,
    })
  } else {
    console.warn('VITE_APPCHECK_SITE_KEY is not set, so Firebase will refuse web lookups. See README.md.')
  }
  const ai = getAI(aiApp, { backend: new GoogleAIBackend() })
  const model = import.meta.env.VITE_GEMINI_MODEL || 'gemini-3.8-flash'
  return {
    withSearch: getGenerativeModel(ai, { model, tools: [{ googleSearch: {} }] }, { timeout: 45_000 }),
    fromMemory: getGenerativeModel(
      ai,
      { model, generationConfig: { responseMimeType: 'application/json' } },
      { timeout: 30_000 },
    ),
  }
}

let connection: ReturnType<typeof connect> | undefined
/** Google Search needs a billing account. Once it's refused, stop asking until the page reloads. */
let searchRefused = false

const lookups = new Map<string, Promise<WebLookup>>()

/** Asks Gemini about dishes no food database lists, with Google Search if the project has it. */
export function lookUpOnWeb(query: string): Promise<WebLookup> {
  const key = query.toLowerCase()
  let lookup = lookups.get(key)
  if (!lookup) {
    lookup = ask(query)
    lookups.set(key, lookup)
    // Forget failures so the next try can succeed.
    lookup.catch(() => lookups.delete(key))
  }
  return lookup
}

/** The HTTP status behind a Firebase AI error, if there was one. */
export const errorStatus = (error: unknown) =>
  (error as { customErrorData?: { status?: number } } | null)?.customErrorData?.status

async function ask(query: string): Promise<WebLookup> {
  connection ??= connect().catch((error) => {
    connection = undefined
    throw error
  })
  const { withSearch, fromMemory } = await connection

  if (!searchRefused) {
    try {
      const { response } = await withSearch.generateContent(prompt(query, true))
      const grounding = response.candidates?.[0]?.groundingMetadata
      return {
        foods: parseFoods(response.text()),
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
      console.warn('Lookup with Google Search failed, so asking Gemini alone.', error)
      searchRefused = status !== undefined && status < 500
    }
  }

  const { response } = await fromMemory.generateContent(prompt(query, false))
  return { foods: parseFoods(response.text()), searched: false, sources: [], suggestionsHtml: '' }
}
