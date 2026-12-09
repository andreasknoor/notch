export type Category = {
  id: string
  name: string
  order: number
  updatedAt: string
  /** when each field was last changed, for merging devices field by field */
  fieldStamps?: Record<string, string>
  deleted?: boolean
}

export type GoalPeriod = 'day' | 'week' | 'month'

export type Counter = {
  id: string
  name: string
  /** shown in small print below the name */
  description?: string
  color: string
  categoryId?: string
  step: number
  goal?: { period: GoalPeriod; target: number }
  archived: boolean
  order: number
  updatedAt: string
  /** when each field was last changed, for merging devices field by field */
  fieldStamps?: Record<string, string>
  deleted?: boolean
}

export type CountEvent = {
  id: string
  counterId: string
  /** local time of the count, ISO 8601 with offset */
  at: string
  delta: number
  note?: string
  /** HLC at recording time; defines which count is "the last one" */
  createdAt: string
  updatedAt: string
  /** when each field was last changed, for merging devices field by field */
  fieldStamps?: Record<string, string>
  deleted?: boolean
}

export type Lang = 'de' | 'en'
export type Theme = 'system' | 'light' | 'dark'
export type Settings = { lang: Lang; theme: Theme; weekStart: 1 }
