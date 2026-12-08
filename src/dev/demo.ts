/**
 * Sample data for local testing. Only reachable in the dev server (import.meta.env.DEV),
 * so it is not part of the production build. Every record carries the "demo-" prefix,
 * which makes removal safe for data you created yourself.
 */
import { db } from '../db/db'
import { encodeHlc } from '../domain/hlc'
import { PALETTE } from '../domain/palette'
import { toLocalIso } from '../domain/time'
import type { Category, Counter, CountEvent, GoalPeriod, Lang } from '../domain/types'

const PREFIX = 'demo-'
const DAYS = 800

const CATEGORIES: [de: string, en: string][] = [
  ['Kunden', 'Customers'],
  ['Produkt', 'Product'],
  ['Team', 'Team'],
  ['Privat', 'Private'],
]

type Spec = {
  name: [de: string, en: string]
  category?: number
  /** average counts per working day */
  rate: number
  goal?: [GoalPeriod, number]
  step?: number
  /** days since the counter was started */
  since?: number
  /** archived, last used this many days ago */
  archived?: number
  weekends?: boolean
  notes?: [de: string, en: string][]
}

const SPECS: Spec[] = [
  { name: ['Kundeninterviews', 'Customer interviews'], category: 0, rate: 0.9, goal: ['week', 5], notes: [['ACME: Feedback zum Pricing', 'ACME: pricing feedback'], ['Müller GmbH, sehr zufrieden', 'Miller Ltd, very happy'], ['Wunsch: Export nach Excel', 'Request: Excel export']] },
  { name: ['Onboarding-Calls', 'Onboarding calls'], category: 0, rate: 1.4, goal: ['week', 8], notes: [['Neukunde aus der Messe', 'New customer from the fair']] },
  { name: ['Produkt-Demos', 'Product demos'], category: 0, rate: 0.5, goal: ['week', 3] },
  { name: ['Eskalationen', 'Escalations'], category: 0, rate: 0.12, notes: [['Ausfall beim Login', 'Login outage']] },
  { name: ['Referenzanfragen', 'Reference requests'], category: 0, rate: 0.08, goal: ['month', 2] },
  { name: ['Kundenbesuche', 'Customer visits'], category: 0, rate: 0.15, goal: ['month', 3] },
  { name: ['Discovery-Gespräche', 'Discovery calls'], category: 1, rate: 0.7, goal: ['week', 3], since: 500 },
  { name: ['Usability-Tests', 'Usability tests'], category: 1, rate: 0.25, goal: ['month', 4], since: 400 },
  { name: ['Releases', 'Releases'], category: 1, rate: 0.1, notes: [['Version mit neuem Dashboard', 'Version with the new dashboard']] },
  { name: ['Experimente gestartet', 'Experiments started'], category: 1, rate: 0.12, since: 300 },
  { name: ['Entscheidungen dokumentiert', 'Decisions recorded'], category: 1, rate: 0.4, since: 200 },
  { name: ['1:1-Gespräche', '1:1 meetings'], category: 2, rate: 0.8, goal: ['week', 4] },
  { name: ['Positive Momente', 'Positive moments'], category: 2, rate: 1.8, goal: ['day', 1], weekends: true, notes: [['Tolles Lob vom Kunden', 'Great praise from a customer'], ['Team hat den Termin gehalten', 'Team met the deadline']] },
  { name: ['Lob verteilt', 'Praise given'], category: 2, rate: 0.9, goal: ['day', 1] },
  { name: ['Mentoring', 'Mentoring'], category: 2, rate: 0.2 },
  { name: ['Bewerbungsgespräche', 'Job interviews'], category: 2, rate: 0.3, since: 250 },
  { name: ['Sport', 'Workouts'], category: 3, rate: 0.5, goal: ['week', 4], weekends: true },
  { name: ['Gläser Wasser', 'Glasses of water'], category: 3, rate: 4, goal: ['day', 6], weekends: true, since: 120 },
  { name: ['Buchseiten', 'Book pages'], category: 3, rate: 0.9, step: 10, goal: ['month', 200], weekends: true, since: 350 },
  { name: ['Fokusblöcke', 'Focus blocks'], rate: 1.2, goal: ['day', 2], since: 180 },
  { name: ['Vorträge', 'Talks given'], rate: 0.04 },
  { name: ['Migration alte Plattform', 'Legacy migration'], category: 1, rate: 0.6, archived: 90 },
]

