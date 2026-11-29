const queue = []
let speaking = false
let active = false
let watchdog = null
let unlocked = false
const listeners = new Set()
const activeListeners = new Set()

function setSpeaking(next) {
  if (speaking === next) return
  speaking = next
  for (const cb of listeners) cb(speaking)
}

function setActive() {
  if (active) return
  active = true
  for (const cb of activeListeners) cb(true)
}

function clearWatchdog() {
  if (watchdog) {
    clearTimeout(watchdog)
    watchdog = null
  }
}

async function speakNext() {
  clearWatchdog()
  if (queue.length === 0) {
    setSpeaking(false)
    return
  }
  setSpeaking(true)
  const text = queue.shift()
  const synth = window.speechSynthesis
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.rate = 1
  utterance.pitch = 1
  utterance.volume = 1

  let finished = false
  const done = () => {
    if (finished) return
    finished = true
    clearWatchdog()
    setSpeaking(false)
    speakNext()
  }

  utterance.onend = done
  utterance.onerror = done

  // Mobile browsers can silently drop an utterance (e.g. no user gesture) or
  // get stuck without firing onend/onerror. Force the queue to advance so a
  // single blocked utterance can't wedge every future announcement.
  const words = text.trim().split(/\s+/).length
  const estimatedMs = Math.max(5000, (words / 2.5) * 1000 + 4000)
  watchdog = setTimeout(done, estimatedMs)

  try {
    // resume() returns a Promise on modern browsers; await it so speak()
    // runs only after the synth is fully unblocked by the user gesture.
    await synth.resume()
    synth.speak(utterance)
  } catch {
    done()
  }
}

function unlock() {
  if (unlocked) return
  const synth = window.speechSynthesis
  try {
    synth.resume()
  } catch {}
  unlocked = true
  setActive()
}

export function speakText(text) {
  if (!text || !('speechSynthesis' in window)) return
  if (!unlocked) unlock()
  setActive()
  queue.push(text)
  if (!speaking) speakNext()
}

export function subscribeSpeaking(cb) {
  listeners.add(cb)
  cb(speaking)
  return () => listeners.delete(cb)
}

export function subscribeActive(cb) {
  activeListeners.add(cb)
  cb(active)
  return () => activeListeners.delete(cb)
}

let audioCtx = null
function getAudioCtx() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)()
  }
  return audioCtx
}

export function ringBell() {
  try {
    const ctx = getAudioCtx()
    if (ctx.state === 'suspended') ctx.resume()
    const now = ctx.currentTime

    // Doorbell "ding-dong": two decaying notes, first higher then lower
    const play = (freq, delay, gainVol) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, now + delay)
      osc.connect(gain)
      gain.connect(ctx.destination)
      gain.gain.setValueAtTime(0, now + delay)
      gain.gain.linearRampToValueAtTime(gainVol, now + delay + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.7)
      osc.start(now + delay)
      osc.stop(now + delay + 0.8)
    }

    play(784, 0, 0.18)   // G5 "ding"
    play(659, 0.18, 0.18) // E5 "dong"

    // Soft echo of the dong
    play(659, 0.45, 0.09)
  } catch {}
}

if (typeof window !== 'undefined') {
  // Browsers block speech synthesis until a user gesture. The first interaction
  // resumes the synth and flushes queued announcements so they aren't lost.
  for (const event of ['pointerdown', 'keydown', 'click']) {
    window.addEventListener(event, unlock, { once: true, passive: true })
  }
}
