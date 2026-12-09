import type { Entity } from '../domain/protocol'
import type { Kind, SyncLogEntry, Tally } from '../domain/syncLog'
import type { Counter } from '../domain/types'
import { useI18n } from '../i18n'

type Props = { log: SyncLogEntry[]; counters: Counter[] }

const ENTITIES: Entity[] = ['event', 'counter', 'category', 'settings']
const KINDS: Kind[] = ['added', 'changed', 'deleted']
/** counters named per direction before the rest is summed up */
const NAMED = 4

/** The overview of recent syncs: what went from this device to the server and back. */
export function SyncLog({ log, counters }: Props) {
  const { t } = useI18n()
  const [latest, ...older] = log
  return (
    <section className="sync-log" aria-labelledby="sync-log-title">
      <h3 id="sync-log-title">{t('synclog.title')}</h3>
      {latest ? <Entry entry={latest} counters={counters} /> : <p className="muted">{t('synclog.empty')}</p>}
      {older.length > 0 && (
        <details>
          <summary>{t('synclog.older', { count: older.length })}</summary>
          {older.map((entry) => (
            <Entry key={entry.at} entry={entry} counters={counters} />
          ))}
        </details>
      )}
    </section>
  )
}

function Entry({ entry, counters }: { entry: SyncLogEntry; counters: Counter[] }) {
  const { t, num, instant } = useI18n()
  const names = new Map(counters.map((c) => [c.id, c.deleted || !c.name ? t('synclog.deletedCounter') : c.name]))

  const describe = (tally: Tally) => {
    const parts = ENTITIES.flatMap((entity) => {
      const kinds = tally.counts[entity]
      if (!kinds) return []
      const amounts = KINDS.filter((k) => kinds[k]).map((k) => t(`synclog.${k}`, { count: kinds[k]! }))
      let text = `${t(`synclog.${entity}`)}: ${amounts.join(', ')}`
      if (entity === 'event') {
        const per = Object.entries(tally.byCounter).sort((a, b) => b[1] - a[1])
        const shown = per.slice(0, NAMED).map(([id, n]) => `${names.get(id) ?? t('synclog.unknownCounter')} ${num(n)}`)
        if (per.length > NAMED) shown.push(t('synclog.more', { count: per.length - NAMED }))
        text += ` (${shown.join(', ')})`
      }
      return [text]
    })
    return parts
  }

  const direction = (arrow: string, label: 'synclog.sent' | 'synclog.received', items: string[]) => (
    <div>
      <p>
        <span aria-hidden="true">{arrow} </span>
        {t(label)}
        {items.length === 0 && ` ${t('synclog.nothing')}`}
      </p>
      {items.length > 0 && (
        <ul>
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
    </div>
  )

  return (
    <div className="sync-log-entry">
      <p className="strong">
        {instant(entry.at)}
        {entry.kind === 'connect' && ` · ${t('synclog.connect')}`}
      </p>
      {direction('↑', 'synclog.sent', describe(entry.sent))}
      {direction('↓', 'synclog.received', describe(entry.received))}
      {entry.merged > 0 && <p className="muted">{t('synclog.merged', { count: entry.merged })}</p>}
      {entry.restored > 0 && <p className="muted">{t('synclog.restored', { count: entry.restored })}</p>}
      {entry.skipped > 0 && <p className="muted">{t('synclog.skipped', { count: entry.skipped })}</p>}
    </div>
  )
}
