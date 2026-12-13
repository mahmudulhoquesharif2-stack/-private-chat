import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import Chat from './Chat'
import Inbox from './Inbox'

export default function App() {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  const [isAdmin, setIsAdmin] = useState(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')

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

  async function handleLogin(e) {
    e.preventDefault()
    setError('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setError('Incorrect email or password')
  }

  if (loading || (session && isAdmin === null)) {
    return <div className="min-h-screen bg-slate-900 text-white p-6">Loading...</div>
  }

  if (!session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900 p-4">
        <form onSubmit={handleLogin} className="w-full max-w-sm bg-slate-800 p-6 rounded-xl space-y-4">
          <h1 className="text-2xl font-bold text-white">Login</h1>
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
          {error && <p className="text-red-400 text-sm">{error}</p>}
          <button className="w-full p-3 rounded bg-blue-600 text-white font-semibold">
            Log in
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