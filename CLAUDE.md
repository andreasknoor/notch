# Notch

Notch is a free, ad-free PWA for counting work things (customer interviews, onboarding calls, positive moments …) with insights on phone and desktop. Tagline: "Count what matters." Name and tagline are brand: never translate them.

**`docs/SPEC.md` is authoritative.** The design follows `docs/prototype/` (prototype A). Where they contradict, the spec wins. Ask about open questions instead of guessing.

## Fixed rules
- **All persistent artefacts are in English:** documentation, code, comments, tests, commit messages, pull requests and memory notes. The conversation itself may be in German. The only German content is the app's German UI dictionary (`src/i18n/de.json`).
- **PWA only:** one codebase for iPhone (home screen PWA) and desktop browser. No native code, no App Store, no widgets.
- **Offline-first:** IndexedDB (Dexie) is the source of truth. Insights, reports and exports are computed locally only.
- **Usable without an account:** sync is optional and runs through a sync key (see spec, section 4). No end-to-end encryption.
- **Minimal Neon compute time is a binding design goal** (spec, section 5a): no polling, no cron jobs, no keep-alives against Neon. Sync is bundled, "nothing changed" must never wake Neon, and every sync is one request with one transaction. Every change to the API or sync must respect this. State in the PR how it affects wake-ups.
- **Hosting:** Vercel Hobby (free). Database: Neon Free in its own project, region Frankfurt, 0.25 CU. No paid services.
- **UI in German and English:** no hard-coded texts, everything through the i18n dictionaries. Dates and numbers via `Intl`.
- **Accessibility:** touch targets at least 44 px, contrast according to WCAG AA, real `<button>` elements.
- No tracking, no analytics, no ads.

## Versioning
The version lives in `package.json` and is shown in the settings as major.minor (start: 1.0). **Every change that gets deployed raises the minor version** (`npm version minor --no-git-tag-version`), once per deployment. **A major step needs Andreas's explicit approval.**

## Stack
Vite + React + TypeScript, Dexie, vite-plugin-pwa, Vercel Functions (`/api`), `@neondatabase/serverless` (HTTP driver), Vitest, Playwright.

## Working method
Implementation follows the stages in section 7 of the spec (all four are done). Logic (aggregation by period, ISO weeks, merge/HLC) gets unit tests.
