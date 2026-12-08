import { useRef, useState } from 'react'
import * as repo from '../db/repo'
import { parseBackup, type Backup } from '../domain/backup'
import { useI18n } from '../i18n'
import { Sheet } from './components'

/** Button for choosing a backup file, a preview, and the result. */
export function ImportBackup({ onMessage }: { onMessage: (message: string) => void }) {
  const { t, instant } = useI18n()
  const input = useRef<HTMLInputElement>(null)
  const [backup, setBackup] = useState<Backup>()

  async function read(file: File | undefined) {
    if (!file) return
    const parsed = parseBackup(await file.text())
    setBackup(parsed ?? undefined)
    onMessage(parsed ? '' : t('import.invalid'))
  }

  async function run(chosen: Backup) {
    setBackup(undefined)
    const count = await repo.importBackup(chosen)
    onMessage(count ? t('import.done', { count }) : t('import.nothing'))
  }

  return (
    <>
      <button type="button" className="button" onClick={() => input.current?.click()}>
        {t('settings.importJson')}
      </button>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          void read(e.target.files?.[0])
          // so that choosing the same file again fires once more
          e.target.value = ''
        }}
      />
      {backup && (
        <Sheet title={t('import.title')} onClose={() => setBackup(undefined)}>
          <p>
            {t('import.summary', {
              date: instant(Date.parse(backup.exportedAt) || 0),
              counters: backup.counters.filter((c) => !c.deleted).length,
              events: backup.events.filter((e) => !e.deleted).length,
            })}
          </p>
          <p className="muted">{t('import.rule')}</p>
          <button type="button" className="button primary" onClick={() => void run(backup)}>
            {t('import.confirm')}
          </button>
        </Sheet>
      )}
    </>
  )
}
