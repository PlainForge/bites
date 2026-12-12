import { AnimatePresence, m } from 'motion/react'
import { type Entry, entryCalories } from '../lib/types'
import { TrashIcon } from './Icons'

interface Props {
  entries: Entry[]
  loading: boolean
  limit: number
  onEdit: (entry: Entry) => void
  onRemove: (entry: Entry) => void
}

const describe = (e: Entry) =>
  [e.brand, e.servings === 1 ? e.servingLabel : `${e.servings} × ${e.servingLabel}`].filter(Boolean).join(', ')

export function FoodLog({ entries, loading, limit, onEdit, onRemove }: Props) {
  if (loading) return <div className="skeletons" aria-busy="true" aria-label="Loading food" />
  return (
    <>
      <ul className="log">
        <AnimatePresence mode="popLayout" initial={false}>
          {entries.map((entry) => {
            const calories = entryCalories(entry)
            return (
              <m.li
                key={entry.id}
                layout="position"
                initial={{ opacity: 0, scale: 0.8, y: -24 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.85, transition: { duration: 0.16 } }}
              >
                <button type="button" className="log-main" onClick={() => onEdit(entry)}>
                  <ShareRing share={calories / limit} />
                  <span className="log-text">
                    <b>{entry.name}</b>
                    <small>{describe(entry)}</small>
                  </span>
                  <span className="log-calories">
                    {calories.toLocaleString()}
                    <span className="sr-only"> calories, edit</span>
                  </span>
                </button>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => onRemove(entry)}
                  aria-label={`Remove ${entry.name}`}
                >
                  <TrashIcon />
                </button>
              </m.li>
            )
          })}
        </AnimatePresence>
      </ul>
      {!entries.length && (
        <p className="note">Nothing logged yet. Search for a food, a brand, or a dish from a place near you.</p>
      )}
    </>
  )
}

/** How much of the daily limit this one food took. */
function ShareRing({ share }: { share: number }) {
  return (
    <svg className="share-ring" viewBox="0 0 36 36" aria-hidden="true">
      <circle cx="18" cy="18" r="13" pathLength="100" />
      <circle
        className="used"
        cx="18"
        cy="18"
        r="13"
        pathLength="100"
        strokeDasharray={`${Math.min(100, Math.max(1, share * 100))} 100`}
        transform="rotate(-90 18 18)"
      />
    </svg>
  )
}
