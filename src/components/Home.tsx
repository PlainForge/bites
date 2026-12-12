import type { User } from 'firebase/auth'
import { AnimatePresence, m } from 'motion/react'
import { useState } from 'react'
import { dayLabel, shiftDay, useToday } from '../lib/day'
import {
  addEntry,
  putEntry,
  removeEntry,
  saveLimit,
  signOutAndClear,
  useCalorieLimit,
  useEntries,
} from '../lib/store'
import { type Entry, entryCalories, type EntryData, type Food, NO_NUTRIENTS } from '../lib/types'
import { AnimatedNumber } from './AnimatedNumber'
import { Donut } from './Donut'
import { EntryForm } from './EntryForm'
import { FoodLog } from './FoodLog'
import { FoodSearch } from './FoodSearch'
import { BackIcon, NextIcon, SettingsIcon } from './Icons'
import { LimitForm } from './LimitForm'
import { DayNutrition } from './Nutrition'
import { Sheet } from './Sheet'
import { Splash } from './Splash'
import { Toast, useToast } from './Toast'

type OpenSheet =
  | { kind: 'settings' }
  | { kind: 'food'; food: Food }
  | { kind: 'manual'; name: string }
  | { kind: 'edit'; entry: Entry }

const titles: Record<OpenSheet['kind'], string> = {
  settings: 'Daily calorie limit',
  food: 'Add food',
  manual: 'Add your own',
  edit: 'Edit food',
}

export default function Home({ user }: { user: User }) {
  const limit = useCalorieLimit(user.uid)

  if (limit.status === 'loading') return <Splash />
  if (limit.status === 'error') {
    return (
      <main className="splash">
        <p>Your food log didn’t load.</p>
        <button type="button" className="button primary" onClick={() => location.reload()}>
          Try again
        </button>
      </main>
    )
  }
  if (limit.value === null) return <Welcome uid={user.uid} />
  return <Day user={user} limit={limit.value} />
}

function Welcome({ uid }: { uid: string }) {
  const [error, setError] = useState('')
  return (
    <main className="welcome">
      <m.div className="card" initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }}>
        <h1>How many calories a day?</h1>
        <p className="lede">You can change this whenever you like.</p>
        <LimitForm
          initial={2000}
          submitLabel="Start tracking"
          onSave={(value) => {
            setError('')
            saveLimit(uid, value).catch((e) => {
              console.error(e)
              setError("Your limit didn't save. Try again in a moment.")
            })
          }}
        />
        <p className="error-text" role="alert">
          {error}
        </p>
      </m.div>
    </main>
  )
}

