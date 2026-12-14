import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NO_NUTRIENTS } from './types'
import { parseFoods, type WebLookup } from './webLookup'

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

describe('looking up a dish', () => {
  const reply = (name: string) => `[{"name":"${name}","calories":100}]`
  const model = { search: vi.fn(), stream: vi.fn() }

  beforeEach(() => {
    vi.resetModules()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubEnv('VITE_APPCHECK_SITE_KEY', '')
    vi.doMock('firebase/app-check', () => ({}))
    vi.doMock('firebase/ai', () => ({
      getAI: () => ({}),
      GoogleAIBackend: class {},
      ThinkingLevel: { LOW: 'LOW' },
      getGenerativeModel: () => ({ generateContent: model.search, generateContentStream: model.stream }),
    }))
    model.stream.mockReset().mockImplementation(async () => ({
      stream: (async function* () {
        yield { text: () => '[{"name":"One","calories":1},{"na' }
        yield { text: () => 'me":"Two","calories":2}]' }
      })(),
      response: Promise.resolve({ text: () => '[{"name":"One","calories":1},{"name":"Two","calories":2}]' }),
    }))
    model.search.mockReset()
  })

  const names = (foods: WebLookup['foods']) => foods.map((f) => f.name)
  const load = () => import('./webLookup')

  it('shows estimates as they arrive, then the web results', async () => {
    let finish = (_: unknown) => {}
    model.search.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const early: string[][] = []
    const lookup = (await load()).lookUpOnWeb('halo-halo', (foods) => early.push(names(foods)))
    await vi.waitFor(() => expect(early).toEqual([['One'], ['One', 'Two']]))
    finish({ response: { text: () => reply('From a menu') } })
    const found = await lookup
    expect(found.searched).toBe(true)
    expect(names(found.foods)).toEqual(['From a menu'])
  })

  it('keeps the estimates when the web search fails', async () => {
    model.search.mockRejectedValue(new Error('offline'))
    const found = await (await load()).lookUpOnWeb('halo-halo', () => {})
    expect(found.searched).toBe(false)
    expect(names(found.foods)).toEqual(['One', 'Two'])
  })

  it('gives a repeated search the estimates so far, without asking again', async () => {
    model.search.mockReturnValue(new Promise(() => {}))
    const { lookUpOnWeb } = await load()
    const first = vi.fn()
    void lookUpOnWeb('halo-halo', first)
    await vi.waitFor(() => expect(first).toHaveBeenCalledTimes(2))
    const second = vi.fn()
    void lookUpOnWeb('Halo-Halo', second)
    expect(names(second.mock.calls[0]![0])).toEqual(['One', 'Two'])
    expect(model.stream).toHaveBeenCalledTimes(1)
  })
})
