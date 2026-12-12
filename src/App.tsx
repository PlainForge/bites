import { onAuthStateChanged, type User } from 'firebase/auth'
import { lazy, Suspense, useEffect, useState } from 'react'
import { Splash } from './components/Splash'
import { auth } from './lib/firebase'

// Split so the login screen doesn't download Firestore, and returning users skip the phone number data.
const Login = lazy(() => import('./components/Login'))
const Home = lazy(() => import('./components/Home'))

export function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  useEffect(() => onAuthStateChanged(auth, setUser), [])

  if (user === undefined) return <Splash />
  return <Suspense fallback={<Splash />}>{user ? <Home key={user.uid} user={user} /> : <Login />}</Suspense>
}
