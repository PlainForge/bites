import { expect, it, vi } from 'vitest'
import { NO_NUTRIENTS } from './types'
import { parseFoods } from './webLookup'

vi.mock('./firebase', () => ({ aiApp: {} }))

it('reads a list wrapped in extra text', () => {
  const reply = `Here you go:
\`\`\`json
[{"name":"Chickenjoy","place":"Jollibee","serving":"1 piece","calories":319.6,"protein":20,"carbs":12,"fat":null,"sodium":890}]
\`\`\``
  expect(parseFoods(reply)).toEqual([
    {
      id: 'web-0-Chickenjoy',
      name: 'Chickenjoy',
      brand: 'Jollibee',
      source: 'web',
      servings: [{ ...NO_NUTRIENTS, label: '1 piece', calories: 320, protein: 20, carbs: 12, sodium: 890 }],
    },
  ])
})

it('ignores citations after the list', () => {
  expect(parseFoods('[{"name":"Yumburger","calories":260}] [1] [2, 3]')[0]?.name).toBe('Yumburger')
  expect(parseFoods('[]')).toEqual([])
})

it('drops items without a usable name or calorie count', () => {
  expect(parseFoods('[{"name":"A","calories":"lots"},{"calories":5},null,{"name":"B","calories":-1}]')).toEqual([])
})

it('rejects replies without a list', () => {
  expect(() => parseFoods('I could not find that.')).toThrow()
})
