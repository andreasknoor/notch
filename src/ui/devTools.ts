import { lazy } from 'react'

/** Undefined in production, so the sample data never ships. */
export const DemoCard = import.meta.env.DEV
  ? lazy(() => import('./DemoCard').then((m) => ({ default: m.DemoCard })))
  : undefined
