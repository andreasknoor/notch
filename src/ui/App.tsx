import type { SyncLogEntry } from '../domain/syncLog'
import { useLiveQuery } from 'dexie-react-hooks'
import { Suspense, useEffect, useMemo, useState } from 'react'
import { db } from '../db/db'
import { isSample } from '../db/outbox'
import { requestPersistence } from '../db/persist'
import { dayTotals, type View } from '../domain/aggregate'
import type { Mode } from '../domain/insights'
import type { Settings } from '../domain/types'
import type { SyncState } from '../sync/engine'
import { startAutoSync } from '../sync/scheduler'
import { browserLang, I18nContext, translator } from '../i18n'
import { AppBar } from './AppBar'
import { Banners } from './Banners'
import { ConnectSheet } from './ConnectSheet'
import { CountContext, useCounting } from './counting'
import { CounterDetail } from './CounterDetail'
import { CounterForm } from './CounterForm'
import { CounterList } from './CounterList'
import { useMediaQuery, useRoute, useToday } from './hooks'
import { InsightsScreen } from './InsightsScreen'
import { LegalFooter } from './LegalFooter'
import { LegalScreen } from './LegalScreen'
import { ReportScreen } from './ReportScreen'
import { SettingsScreen } from './SettingsScreen'

// Two live queries: sync status and outbox change often, and must not make all counts load again.
const loadEvents = () => db.events.toArray()
const load = async () => ({
  categories: await db.categories.toArray(),
  counters: await db.counters.toArray(),
  settings: (await db.meta.get('settings'))?.value as Partial<Settings> | undefined,
  sync: (await db.meta.get('sync'))?.value as SyncState | undefined,
  pending: await db.outbox.count(),
  syncLog: ((await db.meta.get('syncLog'))?.value as SyncLogEntry[] | undefined) ?? [],
})

export function App({ linkKey }: { linkKey: string | null }) {
  const core = useLiveQuery(load)
  const allEvents = useLiveQuery(loadEvents)
  const data = useMemo(() => (core && allEvents ? { ...core, events: allEvents } : undefined), [core, allEvents])
  const events = useMemo(() => allEvents?.filter((e) => !e.deleted) ?? [], [allEvents])
  const removed = useMemo(() => new Set(allEvents?.filter((e) => e.deleted).map((e) => e.id)), [allEvents])
  const [connectKey, setConnectKey] = useState(linkKey)
  const route = useRoute()
  const today = useToday()
  // deliberately not remembered: every start shows the total
  const [period, setPeriod] = useState<View>('total')
  const [insightsMode, setInsightsMode] = useState<Mode>('total')
  const wide = useMediaQuery('(min-width: 1040px)')

  const settings: Settings = { lang: browserLang(), theme: 'system', weekStart: 1, ...data?.settings }
  const i18n = useMemo(() => translator(settings.lang), [settings.lang])
  const { count, unsaved } = useCounting(data?.events)
  const pendingTaps = unsaved.map((tap) => tap.id).join()
  const totals = useMemo(
    () => dayTotals([...(data?.events ?? []), ...unsaved]),
    // the ids stand for `unsaved`, which is a new array on every render
    [data?.events, pendingTaps],
  )

  const ready = data !== undefined
  useEffect(() => {
    if (!ready) return
    document.documentElement.lang = settings.lang
    document.documentElement.dataset.theme = settings.theme
    const background = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background)
  }, [ready, settings.lang, settings.theme])

  const syncKey = data?.sync?.key
  useEffect(() => (syncKey ? startAutoSync() : undefined), [syncKey])

  // once there is something worth keeping
  const hasData = data?.counters.some((c) => !c.deleted && !isSample(c.id)) ?? false
  useEffect(() => {
    if (hasData) void requestPersistence()
  }, [hasData])

  if (!data) return null

  const categories = data.categories.filter((c) => !c.deleted).sort((a, b) => a.order - b.order)
  const existing = data.counters.filter((c) => !c.deleted).sort((a, b) => a.order - b.order)
  const counters = existing.filter((c) => !c.archived)

  const [page, id, action] = route
  const counter = page === 'counter' ? counters.find((c) => c.id === id) : undefined
  // archived counters keep their history in insights and reports
  const history = { categories, counters: existing, totals, today }
  const list = { categories, counters, totals, today, period, onPeriod: setPeriod, removed }

  let screen
  let section: '' | 'stats' | 'settings' = ''
  let fullscreen = false
  if (counter && action === 'edit') {
    fullscreen = true
    screen = <CounterForm key={counter.id} counter={counter} categories={categories} />
  } else if (counter && wide) {
    screen = (
      <div className="split">
        <CounterList {...list} selected={counter.id} />
        <CounterDetail key={counter.id} {...{ counter, events, totals, today, period }} onPeriod={setPeriod} panel />
      </div>
    )
  } else if (counter) {
    fullscreen = true
    screen = <CounterDetail key={counter.id} {...{ counter, events, totals, today, period }} onPeriod={setPeriod} />
  } else if (page === 'new') {
    fullscreen = true
    screen = <CounterForm key="new" categories={categories} />
  } else if (page === 'stats') {
    section = 'stats'
    screen = <InsightsScreen {...history} mode={insightsMode} onMode={setInsightsMode} />
  } else if (page === 'report') {
    section = 'stats'
    fullscreen = true
    screen = <ReportScreen {...history} />
  } else if (page === 'imprint' || page === 'privacy') {
    section = 'settings'
    screen = <LegalScreen page={page} />
  } else if (page === 'settings') {
    section = 'settings'
    const sync = { sync: data.sync, pending: data.pending, log: data.syncLog }
    screen = <SettingsScreen data={data} settings={settings} tab={id} {...sync} />
  } else {
    screen = <CounterList {...list} />
  }

  return (
    <I18nContext.Provider value={i18n}>
      <CountContext.Provider value={count}>
        <div className="app">
          <AppBar current={section} hideTabsOnPhone={fullscreen} />
          <Suspense>{screen}</Suspense>
          <LegalFooter />
        </div>
        <Banners />
        {connectKey && <ConnectSheet syncKey={connectKey} sync={data.sync} fromLink onClose={() => setConnectKey(null)} />}
      </CountContext.Provider>
    </I18nContext.Provider>
  )
}
