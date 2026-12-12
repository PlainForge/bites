import { describe, expect, it } from 'vitest'
import { fromOpenFoodFacts, fromUsda, matchShare, rank } from './foodSearch'
import { type Food, NO_NUTRIENTS } from './types'

const food = (name: string, brand = '', calories = 100, source: Food['source'] = 'openfoodfacts'): Food => ({
  id: `${name}${brand}${calories}`,
  name,
  brand,
  source,
  servings: [{ label: '1', calories, ...NO_NUTRIENTS }],
})

describe('matchShare', () => {
  it('ignores accents, apostrophes, plurals and filler words', () => {
    expect(matchShare('mcdonalds fries', food('French Fries', 'McDonald’s'))).toBe(1)
    expect(matchShare('jalapeno bagel with cheese', food('Cheese Jalapeño Bagels'))).toBe(1)
  })
  it('spots a dish the databases do not have', () => {
    expect(matchShare('jollibee chickenjoy', food('Chicken, fried'))).toBe(0)
  })
})

describe('rank', () => {
  it('puts the plain food before branded products that borrow its name', () => {
    const ranked = rank('banana', [
      food('BANANA', "Better'n Peanut Butter"),
      food('Banana chips', '', 519, 'usda'),
      food('Banana, raw', '', 97, 'usda'),
    ])
    expect(ranked[0]?.name).toBe('Banana, raw')
  })
  it('starts on the portion the query names', () => {
    const serving = { calories: 1, ...NO_NUTRIENTS }
    const bigMac = { ...food('Big Mac (McDonalds)', '', 1, 'usda') }
    bigMac.servings = ["1 McDonald's Mac Jr", "1 McDonald's Big Mac", '100 g'].map((label) => ({ label, ...serving }))
    expect(rank('big mac', [bigMac])[0]?.servings[0]?.label).toBe("1 McDonald's Big Mac")
  })
  it('prefers foods with a real portion size', () => {
    const vague = food('Big Mac')
    vague.servings[0]!.label = '100 g'
    expect(rank('big mac', [vague, food('Big Mac', "McDonald's", 530)])[0]?.brand).toBe("McDonald's")
  })
  it('drops duplicates and weak matches', () => {
    expect(rank('big mac', [food('Big Mac'), food('Big mac'), food('Rice')])).toHaveLength(1)
  })
})

describe('fromUsda', () => {
  it('scales per-100 g values to household portions', () => {
    const result = fromUsda({
      fdcId: 1,
      description: 'Banana, raw',
      foodNutrients: [
        { nutrientId: 1008, value: 97 },
        { nutrientId: 1003, value: 0.74 },
      ],
      foodMeasures: [
        { disseminationText: 'Quantity not specified', gramWeight: 126, rank: 1 },
        { disseminationText: '1 banana', gramWeight: 126, rank: 2 },
      ],
    })
    expect(result?.servings).toEqual([
      { ...NO_NUTRIENTS, label: '1 banana', calories: 122, protein: 0.9 },
      { ...NO_NUTRIENTS, label: '100 g', calories: 97, protein: 0.7 },
    ])
  })
  it('skips foods without energy data', () => {
    expect(fromUsda({ fdcId: 1, description: 'Salt' })).toBeNull()
  })
})

describe('fromOpenFoodFacts', () => {
  it('uses the labelled serving first', () => {
    const result = fromOpenFoodFacts({
      code: '1',
      product_name: 'Big Mac',
      brands: ["xx:McDonald's"],
      serving_size: '232 g',
      serving_quantity: '232',
      nutriments: { 'energy-kcal_100g': 228.4, sodium_100g: 0.4, 'saturated-fat_100g': 4.1 },
    })
    expect(result?.brand).toBe("McDonald's")
    expect(result?.servings.map((s) => [s.label, s.calories])).toEqual([
      ['232 g', 530],
      ['100 g', 228],
    ])
    expect(result?.servings[0]).toMatchObject({ sodium: 928, saturatedFat: 9.5, sugar: null })
  })
  it('skips missing and impossible calories', () => {
    expect(fromOpenFoodFacts({ code: '1', product_name: 'Big mac' })).toBeNull()
    expect(
      fromOpenFoodFacts({ code: '1', product_name: 'Oops', nutriments: { 'energy-kcal_100g': 2200 } }),
    ).toBeNull()
  })
})
