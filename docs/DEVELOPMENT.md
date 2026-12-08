# Development and operation

Stack: Vite, React, TypeScript, Dexie (IndexedDB), vite-plugin-pwa, Vercel Functions, Neon, Upstash Redis.
Rules and requirements: [SPEC.md](SPEC.md). Design reference: [prototype/](prototype/README.md).

## Commands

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

## Managing sync accounts

The admin app lists accounts (age, last use, size), blocks, unblocks and deletes them. It never shows the content
of records. It exists in the dev server only, is not deployed and only answers requests from this machine.

```sh
npm run dev       # http://localhost:5173/admin  → local test accounts
npm run admin     # http://localhost:5174/admin  → the real accounts (credentials from .env.local)
```

- Users see their **account ID** in the settings: the first eight characters of the SHA-256 of their key.
- **Block** rejects every request of that key without waking Neon. The data stays. The device keeps its local data
  and shows that sync is blocked. A block applies to a key, not a person: someone can start over with a new key.
- **Delete** removes the data from Neon and Upstash. A block stays in place.
- Loading the list and deleting wake Neon once each.
- "Last used" is the last request of any device. For accounts that have not reached the database since version 1.2 it
  is the last time they reached the database, which can be older.

## Deployment (Vercel Hobby)

A push to `main` deploys automatically. To set up from scratch:

1. **Neon:** own project, region Frankfurt, compute min = max = 0.25 CU. Put the connection string into
   `.env.local` (template: `.env.example`), then run `npm run db:setup` once.
2. **Upstash:** Redis database on the free plan, region Frankfurt; REST URL and token.
3. **Vercel:** create the project, set the variables from `.env.example` for Production only, deploy.
   `vercel.json` sets the region `fra1`.

## Legal notice, privacy policy and licences

- The operator's name, address and email come from `VITE_OPERATOR_*` (see `.env.example`). Set them in Vercel for
  Production; they are read at build time, so redeploy after a change. They are public on the site.
- The texts are in the i18n dictionaries (`privacy.*`, `imprint.*`). **Update the privacy policy and its date whenever
  the data that is stored, or a service provider, changes.** If you run your own instance, check them for your case.
- After changing dependencies run `npm run licenses`.

## Checking Neon consumption (target: under 5 CU-h per month)

Neon console → project → **Monitoring / Usage**: "Compute" shows the CU-hours used this month. In the compute
activity chart every block is one wake-up; on a normal day there should be at most 10. One wake-up costs about
0.02 CU-h. Clearly higher values point to a violation of section 5a of the specification (the simulation for it is
`tests/acceptance.test.ts`).
