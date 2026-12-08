import { useEffect, useState } from 'react'
import { SyncFailure } from '../sync/api'
import { connect, hasLocalData } from '../sync/account'
import type { SyncState } from '../sync/engine'
import { useI18n } from '../i18n'
import { Sheet } from './components'

type Props = { syncKey: string; sync?: SyncState; fromLink?: boolean; onClose: () => void }

/** Asks what happens to local data, then connects. */
export function ConnectSheet({ syncKey, sync, fromLink, onClose }: Props) {
  const { t } = useI18n()
  const [local, setLocal] = useState<boolean>()
  const [mode, setMode] = useState<'merge' | 'discard'>('merge')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // decided once on opening: connecting itself changes the sync state
  const [before] = useState(sync?.key)

  useEffect(() => {
    void hasLocalData().then(setLocal)
  }, [])

  async function submit() {
    setBusy(true)
    setError('')
    try {
      await connect(syncKey, local ? mode : 'merge')
      onClose()
    } catch (e) {
      if (!(e instanceof SyncFailure)) throw e
      setError(e.code === 'gone' ? t('sync.unknownKey') : t(`sync.error.${e.code}`))
      setBusy(false)
    }
  }

  return (
    <Sheet title={t('sync.connectConfirm')} onClose={onClose}>
      <p className="key">{syncKey}</p>
      {before ? (
        <p>{before === syncKey ? t('sync.alreadySame') : t('sync.alreadyOn')}</p>
      ) : (
        <>
          {fromLink && <p className="muted">{t('sync.linkHint')}</p>}
          {local && (
            <fieldset className="choices">
              <legend>{t('sync.localData')}</legend>
              {(['merge', 'discard'] as const).map((value) => (
                <label key={value}>
                  <input type="radio" name="mode" checked={mode === value} onChange={() => setMode(value)} />
                  <span>
                    <strong>{t(`sync.${value}`)}</strong>
                    {t(`sync.${value}Text`)}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {error && <p role="alert" className="error">{error}</p>}
          <button type="button" className="button primary" disabled={busy || local === undefined} onClick={() => void submit()}>
            {busy ? t('sync.busy') : t('sync.connect')}
          </button>
        </>
      )}
    </Sheet>
  )
}
