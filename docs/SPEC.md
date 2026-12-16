# Notch – Concept (draft v0.2)

As of 8 December 2026 · App name: **Notch** · Basis for the implementation in Claude Code

## 1. Goal

A free, ad-free web app (PWA) with which Andreas counts work (and optionally private) things, e.g. customer interviews, onboarding calls or positive moments, and analyses these numbers later: for personal use and as data for conversations at work.

- One codebase for iPhone (as a PWA installed on the home screen) and desktop browsers.
- No native code, no App Store, no widgets.
- Works without an account on a single device. Sync across devices is optional and runs through a sync key.
- Hosted on the Vercel free tier (Hobby).
- UI in German and English.

### Non-goals (v1)
Reminders and push, widgets and deep-link shortcuts, series and streaks, other value types (duration, rating), team features and shared counters, end-to-end encryption, app lock and PIN.

## 2. Terms and data model

Every click is stored as an **event** with a timestamp. Totals for today, week, month and so on are always calculated from these events. Counters are never reset.

```ts
type Category = { id: string; name: string; order: number; updatedAt: string; deleted?: boolean }

type Counter = {
  id: string            // UUID
  name: string
  description?: string  // optional, shown in small print below the name
  color: string         // from a fixed, contrast-checked palette
  categoryId?: string   // optional, at most one category
  step: number          // default 1
  goal?: { period: 'day' | 'week' | 'month'; target: number }
  archived: boolean
  order: number
  updatedAt: string     // HLC timestamp for merging
  deleted?: boolean     // deletion marker (only from the archive)
}

type CountEvent = {
  id: string            // UUID, created on the device
  counterId: string
  at: string            // time of the count (ISO with time zone offset), can be backdated
  delta: number         // +step or −1
  note?: string         // optional
  createdAt: string     // HLC: when it was recorded (decides "last count")
  updatedAt: string
  deleted?: boolean
}

type Settings = { lang: 'de' | 'en'; theme: 'system' | 'light' | 'dark'; weekStart: 1 }
```

- Once there is a counter, the app asks the browser to keep its storage persistent and shows the answer in the settings (8 Dec 2026).
- Undo removes the counter's last event (deletion marker). "Last" (for undo and the note) means the one recorded last, not the latest point in time.
- −1 creates an event with delta −1. A day's value is max(0, sum of its deltas); weeks and months add up these day values.
- Reset (detail view, with a confirmation): the counter starts again at 0. The old counter keeps all its counts and goes to the archive as "<name> (until <date>)"; a new counter with the same settings, goal and position takes its place. Values from before therefore stay in the insights, and the archive can restore or delete them for good (9 Dec 2026).
- Backdating: pick date and time, never in the future. Single events can be edited or deleted in the history.
- Deleting for good leaves deletion markers for the counter and its events; names and notes are emptied.
- The week starts on Monday, with calendar weeks according to ISO 8601. What counts is the device's local time zone at the moment of counting.

## 3. Features v1

