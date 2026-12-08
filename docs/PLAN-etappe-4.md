# Plan Etappe 4: Feinschliff

Grundlage: `SPEC.md` (Abschnitte 3 und 7).

## Umfang
Import des JSON-Backups, Sortieren per Drag & Drop, Klick-Ton, Performance, Playwright-Tests.

## Auslegungen
- **Import** führt über die IDs zusammen wie der Sync: Der neuere Stand gewinnt. Seit dem Backup Geändertes
  oder Gelöschtes wird nicht zurückgesetzt. Eine fehlerhafte Datei wird als Ganzes abgelehnt. Sprache und
  Darstellung werden nur auf einem Gerät ohne eigene Einstellung übernommen.
- **Sortieren** innerhalb einer Kategorie, per Griff oder (für Tastatur und VoiceOver) per Pfeilknöpfen.
  Die Kategorie wechselt man weiterhin im Zähler selbst. Geschrieben werden nur verschobene Zähler.
- **Klick-Ton** nur beim Hochzählen, standardmäßig aus, gilt je Gerät und wird nicht gesynct.
- **Performance:** Ein Tap erscheint sofort, das erneute Lesen aller Zählungen läuft danach.
  Gemessen mit vierfach gedrosselter CPU und 50.000 Zählungen: Tap 764 ms → 17 ms, Start rund 0,9 s.

## Neon
Keine Änderung an API oder Sync-Takt. Import und Sortieren landen wie jede Änderung in der Outbox und
werden gebündelt gesendet; ein großer Import braucht je 5000 Datensätze einen Request.
