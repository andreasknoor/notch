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
    // a soft, low "tock": the pitch falls a little and the onset is not abrupt. Not much
    // lower than this, or small phone speakers hardly play it.
    tone.type = 'triangle'
    tone.frequency.setValueAtTime(320, now)
    tone.frequency.exponentialRampToValueAtTime(200, now + 0.09)
    volume.gain.setValueAtTime(0.001, now)
    volume.gain.exponentialRampToValueAtTime(0.35, now + 0.008)
    volume.gain.exponentialRampToValueAtTime(0.001, now + 0.11)
    tone.connect(volume).connect(context.destination)
    tone.start(now)
    tone.stop(now + 0.12)
  } catch {
    // no audio available: counting works without it
  }
}
