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
                      {showHelp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div
            className="pop-in w-full max-w-sm rounded-3xl border border-white/10 bg-slate-800 p-7 text-white shadow-2xl"
            style={{ fontFamily: "'Hind Siliguri', sans-serif" }}
          >
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-500/15 text-2xl">
              💬
            </div>
            <h2
              className="text-3xl font-bold leading-tight"
              style={{ fontFamily: "'Baloo Da 2', sans-serif" }}
            >
              welcome to Sharif Private Chat
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-300">
              Start chatting privately with Sharif in just four simple steps.
            </p>

            
            <ol className="mt-5 space-y-4">
              {[
                ['নতুন হলে আগে অ্যাকাউন্ট খুলুন', 'অথবা লগইন ফর্মের নিচের Sign up লেখায় ক্লিক করুন।'],
                ['আপনার নাম লিখুন', ''],
                ['একটি ইমেইল ঠিকানা দিন', ''],
                ['একটি সহজ পাসওয়ার্ড বানান', 'মনে রাখা সহজ, কিন্তু অন্তত ৮ অক্ষরের।'],
              ].map(([title, desc], i) => (
                <li key={i} className="flex gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-500/20 text-sm font-semibold text-blue-300">
                    {['১', '২', '৩', '৪'][i]}
                  </span>
                  <div>
                    <p className="font-medium leading-snug">{title}</p>
                    <p className="text-sm leading-snug text-slate-400">{desc}</p>
                  </div>
                </li>
              ))}
            </ol>

            <p className="mt-5 text-xs leading-relaxed text-slate-400">
              🔒 আপনার বার্তা শুধু শারিফই পড়তে পারবে।
            </p>

            <div className="mt-5 space-y-2">
              <button
                onClick={() => closeHelp('signup')}
                className="w-full rounded-xl px-4 py-3 font-semibold text-white shadow-lg shadow-blue-900/40 transition hover:brightness-110 active:scale-[0.98]"
                style={{ background: 'linear-gradient(135deg, #3b82f6, #6366f1)' }}
              >
                নতুন অ্যাকাউন্ট খুলুন
              </button>
              <button
                onClick={() => closeHelp('login')}
                className="w-full rounded-xl border border-white/15 px-4 py-3 text-slate-200 transition hover:bg-white/5 active:scale-[0.98]"
              >
                আমার অ্যাকাউন্ট আছে
              </button>
            </div>
          </div>
        </div>
      )}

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
            placeholder={mode === 'signup' ? 'Create a new password (8+ characters)' : 'Password'}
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
                  <button
            type="button"
            onClick={() => setShowHelp(true)}
            className="w-full text-xs text-slate-400 underline"
          >
            কীভাবে শুরু করবেন?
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