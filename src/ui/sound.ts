/** Optional click on counting. A per-device preference, off by default. */
const KEY = 'notch.sound'

let context: AudioContext | undefined

export function playClick() {
  try {
    if (localStorage.getItem(KEY) !== 'true') return
    // must be created and resumed within the tap, or iOS stays silent
    context ??= new AudioContext()
    void context.resume()
    const now = context.currentTime
    const tone = context.createOscillator()
    const volume = context.createGain()
    tone.type = 'triangle'
    tone.frequency.value = 1100
    volume.gain.setValueAtTime(0.2, now)
    volume.gain.exponentialRampToValueAtTime(0.001, now + 0.06)
    tone.connect(volume).connect(context.destination)
    tone.start(now)
    tone.stop(now + 0.07)
  } catch {
    // no audio available: counting works without it
  }
}
