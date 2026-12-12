import { type Food, type NutrientKey, type Nutrients, nutrientsFrom, type Serving } from './types'

const MAX_RESULTS = 12

// ---------- Matching ----------

export function words(text: string): string[] {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
}

const FILLER = new Set(['a', 'an', 'and', 'at', 'from', 'in', 'of', 'on', 'the', 'with'])
/** Words USDA adds to the most ordinary version of a food. They shouldn't push it down the list. */
const PLAIN = new Set(['raw', 'fresh', 'plain', 'nfs'])
const stem = (word: string) => (word.length > 3 ? word.replace(/s$/, '') : word)

/** Share of the query's words found in the food's name or brand, from 0 to 1. */
export function matchShare(query: string, food: Pick<Food, 'name' | 'brand'>): number {
  const wanted = words(query).filter((w) => !FILLER.has(w)).map(stem)
  if (!wanted.length) return 0
  const have = words(`${food.name} ${food.brand}`)
  return wanted.filter((w) => have.some((h) => h.startsWith(w))).length / wanted.length
}

function score(query: string, food: Food): number {
  const wanted = words(query).map(stem)
  const name = words(food.name)
  const extraWords = name.filter((h) => !PLAIN.has(h) && !wanted.some((w) => h.startsWith(w))).length
  const strayBrand = food.brand !== '' && !words(food.brand).some((b) => wanted.some((w) => b.startsWith(w)))
  // "100 g" alone means the source doesn't know how big a normal portion is.
  const noPortion = food.servings.length === 1 && food.servings[0]?.label === '100 g'
  return (
    matchShare(query, food) * 100 -
    extraWords * 4 -
    (strayBrand ? 8 : 0) -
    (noPortion ? 10 : 0) +
    (food.source === 'usda' ? 6 : 0)
  )
}

/** Starts on the portion the query names. USDA files "1 Mac Jr" and "1 Big Mac" under one food. */
function withBestServing(query: string, food: Food): Food {
  const share = (label: string) => matchShare(query, { name: label, brand: '' })
  return { ...food, servings: [...food.servings].sort((a, b) => share(b.label) - share(a.label)) }
}

export function rank(query: string, foods: Food[]): Food[] {
  const seen = new Set<string>()
  return foods
    .filter((food) => matchShare(query, food) >= 0.5)
    .map((food) => ({ food: withBestServing(query, food), score: score(query, food) }))
    .sort((a, b) => b.score - a.score)
    .map(({ food }) => food)
    .filter((food) => {
      const key = `${words(food.name).join(' ')}|${words(food.brand).join(' ')}|${food.servings[0]?.calories}`
      return !seen.has(key) && seen.add(key)
    })
    .slice(0, MAX_RESULTS)
}

// ---------- Shared helpers ----------

const num = (value: unknown): number | null => {
  const n = typeof value === 'string' ? Number.parseFloat(value) : value
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null
}
const round1 = (n: number) => Math.round(n * 10) / 10

function servingOf(label: string, grams: number, per100: { calories: number } & Nutrients): Serving {
  const scale = (n: number | null) => (n === null ? null : round1((n * grams) / 100))
  return {
    label: label.slice(0, 80),
    calories: Math.round((per100.calories * grams) / 100),
    ...nutrientsFrom((key) => scale(per100[key])),
  }
}

// ---------- USDA FoodData Central: everyday foods ----------

/** USDA's numbers for each nutrient. Sugar has two, depending on the dataset. */
const USDA_IDS: Record<NutrientKey, number[]> = {
  protein: [1003],
  carbs: [1005],
  fat: [1004],
  saturatedFat: [1258],
  sugar: [2000, 1063],
  fiber: [1079],
  sodium: [1093],
}

interface UsdaFood {
  fdcId: number
  description: string
  foodNutrients?: { nutrientId: number; value?: number }[]
  foodMeasures?: { disseminationText?: string; gramWeight?: number; rank?: number }[]
}

export function fromUsda(raw: UsdaFood): Food | null {
  const nutrient = (...ids: number[]) => {
    for (const id of ids) {
      const value = num(raw.foodNutrients?.find((n) => n.nutrientId === id)?.value)
      if (value !== null) return value
    }
    return null
  }
  // 1008 is plain energy. Newer Foundation foods only carry the Atwater variants.
  const calories = nutrient(1008, 2048, 2047)
  if (calories === null) return null
  const per100 = { calories, ...nutrientsFrom((key) => nutrient(...USDA_IDS[key])) }

  const measures = (raw.foodMeasures ?? [])
    .filter((m) => m.disseminationText && m.gramWeight && !/not specified/i.test(m.disseminationText))
    .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
    .slice(0, 4)
    .map((m) => servingOf(m.disseminationText!, m.gramWeight!, per100))

  return {
    id: `usda-${raw.fdcId}`,
    name: raw.description.slice(0, 120),
    brand: '',
    source: 'usda',
    servings: [...measures, servingOf('100 g', 100, per100)],
  }
}

