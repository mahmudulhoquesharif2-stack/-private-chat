import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import NotifyBanner from './NotifyBanner'
import Chat from './Chat'

function formatTime(iso) {
  return new Date(iso).toLocaleString('en-US', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export default function Inbox({ session, waitingOnly, onBack }) {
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

  // the phone's back button returns from a chat to the inbox
  useEffect(() => {
    const onPop = () => {
      if (!window.history.state?.chat) {
        setSelected(null)
        load()
      }
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  function openChat(user) {
    if (!window.history.state?.chat) window.history.pushState({ ...window.history.state, chat: true }, '')
    setSelected(user)
  }

  if (selected) {
    return (
      <Chat
        key={selected.id}
        session={session}
        conversationId={selected.id}
        isAdmin={true}
        title={selected.name || selected.email}
        onBack={() => window.history.back()}
      />
    )
  }

  const sorted = [...users].sort((a, b) => {
    const ta = lastByUser[a.id]?.created_at || a.created_at
    const tb = lastByUser[b.id]?.created_at || b.created_at
    return new Date(tb) - new Date(ta)
  })
  const q = query.trim().toLowerCase()
  const list = waitingOnly
    ? sorted.filter((u) => lastByUser[u.id] && lastByUser[u.id].sender_id !== session.user.id)
    : sorted
  const filtered = q
    ? list.filter(
        (u) =>
          (u.name || '').toLowerCase().includes(q) ||
          (u.email || '').toLowerCase().includes(q)
      )
    : list

  return (
    <div className="screen">
      <header className="topbar">
        <button type="button" onClick={onBack} className="icon-btn" aria-label="Back">
          <span aria-hidden="true" style={{ fontSize: 30, lineHeight: 1 }}>‹</span>
        </button>
        <div className="grow">
          <h1>{waitingOnly ? 'উত্তর বাকি' : 'Inbox'}</h1>
          <p className="hint">Sharif Private Chat</p>
        </div>
      </header>
      <NotifyBanner session={session} />
      <div className="search">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name or email..."
          className="field"
        />
      </div>

      <main className="people">
        {error && <p className="error" style={{ padding: 14 }}>{error}</p>}
        {filtered.length === 0 && !error && (
          <p className="hint" style={{ padding: 16 }}>{waitingOnly ? 'কারও উত্তর বাকি নেই।' : 'No users yet.'}</p>
        )}
        {filtered.map((u) => {
          const last = lastByUser[u.id]
          return (
            <button key={u.id} onClick={() => openChat(u)} className="person">
              <span className="avatar" aria-hidden="true">{Array.from(u.name || u.email || '?')[0]}</span>
              <div className="grow">
                <div className="person-top">
                  <b>{u.name || u.email}</b>
                  {last && <span className="hint shrink-0">{formatTime(last.created_at)}</span>}
                </div>
                <p>
                  {last
                    ? (last.sender_id === session.user.id ? 'You: ' : '') + last.content
                    : 'No messages yet'}
                </p>
                {u.name && <p className="hint">{u.email}</p>}
              </div>
            </button>
          )
        })}
      </main>
    </div>
  )
}