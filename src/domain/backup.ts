import { LIMITS } from './protocol'
import type { Category, Counter, CountEvent, Settings } from './types'

export type Backup = {
  app: 'notch'
  version: 1
  exportedAt: string
  settings: Settings
  /** including deletion markers, so a later import can merge correctly */
  categories: Category[]
  counters: Counter[]
  events: CountEvent[]
}

export const createBackup = (data: Omit<Backup, 'app' | 'version' | 'exportedAt'>, now: Date): Backup => ({
  app: 'notch',
  version: 1,
  exportedAt: now.toISOString(),
  ...data,
})

const HLC = /^\d{15}-[0-9a-f]{4}-.{1,40}$/
const LOCAL_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/

type Fields = Record<string, unknown>

const isObject = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v)
const isText = (v: unknown): v is string => typeof v === 'string'
const isId = (v: unknown) => isText(v) && v.length > 0 && v.length <= 100
const isStamp = (v: unknown) => isText(v) && HLC.test(v)
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const optional = (v: unknown, ok: (v: unknown) => boolean) => v === undefined || v === null || ok(v)
const isFlag = (v: unknown) => typeof v === 'boolean'

const isStampMap = (v: unknown) => isObject(v) && Object.values(v).every(isStamp)

const isRecord = (r: unknown): r is Fields =>
  isObject(r) && isId(r.id) && isStamp(r.updatedAt) && optional(r.deleted, isFlag) && optional(r.fieldStamps, isStampMap)

const isCategory = (r: unknown) => isRecord(r) && isText(r.name) && isNumber(r.order)

const isGoal = (g: unknown) =>
  isObject(g) && ['day', 'week', 'month'].includes(g.period as string) && isNumber(g.target) && g.target > 0

const isCounter = (r: unknown) =>
  isRecord(r) &&
  isText(r.name) &&
  optional(r.description, isText) &&
  isText(r.color) &&
  /^#[0-9a-f]{6}$/i.test(r.color) &&
  optional(r.categoryId, isId) &&
  isNumber(r.step) &&
  r.step > 0 &&
  optional(r.goal, isGoal) &&
  isFlag(r.archived) &&
  isNumber(r.order)

const isEvent = (r: unknown) =>
  isRecord(r) &&
  isId(r.counterId) &&
  isText(r.at) &&
  LOCAL_TIME.test(r.at) &&
  isNumber(r.delta) &&
  isStamp(r.createdAt) &&
  optional(r.note, isText)

const isSettings = (r: unknown) =>
  isObject(r) && isStamp(r.updatedAt) && optional(r.lang, (v) => v === 'de' || v === 'en') &&
  optional(r.theme, (v) => v === 'system' || v === 'light' || v === 'dark') && optional(r.fieldStamps, isStampMap)

/** The same checks for records that arrive by sync, so a broken one can never reach the screen. */
export const isValidRecord: Record<'category' | 'counter' | 'event' | 'settings', (r: unknown) => boolean> = {
  category: isCategory,
  counter: isCounter,
  event: isEvent,
  settings: isSettings,
}

/**
 * Reads a backup file. All or nothing: one broken record rejects the file, so an import
 * can never leave half of it behind. Records too large for sync are rejected too.
 */
export function parseBackup(text: string): Backup | null {
  let file: unknown
  try {
    file = JSON.parse(text)
  } catch {
    return null
  }
  if (!isObject(file) || file.app !== 'notch' || file.version !== 1 || !isText(file.exportedAt)) return null
  const encoder = new TextEncoder()
  const all = (list: unknown, ok: (r: unknown) => boolean) =>
    Array.isArray(list) && list.every((r) => ok(r) && encoder.encode(JSON.stringify(r)).length <= LIMITS.recordBytes)
  if (!all(file.categories, isCategory) || !all(file.counters, isCounter) || !all(file.events, isEvent)) return null
  const settings = isObject(file.settings) ? file.settings : {}
  return {
    ...(file as unknown as Backup),
    settings: {
      lang: settings.lang === 'en' ? 'en' : 'de',
      theme: settings.theme === 'light' || settings.theme === 'dark' ? settings.theme : 'system',
      weekStart: 1,
    },
  }
}
