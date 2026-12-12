import { FirebaseError } from 'firebase/app'
import { type ConfirmationResult, RecaptchaVerifier, signInWithPhoneNumber } from 'firebase/auth'
import { AsYouType, type CountryCode, parsePhoneNumberFromString } from 'libphonenumber-js/min'
import { AnimatePresence, m } from 'motion/react'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { auth, testNumbersOnly } from '../lib/firebase'
import { COUNTRIES, CountryPicker } from './CountryPicker'
import { Donut } from './Donut'

const CODE_LENGTH = 6
const RESEND_SECONDS = 30

function guessCountry(): CountryCode {
  const region = new Intl.Locale(navigator.language).region
  return COUNTRIES.find((c) => c.code === region)?.code ?? 'US'
}

function explain(error: unknown): string {
  console.error(error)
  switch (error instanceof FirebaseError ? error.code : '') {
    case 'auth/invalid-phone-number':
      return "That number doesn't look right. Check it and try again."
    case 'auth/invalid-verification-code':
      return "That code doesn't match. Check the text message and try again."
    case 'auth/code-expired':
      return 'That code has expired. Send a new one.'
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a while, then try again.'
    case 'auth/network-request-failed':
      return "You're offline. Check your connection and try again."
    case 'auth/operation-not-allowed':
    case 'auth/billing-not-enabled':
      return "Text messages aren't available for this number yet."
    default:
      return "That didn't work. Try again in a moment."
  }
}

export default function Login() {
  const [country, setCountry] = useState(guessCountry)
  const [number, setNumber] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState<{ result: ConfirmationResult; to: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [wait, setWait] = useState(0)
  const captchaHost = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (wait <= 0) return
    const timer = setTimeout(() => setWait(wait - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])

  async function sendCode() {
    const phone = parsePhoneNumberFromString(number, country)
    if (!phone?.isPossible()) {
      setError("That number doesn't look right. Check it and try again.")
      return
    }
    setBusy(true)
    setError('')
    // A reCAPTCHA can only be drawn once per element, so each attempt gets its own.
    const slot = captchaHost.current!.appendChild(document.createElement('div'))
    const verifier = new RecaptchaVerifier(auth, slot, { size: 'invisible' })
    try {
      const result = await signInWithPhoneNumber(auth, phone.number, verifier)
      setCode('')
      setSent({ result, to: phone.formatInternational() })
      setWait(RESEND_SECONDS)
    } catch (e) {
      setError(
        testNumbersOnly
          ? `Localhost only accepts test numbers. Add ${phone.number} in the Firebase console, or use one that’s already there.`
          : explain(e),
      )
      if (testNumbersOnly) console.error(e)
    } finally {
      verifier.clear()
      slot.remove()
      setBusy(false)
    }
  }

  async function confirm(value: string) {
    if (!sent || busy || value.length !== CODE_LENGTH) return
    setBusy(true)
    setError('')
    try {
      // App swaps this screen out once Firebase reports the signed-in user.
      await sent.result.confirm(value)
    } catch (e) {
      setError(explain(e))
      setCode('')
      setBusy(false)
    }
  }

  const submit = (action: () => void) => (e: FormEvent) => {
    e.preventDefault()
    action()
  }

  return (
    <main className="login">
      <div className="login-donut">
        <Donut share={sent ? 0.34 : 0.12} />
      </div>
      <div className="login-body">
        <AnimatePresence mode="wait" initial={false}>
          {!sent ? (
            <m.form
              key="phone"
              initial={{ opacity: 0, x: -30 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -30, transition: { duration: 0.12 } }}
              onSubmit={submit(sendCode)}
            >
              <h1>Bites</h1>
              <p className="lede">Log what you eat. See what’s left of today.</p>
              <label className="label" htmlFor="phone">
                Phone number
              </label>
              <div className="phone-field">
                <CountryPicker value={country} onChange={setCountry} />
                <input
                  id="phone"
                  type="tel"
                  autoComplete="tel"
                  value={number}
                  onChange={(e) => {
                    const next = e.target.value
                    // Only format while adding, otherwise deleting a bracket puts it straight back.
                    setNumber(next.length > number.length ? new AsYouType(country).input(next) : next)
                    const detected = next.startsWith('+') && parsePhoneNumberFromString(next)?.country
                    if (detected) setCountry(detected)
                  }}
                  aria-invalid={!!error}
                  aria-describedby="login-error"
                  required
                />
              </div>
              <ErrorText text={error} />
              <button className="button primary wide" disabled={busy}>
                {busy ? 'Sending…' : 'Text me a code'}
              </button>
            </m.form>
          ) : (
            <m.form
              key="code"
              initial={{ opacity: 0, x: 30 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 30, transition: { duration: 0.12 } }}
              onSubmit={submit(() => confirm(code))}
            >
              <h1>Enter your code</h1>
              <p className="lede">We texted it to {sent.to}.</p>
              <m.div
                className="code-field"
                animate={error ? { x: [0, -9, 8, -5, 3, 0] } : { x: 0 }}
                transition={{ duration: 0.4 }}
              >
                {/* One real input, so iOS can fill the code in from Messages. */}
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  aria-label="Six digit code"
                  aria-invalid={!!error}
                  aria-describedby="login-error"
                  autoFocus
                  value={code}
                  onChange={(e) => {
                    const next = e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH)
                    setCode(next)
                    void confirm(next)
                  }}
                />
                {Array.from({ length: CODE_LENGTH }, (_, i) => (
                  <span key={i} aria-hidden="true" className={i === code.length ? 'slot next' : 'slot'}>
                    {code[i] && (
                      <m.b initial={{ scale: 0.3, y: 8 }} animate={{ scale: 1, y: 0 }}>
                        {code[i]}
                      </m.b>
                    )}
                  </span>
                ))}
              </m.div>
              <ErrorText text={error} />
              <button className="button primary wide" disabled={busy || code.length !== CODE_LENGTH}>
                {busy ? 'Checking…' : 'Sign in'}
              </button>
              <div className="login-links">
                <button
                  type="button"
                  className="button quiet"
                  onClick={() => {
                    setSent(null)
                    setError('')
                  }}
                >
                  Change number
                </button>
                <button type="button" className="button quiet" disabled={wait > 0 || busy} onClick={sendCode}>
                  {wait > 0 ? `Send again in ${wait}s` : 'Send again'}
                </button>
              </div>
            </m.form>
          )}
        </AnimatePresence>
        <p className="legal">
          Message and data rates may apply. Protected by reCAPTCHA: Google’s{' '}
          <a href="https://policies.google.com/privacy">Privacy Policy</a> and{' '}
          <a href="https://policies.google.com/terms">Terms</a> apply.
        </p>
      </div>
      <div ref={captchaHost} />
    </main>
  )
}

function ErrorText({ text }: { text: string }) {
  return (
    <p id="login-error" className="error-text" role="alert">
      {text}
    </p>
  )
}
