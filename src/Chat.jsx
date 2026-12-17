import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabaseClient'
import { playBeep, useTabTitle } from './notify'
import NotifyBanner from './NotifyBanner'
import { signOutClean } from './push'

function addUnique(list, newItems) {
  const ids = new Set(list.map((m) => m.id))
  const merged = [...list, ...newItems.filter((m) => !ids.has(m.id))]
  return merged.sort((a, b) => a.id - b.id)
}

function formatTime(iso) {
  return new Date(iso).toLocaleString('en-US', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export default function Chat({ session, conversationId, isAdmin, title, onBack }) {
  const [messages, setMessages] = useState([])
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [replyTo, setReplyTo] = useState(null)
  const [highlightId, setHighlightId] = useState(null)
  const [tabVisible, setTabVisible] = useState(document.visibilityState === 'visible')
  const bottomRef = useRef(null)
  const inputRef = useRef(null)
  const myId = session.user.id

  // load old messages and listen for new ones
  useEffect(() => {
    let active = true
    setMessages([])
    setReplyTo(null)

    supabase
      .from('messages')
      .select('*')
      .eq('user_id', conversationId)
      .order('created_at', { ascending: true })
      .limit(500)
      .then(({ data, error }) => {
        if (!active) return
        if (error) setError('Could not load messages')
        else setMessages((prev) => addUnique(prev, data))
      })

    const filter = `user_id=eq.${conversationId}`
    const channel = supabase
      .channel('messages-' + conversationId)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter },
        (payload) => {
          setMessages((prev) => addUnique(prev, [payload.new]))
          if (
            !isAdmin &&
            payload.new.sender_id !== myId &&
            document.visibilityState !== 'visible'
          ) {
            playBeep()
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages', filter },
        (payload) =>
          setMessages((prev) =>
            prev.map((m) => (m.id === payload.new.id ? payload.new : m))
          )
      )
      .subscribe()

    return () => {
      active = false
      supabase.removeChannel(channel)
    }
  }, [conversationId])

  // scroll to bottom
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // is the tab visible?
  useEffect(() => {
    const onChange = () => setTabVisible(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [])

  // user (not admin): record when admin's messages were seen
  useEffect(() => {
    if (isAdmin || !tabVisible) return
    const unread = messages.filter((m) => m.sender_id !== myId && !m.read_at)
    if (unread.length === 0) return
    supabase
      .from('messages')
      .update({ read_at: new Date().toISOString() })
      .in('id', unread.map((m) => m.id))
      .then(({ error }) => {
        if (error) console.error(error)
      })
  }, [messages, isAdmin, tabVisible, myId])

  // admin: remember this conversation was read (kept privately, user cannot see it)
  useEffect(() => {
    if (!isAdmin || !tabVisible) return
    if (!messages.some((m) => m.sender_id !== myId)) return
    supabase
      .rpc('mark_conversation_read', { p_user: conversationId })
      .then(({ error }) => {
        if (error) console.error(error)
      })
  }, [messages, isAdmin, tabVisible, myId, conversationId])

  // user: unread count in the browser tab title
  const unreadForUser = isAdmin
    ? null
    : messages.filter((m) => m.sender_id !== myId && !m.read_at).length
  useTabTitle(unreadForUser, 'Sharif Private Chat')

  function labelOf(m) {
    return m.sender_id === myId ? 'You' : isAdmin ? title : 'Sharif'
  }

  function startReply(m) {
    // do not start a reply if the person was selecting text
    if (window.getSelection && window.getSelection().toString()) return
    setReplyTo(m)
    inputRef.current?.focus()
  }

  function jumpTo(id) {
    const el = document.getElementById('msg-' + id)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setHighlightId(id)
    setTimeout(() => setHighlightId(null), 1400)
  }

  async function handleSend(e) {
    e.preventDefault()
    const content = text.trim()
    if (!content) return
    const replying = replyTo
    setText('')
    setReplyTo(null)
    setError('')
    const { data, error } = await supabase
      .from('messages')
      .insert({
        content,
        user_id: conversationId,
        reply_to: replying ? replying.id : null,
      })
      .select()
      .single()
    if (error) {
      setError('Could not send message')
      setText(content)
      setReplyTo(replying)
    } else {
      setMessages((prev) => addUnique(prev, [data]))
    }
  }

  const lastSeenId = [...messages]
    .reverse()
    .find((m) => m.sender_id === myId && m.read_at)?.id

  return (
    <div className="h-dvh flex flex-col bg-slate-900 text-white">
      <header className="flex items-center justify-between gap-2 p-3 bg-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          {onBack && (
            <button onClick={onBack} className="px-3 py-1 rounded bg-slate-700 text-sm">
              Back
            </button>
          )}
          <span className="text-sm truncate">{title}</span>
        </div>
        <button
          onClick={signOutClean}
          className="px-3 py-1 rounded bg-slate-700 text-sm"
        >
          Log out
        </button>
      </header>

      <NotifyBanner session={session} />

      <div
        className="relative flex-1 overflow-hidden"
        style={{
          background:
            'radial-gradient(circle at 50% 35%, rgba(59,130,246,0.10), transparent 65%)',
        }}
      >
        <div className="pointer-events-none absolute inset-0 flex select-none items-center justify-center">
          <span
            className="whitespace-nowrap font-bold leading-none"
            style={{
              fontFamily: "'Baloo Da 2', sans-serif",
              fontSize: 'clamp(3.5rem, 15vw, 10rem)',
              background: 'linear-gradient(135deg, #3b82f6, #a78bfa)',
              WebkitBackgroundClip: 'text',
              backgroundClip: 'text',
              color: 'transparent',
              opacity: 0.1,
            }}
          >
            Sharif Chat
          </span>
        </div>

        <main className="absolute inset-0 overflow-y-auto p-3 space-y-2">
          {messages.map((m) => {
            const mine = m.sender_id === myId
            const parent = m.reply_to ? messages.find((x) => x.id === m.reply_to) : null
            return (
              <div
                key={m.id}
                id={'msg-' + m.id}
                className={mine ? 'flex justify-end' : 'flex justify-start'}
              >
                <div
                  onClick={() => startReply(m)}
                  className={
                    'max-w-[80%] cursor-pointer rounded-2xl px-3 py-2 transition ' +
                    (mine ? 'bg-blue-600' : 'bg-slate-700') +
                    (highlightId === m.id ? ' ring-2 ring-yellow-300' : '')
                  }
                >
                  {m.reply_to && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        if (parent) jumpTo(parent.id)
                      }}
                      className="mb-1 block w-full rounded-lg border-l-4 border-white/60 bg-black/20 px-2 py-1 text-left text-xs"
                    >
                      <span className="block font-semibold opacity-90">
                        {parent ? labelOf(parent) : 'Original message'}
                      </span>
                      <span className="block truncate opacity-80">
                        {parent ? parent.content : 'Message not available'}
                      </span>
                    </button>
                  )}
                  <p className="whitespace-pre-wrap break-words">{m.content}</p>
                  <p className="text-[10px] opacity-70 mt-1 text-right">
                    {formatTime(m.created_at)}
                  </p>
                  {m.id === lastSeenId && (
                    <p className="text-[10px] opacity-70 text-right">Seen</p>
                  )}
                </div>
              </div>
            )
          })}
          <div ref={bottomRef} />
        </main>
      </div>

      {error && <p className="px-3 text-red-400 text-sm">{error}</p>}

      {replyTo && (
        <div className="flex items-center justify-between gap-3 border-t border-slate-700 bg-slate-800 px-3 py-2 text-sm">
          <div className="min-w-0 border-l-4 border-blue-400 pl-2">
            <p className="text-xs font-semibold text-blue-300">
              Replying to {labelOf(replyTo)}
            </p>
            <p className="truncate text-slate-300">{replyTo.content}</p>
          </div>
          <button
            type="button"
            onClick={() => setReplyTo(null)}
            className="px-2 text-slate-400"
            aria-label="Cancel reply"
          >
            ✕
          </button>
        </div>
      )}

      <form onSubmit={handleSend} className="flex gap-2 p-3 bg-slate-800">
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type a message..."
          maxLength={4000}
          className="flex-1 p-3 rounded-full bg-slate-700 text-white outline-none"
        />
        <button className="px-5 rounded-full bg-blue-600 font-semibold">Send</button>
      </form>
    </div>
  )
}