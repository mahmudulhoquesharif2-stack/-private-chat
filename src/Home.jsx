import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import { playBeep, useTabTitle } from './notify'
import { enablePush, getPushState, signOutClean } from './push'
import NotifyBanner from './NotifyBanner'
import Chat from './Chat'

const ICONS = {
  chat: 'M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5z',
  bell: 'M18 9a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8M10 21h4',
  help: 'M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7v.5M12 17h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  out: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  info: 'M12 11v6M12 7h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  home: 'M3 11l9-8 9 8M5 10v10h14V10',
  install: 'M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM12 8v6M9 11h6',
}

function Icon({ name }) {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  )
}

function preview(m) {
  return m.message_type === 'voice' ? '🎤 Voice message' : m.content
}

// steps for adding the app to the home screen, matched to the device
function installSteps() {
  const ua = navigator.userAgent
  const isIos = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  if (isIos) {
    return [
      'Safari ব্রাউজারে এই সাইটটি খুলুন।',
      'Share বোতামে চাপ দিন (চারকোনা বাক্স থেকে উপরের দিকে তীর)। না দেখলে আগে ••• চাপুন।',
      'নিচে স্ক্রল করে Add to Home Screen চাপুন।',
      'Add চাপুন।',
      'হোম স্ক্রিনের আইকন থেকে অ্যাপ খুলুন। আবার লগইন করতে হতে পারে।',
    ]
  }
  if (/android/i.test(ua)) {
    return [
      'উপরে ডান কোণের তিন ডট ⋮ আইকনে চাপ দিন।',
      'Install and create shortcut চাপুন (কিছু ফোনে লেখা থাকে Add to Home screen বা Install app)।',
      'Install চাপুন।',
      'Install app বক্স এলে আবার Install চাপুন।',
      'এবার হোম স্ক্রিনের Sharif Chat আইকন থেকে অ্যাপ খুলুন।',
    ]
  }
  return [
    'Chrome বা Edge ব্রাউজারে এই সাইটটি খুলুন।',
    'ঠিকানা বারের ডান পাশের Install আইকনে ক্লিক করুন।',
    'আইকন না থাকলে তিন ডট মেনু থেকে Install অপশনটি খুঁজুন।',
    'Install চাপুন।',
  ]
}

