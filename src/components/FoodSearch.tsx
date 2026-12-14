import { m } from 'motion/react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { matchShare, searchFoods } from '../lib/foodSearch'
import type { Food } from '../lib/types'
import { errorStatus, lookUpOnWeb, prepareLookup, type WebLookup } from '../lib/webLookup'
import { CloseIcon, GlobeIcon, SearchIcon } from './Icons'

interface Props {
  onPick: (food: Food) => void
  onManual: (name: string) => void
  /** Shown while no search is open. */
  children: ReactNode
}

type Results = { status: 'failed' } | { status: 'done'; foods: Food[] }
/** "soon" is the pause between showing database results and starting a web lookup. */
type Web =
  | { status: 'idle' | 'soon' }
  /** "early" holds quick estimates to show while the web is still being searched. */
  | { status: 'loading'; early: Food[] }
  | { status: 'failed'; reason: string }
  | ({ status: 'done' } & WebLookup)

/** How long typing has to pause before searching, in milliseconds. */
const SEARCH_PAUSE = 600
/** Web lookups cost money, so wait for a longer pause that suggests the name is finished. */
const WEB_PAUSE = 800

export function FoodSearch({ onPick, onManual, children }: Props) {
  const [text, setText] = useState('')
  const [searched, setSearched] = useState('')
  const [busy, setBusy] = useState(false)
  // Earlier results stay up until new ones arrive, so the list doesn't flash while typing.
  const [results, setResults] = useState<Results | null>(null)
  const [web, setWeb] = useState<Web>({ status: 'idle' })
  const run = useRef<AbortController | null>(null)
  const webTimer = useRef<number | undefined>(undefined)
  const latest = useRef('')
  const input = useRef<HTMLInputElement>(null)
  const finder = useRef<HTMLDivElement>(null)
  const [used, setUsed] = useState(false)

  const stop = () => {
    run.current?.abort()
    clearTimeout(webTimer.current)
  }
  useEffect(() => stop, [])

  useEffect(() => {
    const query = text.trim()
    if (query.length < 3 || query === latest.current) return
    const timer = setTimeout(() => {
      // Enter may have searched for this already.
      if (query !== latest.current) void search(query, false)
    }, SEARCH_PAUSE)
    return () => clearTimeout(timer)
  }, [text])

  // On small screens the doughnut fills the view, so using search moves it to the top with the list
  // beneath. "used" makes the page tall enough to scroll that far, and stays on so that tapping a
  // result doesn't change the height and move the result out from under the finger.
  const open = searched !== ''
  useEffect(() => {
    if (used) moveToTop()
  }, [used, open])

  const smallScreen = () => matchMedia('(max-width: 899px)').matches

  function moveToTop() {
    if (smallScreen()) void finder.current?.scrollIntoView()
  }

  function onFocus() {
    setUsed(true)
    moveToTop()
    // iOS scrolls the page itself while the keyboard opens, so correct that afterwards.
    setTimeout(() => {
      if (document.activeElement === input.current) moveToTop()
    }, 400)
  }

  /** Leaving an empty search goes back to the doughnut. With text, the results stay in view. */
  function onBlur() {
    // Switching apps also fires blur, but the box is still selected on return.
    if (text.trim() || document.activeElement === input.current) return
    if (smallScreen()) window.scrollTo({ top: 0 })
  }

  async function lookUp(query: string, signal: AbortSignal) {
    clearTimeout(webTimer.current)
    setWeb({ status: 'loading', early: [] })
    try {
      const found = await lookUpOnWeb(query, (early) => {
        if (!signal.aborted) setWeb({ status: 'loading', early })
      })
      if (!signal.aborted) setWeb({ status: 'done', ...found })
    } catch (error) {
      if (signal.aborted) return
      console.error(error)
      setWeb({ status: 'failed', reason: explainWebError(error) })
    }
  }

  /** Pressing Enter means the name is finished, so it skips the wait before a web lookup. */
  async function search(query: string, finished: boolean) {
    stop()
    const controller = new AbortController()
    run.current = controller
    const { signal } = controller
    latest.current = query
    setSearched(query)
    setBusy(true)
    setWeb({ status: 'idle' })
    prepareLookup()

    let foods: Food[] = []
    try {
      foods = await searchFoods(query, signal)
      if (signal.aborted) return
      setResults({ status: 'done', foods })
    } catch (error) {
      if (signal.aborted) return
      console.error(error)
      setResults({ status: 'failed' })
    }
    setBusy(false)

    // Databases rarely know local dishes. When nothing matches every word, ask the web too.
    if (foods.some((food) => matchShare(query, food) === 1)) return
    if (finished) void lookUp(query, signal)
    else {
      setWeb({ status: 'soon' })
      webTimer.current = window.setTimeout(() => void lookUp(query, signal), WEB_PAUSE)
    }
  }

  function change(next: string) {
    setText(next)
    // They're still typing, so a web lookup for the old text would be wasted.
    clearTimeout(webTimer.current)
    if (web.status === 'soon') setWeb({ status: 'idle' })
    if (next) return
    stop()
    latest.current = ''
    setSearched('')
    setResults(null)
    setBusy(false)
    setWeb({ status: 'idle' })
  }

  const foods = results?.status === 'done' ? results.foods : []
  const webFoods = web.status === 'done' ? web.foods : web.status === 'loading' ? web.early : []
  const onlyGuesses = web.status === 'loading' || (web.status === 'done' && !web.searched)
  const lookingUp = !webFoods.length && (web.status === 'soon' || web.status === 'loading')
  const waiting = !foods.length && (busy || lookingUp)
  const partial = foods.length > 0 && !foods.some((food) => matchShare(searched, food) === 1)
  const nothing = !busy && results?.status === 'done' && !foods.length && !webFoods.length

  return (
    <div ref={finder} className={used ? 'finder used' : 'finder'}>
      <form
        className="search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          const query = text.trim()
          if (query.length < 2) return
          input.current?.blur()
          void search(query, true)
        }}
      >
        {busy ? <span className="spinner" aria-hidden="true" /> : <SearchIcon />}
        <input
          ref={input}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          maxLength={120}
          aria-label="Search for a food"
          placeholder="What did you eat?"
          value={text}
          onFocus={onFocus}
          onBlur={onBlur}
          onChange={(e) => change(e.target.value)}
        />
        {text && (
          <button
            type="button"
            className="icon-button"
            onClick={() => {
              change('')
              input.current?.focus()
            }}
            aria-label="Clear search"
          >
            <CloseIcon />
          </button>
        )}
      </form>

      {!open ? (
        children
      ) : (
        <div className="results" aria-live="polite" aria-busy={busy}>
          {webFoods.length > 0 && (
            <section aria-label="Estimates">
              <h2>{onlyGuesses ? 'AI estimates' : 'Estimates from the web'}</h2>
              {onlyGuesses && (
                <p className="hint estimate-hint">
                  {web.status === 'loading'
                    ? 'Gemini’s quick guesses. Still looking for better numbers…'
                    : 'Gemini’s best guess, not checked against a menu.'}
                </p>
              )}
              <FoodList foods={webFoods} onPick={onPick} />
              {web.status === 'done' && <WebCredits {...web} />}
            </section>
          )}
          {waiting && <div className="skeletons" />}
          {lookingUp && (
            <p className="note looking">
              <GlobeIcon />
              <span>Looking up “{searched}” with Gemini. This can take a few seconds.</span>
            </p>
          )}
          {!busy && results?.status === 'failed' && (
            <p className="note">The food databases didn’t answer. Check your connection, then search again.</p>
          )}
          {web.status === 'failed' && (
            <p className="note">{web.reason}</p>
          )}
          {nothing && !lookingUp && web.status !== 'failed' && <p className="note">Nothing found for “{searched}”. Try adding the restaurant’s name.</p>}
          {foods.length > 0 && (
            <section aria-label="Food database results">
              {partial ? <h2>Similar foods</h2> : webFoods.length > 0 && <h2>From food databases</h2>}
              <FoodList foods={foods} onPick={onPick} />
            </section>
          )}
          <div className="result-actions">
            {web.status === 'idle' && !busy && (
              <button
                type="button"
                className="button soft"
                onClick={() => run.current && void lookUp(searched, run.current.signal)}
              >
                <GlobeIcon /> Look it up with Gemini
              </button>
            )}
            <button type="button" className="button soft" onClick={() => onManual(text.trim())}>
              Add it yourself
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function explainWebError(error: unknown): string {
  const text = String(error)
  if (import.meta.env.DEV && /App Check|appCheck/.test(text)) {
    return 'Firebase doesn’t trust this browser yet. Open the console (F12), copy the App Check debug token, and add it in the Firebase console under App Check > Manage debug tokens.'
  }
  if (import.meta.env.DEV) return `Gemini didn’t answer. ${text}`
  if (errorStatus(error) === 429) return 'Too many web lookups right now. Try again later, or add the calories yourself.'
  return 'The web lookup didn’t work this time. You can add the calories yourself.'
}

function FoodList({ foods, onPick }: { foods: Food[]; onPick: (food: Food) => void }) {
  return (
    <ul className="food-list">
      {foods.map((food, i) => {
        const serving = food.servings[0]!
        return (
          <m.li
            key={food.id}
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: 'spring', stiffness: 420, damping: 24, delay: Math.min(i, 8) * 0.03 }}
          >
            <button type="button" onClick={() => onPick(food)}>
              <span className="log-text">
                <b>{food.name}</b>
                <small>{[food.brand, serving.label].filter(Boolean).join(', ')}</small>
              </span>
              <span className="log-calories">
                {serving.calories.toLocaleString()}
                <span className="sr-only"> calories</span>
              </span>
            </button>
          </m.li>
        )
      })}
    </ul>
  )
}

function WebCredits({ sources, suggestionsHtml }: Pick<WebLookup, 'sources' | 'suggestionsHtml'>) {
  return (
    <div className="credits">
      {sources.length > 0 && (
        <p>
          Sources:{' '}
          {sources.map((s, i) => (
            <span key={s.uri}>
              {i > 0 && ', '}
              <a href={s.uri} target="_blank" rel="noreferrer">
                {s.title}
              </a>
            </span>
          ))}
        </p>
      )}
      {suggestionsHtml && (
        // Google's markup stays in its own frame, with scripts off, so it can't touch the page.
        <iframe
          title="Google Search suggestions"
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          srcDoc={`<base target="_blank"><style>body{margin:0}</style>${suggestionsHtml}`}
        />
      )}
    </div>
  )
}
