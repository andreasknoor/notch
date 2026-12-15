import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
import { accountId, connectLink, parseKey } from '../domain/syncKey'
import { useI18n } from '../i18n'
import { disconnect, enableSync, renewKey } from '../sync/account'
import { SyncFailure } from '../sync/api'
import { patchSyncState, runSync, type SyncState } from '../sync/engine'
import { Sheet } from './components'
import { ConnectSheet } from './ConnectSheet'
import { navigate } from './hooks'
import { SyncLog } from './SyncLog'
import type { SyncLogEntry } from '../domain/syncLog'
import type { Counter } from '../domain/types'

const QrCode = lazy(() => import('./QrCode'))
const Scanner = lazy(() => import('./Scanner'))

type Props = { sync?: SyncState; pending: number; log: SyncLogEntry[]; counters: Counter[] }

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
  const [connecting, setConnecting] = useState(false)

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

      <button type="button" className="button" aria-expanded={connecting} onClick={() => setConnecting(!connecting)}>
        {t('sync.connectTitle')}
      </button>
      {connecting && (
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
      )}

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

function Connected({ sync, pending, log, counters }: Props & { sync: SyncState }) {
  const { t, instant } = useI18n()
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState<'key' | 'link'>()
  const [message, setMessage] = useState('')
  const [sheet, setSheet] = useState<'renew' | 'end'>()
  const [deleteData, setDeleteData] = useState(false)
  const [failed, setFailed] = useState('')
  const [announced, setAnnounced] = useState(0)
  const gone = sync.error === 'gone'
  const link = connectLink(location.origin, sync.key)
  const heading = useRef<HTMLHeadingElement>(null)
  const [account, setAccount] = useState('')

  useEffect(() => {
    // not available on plain http over the network; then there is just no ID
    void accountId(sync.key).then(setAccount, () => setAccount(''))
  }, [sync.key])

  // once the sheet is gone: it keeps the rest of the page from taking the focus
  useEffect(() => {
    if (announced) heading.current?.focus()
  }, [announced])

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(undefined), 2000)
    return () => clearTimeout(timer)
  }, [copied])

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
      // the outcome is at the top of the card, the button that asked for it further down
      if (success) setAnnounced((n) => n + 1)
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

  // if the clipboard is refused, the key on screen can still be selected
  const copy = (what: 'key' | 'link') =>
    void navigator.clipboard.writeText(what === 'key' ? sync.key : link).then(
      () => setCopied(what),
      () => undefined,
    )
  const copyLabel = (what: 'key' | 'link', label: 'sync.copy' | 'sync.copyLink') => (
    <button type="button" className="button" onClick={() => copy(what)}>
      {copied === what ? `✓ ${t('sync.copied')}` : t(label)}
    </button>
  )

  const management = (
    <details className="more">
      <summary>{t('sync.details')}</summary>
      <div>
        {!gone && <p className="muted">{t('sync.rhythm')}</p>}
        {account && (
          <div>
            <p className="muted">{t('sync.accountId', { id: account })}</p>
            <p className="muted">{t('sync.accountHint')}</p>
          </div>
        )}
        <SyncLog log={log} counters={counters} />
        {!gone && (
          <div className="button-row">
            <button type="button" className="button" disabled={busy} onClick={() => setSheet('renew')}>
              {t('sync.renew')}
            </button>
            <button type="button" className="button danger" disabled={busy} onClick={() => setSheet('end')}>
              {t('sync.end')}
            </button>
          </div>
        )}
      </div>
    </details>
  )

  return (
    <>
      <h2 id="sync-title" ref={heading} tabIndex={-1}>
        {t('sync.on')}
      </h2>
      <div className="sync-line">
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
        {!gone && (
          <button type="button" className="button" disabled={busy} onClick={() => void perform(() => runSync('push'))}>
            {busy ? t('sync.busy') : t('sync.now')}
          </button>
        )}
      </div>

      {gone ? (
        <button type="button" className="button primary" onClick={() => void perform(() => disconnect(false))}>
          {t('sync.reconnect')}
        </button>
      ) : (
        <>
          {/* once, after turning sync on or renewing the key */}
          {sync.keySaved === false && sync.lastSyncAt && (
            <div className="notice">
              <p>{t('reminder.text')}</p>
              <button type="button" className="button" onClick={() => void patchSyncState({ keySaved: true })}>
                {t('reminder.done')}
              </button>
            </div>
          )}
          <button type="button" className="button primary" aria-expanded={show} onClick={() => setShow(!show)}>
            {show ? t('sync.hideKey') : t('sync.connectDevice')}
          </button>
          {show && (
            <div className="key-box">
              <p className="muted">{t('sync.keyText')}</p>
              <p className="key">{sync.key}</p>
              <Suspense>
                <QrCode text={link} label={t('sync.qr')} />
              </Suspense>
              <div className="button-row">
                {copyLabel('key', 'sync.copy')}
                {'share' in navigator ? (
                  <button type="button" className="button" onClick={() => void navigator.share({ url: link }).catch(() => undefined)}>
                    {t('sync.shareLink')}
                  </button>
                ) : (
                  copyLabel('link', 'sync.copyLink')
                )}
              </div>
              <p className="sr-only" role="status">
                {copied ? t('sync.copied') : ''}
              </p>
            </div>
          )}
        </>
      )}
      {management}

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
