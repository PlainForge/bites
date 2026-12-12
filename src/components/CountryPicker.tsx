import { type CountryCode, getCountries, getCountryCallingCode } from 'libphonenumber-js/min'
import { AnimatePresence, m } from 'motion/react'
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react'
import { words } from '../lib/foodSearch'
import { ChevronIcon, SearchIcon } from './Icons'

const regionNames = new Intl.DisplayNames(undefined, { type: 'region' })
export const COUNTRIES = getCountries()
  .map((code) => ({ code, name: regionNames.of(code) ?? code, dial: getCountryCallingCode(code) }))
  .sort((a, b) => a.name.localeCompare(b.name))

/** Matches the start of any word in the name, the two letter code, or the dialling code. */
export function findCountries(query: string) {
  const wanted = words(query)
  return COUNTRIES.filter((c) => {
    const have = [...words(c.name), c.code.toLowerCase()]
    return wanted.every((w) => have.some((h) => h.startsWith(w)) || c.dial.startsWith(w))
  })
}

interface Props {
  value: CountryCode
  onChange: (code: CountryCode) => void
}

export function CountryPicker({ value, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const closeOutside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])

  const close = () => {
    setOpen(false)
    trigger.current?.focus()
  }

  return (
    <div
      ref={root}
      className="country"
      onBlur={(e) => {
        // Tabbing away closes it. Clicks on the panel itself have no related target.
        if (e.relatedTarget && !root.current?.contains(e.relatedTarget)) setOpen(false)
      }}
    >
      <button
        ref={trigger}
        type="button"
        className={open ? 'country-button open' : 'country-button'}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Country: ${regionNames.of(value)}, +${getCountryCallingCode(value)}`}
        onClick={() => setOpen(!open)}
      >
        {value} +{getCountryCallingCode(value)}
        <ChevronIcon />
      </button>
      <AnimatePresence>
        {open && (
          <Panel
            value={value}
            onCancel={close}
            onPick={(code) => {
              onChange(code)
              close()
            }}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

interface PanelProps {
  value: CountryCode
  onPick: (code: CountryCode) => void
  onCancel: () => void
}

function Panel({ value, onPick, onCancel }: PanelProps) {
  const listId = useId()
  const panel = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const [query, setQuery] = useState('')
  const found = findCountries(query)
  const [active, setActive] = useState(() => COUNTRIES.findIndex((c) => c.code === value))
  const optionId = (i: number) => `${listId}-${i}`

  // On short screens the list can open past the bottom edge.
  useEffect(() => {
    // Braces matter: newer Chrome returns a promise here, which React would treat as a cleanup function.
    void panel.current?.scrollIntoView({ block: 'nearest' })
  }, [])

  // Scroll only the list. scrollIntoView would move the whole page too.
  useEffect(() => {
    const ul = list.current
    const option = ul?.children[active] as HTMLElement | undefined
    if (!ul || !option) return
    const above = option.offsetTop - ul.scrollTop
    if (above < 0 || above + option.offsetHeight > ul.clientHeight) {
      ul.scrollTop = option.offsetTop - (ul.clientHeight - option.offsetHeight) / 2
    }
  }, [active, query])

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') setActive(Math.min(found.length - 1, active + 1))
    else if (e.key === 'ArrowUp') setActive(Math.max(0, active - 1))
    else if (e.key === 'Escape') onCancel()
    else if (e.key === 'Enter') {
      const country = found[active]
      if (country) onPick(country.code)
    } else return
    e.preventDefault()
  }

  return (
    <m.div
      ref={panel}
      className="country-panel"
      initial={{ opacity: 0, y: -14, scale: 0.92 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -8, scale: 0.96, transition: { duration: 0.12 } }}
      transition={{ type: 'spring', stiffness: 480, damping: 24 }}
    >
      <div className="country-search">
        <SearchIcon />
        <input
          role="combobox"
          aria-label="Search countries"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={found[active] ? optionId(active) : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          placeholder="Search countries"
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <ul ref={list} id={listId} role="listbox" aria-label="Countries">
        {found.map((c, i) => (
          <li
            key={c.code}
            id={optionId(i)}
            role="option"
            aria-selected={c.code === value}
            className={i === active ? 'active' : undefined}
            // Keeps focus in the search box, so the keyboard doesn't flicker on phones.
            onMouseDown={(e) => e.preventDefault()}
            onMouseMove={() => i !== active && setActive(i)}
            onClick={() => onPick(c.code)}
          >
            <span>{c.name}</span>
            <span>+{c.dial}</span>
          </li>
        ))}
      </ul>
      {!found.length && <p className="note">No country matches “{query}”.</p>}
    </m.div>
  )
}
