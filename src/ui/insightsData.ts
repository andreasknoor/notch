import type { Category, Counter } from '../domain/types'

export type CategoryGroup = { id: string; name: string; counters: Counter[] }

/** Counters grouped by category in display order; those without one come last. */
export function groupByCategory(categories: Category[], counters: Counter[], noCategory: string): CategoryGroup[] {
  const known = new Set(categories.map((c) => c.id))
  return [
    ...categories.map((c) => ({ id: c.id, name: c.name, counters: counters.filter((x) => x.categoryId === c.id) })),
    { id: '', name: noCategory, counters: counters.filter((x) => !known.has(x.categoryId ?? '')) },
  ].filter((g) => g.counters.length > 0)
}

export type Series = { id: string; name: string; color: string; values: number[] }

// Categories have no colour of their own: hand out clearly different palette entries.
const CATEGORY_COLORS = ['#2563EB', '#B45309', '#0F766E', '#7C3AED', '#BE185D', '#15803D', '#BE123C', '#0E7490', '#4D7C0F']
const NO_CATEGORY_COLOR = '#475569'

export const categoryColor = (categories: Category[], id: string): string => {
  const index = categories.findIndex((c) => c.id === id)
  return index < 0 ? NO_CATEGORY_COLOR : CATEGORY_COLORS[index % CATEGORY_COLORS.length]!
}

/** One series per category, adding up the series of its counters. */
export function seriesByCategory(categories: Category[], groups: CategoryGroup[], counterSeries: Series[]): Series[] {
  return groups.flatMap((group) => {
    const own = counterSeries.filter((s) => group.counters.some((c) => c.id === s.id))
    if (own.length === 0) return []
    const values = own[0]!.values.map((_, i) => own.reduce((sum, s) => sum + s.values[i]!, 0))
    return [{ id: group.id, name: group.name, color: categoryColor(categories, group.id), values }]
  })
}
