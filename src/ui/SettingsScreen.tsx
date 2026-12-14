import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { VERSION } from '../brand'
import { isPersisted } from '../db/persist'
import * as repo from '../db/repo'
import { createBackup } from '../domain/backup'
import { eventsCsv } from '../domain/csv'
import { localDayKey } from '../domain/time'
import type { Category, Counter, CountEvent, Settings } from '../domain/types'
import { useI18n } from '../i18n'
import { ConfirmSheet, Icon, Segmented } from './components'
import type { ListView } from './CounterList'
import { DemoCard } from './devTools'
import { saveFile } from './download'
import { navigate, useStored } from './hooks'
import { ImportBackup } from './ImportBackup'
import { playClick } from './sound'
import { SortList } from './SortList'
import { SyncCard } from './SyncCard'
import type { SyncState } from '../sync/engine'
import type { SyncLogEntry } from '../domain/syncLog'

/** neutral, dark enough for white text in both themes */
const CATEGORY_ROW_COLOR = '#475569'

export type RawData = { categories: Category[]; counters: Counter[]; events: CountEvent[] }

type Props = { data: RawData; settings: Settings; sync?: SyncState; pending: number; log: SyncLogEntry[]; tab?: string }

const TABS = ['sync', 'counters', 'app'] as const
type Tab = (typeof TABS)[number]

export function SettingsScreen({ data, settings, sync, pending, log, tab: asked }: Props) {
  const { t, lang } = useI18n()
  const tab = TABS.find((name) => name === asked) ?? 'sync'
  // the reminder lives in the sync card, so the tab has to show that it is there
  const keyUnsaved = sync?.keySaved === false && !!sync.lastSyncAt && sync.error !== 'gone'
  const categories = data.categories.filter((c) => !c.deleted).sort((a, b) => a.order - b.order)
  const archived = data.counters.filter((c) => c.archived && !c.deleted)
  const [purge, setPurge] = useState<Counter>()
  const [remove, setRemove] = useState<Category>()
  const [sorting, setSorting] = useState(false)
  const [imported, setImported] = useState('')
  const [sound, setSound] = useStored('sound', false)
  const [view, setView] = useStored<ListView>('view', 'normal')
  const [persisted, setPersisted] = useState<boolean>()
  useEffect(() => void isPersisted().then(setPersisted), [data.counters.length])

  const fileName = (extension: string) => `notch-${localDayKey(new Date())}.${extension}`
  const exportCsv = () => {
    const headers = [t('csv.date'), t('csv.time'), t('csv.counter'), t('csv.category'), t('csv.delta'), t('csv.note')] as const
    // The BOM makes Excel read the file as UTF-8.
    saveFile(fileName('csv'), '﻿' + eventsCsv(data, [...headers], lang), 'text/csv')
  }
  const exportJson = () =>
    saveFile(fileName('json'), JSON.stringify(
        createBackup(
          {
            categories: data.categories,
            counters: data.counters,
            events: data.events,
            settings: { lang: settings.lang, theme: settings.theme, weekStart: 1 },
          },
          new Date(),
        ),
        null,
        2,
      ), 'application/json')

  return (
    <main className="screen settings">
      <header className="screen-head">
        <h1>{t('settings.title')}</h1>
      </header>

      <Tabs value={tab} flagged={keyUnsaved ? 'sync' : undefined} />

      <div className="panel" role="tabpanel" id="settings-panel" aria-labelledby={`tab-${tab}`}>
        {tab === 'sync' && (
          <>
            <SyncCard sync={sync} pending={pending} log={log} counters={data.counters} />
            <section className="card">
              <h2>{t('settings.data')}</h2>
              <p className="muted">{t('settings.dataText')}</p>
              {persisted !== undefined && (
                <p className="muted">{t(persisted ? 'storage.persistent' : 'storage.evictable')}</p>
              )}
              <div className="button-row">
                <button type="button" className="button" onClick={exportCsv}>
                  {t('settings.exportCsv')}
                </button>
                <button type="button" className="button" onClick={exportJson}>
                  {t('settings.exportJson')}
                </button>
                <ImportBackup onMessage={setImported} />
              </div>
              <p role="status">{imported}</p>
            </section>
          </>
        )}
        {tab === 'counters' && (
          <>
            <section className="card">
              <h2>{t('settings.categories')}</h2>
              {sorting && categories.length > 1 ? (
                <>
                  <p className="muted">{t('list.sortHint')}</p>
                  <SortList items={categories.map((c) => ({ id: c.id, name: c.name, color: CATEGORY_ROW_COLOR }))} onReorder={repo.reorderCategories} />
                  <button type="button" className="button" onClick={() => setSorting(false)}>
                    {t('list.sortDone')}
                  </button>
                </>
              ) : (
                <>
                  {categories.map((category) => (
                    <CategoryRow key={`${category.id}:${category.name}`} category={category} onDelete={() => setRemove(category)} />
                  ))}
                  <AddCategory />
                  {categories.length > 1 && (
                    <button type="button" className="button" onClick={() => setSorting(true)}>
                      {t('list.sort')}
                    </button>
                  )}
                </>
              )}
            </section>
            <section className="card">
              <h2>{t('settings.archive')}</h2>
              {archived.length === 0 && <p className="muted">{t('settings.archiveEmpty')}</p>}
              {archived.map((counter) => (
                <div key={counter.id} className="archived">
                  <p className="archived-name">
                    <span className="dot" style={{ background: counter.color }} />
                    {counter.name}
                  </p>
                  <div className="button-row">
                    <button
                      type="button"
                      className="button"
                      aria-label={t('settings.restoreNamed', { name: counter.name })}
                      onClick={() => void repo.updateCounter(counter.id, { archived: false })}
                    >
                      {t('settings.restore')}
                    </button>
                    <button
                      type="button"
                      className="button danger"
                      aria-label={t('settings.purgeNamed', { name: counter.name })}
                      onClick={() => setPurge(counter)}
                    >
                      {t('settings.purge')}
                    </button>
                  </div>
                </div>
              ))}
            </section>
          </>
        )}
        {tab === 'app' && (
          <>
            <section className="card">
              <h2>{t('settings.preferences')}</h2>
              <div className="pref">
                <h3>{t('settings.language')}</h3>
                <Segmented
                  label={t('settings.language')}
                  value={lang}
                  onChange={(value) => void repo.saveSettings({ lang: value })}
                  options={[
                    { value: 'de', label: 'Deutsch' },
                    { value: 'en', label: 'English' },
                  ]}
                />
              </div>
              <div className="pref">
                <h3>{t('settings.theme')}</h3>
                <Segmented
                  label={t('settings.theme')}
                  value={settings.theme}
                  onChange={(theme) => void repo.saveSettings({ theme })}
                  options={(['system', 'light', 'dark'] as const).map((v) => ({ value: v, label: t(`theme.${v}`) }))}
                />
              </div>
              <div className="pref">
                <h3>{t('settings.view')}</h3>
                <Segmented
                  label={t('settings.view')}
                  value={view}
                  onChange={setView}
                  options={(['normal', 'compact'] as const).map((v) => ({ value: v, label: t(`view.${v}`) }))}
                />
                <p className="muted">{t('view.hint')}</p>
              </div>
              <div className="pref">
                <h3>{t('settings.sound')}</h3>
                <Segmented
                  label={t('settings.sound')}
                  value={sound ? 'on' : 'off'}
                  onChange={(value) => {
                    setSound(value === 'on')
                    playClick()
                  }}
                  options={(['off', 'on'] as const).map((v) => ({ value: v, label: t(`sound.${v}`) }))}
                />
                <p className="muted">{t('sound.hint')}</p>
              </div>
            </section>
            {DemoCard && <DemoCard loaded={data.counters.some((c) => c.id.startsWith('demo-'))} />}
            <div className="legal">
              <nav className="legal-links" aria-label={t('legal.links')}>
                {(['imprint', 'privacy'] as const).map((page) => (
                  <button key={page} type="button" className="text-button" onClick={() => navigate(page)}>
                    {t(`legal.${page}`)}
                  </button>
                ))}
              </nav>
              <p className="hint">{t('settings.version', { version: VERSION })}</p>
            </div>
          </>
        )}
      </div>

      {purge && (
        <ConfirmSheet
          title={t('settings.purge')}
          text={t('settings.purgeConfirm', { name: purge.name })}
          confirm={t('settings.purge')}
          onConfirm={() => void repo.purgeCounter(purge.id)}
          onClose={() => setPurge(undefined)}
        />
      )}
      {remove && (
        <ConfirmSheet
          title={t('common.delete')}
          text={t('settings.categoryConfirm', { name: remove.name })}
          confirm={t('common.delete')}
          onConfirm={() => void repo.deleteCategory(remove)}
          onClose={() => setRemove(undefined)}
        />
      )}
    </main>
  )
}

