# Design reference

Chosen: **prototype A "colour list"** (8 Dec 2026).

- `prototype-a-mobile.dc.html`: phone UI (counter list by category, detail, insights, sync and data), 390×844.
- `prototype-desktop-insights.dc.html`: insights on desktop (sidebar for counting, trend, table, categories).
  The layout with a sidebar is **outdated**, see the next point.
- `prototype-b-responsive.dc.html` (**authoritative for the layout**, approved 8 Dec 2026): mobile-first, from
  700 px navigation at the top and a tile grid, from 1040 px the detail as a column on the right; insights and report.
  Clickable: https://claude.ai/artifact/46KgZvBtL29ku584cTPqLG
  Deviating from it (8 Dec 2026): header with logo and DE/EN switch on every screen, including the phone;
  in insights a dropdown instead of the counter chips.
- Clickable canvas (only in a browser with a Claude login): https://claude.ai/artifact/PqagUbqZUhZwfowsWBoXed

The files are written in the canvas "Design Component" format and do not run on their own in a browser.
They serve as a reference for layout, colours, spacing, texts and interactions:
markup between `<x-dc>` and `</x-dc>`, logic and sample data in the `Component` class at the end.
Do not take over: sample data, the placeholder QR code, the template format itself.
The published canvases may still show German texts; the files here are the English version.
