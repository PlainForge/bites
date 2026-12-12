import { type Entry, type NutrientKey, NUTRIENTS, type Nutrients } from '../lib/types'

type Amount = (key: NutrientKey) => number | null

function show(value: number | null, unit: string) {
  if (value === null) {
    return (
      <>
        <span aria-hidden="true">–</span>
        <span className="sr-only">not known</span>
      </>
    )
  }
  // Small amounts keep a decimal, so 0.4 g doesn't read as none.
  const rounded = value < 10 ? Math.round(value * 10) / 10 : Math.round(value)
  return `${rounded.toLocaleString()} ${unit}`
}

/** Protein, carbs and fat as coloured tiles. */
function MacroTiles({ amount }: { amount: Amount }) {
  return (
    <dl className="macros">
      {NUTRIENTS.slice(0, 3).map(({ key, label, unit }) => (
        <div key={key} className={key}>
          <dt>{label}</dt>
          <dd>{show(amount(key), unit)}</dd>
        </div>
      ))}
    </dl>
  )
}

/** The day's totals, kept small so the doughnut stays the main thing. */
export function DayNutrition({ entries }: { entries: Entry[] }) {
  const total: Amount = (key) => {
    const known = entries.filter((e) => e[key] !== null)
    // Nothing eaten is a real zero. Food that doesn't list this nutrient isn't.
    if (entries.length && !known.length) return null
    return known.reduce((sum, e) => sum + e[key]! * e.servings, 0)
  }
  return (
    <dl className="day-nutrition" aria-label="Nutrition eaten">
      {NUTRIENTS.map(({ key, label, unit }) => (
        <div key={key} className={key}>
          <dt>{label}</dt>
          <dd>{show(total(key), unit)}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Everything known about a food, for the number of servings chosen. */
export function NutritionFacts({ perServing, servings }: { perServing: Nutrients; servings: number }) {
  if (NUTRIENTS.every(({ key }) => perServing[key] === null)) {
    return <p className="hint">No nutrition details for this food, only calories.</p>
  }
  const amount: Amount = (key) => {
    const value = perServing[key]
    return value === null ? null : value * servings
  }
  return (
    <section className="nutrition" aria-label="Nutrition">
      <MacroTiles amount={amount} />
      <dl className="nutrition-rest">
        {NUTRIENTS.slice(3).map(({ key, label, unit }) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>{show(amount(key), unit)}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
