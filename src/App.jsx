import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import Home from './Home'
import AdminHome from './AdminHome'

export default function App() {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  const [isAdmin, setIsAdmin] = useState(null)
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)
  const [showHelp, setShowHelp] = useState(() => {
    try {
      return !localStorage.getItem('seenHelp')
    } catch {
      return true
    }
  })

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  const userId = session?.user?.id

  useEffect(() => {
    if (!userId) {
      setIsAdmin(null)
      return
    }
    supabase.rpc('is_admin').then(({ data, error }) => {
      setIsAdmin(error ? false : !!data)
    })
  }, [userId])

  function switchMode(next) {
    setMode(next)
    setError('')
    setInfo('')
    setPassword('')
    setConfirm('')
  }
    function closeHelp(nextMode) {
    try {
      localStorage.setItem('seenHelp', '1')
    } catch {
      // ignore
    }
    setShowHelp(false)
    if (nextMode) switchMode(nextMode)
  }
  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setInfo('')
    const cleanEmail = email.trim()
    const cleanName = name.trim()

    if (mode === 'signup') {
      if (!cleanName) {
        setError('Please enter your name')
        return
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters')
        return
      }
      if (password !== confirm) {
        setError('Passwords do not match')
        return
      }
    }

    setBusy(true)
    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      })
      if (error) setError(error.message)
    } else {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: { data: { name: cleanName } },
      })
      if (error) setError(error.message)
      else if (!data.session) {
        setInfo('Account created. Please confirm your email, then log in.')
      }
    }
    setBusy(false)
  }

  if (loading) {
    return <div className="hint" style={{ padding: 24 }}>Loading...</div>
  }

  if (!session) {
    return (
      <div className="auth">
        {showHelp && (
          <div className="scrim">
            <div className="sheet">
              <h2>Welcome to Sharif Private Chat</h2>
              <p className="hint">Start chatting privately with Sharif in just four simple steps.</p>

              <ol className="steps">
                {[
                  ['নতুন হলে আগে অ্যাকাউন্ট খুলুন', 'অথবা লগইন ফর্মের উপরের Sign up লেখায় ক্লিক করুন।'],
                  ['আপনার নাম লিখুন', ''],
                  ['একটি ইমেইল ঠিকানা দিন', ''],
                  ['একটি সহজ পাসওয়ার্ড বানান', 'মনে রাখা সহজ, কিন্তু অন্তত ৮ অক্ষরের।'],
                ].map(([title, desc], i) => (
                  <li key={i}>
                    <span className="step-no">{['১', '২', '৩', '৪'][i]}</span>
                    <div>
                      <p style={{ fontWeight: 600 }}>{title}</p>
                      <p className="hint">{desc}</p>
                    </div>
                  </li>
                ))}
              </ol>

              <p className="hint" style={{ marginTop: 18 }}>🔒 আপনার বার্তা শুধু শারিফই পড়তে পারবে।</p>

              <div className="stack">
                <button onClick={() => closeHelp('signup')} className="btn btn-main">
                  নতুন অ্যাকাউন্ট খুলুন
                </button>
                <button onClick={() => closeHelp('login')} className="btn btn-quiet">
                  আমার অ্যাকাউন্ট আছে
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="auth-hero wave">
          <div className="glow-card">
            <h1>{mode === 'login' ? 'Welcome back' : 'Say hello to Sharif'}</h1>
            <p>
              {mode === 'login'
                ? 'Log in to continue your private chat.'
                : 'Create your account to chat privately.'}
            </p>
          </div>
        </div>

        <div className="auth-main">
          <form onSubmit={handleSubmit} className="auth-form">
            <div className="tabs">
              {[['login', 'Log in'], ['signup', 'Sign up']].map(([key, text]) => (
                <button
                  key={key}
                  type="button"
                  className="tab"
                  aria-pressed={mode === key}
                  onClick={() => mode !== key && switchMode(key)}
                >
                  {text}
                </button>
              ))}
            </div>
            {mode === 'signup' && (
              <label>
                <span className="label">Your name</span>
                <input
                  type="text"
                  placeholder="What should I call you?"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={50}
                  className="field"
                  required
                />
              </label>
            )}
            <label>
              <span className="label">Email</span>
              <input
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="field"
                required
              />
            </label>
            <label>
              <span className="label">Password</span>
              <input
                type="password"
                placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="field"
                required
              />
            </label>
            {mode === 'signup' && (
              <>
                <label>
                  <span className="label">Confirm password</span>
                  <input
                    type="password"
                    placeholder="Type it again"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    className="field"
                    required
                  />
                </label>
                <p className="hint">
                  You will chat privately with the admin. The admin can read your messages.
                </p>
              </>
            )}
            {error && <p className="error">{error}</p>}
            {info && <p className="info">{info}</p>}
            <button disabled={busy} className="btn btn-main btn-block">
              {mode === 'login' ? 'Log in' : 'Sign up'}
            </button>
            <button type="button" onClick={() => setShowHelp(true)} className="link">
              কীভাবে শুরু করবেন?
            </button>
          </form>
        </div>
      </div>
    )
  }

  if (isAdmin) {
   return <AdminHome session={session} />
  }

  if (isAdmin === null) {
    return <div className="hint" style={{ padding: 24 }}>Loading...</div>
  }

  return <Home session={session} />
}