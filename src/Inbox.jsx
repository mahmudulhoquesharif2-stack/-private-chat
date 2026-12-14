import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import NotifyBanner from './NotifyBanner'
import { signOutClean } from './push'
import Chat from './Chat'

function formatTime(iso) {
  return new Date(iso).toLocaleString('en-US', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export default function Inbox({ session }) {
  const [users, setUsers] = useState([])
  const [lastByUser, setLastByUser] = useState({})
  const [selected, setSelected] = useState(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')

  async function load() {
    const [p, m] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, email, name, created_at')
        .neq('id', session.user.id),
      supabase
        .from('messages')
        .select('user_id, sender_id, content, created_at')
        .order('created_at', { ascending: false })
        .limit(1000),
    ])
    if (p.error || m.error) {
      setError('Could not load users')
      return
    }
    const last = {}
    for (const msg of m.data) {
      if (!last[msg.user_id]) last[msg.user_id] = msg
    }
    setUsers(p.data)
    setLastByUser(last)
  }

  useEffect(() => {
    load()
    const channel = supabase
      .channel('inbox')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        () => load()
      )
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [])

  if (selected) {
    return (
      <Chat
        key={selected.id}
        session={session}
        conversationId={selected.id}
        isAdmin={true}
        title={selected.name || selected.email}
        onBack={() => {
          setSelected(null)
          load()
        }}
      />
    )
  }

  const sorted = [...users].sort((a, b) => {
    const ta = lastByUser[a.id]?.created_at || a.created_at
    const tb = lastByUser[b.id]?.created_at || b.created_at
    return new Date(tb) - new Date(ta)
  })
    const q = query.trim().toLowerCase()
  const filtered = q
    ? sorted.filter(
        (u) =>
          (u.name || '').toLowerCase().includes(q) ||
          (u.email || '').toLowerCase().includes(q)
      )
    : sorted

  return (
    <div className="h-dvh flex flex-col bg-slate-900 text-white">
      <header className="flex items-center justify-between p-3 bg-slate-800">
        <span className="font-semibold">Sharif Private Chat · Inbox</span>
        <button
  onClick={signOutClean}
  className="px-3 py-1 rounded bg-slate-700 text-sm"
>
  Log out
</button>
      </header>
            <NotifyBanner session={session} />
            <div className="p-3 bg-slate-900 border-b border-slate-800">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name or email..."
          className="w-full p-3 rounded-full bg-slate-800 text-white outline-none"
        />
      </div>

      <main className="flex-1 overflow-y-auto">
        {error && <p className="p-3 text-red-400 text-sm">{error}</p>}
        {filtered.length === 0 && !error && (
          <p className="p-4 text-slate-400">No users yet.</p>
        )}
        {filtered.map((u) => {
          const last = lastByUser[u.id]
          return (
            <button
              key={u.id}
              onClick={() => setSelected(u)}
              className="w-full text-left p-3 border-b border-slate-800 hover:bg-slate-800"
            >
              <div className="flex justify-between gap-2">
                <span className="font-semibold truncate">{u.name || u.email}</span>
                {last && (
                  <span className="text-[11px] text-slate-400 shrink-0">
                    {formatTime(last.created_at)}
                  </span>
                )}
              </div>
              {u.name && (
                <p className="text-xs text-slate-500 truncate">{u.email}</p>
              )}
              <p className="text-sm text-slate-400 truncate mt-1">
                {last
                  ? (last.sender_id === session.user.id ? 'You: ' : '') + last.content
                  : 'No messages yet'}
              </p>
            </button>
          )
        })}
      </main>
    </div>
  )
}