import { useEffect, useState } from 'react'
import { enablePush, getPushState } from './push'

// remembered until the page is reloaded, so the popup does not return on every screen
let dismissed = false

export default function NotifyBanner({ session, onState }) {
  const [state, setState] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [hidden, setHidden] = useState(dismissed)
  const userId = session.user.id

  useEffect(() => {
    let active = true
    getPushState().then(async (s) => {
      if (!active) return
      // permission already given earlier: reconnect this device quietly
      if (s === 'off' && Notification.permission === 'granted') {
        try {
          setState(await enablePush())
          return
        } catch (e) {
          console.error(e)
        }
      }
      setState(s)
    })
    return () => {
      active = false
    }
  }, [userId])

  // lets the home page show the current notification status
  useEffect(() => {
    if (state) onState?.(state)
  }, [state, onState])

  function dismiss() {
    dismissed = true
    setHidden(true)
  }

  async function turnOn() {
    setBusy(true)
    setError('')
    try {
      setState(await enablePush())
    } catch (e) {
      console.error(e)
      setError('চালু করা যায়নি, আবার চেষ্টা করুন')
    }
    setBusy(false)
  }

  if (!state || state === 'on' || state === 'unsupported' || hidden) return null

  // blocked in the browser: nothing a popup can do, show a small hint only
  if (state === 'denied') {
    return (
      <div className="notice">
        <span>Notifications are blocked. Allow them in your browser or phone settings.</span>
        <button onClick={dismiss} aria-label="Close">
          ✕
        </button>
      </div>
    )
  }

  return (
    <div className="scrim">
      <div className="sheet" style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 40 }} aria-hidden="true">🔔</div>
        <h2>নতুন মেসেজ মিস করবেন না</h2>

        {state === 'ios-install' ? (
          <p className="hint" style={{ marginTop: 12, fontSize: 16 }}>
            আইফোনে নোটিফিকেশন পেতে: Safari-র <b>Share</b> বোতামে চাপ দিয়ে{' '}
            <b>Add to Home Screen</b> করুন, তারপর হোম স্ক্রিনের আইকন থেকে অ্যাপটি খুলুন।
          </p>
        ) : (
          <p className="hint" style={{ marginTop: 12, fontSize: 16 }}>
            উত্তর এলেই ফোনে বা কম্পিউটারে জানিয়ে দেব, সাইট খোলা না থাকলেও। পরের প্রশ্নে
            শুধু <b>Allow</b> চাপুন।
          </p>
        )}

        <div className="stack">
          {error && <p className="error">{error}</p>}
          {state !== 'ios-install' && (
            <button onClick={turnOn} disabled={busy} className="btn btn-main">
              {busy ? 'চালু হচ্ছে...' : 'নোটিফিকেশন চালু করুন'}
            </button>
          )}
          <button onClick={dismiss} className="btn btn-quiet">
            
          </button>
        </div>
      </div>
    </div>
  )
}