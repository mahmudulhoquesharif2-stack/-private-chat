import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import Chat from './Chat'
import Inbox from './Inbox'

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
      if (error) setError('Incorrect email or password')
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

  if (loading || (session && isAdmin === null)) {
    return <div className="min-h-screen bg-slate-900 text-white p-6">Loading...</div>
  }

  if (!session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900 p-4">
        <form onSubmit={handleSubmit} className="w-full max-w-sm bg-slate-800 p-6 rounded-xl space-y-4">
                    <div>
            <p className="text-sm font-semibold text-blue-400">Sharif Private Chat</p>
            <h1 className="text-2xl font-bold text-white">
              {mode === 'login' ? 'Welcome back' : 'Create your account'}
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              {mode === 'login'
                ? 'Log in to continue your private chat.'
                : 'Chat privately with Sharif.'}
            </p>
          </div>
          {mode === 'signup' && (
            <input
              type="text"
              placeholder="What should I call you? type your name."
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={50}
              className="w-full p-3 rounded bg-slate-700 text-white"
              required
            />
          )}
          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full p-3 rounded bg-slate-700 text-white"
            required
          />
          <input
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full p-3 rounded bg-slate-700 text-white"
            required
          />
          {mode === 'signup' && (
            <>
              <input
                type="password"
                placeholder="Confirm password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="w-full p-3 rounded bg-slate-700 text-white"
                required
              />
              <p className="text-xs text-slate-400">
                You will chat privately with the admin. The admin can read your messages.
              </p>
            </>
          )}
          {error && <p className="text-red-400 text-sm">{error}</p>}
          {info && <p className="text-green-400 text-sm">{info}</p>}
          <button
            disabled={busy}
            className="w-full p-3 rounded bg-blue-600 text-white font-semibold disabled:opacity-60"
          >
            {mode === 'login' ? 'Log in' : 'Sign up'}
          </button>
          <button
            type="button"
            onClick={() => switchMode(mode === 'login' ? 'signup' : 'login')}
            className="w-full text-sm text-slate-300 underline"
          >
            {mode === 'login'
              ? "Don't have an account? Sign up"
              : 'Already have an account? Log in'}
          </button>
        </form>
      </div>
    )
  }

  if (isAdmin) {
    return <Inbox session={session} />
  }

  return (
    <Chat
      session={session}
      conversationId={session.user.id}
      isAdmin={false}
      title="Chat with Sharif"
    />
  )
}