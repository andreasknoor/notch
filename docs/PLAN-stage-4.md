# Plan for stage 4: polish

Basis: `SPEC.md` (sections 3 and 7).

## Scope
Import of the JSON backup, sorting by drag and drop, click sound, performance, Playwright tests.

## Interpretations
- **Import** merges by ID like sync: the newer state wins. Whatever was changed or deleted since the
  backup is not rolled back. A faulty file is rejected as a whole. Language and appearance are only
  taken over on a device without its own setting.
- **Sorting** within a category, by handle or (for keyboard and VoiceOver) by arrow buttons.
  The category is still changed in the counter itself. Only moved counters are written.
- **Click sound** only when counting up, off by default, per device and not synced.
- **Performance:** a tap shows immediately, re-reading all counts happens afterwards.
  Measured with a four times throttled CPU and 50,000 counts: tap 764 ms → 17 ms, start about 0.9 s.

## Neon
No change to the API or the sync rhythm. Import and sorting end up in the outbox like every change and
are sent bundled; a large import needs one request per 5000 records.
