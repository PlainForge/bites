import { useState } from 'react'
import { type EntryData, entryCalories, nutrientsFrom, type Serving } from '../lib/types'
import { AnimatedNumber } from './AnimatedNumber'
import { MinusIcon, PlusIcon } from './Icons'
import { NutritionFacts } from './Nutrition'

interface Props {
  /** Null calories leave the field empty for the user to fill in. */
  start: Omit<EntryData, 'calories'> & { calories: number | null }
  /** Serving sizes to choose from, when the food came from a search. */
  options?: Serving[]
  /** Calories left before counting this food. */
  left: number
  submitLabel: string
  onSave: (data: EntryData) => void
  onRemove?: () => void
}

const parse = (text: string) => (text.trim() === '' ? Number.NaN : Number(text.replace(',', '.')))
const decimal = (text: string) => text.replace(/[^\d.,]/g, '').slice(0, 7)

/** One form for adding a search result, adding by hand and editing. */
export function EntryForm({ start, options = [], left, submitLabel, onSave, onRemove }: Props) {
  const [name, setName] = useState(start.name)
  const [choice, setChoice] = useState(0)
  const [servingsText, setServingsText] = useState(String(start.servings))
  const [caloriesText, setCaloriesText] = useState(start.calories === null ? '' : String(start.calories))

  const option = options[choice]
  const perServing = nutrientsFrom((key) => (option ?? start)[key])
  const servingLabel = option?.label ?? start.servingLabel
  const servings = parse(servingsText)
  const calories = parse(caloriesText)
  const valid =
    name.trim() !== '' &&
    servings > 0 &&
    servings <= 1000 &&
    calories >= 0 &&
    calories <= 10_000
  const total = valid ? entryCalories({ servings, calories }) : 0
  const after = left - total

  const nudge = (by: 0.5 | -0.5) => {
    const from = Number.isNaN(servings) ? 1 : servings
    // Land on halves, and never reach zero.
    const next = by > 0 ? Math.floor(from * 2 + 1) / 2 : Math.ceil(from * 2 - 1) / 2
    setServingsText(String(Math.min(1000, Math.max(0.5, next))))
  }

  return (
    <form
      className="entry-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (!valid) return
        onSave({
          name: name.trim(),
          brand: start.brand,
          servingLabel,
          servings,
          calories,
          ...perServing,
          source: start.source,
        })
      }}
    >
      <label className="field">
        <span className="label">Food</span>
        <input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} required />
      </label>
      {start.brand && <p className="brand-line">{start.brand}</p>}

      {options.length > 1 && (
        <fieldset className="chips">
          <legend className="label">Serving size</legend>
          {options.map((o, i) => (
            <label key={i} className="chip">
              <input
                type="radio"
                name="serving"
                checked={i === choice}
                onChange={() => {
                  setChoice(i)
                  setCaloriesText(String(o.calories))
                }}
              />
              <span>{o.label}</span>
            </label>
          ))}
        </fieldset>
      )}

      <div className="field-pair">
        <div className="field">
          <label className="label" htmlFor="servings">
            How many
          </label>
          <div className="stepper">
            <button type="button" className="round-button" onClick={() => nudge(-0.5)} aria-label="Less">
              <MinusIcon />
            </button>
            <input
              id="servings"
              inputMode="decimal"
              value={servingsText}
              onChange={(e) => setServingsText(decimal(e.target.value))}
            />
            <button type="button" className="round-button" onClick={() => nudge(0.5)} aria-label="More">
              <PlusIcon />
            </button>
          </div>
        </div>
        <label className="field">
          <span className="label">Calories each</span>
          <input
            inputMode="decimal"
            value={caloriesText}
            onChange={(e) => setCaloriesText(decimal(e.target.value))}
            required
          />
        </label>
      </div>
      {options.length <= 1 && start.source !== 'manual' && <p className="hint">One serving is {servingLabel}.</p>}

      <div className="entry-total">
        <p>
          <strong>
            <AnimatedNumber value={total} />
          </strong>{' '}
          calories
        </p>
        <p className={after < 0 ? 'after over' : 'after'}>
          {after < 0 ? `Puts you ${(-after).toLocaleString()} over` : `Leaves you ${after.toLocaleString()}`}
        </p>
      </div>
      <NutritionFacts perServing={perServing} servings={servings > 0 ? servings : 0} />
      <div className="actions">
        {onRemove && (
          <button type="button" className="button danger" onClick={onRemove}>
            Remove
          </button>
        )}
        <button className="button primary" disabled={!valid}>
          {submitLabel}
        </button>
      </div>
    </form>
  )
}
