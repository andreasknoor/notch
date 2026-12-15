import { useI18n } from '../i18n'
import { navigate } from './hooks'

/** The legal notice and the privacy policy have to be reachable from every page. */
export function LegalFooter() {
  const { t } = useI18n()
  return (
    <footer className="legal-footer">
      <nav className="legal-links" aria-label={t('legal.links')}>
        {(['imprint', 'privacy'] as const).map((page) => (
          <button key={page} type="button" className="text-button" onClick={() => navigate(page)}>
            {t(`legal.${page}`)}
          </button>
        ))}
      </nav>
    </footer>
  )
}