function Dashboard({ session, onOpenChat }) {
  const [messages, setMessages] = useState([])
  const [error, setError] = useState('')
  const [push, setPush] = useState(null)
  const [note, setNote] = useState('')
  const [showGuide, setShowGuide] = useState(false)
  const [showInstall, setShowInstall] = useState(false)
  const [showAbout, setShowAbout] = useState(false)
  const [showLogout, setShowLogout] = useState(false)
  const installed =
    window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true
  const myId = session.user.id
  const name = session.user.user_metadata?.name

  const load = useCallback(async () => {
    const { data, error: loadError } = await supabase
      .from('messages')
      .select('*')
      .eq('user_id', myId)
      .order('created_at', { ascending: false })
      .limit(100)
    if (loadError) setError('Could not load messages')
    else {
      setError('')
      setMessages(data || [])
    }
  }, [myId])

  useEffect(() => {
    load()
    const filter = `user_id=eq.${myId}`
    const channel = supabase
      .channel('home-' + myId)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter }, (payload) => {
        if (payload.new.sender_id !== myId && document.visibilityState !== 'visible') playBeep()
        load()
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter }, () => load())
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages', filter }, () => load())
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [myId, load])

  useEffect(() => {
    getPushState().then(setPush).catch(console.error)
  }, [])

  const unread = messages.filter((m) => m.sender_id !== myId && !m.read_at).length
  useTabTitle(unread, 'Sharif Private Chat')

  async function handleAlerts() {
    setNote('')
    if (push === 'on') setNote('নোটিফিকেশন চালু আছে।')
    else if (push === 'denied') setNote('ব্রাউজার বা ফোনের সেটিংস থেকে নোটিফিকেশন Allow করুন।')
    else if (push === 'ios-install') setNote('আইফোনে: Safari-র Share বোতাম থেকে Add to Home Screen করুন।')
    else if (push === 'unsupported') setNote('এই ব্রাউজারে নোটিফিকেশন কাজ করে না।')
    else {
      try {
        setPush(await enablePush())
      } catch (e) {
        console.error(e)
        setNote('চালু করা যায়নি, আবার চেষ্টা করুন')
      }
    }
  }

  const alertText = { on: 'On', off: 'Turn on', denied: 'Blocked', 'ios-install': 'Set up', unsupported: 'Not available' }[push] || '…'

  return (
    <div className="screen">
      <div className="home-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
      <div className="hero wave">
        <div className="hero-top">
          <span className="avatar" aria-hidden="true">{Array.from(name || session.user.email || '?')[0]}</span>
          <div className="grow">
            <p className="hero-small">Welcome</p>
            <h1>{name || session.user.email}</h1>
          </div>
          <button type="button" onClick={() => setShowLogout(true)} aria-label="Log out"
            style={{ flexShrink: 0, width: 44, height: 44, borderRadius: 14, display: 'grid', placeItems: 'center',
              color: '#fff', background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.25)', cursor: 'pointer' }}>
            <Icon name="out" />
          </button>
        </div>
        <button type="button" onClick={onOpenChat} className="glow-card">
          <span className="glow-title">Chat with Sharif</span>
          <span className="glow-sub">
            {messages[0] ? preview(messages[0]) : 'Say hello to start the chat'}
          </span>
          <span className={unread ? 'pill new' : 'pill'}>
            {unread ? `${unread} new ${unread === 1 ? 'message' : 'messages'}` : 'No new messages'}
          </span>
        </button>
      </div>

      <main className="home-body">
        <NotifyBanner session={session} onState={setPush} />
        {error && <p className="error">{error}</p>}

        <div className="tiles">
          <button type="button" className="tile" onClick={onOpenChat}>
            <span className="tile-icon violet"><Icon name="chat" /></span>
            <b>Messages</b>
            <small>{unread ? `${unread} new` : 'Open chat'}</small>
          </button>
          <button type="button" className="tile" onClick={handleAlerts}>
            <span className="tile-icon orange"><Icon name="bell" /></span>
            <b>Alerts</b>
            <small>{alertText}</small>
          </button>
          <button type="button" className="tile" onClick={() => setShowInstall(true)}>
            <span className="tile-icon teal"><Icon name="install" /></span>
            <b>অ্যাপ যোগ করুন</b>
            <small>{installed ? 'যোগ করা আছে' : 'Home screen'}</small>
          </button>
          <button type="button" className="tile" onClick={() => setShowAbout(true)}>
            <span className="tile-icon pink"><Icon name="info" /></span>
            <b>অ্যাপ সম্পর্কে</b>
            <small>Sharif Chat</small>
          </button>
        </div>
        {note && <p className="note" role="status">{note}</p>}
      </main>
      </div>

      <nav className="tabbar">
        <button type="button" className="tabbar-item" aria-current="page">
          <Icon name="home" />
          Home
        </button>
        <button type="button" className="fab" onClick={onOpenChat} aria-label="Open chat">
          <Icon name="chat" />
          {unread > 0 && <i>{unread > 9 ? '9+' : unread}</i>}
        </button>
        <button type="button" className="tabbar-item" onClick={() => setShowGuide(true)}>
          <Icon name="help" />
          Guide
        </button>
      </nav>

      {showInstall && (
        <div className="scrim" onClick={() => setShowInstall(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h2>হোম স্ক্রিনে যোগ করুন</h2>
            {installed ? (
              <p style={{ marginTop: 14 }}>অ্যাপটি আপনার হোম স্ক্রিনে আগেই যোগ করা আছে। ✅</p>
            ) : (
              <>
                <ol className="steps">
                  {installSteps().map((text, i) => (
                    <li key={text}>
                      <span className="step-no">{['১', '২', '৩', '৪', '৫'][i]}</span>
                      <span>{text}</span>
                    </li>
                  ))}
                </ol>
                <p className="hint" style={{ marginTop: 14 }}>
                  Messenger বা Facebook-এর ভেতরে লিংক খুললে আগে ব্রাউজারে খুলুন।
                </p>
              </>
            )}
            <div className="stack">
              <button type="button" className="btn btn-main" onClick={() => setShowInstall(false)}>
                বুঝেছি
              </button>
            </div>
          </div>
        </div>
      )}

      {showAbout && (
        <div className="scrim" onClick={() => setShowAbout(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h2>অ্যাপ সম্পর্কে</h2>
            <ul className="steps">
              <li>👋 এটা Sharif-এর প্রাইভেট চ্যাট। Sharif- এর পরিবার ও বন্ধুরা এখানে তাকে মেসেজ পাঠাতে পারেন।</li>
              <li>👥 অনেকে Sharif-কে লিখতে পারেন, আর Sharif প্রত্যেককে আলাদা করে উত্তর দেন।</li>
              <li>🔒 আপনার চ্যাট অন্য ব্যবহারকারীরা দেখতে পান না। এটা আপনার আর Sharif-এর মধ্যে।</li>
              <li>ℹ️ অ্যাপটি Sharif নিজে পরিচালনা করেন। এতে End-to-End Encryption সক্রিয় রয়েছে, যার ফলে ব্যবহারকারীদের ব্যক্তিগত কথোপকথন ও তথ্য আদান-প্রদান সম্পূর্ণ নিরাপদ থাকে। </li>
            </ul>
            <div className="stack">
              <button type="button" className="btn btn-main" onClick={() => setShowAbout(false)}>
                বুঝেছি
              </button>
            </div>
          </div>
        </div>
      )}

      {showLogout && (
        <div className="scrim" onClick={() => setShowLogout(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h2>লগ আউট করবেন?</h2>
            <p style={{ marginTop: 14 }}>আবার ঢুকতে ইমেইল আর পাসওয়ার্ড লাগবে।</p>
            <div className="stack">
              <button type="button" className="btn btn-main" onClick={signOutClean}>
                হ্যাঁ, লগ আউট
              </button>
              <button type="button" className="btn" onClick={() => setShowLogout(false)}>
                বাতিল
              </button>
            </div>
          </div>
        </div>
      )}

      {showGuide && (
        <div className="scrim" onClick={() => setShowGuide(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h2>কীভাবে ব্যবহার করবেন</h2>
            <ul className="steps">
              <li>💬 মেসেজ পাঠাতে Messages চাপুন, লিখে তীর বোতামে চাপ দিন।</li>
              <li>🎤 ভয়েস পাঠাতে চ্যাটের মাইক বোতামে চাপ দিন।</li>
              <li>↩️ কোনো মেসেজের উত্তর দিতে সেই মেসেজে চাপ দিন।</li>
              <li>🔔 উত্তর এলে জানতে Alerts চালু করুন।</li>
            </ul>
            <div className="stack">
              <button type="button" className="btn btn-main" onClick={() => setShowGuide(false)}>
                বুঝেছি
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default function Home({ session }) {
  const [page, setPage] = useState(() => (window.history.state?.chat ? 'chat' : 'home'))

  // the phone's back button returns from the chat to the home page
  useEffect(() => {
    const onPop = () => setPage(window.history.state?.chat ? 'chat' : 'home')
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  function openChat() {
    if (!window.history.state?.chat) window.history.pushState({ chat: true }, '')
    setPage('chat')
  }

  if (page === 'chat') {
    return (
      <Chat
        session={session}
        conversationId={session.user.id}
        isAdmin={false}
        title="Chat with Sharif"
        onBack={() => window.history.back()}
      />
    )
  }

  return <Dashboard session={session} onOpenChat={openChat} />
}