/** The two small rewards: notches that count along, and a reached goal. */
import { useState } from 'react'
import { useI18n } from '../i18n'

/** after this many notches the row starts over, so it never outgrows the card */
const MOST = 15

/** Tally marks for the running series of taps: four strokes, the fifth crosses them. */
export function Tally({ taps }: { taps: number }) {
  if (taps < 1) return null
  const shown = ((taps - 1) % MOST) + 1
  return (
    <span className="tally" aria-hidden="true">
      {Array.from({ length: Math.ceil(shown / 5) }, (_, group) => {
        const strokes = Math.min(5, shown - group * 5)
        return (
          <svg key={group} viewBox="0 0 26 30">
            {Array.from({ length: Math.min(4, strokes) }, (_, i) => (
              <path key={i} d={`M${3 + i * 7} ${3 + (i % 2)} L${2 + i * 7} 27`} />
            ))}
            {strokes === 5 && <path d="M-3 22 L29 7" />}
          </svg>
        )
      })}
    </span>
  )
}

/** A sweep of light across the surrounding box, played once per `run()`. */
export function useSweep() {
  const [runs, setRuns] = useState(0)
  return {
    run: () => setRuns((n) => n + 1),
    light: runs > 0 && <span key={runs} className="sweep" aria-hidden="true" onAnimationEnd={() => setRuns(0)} />,
  }
}

/** The mark that replaces the progress bar once the goal is reached. */
export function Reached({ text }: { text: string }) {
  const { t } = useI18n()
  return (
    <span className="reached">
      <span aria-hidden="true">✓ </span>
      <span className="visually-hidden">{t('goal.reached')}: </span>
      {text}
    </span>
  )
}