function CategoryRow({ category, onDelete }: { category: Category; onDelete: () => void }) {
  const { t } = useI18n()
  const [name, setName] = useState(category.name)
  const save = () => {
    if (!name.trim()) setName(category.name)
    else if (name.trim() !== category.name) void repo.renameCategory(category.id, name)
  }
  return (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <input
        aria-label={t('settings.categoryName', { name: category.name })}
        maxLength={60}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={save}
      />
      <button
        type="button"
        className="icon-button"
        aria-label={t('settings.categoryDelete', { name: category.name })}
        onClick={onDelete}
      >
        <Icon name="close" />
      </button>
    </form>
  )
}

function AddCategory() {
  const { t } = useI18n()
  const [name, setName] = useState('')
  const add = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    void repo.createCategory(name)
    setName('')
  }
  return (
    <form className="inline-form" onSubmit={add}>
      <input
        aria-label={t('settings.categoryAdd')}
        placeholder={t('settings.categoryAdd')}
        maxLength={60}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <button type="submit" className="button" disabled={!name.trim()}>
        {t('common.add')}
      </button>
    </form>
  )
}

/** The three parts of the settings. The part is in the address, so going back returns to it. */
function Tabs({ value, flagged }: { value: Tab; flagged?: Tab }) {
  const { t } = useI18n()
  const list = useRef<HTMLDivElement>(null)
  const open = (tab: Tab) => navigate(`settings/${tab}`, true)

  const onKeyDown = (e: KeyboardEvent) => {
    const at = TABS.indexOf(value)
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: TABS.length - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    const next = TABS[(to + TABS.length) % TABS.length]!
    open(next)
    list.current?.querySelector<HTMLElement>(`#tab-${next}`)?.focus()
  }

  return (
    <div className="segmented tabs" role="tablist" aria-label={t('settings.title')} ref={list} onKeyDown={onKeyDown}>
      {TABS.map((tab) => (
        <button
          key={tab}
          id={`tab-${tab}`}
          type="button"
          role="tab"
          aria-selected={tab === value}
          aria-controls="settings-panel"
          tabIndex={tab === value ? 0 : -1}
          onClick={() => open(tab)}
        >
          {t(`settings.tab.${tab}`)}
          {tab === flagged && (
            <>
              <span className="flag" aria-hidden="true" />
              <span className="sr-only">, {t('settings.keyUnsaved')}</span>
            </>
          )}
        </button>
      ))}
    </div>
  )
}
