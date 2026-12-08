import { TAGLINE, VERSION } from '../brand'
import * as repo from '../db/repo'
import { useI18n } from '../i18n'
import { Icon } from './components'
import { navigate } from './hooks'

const ITEMS = [
  ['', 'nav.counters', 'tally'],
  ['stats', 'nav.insights', 'chart'],
  ['settings', 'nav.settings', 'sliders'],
] as const

/**
 * Header with logo and language switch on every screen. The navigation is a bottom
 * tab bar on phones and part of the header on wider screens.
 */
export function AppBar({ current, hideTabsOnPhone }: { current: '' | 'stats' | 'settings'; hideTabsOnPhone: boolean }) {
  const { t, lang } = useI18n()
  return (
    <header className="appbar">
      <button type="button" className="brand" aria-label={t('nav.home')} onClick={() => navigate('', true)}>
        <img src="/icon.svg" alt="" width="32" height="32" />
        <span className="brand-text">
          <span className="wordmark">
            Notch <span className="version">v{VERSION}</span>
          </span>
          <span className="tagline" lang="en">
            {TAGLINE}
          </span>
        </span>
      </button>
      <nav className={hideTabsOnPhone ? 'nav hide-on-phone' : 'nav'}>
        {ITEMS.map(([path, label, icon]) => (
          <button key={path} type="button" aria-current={current === path ? 'page' : undefined} onClick={() => navigate(path, true)}>
            <Icon name={icon} size={18} />
            {t(label)}
          </button>
        ))}
      </nav>
      <button
        type="button"
        className="round lang"
        aria-label={t('list.switchLang')}
        onClick={() => void repo.saveSettings({ lang: lang === 'de' ? 'en' : 'de' })}
      >
        {t('list.langShort')}
      </button>
      <button type="button" className="button primary nav-new" onClick={() => navigate('new')}>
        <Icon name="plus" /> {t('list.new')}
      </button>
    </header>
  )
}
