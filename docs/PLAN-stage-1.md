# Plan for stage 1: local MVP

Basis: `SPEC.md` (sections 2, 3, 6, 7). No server, no network access at runtime.

## Scope
Counters, categories, counting, detail (including undo, backdate, note, history), goals, archive,
German/English, dark mode, offline PWA, JSON and CSV export.

Not in stage 1: insights and aggregated CSV (stage 2), sync and outbox (stage 3),
import, drag and drop, sound, Playwright tests (stage 4).

## Layers
- `src/domain/`: pure logic without browser APIs (time, ISO weeks, aggregation, HLC, CSV), with unit tests
- `src/db/`: Dexie schema and all writes (each one stamps `updatedAt` with the HLC)
- `src/i18n/`: JSON dictionaries for German and English
- `src/ui/`: screens following prototype A, hash routing without a library

## Interpretations where the spec says nothing
- "Last count" (undo, note) = the one **recorded** last, not the latest point in time.
  For this, `CountEvent` additionally gets `createdAt` (HLC).
- An event belongs to the calendar day written in `at` (local time when counting).
- Day value = max(0, sum of deltas); week and month add up these day values.
- Backdating only in the detail view, no points in time in the future.
- Permanent deletion: deletion markers for counter and events, names and notes are emptied.
- CSV: separator `;` in German, `,` in English, UTF-8 with BOM.
- Touch targets and contrast from the spec take precedence over the prototype's measurements.
