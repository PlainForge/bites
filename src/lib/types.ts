export type FoodSource = 'usda' | 'openfoodfacts' | 'web' | 'manual'

export const NUTRIENTS = [
  { key: 'protein', label: 'Protein', unit: 'g' },
  { key: 'carbs', label: 'Carbs', unit: 'g' },
  { key: 'fat', label: 'Fat', unit: 'g' },
  { key: 'saturatedFat', label: 'Saturated fat', unit: 'g' },
  { key: 'sugar', label: 'Sugar', unit: 'g' },
  { key: 'fiber', label: 'Fiber', unit: 'g' },
  { key: 'sodium', label: 'Sodium', unit: 'mg' },
] as const

export type NutrientKey = (typeof NUTRIENTS)[number]['key']

/** Null means the source didn't say, which is different from zero. */
export type Nutrients = Record<NutrientKey, number | null>

/** Builds a full set by asking for each nutrient in turn. */
export const nutrientsFrom = (get: (key: NutrientKey) => number | null) =>
  Object.fromEntries(NUTRIENTS.map(({ key }) => [key, get(key)])) as Nutrients

export const NO_NUTRIENTS = nutrientsFrom(() => null)

export interface Serving extends Nutrients {
  label: string
  calories: number
}

export interface Food {
  id: string
  name: string
  brand: string
  source: FoodSource
  /** Always at least one. The first is the default. */
  servings: Serving[]
}

/** A logged food. Calories and nutrients are per serving. */
export interface EntryData extends Nutrients {
  name: string
  brand: string
  servingLabel: string
  servings: number
  calories: number
  source: FoodSource
}

export interface Entry extends EntryData {
  id: string
  day: string
  createdAt: number
}

export const entryCalories = (e: Pick<EntryData, 'calories' | 'servings'>) =>
  Math.round(e.calories * e.servings)
