import { useEffect } from 'react'

// short beep, no sound file needed
export function playBeep() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext
    const ctx = new Ctx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.type = 'sine'
    osc.frequency.value = 880
    gain.gain.setValueAtTime(0.001, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25)
    osc.start()
    osc.stop(ctx.currentTime + 0.25)
    osc.onended = () => ctx.close()
  } catch {
    // ignore: browser may block sound until the page is clicked
  }
}

// shows "(2) Title" in the browser tab; pass null to leave the title alone
export function useTabTitle(count, base) {
  useEffect(() => {
    if (count === null) return
    document.title = count > 0 ? `(${count}) ${base}` : base
  }, [count, base])
}