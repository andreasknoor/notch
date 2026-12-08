# Notch

**Count what matters.**

A free, ad-free progressive web app for counting work things, such as customer interviews, onboarding calls or
positive moments, and for turning those numbers into insights and reports.

**Live:** https://notch.andreasknoor.com

![Notch on a desktop screen: the counter list grouped by category, with the detail panel of one counter](docs/screenshots/desktop.png)

<p>
  <img src="docs/screenshots/phone-counters.png" alt="Notch on a phone: counters" width="260">
  <img src="docs/screenshots/phone-insights.png" alt="Notch on a phone: insights" width="260">
</p>

The screenshots show sample data.

## Features

- **One tap counts.** Counters with colours, categories, step sizes and goals; undo, backdating, notes, archive.
- **Insights:** week, month, quarter, year or a custom range, charts, comparison with the previous period, calendar
  heatmap and a printable report.
- **Offline-first:** everything is stored in the browser. No account, no tracking, no ads.
- **Optional sync** between devices with a sync key (QR code, text or link).
- **Yours to keep:** CSV export, JSON backup and import.
- German and English, light and dark mode, installable on the home screen.

## Development

```sh
npm install
npm run dev       # dev server, including a local sync API (embedded Postgres in .dev-db/)
npm test          # unit tests (Vitest)
npm run e2e       # browser tests (Playwright); once before: npx playwright install chromium webkit
npm run build     # type check and production build into dist/
npm run preview   # view the build locally, including the service worker
```

The dev server offers a button that loads sample data. To try sync locally, open the app in two browser profiles
(or a private window). Development and tests never contact the cloud databases.

Stack: Vite, React, TypeScript, Dexie (IndexedDB), vite-plugin-pwa, Vercel Functions, Neon, Upstash Redis.

## Documentation

- [Concept and specification](docs/SPEC.md)
- Plans for the stages: [1](docs/PLAN-stage-1.md), [2](docs/PLAN-stage-2.md), [3](docs/PLAN-stage-3.md),
  [4](docs/PLAN-stage-4.md)
- [Design reference](docs/prototype/README.md)

## Deployment (Vercel Hobby)

A push to `main` deploys automatically. To set up from scratch:

1. **Neon:** own project, region Frankfurt, compute min = max = 0.25 CU. Put the connection string into
   `.env.local` (template: `.env.example`), then run `npm run db:setup` once.
2. **Upstash:** Redis database on the free plan, region Frankfurt; REST URL and token.
3. **Vercel:** create the project, set the variables from `.env.example` for Production only, deploy.
   `vercel.json` sets the region `fra1`.

## Checking Neon consumption (target: under 5 CU-h per month)

Neon console → project → **Monitoring / Usage**: "Compute" shows the CU-hours used this month. In the compute
activity chart every block is one wake-up; on a normal day there should be at most 10. One wake-up costs about
0.02 CU-h. Clearly higher values point to a violation of section 5a of the specification (the simulation for it is
`tests/acceptance.test.ts`).
