import { signOut } from 'firebase/auth'
import {
  clearIndexedDbPersistence,
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  initializeFirestore,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  serverTimestamp,
  setDoc,
  terminate,
  waitForPendingWrites,
  where,
} from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { app, auth, useEmulators } from './firebase'
import { type Entry, type EntryData, NO_NUTRIENTS } from './types'

const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
})
if (useEmulators) connectFirestoreEmulator(db, '127.0.0.1', 8080)

const entriesOf = (uid: string) => collection(db, 'users', uid, 'entries')

export const LIMIT_MIN = 500
export const LIMIT_MAX = 10_000

type Loadable<T> = { status: 'loading' } | { status: 'error' } | { status: 'ready'; value: T }

/** The saved calorie limit, or null when the user hasn't chosen one yet. */
export function useCalorieLimit(uid: string): Loadable<number | null> {
  const [state, setState] = useState<Loadable<number | null>>({ status: 'loading' })
  useEffect(
    () =>
      onSnapshot(
        doc(db, 'users', uid),
        { includeMetadataChanges: true },
        (snap) => {
          // A cache miss doesn't prove the document is missing. Wait for the server.
          if (!snap.exists() && snap.metadata.fromCache) return
          setState({ status: 'ready', value: (snap.data()?.calorieLimit as number | undefined) ?? null })
        },
        (error) => {
          console.error(error)
          setState({ status: 'error' })
        },
      ),
    [uid],
  )
  return state
}

export function useEntries(uid: string, day: string): Loadable<Entry[]> {
  const [state, setState] = useState<{ day: string; data: Loadable<Entry[]> }>({
    day,
    data: { status: 'loading' },
  })
  useEffect(
    () =>
      onSnapshot(
        query(entriesOf(uid), where('day', '==', day)),
        (snap) => {
          const entries = snap.docs.map((d) => ({
            // Foods logged before a nutrient was tracked don't have its field.
            ...NO_NUTRIENTS,
            ...(d.data() as Omit<Entry, 'id'>),
            id: d.id,
          }))
          entries.sort((a, b) => b.createdAt - a.createdAt)
          setState({ day, data: { status: 'ready', value: entries } })
        },
        (error) => {
          console.error(error)
          setState({ day, data: { status: 'error' } })
        },
      ),
    [uid, day],
  )
  // Never show one day's food under another day's date.
  return state.day === day ? state.data : { status: 'loading' }
}

// These promises settle when the server answers, which may be much later when offline.
// The snapshot listeners above show the change straight away, so callers only need to handle rejection.

export const saveLimit = (uid: string, calorieLimit: number) =>
  setDoc(doc(db, 'users', uid), { calorieLimit, updatedAt: serverTimestamp() })

export const addEntry = (uid: string, day: string, data: EntryData) =>
  setDoc(doc(entriesOf(uid)), { ...data, day, createdAt: Date.now() })

export const putEntry = (uid: string, { id, ...data }: Entry) => setDoc(doc(entriesOf(uid), id), data)

export const removeEntry = (uid: string, id: string) => deleteDoc(doc(entriesOf(uid), id))

/** Signs out and wipes the food log cached on this device, unless some of it hasn't been uploaded. */
export async function signOutAndClear() {
  const uploaded = await Promise.race([
    waitForPendingWrites(db).then(() => true),
    new Promise<false>((resolve) => setTimeout(() => resolve(false), 3000)),
  ])
  await signOut(auth)
  if (uploaded) {
    try {
      await terminate(db)
      await clearIndexedDbPersistence(db)
    } catch (error) {
      console.warn('Cached data stays until other tabs close', error)
    }
  }
  location.reload()
}
