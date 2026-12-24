import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabaseClient'
import { playBeep, useTabTitle } from './notify'
import NotifyBanner from './NotifyBanner'
import { signOutClean } from './push'

const VOICE_BUCKET = 'voice-messages'
const MAX_VOICE_SECONDS = 600
const MAX_VOICE_BYTES = 10 * 1024 * 1024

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

function formatDuration(seconds) {
  const safe = Math.max(0, Number(seconds) || 0)
  const minutes = Math.floor(safe / 60)
  const remaining = safe % 60
  return `${minutes}:${String(remaining).padStart(2, '0')}`
}

function getRecordingType() {
  if (typeof MediaRecorder === 'undefined') return null

  const types = [
    { mime: 'audio/webm;codecs=opus', extension: 'webm', contentType: 'audio/webm' },
    { mime: 'audio/ogg;codecs=opus', extension: 'ogg', contentType: 'audio/ogg' },
    { mime: 'audio/mp4', extension: 'mp4', contentType: 'audio/mp4' },
    { mime: 'audio/mpeg', extension: 'mp3', contentType: 'audio/mpeg' },
    { mime: 'audio/wav', extension: 'wav', contentType: 'audio/wav' },
  ]

  return types.find((item) => MediaRecorder.isTypeSupported(item.mime)) || null
}

 
function renderMessageContent(content) {
  const parts = String(content || '').split(
    /(https?:\/\/[^\s<>"']+)/gi
  )

  return parts.map((part, index) =>
    /^https?:\/\//i.test(part) ? (
      <a
        key={index}
        href={part}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        className="underline text-blue-200 hover:text-white break-all"
      >
        {part}
      </a>
    ) : (
      part
    )
  )
}

export default function Chat({ session, conversationId, isAdmin, title, onBack }) {
  const [messages, setMessages] = useState([])
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [replyTo, setReplyTo] = useState(null)
  const [selectedMessage, setSelectedMessage] = useState(null)
  const [highlightId, setHighlightId] = useState(null)
  const [tabVisible, setTabVisible] = useState(document.visibilityState === 'visible')
  const [recording, setRecording] = useState(false)
  const [recordingSeconds, setRecordingSeconds] = useState(0)
  const [uploadingVoice, setUploadingVoice] = useState(false)
  const [audioUrls, setAudioUrls] = useState({})
  const bottomRef = useRef(null)
  const longPressTimerRef = useRef(null)
const longPressTriggeredRef = useRef(false)

function startLongPress(m) {
  if (!isAdmin) return

  longPressTriggeredRef.current = false
  clearTimeout(longPressTimerRef.current)

  longPressTimerRef.current = setTimeout(() => {
    longPressTriggeredRef.current = true
    setSelectedMessage(m)
  }, 600)
}

function cancelLongPress() {
  clearTimeout(longPressTimerRef.current)
}
  const inputRef = useRef(null)
  const recorderRef = useRef(null)
  const streamRef = useRef(null)
  const chunksRef = useRef([])
  const recordingStartedRef = useRef(0)
  const discardRecordingRef = useRef(false)
  const recordingTimerRef = useRef(null)
  const maxDurationTimerRef = useRef(null)
  const myId = session.user.id

  // Load messages and listen for realtime changes.
  useEffect(() => {
    let active = true
    setMessages([])
    setReplyTo(null)
    setAudioUrls({})

    supabase
      .from('messages')
      .select('*')
      .eq('user_id', conversationId)
      .order('created_at', { ascending: true })
      .limit(500)
      .then(({ data, error: loadError }) => {
        if (!active) return
        if (loadError) setError('Could not load messages')
        else setMessages((prev) => addUnique(prev, data || []))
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
            .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'messages', filter },
        (payload) => {
          setMessages((prev) =>
            prev.filter((m) => m.id !== payload.old.id)
          )
        }
      )
      .subscribe()

    return () => {
      active = false
      supabase.removeChannel(channel)
    }
  }, [conversationId, isAdmin, myId])

  // Create temporary signed URLs for private voice files.
  useEffect(() => {
    let active = true

    async function loadAudioUrls() {
      const voiceMessages = messages.filter(
        (m) => m.message_type === 'voice' && m.audio_path
      )
      if (!voiceMessages.length) return

      const entries = await Promise.all(
        voiceMessages.map(async (message) => {
          const { data, error: urlError } = await supabase.storage
            .from(VOICE_BUCKET)
            .createSignedUrl(message.audio_path, 60 * 60)

          if (urlError) {
            console.error('Could not create voice URL:', urlError)
            return [message.id, null]
          }
          return [message.id, data.signedUrl]
        })
      )

      if (active) {
        setAudioUrls((previous) => {
          const next = { ...previous }
          for (const [id, url] of entries) {
            if (url) next[id] = url
          }
          return next
        })
      }
    }

    loadAudioUrls()
    return () => {
      active = false
    }
  }, [messages])

  // Stop an active recording if the chat is closed or changed.
  useEffect(() => {
    return () => {
      window.clearInterval(recordingTimerRef.current)
      window.clearTimeout(maxDurationTimerRef.current)
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        discardRecordingRef.current = true
        recorderRef.current.stop()
      }
      streamRef.current?.getTracks().forEach((track) => track.stop())
    }
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    const onChange = () => setTabVisible(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [])

  // User: mark admin messages as seen.
  useEffect(() => {
    if (isAdmin || !tabVisible) return
    const unread = messages.filter((m) => m.sender_id !== myId && !m.read_at)
    if (unread.length === 0) return
    supabase
      .from('messages')
      .update({ read_at: new Date().toISOString() })
      .in('id', unread.map((m) => m.id))
      .then(({ error: updateError }) => {
        if (updateError) console.error(updateError)
      })
  }, [messages, isAdmin, tabVisible, myId])

  // Admin: remember this conversation was read.
  useEffect(() => {
    if (!isAdmin || !tabVisible) return
    if (!messages.some((m) => m.sender_id !== myId)) return
    supabase
      .rpc('mark_conversation_read', { p_user: conversationId })
      .then(({ error: rpcError }) => {
        if (rpcError) console.error(rpcError)
      })
  }, [messages, isAdmin, tabVisible, myId, conversationId])

  const unreadForUser = isAdmin
    ? null
    : messages.filter((m) => m.sender_id !== myId && !m.read_at).length
  useTabTitle(unreadForUser, 'Sharif Private Chat')

  function labelOf(m) {
    return m.sender_id === myId ? 'You' : isAdmin ? title : 'Sharif'
  }

  function messagePreview(m) {
    return m?.message_type === 'voice' ? '🎤 Voice message' : m?.content || 'Message'
  }

  function startReply(m) {
    if (window.getSelection && window.getSelection().toString()) return
    setReplyTo(m)
    inputRef.current?.focus()
  }
  async function handleDeleteMessage(messageId) {
  if (!isAdmin) return

  const confirmed = window.confirm('আপনি কি এই মেসেজটি ডিলিট করতে চান?')
  if (!confirmed) return

  setError('')

  const { error: deleteError } = await supabase
    .from('messages')
    .delete()
    .eq('id', messageId)
    .eq('user_id', conversationId)

  if (deleteError) {
    console.error(deleteError)
    setError('Could not delete message')
    return
  }

  setMessages((prev) => prev.filter((m) => m.id !== messageId))
}
  
  function jumpTo(id) {
    const el = document.getElementById('msg-' + id)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setHighlightId(id)
    window.setTimeout(() => setHighlightId(null), 1400)
  }

  async function handleSend(e) {
    e.preventDefault()
    const content = text.trim()
    if (!content) return

    const replying = replyTo
    setText('')
    setReplyTo(null)
    setError('')

    const { data, error: sendError } = await supabase
      .from('messages')
      .insert({
        content,
        user_id: conversationId,
        reply_to: replying ? replying.id : null,
        message_type: 'text',
      })
      .select()
      .single()

    if (sendError) {
      setError('Could not send message')
      setText(content)
      setReplyTo(replying)
    } else {
      setMessages((prev) => addUnique(prev, [data]))
    }
  }

  async function startVoiceRecording() {
    setError('')

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Voice recording is not supported in this browser. Please use an updated browser.')
      return
    }

    const recordingType = getRecordingType()
    if (!recordingType) {
      setError('This browser does not support a compatible audio format.')
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      chunksRef.current = []
      discardRecordingRef.current = false
      recordingStartedRef.current = Date.now()

      const recorder = new MediaRecorder(stream, { mimeType: recordingType.mime })
      recorderRef.current = recorder

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data)
      }

      recorder.onerror = () => {
        setError('Recording failed. Please try again.')
        if (recorder.state !== 'inactive') recorder.stop()
      }

      recorder.onstop = async () => {
        window.clearInterval(recordingTimerRef.current)
        window.clearTimeout(maxDurationTimerRef.current)
        stream.getTracks().forEach((track) => track.stop())
        streamRef.current = null
        setRecording(false)
        setRecordingSeconds(0)

        if (discardRecordingRef.current) {
          chunksRef.current = []
          return
        }

        const duration = Math.max(
          1,
          Math.min(MAX_VOICE_SECONDS, Math.round((Date.now() - recordingStartedRef.current) / 1000))
        )
        const blob = new Blob(chunksRef.current, { type: recordingType.contentType })
        chunksRef.current = []

        if (!blob.size) {
          setError('No audio was recorded. Please try again.')
          return
        }
        if (blob.size > MAX_VOICE_BYTES) {
          setError('This voice message is larger than 10 MB. Please record a shorter message.')
          return
        }

        setUploadingVoice(true)
        setError('')

        const filePath = `${conversationId}/${crypto.randomUUID()}.${recordingType.extension}`
        const { error: uploadError } = await supabase.storage
          .from(VOICE_BUCKET)
          .upload(filePath, blob, {
            contentType: recordingType.contentType,
            cacheControl: '3600',
            upsert: false,
          })

        if (uploadError) {
          console.error(uploadError)
          setError('Could not upload voice message. Please try again.')
          setUploadingVoice(false)
          return
        }

        const { data, error: insertError } = await supabase
          .from('messages')
          .insert({
            content: '[Voice message]',
            user_id: conversationId,
            reply_to: null,
            message_type: 'voice',
            audio_path: filePath,
            audio_duration: duration,
          })
          .select()
          .single()

        if (insertError) {
          console.error(insertError)
          await supabase.storage.from(VOICE_BUCKET).remove([filePath])
          setError('Audio uploaded, but the message could not be sent. Please try again.')
        } else {
          setMessages((prev) => addUnique(prev, [data]))
        }

        setUploadingVoice(false)
      }

      recorder.start()
      setRecording(true)
      setRecordingSeconds(0)

      recordingTimerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - recordingStartedRef.current) / 1000)
        setRecordingSeconds(Math.min(elapsed, MAX_VOICE_SECONDS))
      }, 250)

      maxDurationTimerRef.current = window.setTimeout(() => {
        if (recorder.state !== 'inactive') recorder.stop()
      }, MAX_VOICE_SECONDS * 1000)
    } catch (recordError) {
      console.error(recordError)
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
      setRecording(false)
      setError(
        recordError?.name === 'NotAllowedError'
          ? 'Microphone permission was denied. Please allow microphone access in your browser.'
          : 'Could not start recording. Please check your microphone and try again.'
      )
    }
  }

  function stopVoiceRecording() {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop()
    }
  }

  function cancelVoiceRecording() {
    discardRecordingRef.current = true
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop()
    } else {
      window.clearInterval(recordingTimerRef.current)
      window.clearTimeout(maxDurationTimerRef.current)
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
      setRecording(false)
      setRecordingSeconds(0)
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
            'radial-gradient(circle at 50% 35%, rgba(255,255,255,0.045), transparent 65%)',
        }}
      >
        <div className="pointer-events-none absolute inset-0 flex select-none items-center justify-center">
          <span
            className="whitespace-nowrap font-bold leading-none"
            style={{
              fontFamily: "'Baloo Da 2', sans-serif",
              fontSize: 'clamp(3.5rem, 15vw, 10rem)',
              background: 'linear-gradient(100deg, #d42a1c, #f26411)',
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
            const isVoice = m.message_type === 'voice'

            return (
              <div
                key={m.id}
                id={'msg-' + m.id}
                className={mine ? 'flex justify-end' : 'flex justify-start'}
              >
                <div
                 onClick={() => {
  if (longPressTriggeredRef.current) {
    longPressTriggeredRef.current = false
    return
  }
  startReply(m)
}}
onPointerDown={() => startLongPress(m)}
onPointerUp={cancelLongPress}
onPointerLeave={cancelLongPress}
onPointerCancel={cancelLongPress}
onContextMenu={(e) => {
  if (!isAdmin) return
  e.preventDefault()
  cancelLongPress()
  setSelectedMessage(m)
}}
                  className={
                    'max-w-[80%] min-w-[190px] cursor-pointer rounded-2xl px-3 py-2 transition ' +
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
                        {parent ? messagePreview(parent) : 'Message not available'}
                      </span>
                    </button>
                  )}

                  {isVoice ? (
                    <div className="flex items-center gap-2 py-1">
                      <span className="text-xl" aria-hidden="true">🎤</span>
                      {audioUrls[m.id] ? (
                        <audio
                          controls
                          preload="none"
                          src={audioUrls[m.id]}
                          className="h-10 max-w-full"
                          onClick={(e) => e.stopPropagation()}
                        />
                      ) : (
                        <span className="text-sm opacity-80">Loading voice message…</span>
                      )}
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap break-words">
  {renderMessageContent(m.content)}
</p>
                  )}

                  {isVoice && (
                    <p className="text-[10px] opacity-70">
                      Voice message · {formatDuration(m.audio_duration)}
                    </p>
                  )}
                  <p className="text-[10px] opacity-70 mt-1 text-right">
                    {formatTime(m.created_at)}
                  </p>
                  {isAdmin && (
  <div className="mt-2 flex justify-end">
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        handleDeleteMessage(m.id)
      }}
      className="rounded bg-red-700/80 px-2 py-1 text-xs text-white hover:bg-red-600"
    >
      Delete
    </button>
  </div>
)} 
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

      {error && <p className="px-3 py-2 text-red-400 text-sm">{error}</p>}

      {replyTo && (
        <div className="flex items-center justify-between gap-3 border-t border-slate-700 bg-slate-800 px-3 py-2 text-sm">
          <div className="min-w-0 border-l-4 border-blue-400 pl-2">
            <p className="text-xs font-semibold text-blue-300">
              Replying to {labelOf(replyTo)}
            </p>
            <p className="truncate text-slate-300">{messagePreview(replyTo)}</p>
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

      {recording ? (
        <div className="flex items-center justify-between gap-3 p-3 bg-slate-800">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500 animate-pulse" />
            <span className="text-sm">Recording {formatDuration(recordingSeconds)}</span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={cancelVoiceRecording}
              className="px-3 py-2 rounded-full bg-slate-700 text-sm"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={stopVoiceRecording}
              className="px-4 py-2 rounded-full bg-blue-600 text-sm font-semibold"
            >
              Send voice
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSend} className="flex gap-2 p-3 bg-slate-800">
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Type a message..."
            maxLength={4000}
            className="min-w-0 flex-1 p-3 rounded-full bg-slate-700 text-white outline-none"
            disabled={uploadingVoice}
          />
          <button
            type="button"
            onClick={startVoiceRecording}
            disabled={uploadingVoice}
            aria-label="Record voice message"
            title="Record voice message"
            className="h-12 w-12 shrink-0 rounded-full bg-slate-700 text-xl disabled:opacity-50"
          >
            🎤
          </button>
          <button
            disabled={!text.trim() || uploadingVoice}
            className="px-5 rounded-full bg-blue-600 font-semibold disabled:opacity-50"
          >
            {uploadingVoice ? 'Uploading…' : 'Send'}
          </button>
        </form>
      )}
    </div>
  )
}