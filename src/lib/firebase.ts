import { initializeApp } from 'firebase/app'
import {
  browserLocalPersistence,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
} from 'firebase/auth'

export const useEmulators = import.meta.env.VITE_USE_EMULATORS === 'true'

// These values identify the project, they don't grant access. Access is decided by firestore.rules.
const config = {
  apiKey: 'AIzaSyAzBzQwqBo2hlBV4mZB7Pkvbol105pgd14',
  authDomain: 'plainbites.firebaseapp.com',
  projectId: 'plainbites',
  storageBucket: 'plainbites.firebasestorage.app',
  messagingSenderId: '507970527980',
  appId: '1:507970527980:web:dcee46dec3976cd51bfbc9',
}
export const app = initializeApp(useEmulators ? { ...config, projectId: 'demo-bites' } : config)

/** Gemini has no emulator, so web lookups always go to the real project. They don't touch its data. */
export const aiApp = useEmulators ? initializeApp(config, 'ai') : app

export const auth = initializeAuth(app, {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence],
})

/**
 * Firebase refuses to text real numbers from localhost. Numbers listed in the console under
 * "Phone numbers for testing" do work there, as long as reCAPTCHA is off. Never true in a build.
 */
export const testNumbersOnly = import.meta.env.DEV && !useEmulators && location.hostname === 'localhost'
if (testNumbersOnly) auth.settings.appVerificationDisabledForTesting = true

if (useEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  auth.settings.appVerificationDisabledForTesting = true
}
