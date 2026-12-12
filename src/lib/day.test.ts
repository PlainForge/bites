import { expect, it } from 'vitest'
import { dayKey, dayLabel, shiftDay } from './day'

it('uses the local calendar day', () => {
  expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
})

it('steps across months, years and clock changes', () => {
  expect(shiftDay('2026-01-01', -1)).toBe('2025-12-31')
  expect(shiftDay('2028-02-28', 1)).toBe('2028-02-29')
  expect(shiftDay('2026-03-08', 1)).toBe('2026-03-09')
})

it('names recent days', () => {
  expect(dayLabel('2026-03-08', '2026-03-08')).toBe('Today')
  expect(dayLabel('2026-03-07', '2026-03-08')).toBe('Yesterday')
})