/** Small seeded generator, so every load yields comparable data. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function buildDemo(lang: Lang, now: Date) {
  const pick = ([de, en]: [string, string]) => (lang === 'de' ? de : en)
  const rand = random(42)
  const stamp = (millis: number) => encodeHlc({ millis, counter: 0, node: PREFIX + 'node' })
  const updatedAt = stamp(now.getTime())

  const categories: Category[] = CATEGORIES.map((name, order) => ({ id: `${PREFIX}cat-${order}`, name: pick(name), order, updatedAt }))
  const counters: Counter[] = []
  const events: CountEvent[] = []

  SPECS.forEach((spec, index) => {
    const id = `${PREFIX}counter-${index}`
    counters.push({
      id,
      name: pick(spec.name),
      color: PALETTE[index % PALETTE.length]!.value,
      categoryId: spec.category === undefined ? undefined : `${PREFIX}cat-${spec.category}`,
      step: spec.step ?? 1,
      goal: spec.goal && { period: spec.goal[0], target: spec.goal[1] },
      archived: spec.archived !== undefined,
      order: 1000 + index,
      updatedAt,
    })

    for (let ago = Math.min(spec.since ?? DAYS, DAYS); ago >= (spec.archived ?? 0); ago--) {
      const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago)
      const weekend = day.getDay() % 6 === 0
      const holiday = (day.getMonth() === 11 && day.getDate() > 22) || (day.getMonth() === 7 && day.getDate() < 15)
      // slow growth over time plus a wave of busier and quieter weeks
      const trend = 0.7 + 0.5 * (1 - ago / DAYS) + 0.2 * Math.sin(ago / 23 + index)
      const expected = spec.rate * trend * (weekend ? (spec.weekends ? 0.7 : 0.03) : 1) * (holiday ? 0.25 : 1)
      const amount = Math.floor(expected) + (rand() < expected % 1 ? 1 : 0)

      for (let i = 0; i < amount; i++) {
        let date = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 8 + Math.floor(rand() * 11), Math.floor(rand() * 60))
        // nothing in the future: today's counts happen before now
        if (date > now) date = new Date(day.getTime() + rand() * (now.getTime() - day.getTime()))
        const note = spec.notes && rand() < 0.08 ? pick(spec.notes[Math.floor(rand() * spec.notes.length)]!) : undefined
        const createdAt = stamp(date.getTime())
        events.push({ id: `${PREFIX}event-${events.length}`, counterId: id, at: toLocalIso(date), delta: spec.step ?? 1, note, createdAt, updatedAt: createdAt })
      }
    }
  })

  return { categories, counters, events }
}

export async function removeDemo() {
  await db.transaction('rw', db.categories, db.counters, db.events, async () => {
    await db.events.where('counterId').startsWith(PREFIX).delete()
    await db.counters.where('id').startsWith(PREFIX).delete()
    await db.categories.where('id').startsWith(PREFIX).delete()
    // own counters filed under a sample category move back to "no category"
    await db.counters
      .filter((c) => c.categoryId?.startsWith(PREFIX) ?? false)
      .modify((c) => {
        delete c.categoryId
      })
  })
}

export async function loadDemo(lang: Lang) {
  const { categories, counters, events } = buildDemo(lang, new Date())
  await db.transaction('rw', db.categories, db.counters, db.events, async () => {
    // reloading replaces the sample data, including counts you added to sample counters
    await db.events.where('counterId').startsWith(PREFIX).delete()
    await db.categories.bulkPut(categories)
    await db.counters.bulkPut(counters)
    await db.events.bulkPut(events)
  })
}
