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
  return new Date(iso).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  })
}

function formatDay(iso) {
  return new Date(iso).toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

function Icon({ d }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  )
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
    <div className="screen">
      <header className="topbar">
        {onBack && (
          <button onClick={onBack} className="icon-btn" aria-label="Back">
            <Icon d="M15 18l-6-6 6-6" />
          </button>
        )}
        <span className="avatar" aria-hidden="true">{Array.from(isAdmin ? title || '?' : 'S')[0]}</span>
        <div className="grow">
          <h1>{title}</h1>
          <p className="hint">Private chat</p>
        </div>
        <button onClick={signOutClean} className="btn btn-quiet btn-small">
          Log out
        </button>
      </header>

      <NotifyBanner session={session} />

      <main className="thread">
        {messages.map((m, index) => {
          const mine = m.sender_id === myId
          const parent = m.reply_to ? messages.find((x) => x.id === m.reply_to) : null
          const isVoice = m.message_type === 'voice'
          const day = formatDay(m.created_at)
          const newDay = index === 0 || formatDay(messages[index - 1].created_at) !== day

          return (
            <div key={m.id} id={'msg-' + m.id}>
              {newDay && <p className="day">{day}</p>}
              <div className={mine ? 'row mine' : 'row'}>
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
                  className={highlightId === m.id ? 'msg flash' : 'msg'}
                >
                  {m.reply_to && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        if (parent) jumpTo(parent.id)
                      }}
                      className="quote"
                    >
                      <b>{parent ? labelOf(parent) : 'Original message'}</b>
                      <span>{parent ? messagePreview(parent) : 'Message not available'}</span>
                    </button>
                  )}

                  {isVoice ? (
                    <div className="voice">
                      {audioUrls[m.id] ? (
                        <audio
                          controls
                          preload="none"
                          src={audioUrls[m.id]}
                          onClick={(e) => e.stopPropagation()}
                        />
                      ) : (
                        <span>Loading voice message…</span>
                      )}
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap break-words">
                      {renderMessageContent(m.content)}
                    </p>
                  )}

                  <p className="msg-time">
                    {isVoice && `🎤 ${formatDuration(m.audio_duration)} · `}
                    {formatTime(m.created_at)}
                  </p>
                </div>
                {(isAdmin || m.id === lastSeenId) && (
                  <div className="under">
                    {m.id === lastSeenId && <span>Seen </span>}
                    {isAdmin && (
                      <button type="button" onClick={() => handleDeleteMessage(m.id)}>
                        Delete
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )
        })}
        <div ref={bottomRef} />
      </main>

      {error && <p className="error" style={{ padding: '8px 14px' }}>{error}</p>}

      {replyTo && (
        <div className="replying">
          <div>
            <p style={{ fontWeight: 600, color: 'var(--brand)' }}>Replying to {labelOf(replyTo)}</p>
            <p>{messagePreview(replyTo)}</p>
          </div>
          <button type="button" onClick={() => setReplyTo(null)} className="icon-btn" aria-label="Cancel reply">
            <Icon d="M18 6L6 18M6 6l12 12" />
          </button>
        </div>
      )}

      {recording ? (
        <div className="dock">
          <div className="rec">
            <i className="animate-pulse" />
            <span>Recording {formatDuration(recordingSeconds)}</span>
          </div>
          <button type="button" onClick={cancelVoiceRecording} className="btn btn-quiet">
            Cancel
          </button>
          <button type="button" onClick={stopVoiceRecording} className="btn btn-main">
            Send voice
          </button>
        </div>
      ) : (
        <form onSubmit={handleSend} className="dock">
          <button
            type="button"
            onClick={startVoiceRecording}
            disabled={uploadingVoice}
            aria-label="Record voice message"
            title="Record voice message"
            className="icon-btn"
          >
            <Icon d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3" />
          </button>
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={uploadingVoice ? 'Uploading voice…' : 'Type a message...'}
            maxLength={4000}
            className="field"
            disabled={uploadingVoice}
          />
          <button disabled={!text.trim() || uploadingVoice} className="icon-btn main" aria-label="Send">
            <Icon d="M12 19V5M5 12l7-7 7 7" />
          </button>
        </form>
      )}
    </div>
  )
}