### Counting
- List of all active counters, grouped by category (collapsible, with subtotal). Counters without a category are listed under "No category".
- **One tap on a counter = +step.** A separate arrow opens the detail view.
- Switch for the number shown: total / today / week / month, in the list and in the detail view. Every start of the app shows the total (8 Dec 2026). After backdating to a day outside the shown period, the detail view says so.
- Brief visual feedback (animation), optionally a click sound. Vibration is not reliable on the iPhone.
- In the normal list view, tally marks on the counter count along with the running series of taps (the fifth stroke crosses four, after 15 they start over); they leave with the undo bar (14 Dec 2026).
- A reached goal replaces the progress bar with a check mark, in list and detail. The tap that reaches it sends one sweep of light across. Nothing is stored for this, and reduced motion leaves out sweep and drawing (14 Dec 2026).
- After a tap on the list a bar offers undo for 6 seconds. Further taps on the same counter add up in it; each undo takes back one tap, the last one (14 Dec 2026).
- The period switch stays in view while the list scrolls. A step above 1 is shown on the counter, and the compact list names the goal's period (14 Dec 2026).
- Detail: large number, +1, −1, undo, backdate, an optional note for the next count (the field starts empty, +1 stores its text with the new count and clears it; an existing count's note is edited from the history, 16 Dec 2026), recent counts, progress towards the goal.
- Create counters, edit them (name, description, colour, category, step, goal), sort (drag and drop), archive, delete permanently from the archive.
- Sorting works within a category, by handle or (for keyboard and VoiceOver) by arrow buttons; the category is changed in the counter itself.
- Categories are sorted the same way in the settings (14 Dec 2026). Their order applies to the list, the insights and the reports, and is synced.
- The click sound plays only when counting up, is off by default and is stored per device (not synced).

### Insights
- Ranges: total (the default at every start, from the first count until today, without a previous-period comparison), week, month and a custom range (8 Dec 2026; quarter and year were removed here, the report still offers a quarter).
- Without a filter every counter is shown by itself, grouped by category, with its value, a small course over the periods and the comparison: different things are never added up into one headline (14 Dec 2026).
- With a counter or category selected: KPIs (the running period so far, total, average per day/week/month, strongest one, goals reached) and bars per period (single or stacked).
- Comparisons name both sides and show the difference as a number with an arrow, without percentages or red and green. The running period is hatched (14 Dec 2026).
- In both cases a table of counters × periods and a calendar heatmap.
- On the phone the content is stacked, on the desktop it is a wide dashboard.
- The previous-period comparison is fair for running periods: it compares up to the same point of the previous period (Tuesday against Tuesday). The average counts only periods from the first count on, without the unfinished current one. Goal attainment counts the goal periods reached within the range; running ones only once the goal is reached.
- Archived counters stay in insights and report if they have data in the range.
- **Report view** (month or quarter), optimised for printing so it can be saved as a PDF via "Print". Meant for conversations at work. iOS cannot print from a home screen app, so there the app creates the PDF itself and opens the share sheet (8 Dec 2026).

### Export and backup
- CSV: one row per event (date, time, counter, category, delta, note) and an aggregated CSV of the selected range. Separator `;` in German, `,` in English, UTF-8 with BOM.
- JSON: a complete backup that can be imported again. Import merges by ID like sync (the newer state wins; nothing changed or deleted since the backup is rolled back), rejects a faulty file as a whole, and takes over language and appearance only on a device without its own setting.

### Language and appearance
- German and English. The language initially follows the browser and can be changed in the settings. Texts live in simple JSON dictionaries.
- Date and number formats via `Intl`.
- Dark mode follows the system and can also be switched manually.
- View of the counter list: normal (default) or compact (8 Dec 2026). Compact shows one line per counter with the goal as "2/5" and a thin progress line, and hides descriptions. The choice is stored per device and is neither synced nor part of the backup.
- Touch targets at least 44 px, contrast according to WCAG AA, counter colours from a checked palette.

## 4. Identity and sync

### Principle
- **Default:** everything is stored locally in IndexedDB. No account, no key, no contact with a server.
- **Turning on sync:** the app generates a random sync key with 80 bits of randomness, format `N-4F9K-QM2X-7HDR-PW3C` (Crockford Base32, without characters that are easy to confuse), and uploads the local data.
- The key *is* the identity. Whoever knows it has access. The server only stores `SHA-256(key)` as the account ID, never the key itself.

### Connecting another device (three ways)
1. Scan a **QR code** (phone ↔ phone, desktop → phone).
2. Copy the **key as text** and paste or type it on the other device. This is the way for two computers.
3. **Share a link**: `https://<app>/connect#k=N-…`. The key is in the fragment and therefore never reaches the server or its logs. Meant for AirDrop, an email to yourself or a password manager.

When connecting, the app asks whether the local data of the new device should be **merged** with the sync account or **discarded**.

### Key management
- Every connected device can show the key again at any time.
- The app recommends storing the key in a password manager and reminds you once, in the sync card of the settings (14 Dec 2026).
- **Renew key:** a new account with the same data is created and the old one is deleted. All other devices have to be connected again. This is also the way to go when a device is lost.
- **End sync:** the device is disconnected. The server data can optionally be deleted at the same time.
- If the key is lost, the server cannot restore it. A device that is still connected or a JSON backup is enough, though.
- No end-to-end encryption (deliberately left out). The data is stored in plain text in the database; only transfer (TLS) and storage at the database provider are encrypted.

### Sync protocol
- Offline-first: every change is stored locally first and put into an outbox.
- Sync happens **without polling**: on start or when the app comes to the foreground (at most every 15 min), bundled after local changes (2 min delay, **automatically at most every 2 h**), when the app goes to the background (`visibilitychange` + `fetch(..., {keepalive: true})`) and manually via "Sync now". See section 5a for details.
- `POST /api/sync` with header `Authorization: Bearer <key>` and body `{ cursor, changes[] }`. The response is `{ cursor, changes[] }`, i.e. all changes of other devices since the cursor.
- Merge per **field** with "last write wins" using a hybrid logical clock: every record carries `updatedAt` and `fieldStamps` (the stamp of each field). Two devices that change different fields of one record both keep their change; only the same field changed twice is decided by the newer stamp. If a merge combines both sides, the combined record is sent again with the next normal push (no extra wake-up beyond a real conflict). Events are only appended, so counts from any number of devices add up. Deletions are kept as deletion markers. A counter deleted for good on one device but counted on another comes back in the archive as "Restored counter", so no count is lost (8 Dec 2026).
- Limits per account so that the free tier is enough: at most 200 counters, 100 categories, 200,000 events, one settings record, 20 MB of stored data and 60 requests per minute. All accounts together store at most 350 MB, below the 0.5 GB of Neon Free. The stored bytes are counted exactly by the upsert itself and kept in Upstash, so checking them never wakes Neon (9 Dec 2026).
- Administration (8 Dec 2026): the operator can list, block, unblock and delete accounts with a local admin app that runs in the dev server only. A blocked key gets `403` without waking Neon. The app shows each user a short account ID (start of the key hash).
- Protection against outside abuse (8 Dec 2026): at most 60 requests per minute and IP (held in memory only, nothing is stored), at most 20 keys unknown to the server per day in total, and Neon is used in at most 40 five-minute windows per day at all, of which one account may use at most 24 (9 Dec 2026), so a single key cannot close sync for everybody. Beyond that the API answers `429` and the data stays local.
- Clock check (9 Dec 2026): the server refuses changes stamped more than 5 minutes ahead of its own time (`422`, with the server time), because a clock running ahead would win every later conflict. If the device clock is right again, the app restamps the waiting changes and sends them; otherwise it asks the user to set the clock.
- Records arriving by sync are checked like a backup import; broken ones are skipped.
- An account is only created on the server when sync is turned on (`create`), so a mistyped key creates nothing. Large data sets go in blocks of 5000 changes (several requests on the first upload); the response leaves out what the same request has just sent. Language and appearance are synced too (entity `settings`); the dev server's sample data never is.
- Overview of recent syncs in the settings (9 Dec 2026): for the last 10 syncs that exchanged anything, what went from this device to the server and what came back, per kind (counts, counters, categories, settings) as new, changed or deleted, counts also per counter, plus merged, restored and skipped records. Kept on the device only (`meta.syncLog`); it costs no request.
- Security headers (9 Dec 2026): a strict Content-Security-Policy (scripts and styles from the app only, no framing), `nosniff`, `no-referrer` and a Permissions-Policy that allows the camera only for the QR scanner. The preview server used by the browser tests sends the same headers.

## 5. Technology

| Area | Proposal |
|---|---|
| Frontend | Vite + React + TypeScript |
| Local data | IndexedDB via Dexie |
| PWA | vite-plugin-pwa (Workbox): manifest, offline cache, update notice |
| Charts | lightweight library (e.g. Chart.js or uPlot) or custom SVG bars |
| i18n | small custom solution with JSON dictionaries + `Intl` |
| Backend | Vercel Functions (`/api/*`, Node runtime), region Frankfurt (`fra1`) |
| Database | Neon Postgres (Free), **separate Neon project**, EU region (Frankfurt), compute fixed at 0.25 CU. Plus a small change counter outside Neon (see 5a) |
| Tests | Vitest (logic: aggregation, merge), Playwright (core flows) |

Why not Supabase Free: projects are paused after about 7 days without activity (https://supabase.com/docs/guides/platform/free-project-pausing). That is impractical for an app where maybe only one device syncs.

### Database schema (server)
```sql
accounts(id text primary key,            -- sha256(key)
         created_at timestamptz, last_seen_at timestamptz)
changes(seq bigserial primary key,
        account_id text references accounts on delete cascade,
        entity text,                       -- 'counter' | 'category' | 'event' | 'settings'
        entity_id text, updated_at text,   -- HLC
        payload jsonb, device_id text)
-- index: (account_id, seq); unique: (account_id, entity, entity_id) → upsert, only if updated_at is newer
```

### Notes on the free tier
- Vercel Hobby is meant for personal, non-commercial use. That fits a private productivity tool.
- Neon Free offers 0.5 GB of storage. An event needs about 200 bytes, so that is enough for millions of counts.
- No tracking, no analytics, no cookies. The server only stores the key hash and the data.

## 5a. Design goal: minimal database compute time (binding)

Andreas also uses the Neon free tier for other projects, and the scarce resource is **compute time**. Every decision in client, API and database therefore has to minimise Neon compute time. This takes priority over conveniences such as real-time sync.

**Why wake-ups are expensive:** Neon Free offers 100 CU-hours per project and month. A compute only goes back to sleep after 5 minutes without activity, and this value cannot be changed on the free tier (https://neon.com/faqs/free-plan-limits-and-quotas). So every single query after an idle phase costs at least about 5 minutes × 0.25 CU ≈ 0.02 CU-h. What is expensive is not how long a query takes but **every wake-up**. This leads to these rules:

1. **Separate Neon project** for this app, so that it has its own quota of 100 CU-h and does not burden the other projects (provided the free account still allows another project). Compute size min = max = 0.25 CU, no scaling up.
2. **No polling, no cron jobs, no health checks and no keep-alive pings against Neon.** No analytics, logs or sessions in the database either.
3. **Local is the truth:** the app reads and calculates from IndexedDB only. Insights, reports and exports never cause server load.
4. **Bundle instead of sending one by one:** clicks collect in the outbox. Data is sent automatically **at most every 2 hours** while the app is open (at the earliest 2 minutes after the last change); manually at any time. (Decided 8 Dec 2026: without this limit the acceptance criterion could not be met.) **Leaving the app** (background or closing) sends pending changes if the last push is at least an hour ago, because a web app cannot sync in the background and changes would otherwise stay on the device until it is opened again (9 Dec 2026; 15 minutes would have meant about 23 wake-ups on the acceptance day). Only a failed attempt delays the next one (by 15 minutes); fetching on opening does not. An attempt that found no network never reached the server, so opening the app or getting the network back retries it at once (the timer still waits); if sending on leaving finds no network, the changes simply stay in the outbox and no error is shown (9 Dec 2026). One sync is exactly **one** HTTP request and exactly **one** database transaction (push and pull together).
5. **"Nothing changed" never wakes Neon:** per account the current change number (`seq`) is kept in a store without compute billing, e.g. Upstash Redis Free (500,000 commands per month) or Vercel Edge Config. The API compares the client's cursor with it. If there is nothing to send or fetch, it answers `204` without touching Neon. Opening the app on a second device therefore only wakes Neon when there really is something new.
6. **Throttling on open:** a pull on start or in the foreground happens at most every 15 minutes per device (manually at any time).
7. **Lean queries:** there are only two statements per sync, a bulk upsert (`INSERT ... ON CONFLICT ... WHERE excluded.updated_at > changes.updated_at`) and an index range select `WHERE account_id = $1 AND seq > $2 LIMIT 5000`. No aggregations on the server, no ORM with extra queries, no migrations at runtime.
8. **Connections:** the Neon serverless driver over HTTP (`@neondatabase/serverless`, `neon()`) without a connection pool and without open connections.
9. **Account maintenance without cron:** inactive accounts are not cleaned up on a schedule but at most occasionally along with the next real sync (e.g. on 1 % of requests).
10. **Make it measurable:** the project description records how to check consumption in the Neon dashboard. Target: under 5 CU-h per month for normal use by one person with two to three devices.

**Acceptance criterion:** a day with 30 counts on one device and occasionally opening the second one causes at most 15 Neon wake-ups; if the second device is opened every half hour all day, at most 20 (both 10 until 9 Dec 2026; raised for the hourly push on leaving the app, decided by Andreas).

**Decided (8 Dec 2026): sync storage is Neon.** Postgres in a separate Neon project is the data store. The change counter (rule 5) lives in a store without compute billing (Upstash Redis Free or Vercel Edge Config), so that Neon is only woken for real changes. Upstash Redis as the only storage is thereby rejected.

## 6. Screens
1. **Counters** (start screen): coloured list by category.
2. **Counter detail:** counting, undo, backdate, note, history.
3. **Edit / new counter**
4. **Insights:** phone and desktop.
5. **Report** (print view)
6. **Settings**, one column in three tabs (14 Dec 2026): "Sync & data" (sync, export/import), "Counters" (categories, archive) and "App" (language, theme, list view, click sound, version). The tab is part of the address (`#/settings/counters`). A dot on the first tab shows that the key has not been confirmed as stored. The sync card shows the state, "Sync now" and "Connect another device" (key, QR, link); rhythm, account ID, recent syncs, renewing and ending sync are folded under "Details and management".
7. **Legal notice and privacy policy** (8 Dec 2026), linked at the end of every page, also on short pages and in the detail and edit views; the print view leaves the links out (15 Dec 2026). Operator details are set at build time. The code is MIT licensed.

## 7. Open points
- ~~Choice of UI direction~~ → **Prototype A (colour list)** is chosen.
- ~~Storage for sync~~ → **Neon** + change counter (see 5a).
- ~~App name~~ → **Notch** (8 Dec 2026).
- ~~After how long are inactive sync accounts deleted (5a)?~~ → **Not at all for now (8 Dec 2026).**
- ~~Should the desktop start page count too?~~ → **Yes (8 Dec 2026).** Counting is the main function on the desktop as well. Insights are visible there as an equal feature and directly reachable.
- ~~Backdating via long press in the list as well?~~ → **No (8 Dec 2026)**, only via the date picker in the detail view.
