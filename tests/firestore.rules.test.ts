import { readFileSync } from 'node:fs'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, where } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'

let env: RulesTestEnvironment

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-bites',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  })
})
beforeEach(() => env.clearFirestore())
afterAll(() => env.cleanup())

const as = (uid: string) => env.authenticatedContext(uid).firestore()
const entry = {
  name: 'Banana, raw',
  brand: '',
  servingLabel: '1 banana',
  servings: 1.5,
  calories: 122,
  protein: 0.9,
  carbs: null,
  fat: null,
  source: 'usda',
  day: '2026-12-12',
  createdAt: 1_800_000_000_000,
}

it('lets people manage their own limit and food', async () => {
  const db = as('ana')
  await assertSucceeds(getDoc(doc(db, 'users/ana')))
  await assertSucceeds(setDoc(doc(db, 'users/ana'), { calorieLimit: 2000, updatedAt: serverTimestamp() }))
  await assertSucceeds(setDoc(doc(db, 'users/ana/entries/1'), entry))
  await assertSucceeds(setDoc(doc(db, 'users/ana/entries/1'), { ...entry, servings: 2 }))
  const found = await assertSucceeds(
    getDocs(query(collection(db, 'users/ana/entries'), where('day', '==', '2026-12-12'))),
  )
  expect(found.size).toBe(1)
  await assertSucceeds(deleteDoc(doc(db, 'users/ana/entries/1')))
})

it('accepts the full set of nutrients and rejects bad ones', async () => {
  const full = { ...entry, saturatedFat: 1.2, sugar: 15.8, fiber: null, sodium: 12_000 }
  const ref = doc(as('ana'), 'users/ana/entries/1')
  await assertSucceeds(setDoc(ref, full))
  await assertFails(setDoc(ref, { ...full, sugar: -1 }))
  await assertFails(setDoc(ref, { ...full, sodium: 'lots' }))
})

it('keeps everyone else out', async () => {
  for (const db of [as('ben'), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDoc(doc(db, 'users/ana')))
    await assertFails(getDocs(collection(db, 'users/ana/entries')))
    await assertFails(setDoc(doc(db, 'users/ana'), { calorieLimit: 2000 }))
    await assertFails(setDoc(doc(db, 'users/ana/entries/1'), entry))
  }
})

it('refuses malformed data', async () => {
  const db = as('ana')
  const bad = [
    { ...entry, name: '' },
    { ...entry, servings: 0 },
    { ...entry, calories: -5 },
    { ...entry, calories: '122' },
    { ...entry, day: 'today' },
    { ...entry, extra: true },
  ]
  for (const data of bad) await assertFails(setDoc(doc(db, 'users/ana/entries/1'), data))
  await assertFails(setDoc(doc(db, 'users/ana'), { calorieLimit: 100 }))
})
