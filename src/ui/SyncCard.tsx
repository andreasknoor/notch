import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
import { accountId, connectLink, parseKey } from '../domain/syncKey'
import { useI18n } from '../i18n'
import { disconnect, enableSync, renewKey } from '../sync/account'
import { SyncFailure } from '../sync/api'
import { runSync, type SyncState } from '../sync/engine'
import { Sheet } from './components'
import { ConnectSheet } from './ConnectSheet'
import { navigate } from './hooks'
import { SyncLog } from './SyncLog'
import type { SyncLogEntry } from '../domain/syncLog'
import type { Counter } from '../domain/types'

const QrCode = lazy(() => import('./QrCode'))
const Scanner = lazy(() => import('./Scanner'))

type Props = { sync?: SyncState; pending: number; revealKey: boolean; log: SyncLogEntry[]; counters: Counter[] }

export function SyncCard({ sync, ...rest }: Props) {
  return (
    <section className="card" aria-labelledby="sync-title">
      {sync ? <Connected sync={sync} {...rest} /> : <Disconnected />}
    </section>
  )
}

function Disconnected() {
  const { t } = useI18n()
  const [input, setInput] = useState('')
  const [invalid, setInvalid] = useState(false)
  const [key, setKey] = useState<string>()
  const [scanning, setScanning] = useState(false)
  const [busy, setBusy] = useState(false)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const parsed = parseKey(input)
    setInvalid(!parsed)
    if (parsed) setKey(parsed)
  }

  return (
    <>
      <h2 id="sync-title">{t('sync.title')}</h2>
      <p className="muted">{t('sync.offText')}</p>
      <button
        type="button"
        className="button primary"
        disabled={busy}
        onClick={() => {
          setBusy(true)
          void enableSync()
        }}
      >
        {t('sync.enable')}
      </button>
      <button type="button" className="text-button" onClick={() => navigate('privacy')}>
        {t('legal.syncPrivacy')}
      </button>

      <h3>{t('sync.connectTitle')}</h3>
      <form className="form" onSubmit={submit}>
        <label>
          {t('sync.connectHint')}
          <input
            className="key-input"
            placeholder="N-XXXX-XXXX-XXXX-XXXX"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            value={input}
            onChange={(e) => {
              setInput(e.target.value)
              setInvalid(false)
            }}
          />
        </label>
        {invalid && <p role="alert" className="error">{t('sync.invalidKey')}</p>}
        <div className="button-row">
          <button type="submit" className="button" disabled={!input.trim()}>
            {t('sync.connect')}
          </button>
          <button type="button" className="button" onClick={() => setScanning(true)}>
            {t('sync.scan')}
          </button>
        </div>
      </form>

      {scanning && (
        <Sheet title={t('scan.title')} onClose={() => setScanning(false)}>
          <Suspense>
            <Scanner
              onKey={(found) => {
                setScanning(false)
                setKey(found)
              }}
            />
          </Suspense>
        </Sheet>
      )}
      {key && <ConnectSheet syncKey={key} onClose={() => setKey(undefined)} />}
    </>
  )
}

