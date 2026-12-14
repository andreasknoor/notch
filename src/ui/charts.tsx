import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { useI18n } from '../i18n'

/** Horizontal scroll box that starts at the newest end and is reachable by keyboard. */
export function ScrollEnd({ label, signature, children }: { label: string; signature: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = ref.current
    if (!box) return
    const toEnd = () => (box.scrollLeft = box.scrollWidth)
    toEnd()
    // the content can grow afterwards without new periods: a late font, another filter
    const observer = new ResizeObserver(toEnd)
    observer.observe(box)
    if (box.firstElementChild) observer.observe(box.firstElementChild)
    return () => observer.disconnect()
  }, [signature])
  return (
    <div ref={ref} className="scroll" tabIndex={0} role="group" aria-label={label}>
      {children}
    </div>
  )
}

type Series = { id: string; name: string; color: string; values: number[] }

/** The bar of the running period is hatched: it is not comparable with finished ones yet. */
const bar = (color: string, running: boolean) =>
  ({ '--c': color, ...(running ? {} : { background: color }) }) as CSSProperties

/** The course of one counter in a row; the numbers are in the table. */
export function Spark({ values, color, running }: { values: number[]; color: string; running: number }) {
  const max = Math.max(1, ...values)
  return (
    <div className={values.length > 20 ? 'spark dense' : 'spark'} aria-hidden="true">
      {values.map((v, i) => (
        <i key={i} className={i === running ? 'mark partial' : 'mark'} style={{ ...bar(color, i === running), height: `${(v / max) * 100}%` }} />
      ))}
    </div>
  )
}

type BarProps = { labels: string[]; series: Series[]; totals: number[]; running: number }

export function BarChart({ labels, series, totals, running }: BarProps) {
  const { t, num } = useI18n()
  const max = Math.max(1, ...totals)
  return (
    <ScrollEnd label={t('insights.trend')} signature={labels.join()}>
      <div className="chart" role="img" aria-label={t('insights.trendLabel', { sum: totals.reduce((a, b) => a + b, 0) })}>
        {labels.map((label, i) => (
          <div key={label} className="chart-col">
            <span className="chart-value">{totals[i] ? num(totals[i]) : ''}</span>
            <div className="chart-bar" style={{ height: `${(totals[i]! / max) * 180}px` }}>
              {series.map((s) =>
                s.values[i] ? (
                  <span
                    key={s.id}
                    className={i === running ? 'mark partial' : 'mark'}
                    title={`${s.name}: ${num(s.values[i])}`}
                    style={{ ...bar(s.color, i === running), flexGrow: s.values[i] }}
                  />
                ) : null,
              )}
            </div>
            <span className="chart-label">{label}</span>
          </div>
        ))}
      </div>
    </ScrollEnd>
  )
}

type Cell = { day: string; value: number | null; level: number }

const STRENGTH = [0, 40, 70, 100]

export function Heatmap({ cells, color }: { cells: Cell[]; color: string }) {
  const { t, day } = useI18n()
  const sum = cells.reduce((a, c) => a + (c.value ?? 0), 0)
  const days = cells.filter((c) => c.value).length
  return (
    <ScrollEnd label={t('insights.calendarHint')} signature={cells.at(-1)?.day ?? ''}>
      <div className="heatmap" role="img" aria-label={t('insights.calendarLabel', { sum, days })}>
        {cells.map((cell) =>
          cell.value === null ? (
            <span key={cell.day} />
          ) : (
            <span
              key={cell.day}
              className={cell.level ? 'mark' : 'none'}
              title={t('insights.cell', { date: day(cell.day), value: cell.value })}
              style={cell.level ? { background: `color-mix(in srgb, ${color} ${STRENGTH[cell.level]}%, transparent)` } : undefined}
            />
          ),
        )}
      </div>
    </ScrollEnd>
  )
}