function Day({ user, limit }: { user: User; limit: number }) {
  const today = useToday()
  // Null means "whatever today is", so the view moves on at midnight.
  const [pastDay, setPastDay] = useState<string | null>(null)
  const day = pastDay ?? today
  const entries = useEntries(user.uid, day)
  const [sheet, setSheet] = useState<OpenSheet | null>(null)
  const [searchKey, setSearchKey] = useState(0)
  const { toast, show, hide } = useToast()

  const list = entries.status === 'ready' ? entries.value : []
  const eaten = list.reduce((sum, e) => sum + entryCalories(e), 0)
  const left = limit - eaten
  const closeSheet = () => setSheet(null)

  const save = (write: Promise<void>) =>
    write.catch((error) => {
      console.error(error)
      show("That change didn't save. Try again in a moment.")
    })

  const add = (data: EntryData) => {
    void save(addEntry(user.uid, day, data))
    closeSheet()
    // A fresh search box closes the results and brings the food list back.
    setSearchKey((k) => k + 1)
    // Not smooth: Safari stops a smooth scroll partway when the closing popup unlocks the page.
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  const remove = (entry: Entry) => {
    void save(removeEntry(user.uid, entry.id))
    closeSheet()
    show(`Removed ${entry.name}`, { label: 'Undo', run: () => void save(putEntry(user.uid, entry)) })
  }
  const goTo = (next: string) => setPastDay(next >= today ? null : next)

  return (
    <>
      <main className="home">
        <header className="topbar">
          <h1 className="logo">Bites</h1>
          <nav className="day-nav" aria-label="Day">
            <button
              type="button"
              className="icon-button"
              onClick={() => goTo(shiftDay(day, -1))}
              aria-label="Previous day"
            >
              <BackIcon />
            </button>
            <span aria-live="polite">{dayLabel(day, today)}</span>
            <button
              type="button"
              className="icon-button"
              onClick={() => goTo(shiftDay(day, 1))}
              disabled={day === today}
              aria-label="Next day"
            >
              <NextIcon />
            </button>
          </nav>
          <button
            type="button"
            className="icon-button"
            onClick={() => setSheet({ kind: 'settings' })}
            aria-label="Settings"
          >
            <SettingsIcon />
          </button>
        </header>

        <section className="summary" aria-label="Calories">
          <Donut share={eaten / limit}>
            <p className={left < 0 ? 'left over' : 'left'}>
              <strong>
                <AnimatedNumber value={Math.abs(left)} />
              </strong>
              <span>{left < 0 ? 'calories over' : 'calories left'}</span>
            </p>
          </Donut>
          <p className="equation">
            {eaten.toLocaleString()} eaten of {limit.toLocaleString()}
          </p>
          <DayNutrition entries={list} />
        </section>

        <section className="food" aria-label="Food">
          <FoodSearch
            key={searchKey}
            onPick={(food) => setSheet({ kind: 'food', food })}
            onManual={(name) => setSheet({ kind: 'manual', name })}
          >
            {entries.status === 'error' ? (
              <p className="note">This day’s food didn’t load. Reload the page to try again.</p>
            ) : (
              <FoodLog
                key={day}
                entries={list}
                loading={entries.status === 'loading'}
                limit={limit}
                onEdit={(entry) => setSheet({ kind: 'edit', entry })}
                onRemove={remove}
              />
            )}
          </FoodSearch>
        </section>
      </main>

      <AnimatePresence>
        {sheet && (
          <Sheet key={sheet.kind} title={titles[sheet.kind]} onClose={closeSheet}>
            {sheet.kind === 'settings' && (
              <>
                <LimitForm
                  initial={limit}
                  submitLabel="Save limit"
                  onSave={(value) => {
                    if (value !== limit) void save(saveLimit(user.uid, value))
                    closeSheet()
                  }}
                />
                <SignOut phone={user.phoneNumber} />
              </>
            )}
            {sheet.kind === 'food' && (
              <EntryForm
                start={fromFood(sheet.food)}
                options={sheet.food.servings}
                left={left}
                submitLabel="Add"
                onSave={add}
              />
            )}
            {sheet.kind === 'manual' && (
              <EntryForm start={blankEntry(sheet.name)} left={left} submitLabel="Add" onSave={add} />
            )}
            {sheet.kind === 'edit' && (
              <EntryForm
                start={sheet.entry}
                left={left + entryCalories(sheet.entry)}
                submitLabel="Save"
                onSave={(data) => {
                  const { id, day: entryDay, createdAt } = sheet.entry
                  void save(putEntry(user.uid, { ...data, id, day: entryDay, createdAt }))
                  closeSheet()
                }}
                onRemove={() => remove(sheet.entry)}
              />
            )}
          </Sheet>
        )}
      </AnimatePresence>
      <Toast toast={toast} hide={hide} />
    </>
  )
}

const fromFood = ({ name, brand, source, servings }: Food): EntryData => {
  const { label, ...nutrition } = servings[0]!
  return { name, brand, source, servingLabel: label, servings: 1, ...nutrition }
}

const blankEntry = (name: string) => ({
  name,
  brand: '',
  servingLabel: '1 serving',
  servings: 1,
  calories: null,
  ...NO_NUTRIENTS,
  source: 'manual' as const,
})

function SignOut({ phone }: { phone: string | null }) {
  const [busy, setBusy] = useState(false)
  return (
    <div className="account">
      <span>{phone && `Signed in as ${phone}`}</span>
      <button
        type="button"
        className="button quiet"
        disabled={busy}
        onClick={() => {
          setBusy(true)
          signOutAndClear().catch((error) => {
            console.error(error)
            setBusy(false)
          })
        }}
      >
        {busy ? 'Signing out…' : 'Sign out'}
      </button>
    </div>
  )
}
