import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabaseClient'
const ADMIN_ID = '6ca22c60-e5eb-4d09-8cb0-626fe07e84fd'

function addUnique(list, newItems) {
  const ids = new Set(list.map((m) => m.id))
  const merged = [...list, ...newItems.filter((m) => !ids.has(m.id))]
  return merged.sort((a, b) => a.id - b.id)
}

export default function Chat({ session }) {
  const [messages, setMessages] = useState([])
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const bottomRef = useRef(null)
  const myId = session.user.id
  const isAdmin = myId === ADMIN_ID
  const [tabVisible, setTabVisible] = useState(document.visibilityState === 'visible')

  useEffect(() => {
    // পুরোনো মেসেজ আনা
    supabase
      .from('messages')
      .select('*')
      .order('created_at', { ascending: true })
      .limit(500)
      .then(({ data, error }) => {
        if (error) setError('Could not load messages ')
        else setMessages((prev) => addUnique(prev, data))
      })

    // নতুন মেসেজ রিয়েলটাইমে শোনা
    const channel = supabase
      .channel('messages-room')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload) => setMessages((prev) => addUnique(prev, [payload.new]))
      ) 
          .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'messages' },
      (payload) =>
        setMessages((prev) =>
          prev.map((m) => (m.id === payload.new.id ? payload.new : m))
        )
    )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [])

  // নতুন মেসেজ এলে নিচে স্ক্রল
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages]) 
  
  // ট্যাব দেখা যাচ্ছে কিনা
  useEffect(() => {
    const onChange = () => setTabVisible(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [])

  // অ্যাডমিন বাদে অন্যজন মেসেজ দেখলে সময় লিখে রাখা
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

  async function handleSend(e) {
    e.preventDefault()
    const content = text.trim()
    if (!content) return
    setText('')
    setError('')
    const { data, error } = await supabase
      .from('messages')
      .insert({ content })
      .select()
      .single()
    if (error) {
      setError('Could not send message')
      setText(content)
    } else {
      setMessages((prev) => addUnique(prev, [data]))
    }
  }

  function formatTime(iso) {
    return new Date(iso).toLocaleString('en-US', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    })
  }
   const lastSeenId = [...messages]
    .reverse()
    .find((m) => m.sender_id === myId && m.read_at)?.id
  return (
    <div className="h-dvh flex flex-col bg-slate-900 text-white">
      <header className="flex items-center justify-between p-3 bg-slate-800">
        <span className="text-sm truncate">{session.user.email}</span>
        <button
          onClick={() => supabase.auth.signOut()}
          className="px-3 py-1 rounded bg-slate-700 text-sm"
        >
          log out
        </button>
      </header>

      <main className="flex-1 overflow-y-auto p-3 space-y-2">
        {messages.map((m) => {
          const mine = m.sender_id === myId

          return (
            <div key={m.id} className={mine ? 'flex justify-end' : 'flex justify-start'}>
              <div
                className={
                  'max-w-[80%] rounded-2xl px-3 py-2 ' +
                  (mine ? 'bg-blue-600' : 'bg-slate-700')
                }
              >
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

      {error && <p className="px-3 text-red-400 text-sm">{error}</p>}

      <form onSubmit={handleSend} className="flex gap-2 p-3 bg-slate-800">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="type here..."
          maxLength={4000}
          className="flex-1 p-3 rounded-full bg-slate-700 text-white outline-none"
        />
        <button className="px-5 rounded-full bg-blue-600 font-semibold">Send</button>
      </form>
    </div>
  )
}