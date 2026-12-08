/** Legal notice and privacy policy. */
import { useI18n } from '../i18n'
import { OPERATOR, SOURCE_URL } from '../operator'
import { Icon } from './components'
import { goBack } from './hooks'

const PRIVACY = ['controller', 'local', 'hosting', 'sync', 'abuse', 'camera', 'recipients', 'retention', 'rights'] as const

function Operator() {
  const { t } = useI18n()
  const { name, address, email } = OPERATOR
  if (!name || !address.length || !email) return <p className="error">{t('legal.missing')}</p>
  return (
    <address>
      {[name, ...address].map((line) => (
        <span key={line}>{line}</span>
      ))}
      <a href={`mailto:${email}`}>{email}</a>
    </address>
  )
}

export function LegalScreen({ page }: { page: 'imprint' | 'privacy' }) {
  const { t } = useI18n()
  return (
    <main className="screen legal">
      <header className="screen-head">
        <button type="button" className="round" aria-label={t('common.back')} onClick={() => goBack('settings')}>
          <Icon name="left" size={18} />
        </button>
        <h1>{t(`legal.${page}`)}</h1>
      </header>

      {page === 'imprint' ? (
        <>
          <section className="card">
            <h2>{t('imprint.heading')}</h2>
            <Operator />
          </section>
          <section className="card">
            <h2>{t('imprint.aboutTitle')}</h2>
            <p>{t('imprint.about')}</p>
            <a href={SOURCE_URL} target="_blank" rel="noreferrer">
              {t('imprint.source')}
            </a>
            <a href="/third-party-licenses.txt" target="_blank" rel="noreferrer">
              {t('imprint.licenses')}
            </a>
          </section>
        </>
      ) : (
        <>
          {PRIVACY.map((section) => (
            <section key={section} className="card">
              <h2>{t(`privacy.${section}.title`)}</h2>
              {section === 'controller' && <Operator />}
              <p>{t(`privacy.${section}.text`)}</p>
            </section>
          ))}
          <p className="hint">{t('privacy.date')}</p>
        </>
      )}
    </main>
  )
}
