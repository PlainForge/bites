import { useEffect, useState } from 'react'

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function parseDay(key: string): Date {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number]
  // Noon keeps the date stable across daylight saving changes.
  return new Date(y, m - 1, d, 12)
}

export function shiftDay(key: string, by: number): string {
  const date = parseDay(key)
  date.setDate(date.getDate() + by)
  return dayKey(date)
}

export function dayLabel(key: string, today: string): string {
  if (key === today) return 'Today'
  if (key === shiftDay(today, -1)) return 'Yesterday'
  return parseDay(key).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}

/** Today's key. Rolls over at midnight, including when a home screen app wakes up the next day. */
export function useToday(): string {
  const [today, setToday] = useState(() => dayKey())
  useEffect(() => {
    const check = () => setToday(dayKey())
    const timer = setInterval(check, 30_000)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('pageshow', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('pageshow', check)
    }
  }, [])
  return today
}
