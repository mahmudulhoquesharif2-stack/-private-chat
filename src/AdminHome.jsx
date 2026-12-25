import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import { getPushState, enablePush, signOutClean } from './push'
import NotifyBanner from './NotifyBanner'
import Inbox from './Inbox'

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

function AdminDashboard({ session, onOpenInbox }) {
  const [total, setTotal] = useState(0)
  const [waiting, setWaiting] = useState(0)
  const [error, setError] = useState('')
  const [push, setPush] = useState(null)
  const [note, setNote] = useState('')
  const [showInstall, setShowInstall] = useState(false)
  const [showLogout, setShowLogout] = useState(false)
  const installed =
    window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true
  const myId = session.user.id

  const load = useCallback(async () => {
    const [p, m] = await Promise.all([
      supabase.from('profiles').select('id').neq('id', myId),
      supabase
        .from('messages')
        .select('user_id, sender_id, created_at')
        .order('created_at', { ascending: false })
        .limit(1000),
    ])
    if (p.error || m.error) {
      setError('Could not load data')
      return
    }
    const last = {}
    for (const msg of m.data) {
      if (!last[msg.user_id]) last[msg.user_id] = msg
    }
    setError('')
    setTotal(p.data.length)
    setWaiting(p.data.filter((u) => last[u.id] && last[u.id].sender_id !== myId).length)
  }, [myId])

  useEffect(() => {
    load()
    const channel = supabase
      .channel('admin-home')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => load())
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [load])

  useEffect(() => {
    getPushState().then(setPush).catch(console.error)
  }, [])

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
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        <div className="hero wave">
          <div className="hero-top">
            <span className="avatar" aria-hidden="true">S</span>
            <div className="grow">
              <p className="hero-small">Welcome, Admin</p>
              <h1>Sharif</h1>
            </div>
            <button type="button" onClick={() => setShowLogout(true)} aria-label="Log out"
              style={{ flexShrink: 0, width: 44, height: 44, borderRadius: 14, display: 'grid', placeItems: 'center',
                color: '#fff', background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.25)' }}>
              <Icon name="out" />
            </button>
          </div>
          <button type="button" onClick={() => onOpenInbox(false)} className="glow-card">
            <span className="glow-title">Inbox</span>
            <span className="glow-sub">মোট {total} জন ব্যবহারকারী</span>
            <span className={waiting ? 'pill new' : 'pill'}>
              {waiting ? `${waiting} জন উত্তরের অপেক্ষায়` : 'কারও উত্তর বাকি নেই'}
            </span>
          </button>
        </div>

        <main className="home-body" style={{ overflow: 'visible' }}>
          <NotifyBanner session={session} onState={setPush} />
          {error && <p className="error">{error}</p>}

          <div className="tiles">
            <button type="button" className="tile" onClick={() => onOpenInbox(false)}>
              <span className="tile-icon violet"><Icon name="chat" /></span>
              <b>Messages</b>
              <small>সব chat</small>
            </button>
            <button type="button" className="tile" onClick={() => onOpenInbox(true)}>
              <span className="tile-icon pink"><Icon name="help" /></span>
              <b>উত্তর বাকি</b>
              <small>{waiting} জন</small>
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
          </div>
          {note && <p className="note" role="status">{note}</p>}
        </main>
      </div>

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

    </div>
  )
}

export default function AdminHome({ session }) {
  const [view, setView] = useState(() => window.history.state || {})

  // the phone's back button: chat -> inbox -> home
  useEffect(() => {
    const onPop = () => setView(window.history.state || {})
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  function openInbox(waitingOnly) {
    const next = { inbox: true, waitingOnly }
    window.history.pushState(next, '')
    setView(next)
  }

  if (view.inbox) {
    return <Inbox session={session} waitingOnly={view.waitingOnly} onBack={() => window.history.back()} />
  }

  return <AdminDashboard session={session} onOpenInbox={openInbox} />
}