async function searchUsda(query: string, signal: AbortSignal): Promise<Food[]> {
  const params = new URLSearchParams({
    api_key: import.meta.env.VITE_USDA_API_KEY || 'DEMO_KEY',
    query,
    dataType: 'Survey (FNDDS),SR Legacy,Foundation',
    pageSize: '25',
  })
  const url = `https://api.nal.usda.gov/fdc/v1/foods/search?${params}`
  let res = await fetch(url, { signal })
  // USDA's servers answer some valid requests with a 400, then accept the same request again.
  for (let retries = 2; res.status === 400 && retries > 0; retries--) res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`USDA responded ${res.status}`)
  const body = (await res.json()) as { foods?: UsdaFood[] }
  return (body.foods ?? []).map(fromUsda).filter((f) => f !== null)
}

// ---------- Open Food Facts: packaged and chain restaurant foods ----------

interface OffHit {
  code: string
  product_name?: string
  brands?: string[] | string
  serving_size?: string
  serving_quantity?: number | string
  nutriments?: Record<string, number | string | undefined>
}

export function fromOpenFoodFacts(raw: OffHit): Food | null {
  const n = raw.nutriments ?? {}
  const calories = num(n['energy-kcal_100g'])
  const name = raw.product_name?.trim()
  const sodium = num(n.sodium_100g)
  // Pure fat is about 900 kcal per 100 g, so anything above that is a data entry mistake.
  if (!name || calories === null || calories > 950) return null
  const per100 = {
    calories,
    protein: num(n.proteins_100g),
    carbs: num(n.carbohydrates_100g),
    fat: num(n.fat_100g),
    saturatedFat: num(n['saturated-fat_100g']),
    sugar: num(n.sugars_100g),
    fiber: num(n.fiber_100g),
    // Stored in grams, shown in milligrams.
    sodium: sodium === null ? null : sodium * 1000,
  }
  const grams = num(raw.serving_quantity)
  const servings = [servingOf('100 g', 100, per100)]
  if (grams && grams !== 100) servings.unshift(servingOf(raw.serving_size || `${grams} g`, grams, per100))

  const brand = Array.isArray(raw.brands) ? raw.brands[0] : raw.brands?.split(',')[0]
  return {
    id: `off-${raw.code}`,
    name: name.slice(0, 120),
    brand: (brand ?? '').replace(/^\w\w:/, '').trim().slice(0, 120),
    source: 'openfoodfacts',
    servings,
  }
}

/** Open Food Facts blocks anyone who searches more than 10 times a minute. */
const OFF_PER_MINUTE = 9
let offCalls: number[] = []

function takeOffSlot() {
  const now = Date.now()
  offCalls = offCalls.filter((t) => now - t < 60_000)
  if (offCalls.length >= OFF_PER_MINUTE) throw new Error('Skipped Open Food Facts to stay under its limit')
  offCalls.push(now)
}

async function searchOpenFoodFacts(query: string, signal: AbortSignal): Promise<Food[]> {
  takeOffSlot()
  const params = new URLSearchParams({
    q: query,
    page_size: '30',
    fields: 'code,product_name,brands,nutriments,serving_size,serving_quantity',
  })
  const res = await fetch(`https://search.openfoodfacts.org/search?${params}`, { signal })
  if (!res.ok) throw new Error(`Open Food Facts responded ${res.status}`)
  const body = (await res.json()) as { hits?: OffHit[] }
  return (body.hits ?? []).map(fromOpenFoodFacts).filter((f) => f !== null)
}

// ---------- Combined ----------

const cache = new Map<string, Food[]>()

/**
 * Searches both databases. One failing is fine as long as the other answers.
 * Both have request limits, so call this when typing pauses, not on every keystroke.
 */
export async function searchFoods(query: string, signal: AbortSignal): Promise<Food[]> {
  const key = words(query).join(' ')
  const cached = cache.get(key)
  if (cached) return cached

  // AbortSignal.any would be shorter but needs iOS 17.4.
  const request = new AbortController()
  const stop = () => request.abort()
  const timer = setTimeout(stop, 12_000)
  signal.addEventListener('abort', stop)
  const settled = await Promise.allSettled([
    searchUsda(query, request.signal),
    searchOpenFoodFacts(query, request.signal),
  ])
  clearTimeout(timer)
  signal.removeEventListener('abort', stop)
  signal.throwIfAborted()

  const failures = settled.filter((r) => r.status === 'rejected')
  for (const f of failures) console.warn(f.reason)
  if (failures.length === settled.length) throw new Error('Every food database failed')

  const foods = rank(query, settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])))
  if (!failures.length) cache.set(key, foods)
  return foods
}
