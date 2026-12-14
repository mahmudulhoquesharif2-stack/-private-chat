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
      setError('Could not turn on notifications')
    }
    setBusy(false)
  }

  if (!state || state === 'on' || state === 'unsupported' || hidden) return null

  return (
    <div className="flex items-center justify-between gap-3 border-b border-slate-700 bg-slate-800/70 px-3 py-2 text-sm">
      <div className="min-w-0 text-slate-200">
        {state === 'off' && 'Get notified when a new message arrives.'}
        {state === 'denied' &&
          'Notifications are blocked. Allow them in your browser or phone settings.'}
        {state === 'ios-install' &&
          'For notifications on iPhone: tap Share, then Add to Home Screen, and open the app from there.'}
        {error && <span className="block text-red-400">{error}</span>}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {state === 'off' && (
          <button
            onClick={turnOn}
            disabled={busy}
            className="rounded-lg bg-blue-600 px-3 py-1 font-semibold disabled:opacity-60"
          >
            Turn on
          </button>
        )}
        <button onClick={() => setHidden(true)} className="px-2 text-slate-400" aria-label="Close">
          ✕
        </button>
      </div>
    </div>
  )
}