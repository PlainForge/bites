import { useState } from 'react'
import { LIMIT_MAX, LIMIT_MIN } from '../lib/store'
import { MinusIcon, PlusIcon } from './Icons'

const STEP = 50

interface Props {
  initial: number
  submitLabel: string
  onSave: (limit: number) => void
}

export function LimitForm({ initial, submitLabel, onSave }: Props) {
  const [text, setText] = useState(String(initial))
  const value = Number(text)
  const valid = text !== '' && value >= LIMIT_MIN && value <= LIMIT_MAX
  const nudge = (by: number) =>
    setText(String(Math.min(LIMIT_MAX, Math.max(LIMIT_MIN, Math.round((value + by) / STEP) * STEP))))

  return (
    <form
      className="limit-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (valid) onSave(value)
      }}
    >
      <div className="limit-field">
        <button type="button" className="round-button" onClick={() => nudge(-STEP)} aria-label="Lower by 50">
          <MinusIcon />
        </button>
        <input
          inputMode="numeric"
          aria-label="Calories a day"
          aria-describedby="limit-hint"
          value={text}
          onChange={(e) => setText(e.target.value.replace(/\D/g, '').slice(0, 5))}
        />
        <button type="button" className="round-button" onClick={() => nudge(STEP)} aria-label="Raise by 50">
          <PlusIcon />
        </button>
      </div>
      <p id="limit-hint" className="hint" aria-live="polite">
        {!valid
          ? `Pick a number from ${LIMIT_MIN} to ${LIMIT_MAX.toLocaleString()}.`
          : value < 1200
            ? 'That’s very low for most adults. It’s worth checking with a doctor first.'
            : 'calories a day'}
      </p>
      <button className="button primary wide" disabled={!valid}>
        {submitLabel}
      </button>
    </form>
  )
}
