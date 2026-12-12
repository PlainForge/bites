import { expect, it } from 'vitest'
import { findCountries } from './CountryPicker'

const codes = (query: string) => findCountries(query).map((c) => c.code)

it('finds countries by name, code or dialling code', () => {
  expect(codes('phil')).toEqual(['PH'])
  expect(codes('united st')).toContain('US')
  expect(codes('ph')).toContain('PH')
  expect(codes('+63')).toEqual(['PH'])
})

it('lists everything for an empty search and nothing for nonsense', () => {
  expect(codes('').length).toBeGreaterThan(200)
  expect(codes('zzzz')).toEqual([])
})
