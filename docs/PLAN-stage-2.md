# Plan for stage 2: insights and desktop layout

Basis: `SPEC.md` (sections 3, 6, 7) and `prototype/prototype-b-responsive.dc.html`.
Everything is computed locally from IndexedDB; no effect on the server or Neon.

## Scope
Ranges week/month/quarter/year/custom, bars (stacked or per counter), key figures,
table counters × periods, category totals, calendar heatmap, report view (print),
aggregated CSV, mobile-first layout with desktop steps (700 px, 1040 px), logo E.

## Interpretations
- Week/month show 12 periods, quarter 12, year 5. Custom range: bars per day
  (up to 31 days), week (up to 26 weeks), month (up to 3 years), otherwise quarter.
- **The previous-period comparison is fair for running periods:** it compares up to the same day
  of the previous period (Tuesday against Tuesday), not half a period against a whole one.
- Average: only periods from the first count on, and without the unfinished current one (changed 8 Dec 2026).
- Goal attainment: goal periods (day/week/month) reached within the range. Running ones only
  count once the goal is reached. Today's goal applies.
- Archived counters stay in insights and report if they have data in the range.
