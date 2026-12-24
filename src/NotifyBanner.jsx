import { useEffect, useState } from 'react'
import { enablePush, getPushState } from './push'

export default function NotifyBanner({ session }) {
  const [state, setState] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [hidden, setHidden] = useState(false)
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
      <div className="flex items-center justify-between gap-3 border-b border-slate-700 bg-slate-800/70 px-3 py-2 text-sm">
        <span className="text-slate-200">
          Notifications are blocked. Allow them in your browser or phone settings.
        </span>
        <button onClick={() => setHidden(true)} className="px-2 text-slate-400" aria-label="Close">
          ✕
        </button>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div
        className="pop-in flex min-h-[34vh] w-full max-w-md flex-col justify-center rounded-3xl border border-white/10 bg-slate-800 p-7 text-center text-white shadow-2xl"
        style={{ fontFamily: "'Hind Siliguri', sans-serif" }}
      >
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-500/15 text-4xl">
          🔔
        </div>
        <h2
          className="text-3xl font-bold leading-tight"
          style={{ fontFamily: "'Baloo Da 2', sans-serif" }}
        >
          নতুন মেসেজ মিস করবেন না
        </h2>

        {state === 'ios-install' ? (
          <p className="mt-3 text-slate-300">
            আইফোনে নোটিফিকেশন পেতে: Safari-র <b>Share</b> বোতামে চাপ দিয়ে{' '}
            <b>Add to Home Screen</b> করুন, তারপর হোম স্ক্রিনের আইকন থেকে অ্যাপটি খুলুন।
          </p>
        ) : (
          <>
            <p className="mt-3 text-slate-300">
              উত্তর এলেই ফোনে বা কম্পিউটারে জানিয়ে দেব, সাইট খোলা না থাকলেও। পরের প্রশ্নে
              শুধু <b>Allow</b> চাপুন।
            </p>
            {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
            <button
              onClick={turnOn}
              disabled={busy}
              className="mt-6 w-full rounded-xl px-4 py-3 text-lg font-semibold text-white shadow-lg shadow-blue-900/40 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
              style={{ background: 'linear-gradient(100deg, #d42a1c, #f26411)' }}
            >
              {busy ? 'চালু হচ্ছে...' : 'নোটিফিকেশন চালু করুন'}
            </button>
          </>
        )}

        <button
          onClick={() => setHidden(true)}
          className="mt-3 text-sm text-slate-400 underline"
        >
          
        </button>
      </div>
    </div>
  )
}