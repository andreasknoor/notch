import { useState } from 'react'
import { loadDemo, removeDemo } from '../dev/demo'
import { useI18n } from '../i18n'

/** Development only: load and remove sample data. */
export function DemoCard({ loaded }: { loaded: boolean }) {
  const { t, lang } = useI18n()
  const [busy, setBusy] = useState(false)
  const run = (task: () => Promise<void>) => {
    setBusy(true)
    void task().finally(() => setBusy(false))
  }
  return (
    <section className="card">
      <h2>{t('demo.title')}</h2>
      <p className="muted">{t('demo.text')}</p>
      <div className="button-row">
        <button type="button" className="button primary" disabled={busy} onClick={() => run(() => loadDemo(lang))}>
          {t('demo.load')}
        </button>
        <button type="button" className="button danger" disabled={busy || !loaded} onClick={() => run(removeDemo)}>
          {t('demo.remove')}
        </button>
      </div>
    </section>
  )
}
