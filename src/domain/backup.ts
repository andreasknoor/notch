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