function Connected({ sync, pending, revealKey, log, counters }: Props & { sync: SyncState }) {
  const { t, instant } = useI18n()
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [sheet, setSheet] = useState<'renew' | 'end'>()
  const [deleteData, setDeleteData] = useState(false)
  const [failed, setFailed] = useState('')
  const gone = sync.error === 'gone'
  const link = connectLink(location.origin, sync.key)
  const keyBox = useRef<HTMLDivElement>(null)
  const [account, setAccount] = useState('')

  useEffect(() => {
    // not available on plain http over the network; then there is just no ID
    void accountId(sync.key).then(setAccount, () => setAccount(''))
  }, [sync.key])

  // asked for by the reminder, which may be clicked while this screen is already open
  useEffect(() => {
    if (!revealKey) return
    setShow(true)
    navigate('settings', true)
    requestAnimationFrame(() => keyBox.current?.scrollIntoView({ block: 'center' }))
  }, [revealKey])

  // every opening starts fresh: deleting the server data must be chosen each time
  const closeSheet = () => {
    setSheet(undefined)
    setDeleteData(false)
    setFailed('')
  }

  /** Runs an account action and shows what went wrong, if anything. */
  async function perform(action: () => Promise<void>, success = '') {
    setBusy(true)
    setMessage('')
    setFailed('')
    try {
      await action()
      setMessage(success)
      closeSheet()
    } catch (error) {
      if (!(error instanceof SyncFailure)) throw error
      // In a sheet the action did not happen: say so there, not that it will be caught up.
      if (sheet) {
        const cause =
          error.code === 'offline' ? t('sync.failed.offline') : error.code === 'server' ? t('sync.failed.server') : t(`sync.error.${error.code}`)
        setFailed(`${t(`sync.failed.${sheet}`)} ${cause}`)
      } else setMessage(t(`sync.error.${error.code}`))
    } finally {
      setBusy(false)
    }
  }

  const copy = (text: string) =>
    void navigator.clipboard.writeText(text).then(
      () => setMessage(t('sync.copied')),
      () => setShow(true),
    )

  return (
    <>
      <h2 id="sync-title">{t('sync.on')}</h2>
      <div role="status" className="sync-status">
        <p className="muted">{sync.lastSyncAt ? t('sync.last', { time: instant(sync.lastSyncAt) }) : t('sync.never')}</p>
        {pending > 0 && <p className="muted">{t('sync.pending', { count: pending })}</p>}
        {sync.error && (
          <p className="error">
            {sync.error === 'offline' && sync.lastAttemptAt
              ? t('sync.error.offlineAt', { time: instant(sync.lastAttemptAt) })
              : t(`sync.error.${sync.error}`)}
          </p>
        )}
        {message && <p>{message}</p>}
      </div>
      {account && <p className="muted">{t('sync.accountId', { id: account })}</p>}
      <SyncLog log={log} counters={counters} />

      {gone ? (
        <button type="button" className="button primary" onClick={() => void perform(() => disconnect(false))}>
          {t('sync.reconnect')}
        </button>
      ) : (
        <>
          <button type="button" className="button primary" disabled={busy} onClick={() => void perform(() => runSync('push'))}>
            {busy ? t('sync.busy') : t('sync.now')}
          </button>
          <p className="muted">{t('sync.rhythm')}</p>

          <button type="button" className="button" aria-expanded={show} onClick={() => setShow(!show)}>
            {show ? t('sync.hideKey') : t('sync.showKey')}
          </button>
          {show && (
            <div className="key-box" ref={keyBox}>
              <p className="muted">{t('sync.keyText')}</p>
              <p className="key">{sync.key}</p>
              <Suspense>
                <QrCode text={link} label={t('sync.qr')} />
              </Suspense>
              <div className="button-row">
                <button type="button" className="button" onClick={() => copy(sync.key)}>
                  {t('sync.copy')}
                </button>
                {'share' in navigator ? (
                  <button type="button" className="button" onClick={() => void navigator.share({ url: link }).catch(() => undefined)}>
                    {t('sync.shareLink')}
                  </button>
                ) : (
                  <button type="button" className="button" onClick={() => copy(link)}>
                    {t('sync.copyLink')}
                  </button>
                )}
              </div>
            </div>
          )}
          <div className="button-row">
            <button type="button" className="button" disabled={busy} onClick={() => setSheet('renew')}>
              {t('sync.renew')}
            </button>
            <button type="button" className="button danger" disabled={busy} onClick={() => setSheet('end')}>
              {t('sync.end')}
            </button>
          </div>
        </>
      )}

      {sheet === 'renew' && (
        <Sheet title={t('sync.renew')} onClose={closeSheet}>
          <p>{t('sync.renewText')}</p>
          {failed && (
            <p className="error" role="alert">
              {failed}
            </p>
          )}
          <button type="button" className="button primary" disabled={busy} onClick={() => void perform(renewKey, t('sync.renewed'))}>
            {busy ? t('sync.busy') : t('sync.renew')}
          </button>
        </Sheet>
      )}
      {sheet === 'end' && (
        <Sheet title={t('sync.end')} onClose={closeSheet}>
          <p>{t('sync.endText')}</p>
          <label className="check">
            <input type="checkbox" checked={deleteData} onChange={(e) => setDeleteData(e.target.checked)} />
            {t('sync.endDelete')}
          </label>
          {failed && (
            <p className="error" role="alert">
              {failed}
            </p>
          )}
          <button type="button" className="button danger" disabled={busy} onClick={() => void perform(() => disconnect(deleteData))}>
            {busy ? t('sync.busy') : t('sync.end')}
          </button>
        </Sheet>
      )}
    </>
  )
}
