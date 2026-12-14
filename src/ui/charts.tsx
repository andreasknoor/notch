import { useEffect, useRef, type ReactNode } from 'react'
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

export function BarChart({ labels, series, totals }: { labels: string[]; series: Series[]; totals: number[] }) {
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
                    className="mark"
                    title={`${s.name}: ${num(s.values[i])}`}
                    style={{ flexGrow: s.values[i], background: s.color }}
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
