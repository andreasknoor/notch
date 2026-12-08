# Plan Etappe 1: MVP lokal

Grundlage: `SPEC.md` (Abschnitte 2, 3, 6, 7). Kein Server, kein Netzwerkzugriff zur Laufzeit.

## Umfang
Zähler, Kategorien, Zählen, Detail (inkl. Undo, Nachtragen, Notiz, Historie), Ziele, Archiv,
DE/EN, Dark Mode, PWA offline, JSON- und CSV-Export.

Nicht in Etappe 1: Auswertung und aggregierte CSV (Etappe 2), Sync und Outbox (Etappe 3),
Import, Drag & Drop, Ton, Playwright-Tests (Etappe 4).

## Schichten
- `src/domain/`: reine Logik ohne Browser-APIs (Zeit, ISO-Wochen, Aggregation, HLC, CSV), mit Unit-Tests
- `src/db/`: Dexie-Schema und alle Schreibzugriffe (jeder stempelt `updatedAt` per HLC)
- `src/i18n/`: JSON-Wörterbücher DE/EN
- `src/ui/`: Screens nach Prototyp A, Hash-Routing ohne Bibliothek

## Auslegungen, wo die Spec nichts festlegt
- „Letzte Zählung“ (Undo, Notiz) = zuletzt **erfasst**, nicht spätester Zeitpunkt.
  Dafür bekommt `CountEvent` zusätzlich `createdAt` (HLC).
- Ein Ereignis zählt zu dem Kalendertag, der in `at` steht (lokale Zeit beim Zählen).
- Tageswert = max(0, Summe der Deltas); Woche und Monat summieren diese Tageswerte.
- Nachtragen nur im Detail, keine Zeitpunkte in der Zukunft.
- Endgültig löschen: Löschmarkierung für Zähler und Ereignisse, Namen und Notizen werden geleert.
- CSV: Trennzeichen `;` bei Deutsch, `,` bei Englisch, UTF-8 mit BOM.
- Touch-Ziele und Kontrast aus der Spec gehen vor den Maßen des Prototyps.
