import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import Chat from './Chat'

export default function App() {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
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

  async function handleLogin(e) {
    e.preventDefault()
    setError('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setError('Incorrect email or password')
  }

  if (loading) {
    return <div className="min-h-screen bg-slate-900 text-white p-6">Loading...</div>
  }

  if (!session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900 p-4">
        <form onSubmit={handleLogin} className="w-full max-w-sm bg-slate-800 p-6 rounded-xl space-y-4">
          <h1 className="text-2xl font-bold text-white">লগইন</h1>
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
            placeholder="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full p-3 rounded bg-slate-700 text-white"
            required
          />
          {error && <p className="text-red-400 text-sm">{error}</p>}
          <button className="w-full p-3 rounded bg-blue-600 text-white font-semibold">
            log in
          </button>
        </form>
      </div>
    )
  }

    return <Chat session={session} />
}