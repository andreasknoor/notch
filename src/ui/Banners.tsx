import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { useI18n } from '../i18n'
import { patchSyncState, type SyncState } from '../sync/engine'
import { navigate } from './hooks'

export function Banners({ sync }: { sync?: SyncState }) {
  const { t } = useI18n()
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    // A failed write must never pass silently: the count would be lost.
    const onRejection = (e: PromiseRejectionEvent) => {
      if (/Dexie|Database|Quota|Transaction|Abort|Constraint/i.test(String((e.reason as Error | undefined)?.name))) {
        setFailed(true)
      }
    }
    window.addEventListener('unhandledrejection', onRejection)
    return () => window.removeEventListener('unhandledrejection', onRejection)
  }, [])

  if (failed) {
    return (
      <div className="banner" role="alert">
        <span>{t('error.write')}</span>
        <button type="button" className="button" onClick={() => location.reload()}>
          {t('update.reload')}
        </button>
      </div>
    )
  }
  if (!needRefresh) {
    // once, after turning sync on or renewing the key
    if (!sync || sync.keySaved !== false || !sync.lastSyncAt) return null
    return (
      <div className="banner" role="status">
        <span>{t('reminder.text')}</span>
        <button type="button" className="button" onClick={() => navigate('settings/key')}>
          {t('reminder.show')}
        </button>
        <button type="button" className="button primary" onClick={() => void patchSyncState({ keySaved: true })}>
          {t('reminder.done')}
        </button>
      </div>
    )
  }
  return (
    <div className="banner" role="status">
      <span>{t('update.text')}</span>
      <button type="button" className="button primary" onClick={() => void updateServiceWorker(true)}>
        {t('update.reload')}
      </button>
      <button type="button" className="button" onClick={() => setNeedRefresh(false)}>
        {t('update.later')}
      </button>
    </div>
  )
}
