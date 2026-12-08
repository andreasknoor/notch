# Notch

Notch ist eine kostenlose, werbefreie PWA zum Zählen beruflicher Dinge (Kundeninterviews, Onboarding-Calls, positive Momente …) mit Auswertung auf Handy und Desktop.

**Maßgeblich ist `docs/SPEC.md`.** Das Design folgt `docs/prototype/` (Prototyp A). Bei Widersprüchen gilt die Spec. Offene Fragen stellst du, statt zu raten.

## Feste Regeln
- **Nur PWA:** eine Codebasis für iPhone (Homescreen-PWA) und Desktop-Browser. Kein nativer Code, kein App Store, keine Widgets.
- **Offline-first:** IndexedDB (Dexie) ist die Quelle der Wahrheit. Auswertungen, Berichte und Exporte rechnen ausschließlich lokal.
- **Ohne Account nutzbar:** Sync ist optional und läuft über einen Sync-Key (siehe Spec, Abschnitt 4). Keine Ende-zu-Ende-Verschlüsselung.
- **Minimale Neon-Compute-Zeit ist verbindliches Design-Ziel** (Spec, Abschnitt 5a): kein Polling, keine Cronjobs, keine Keep-alives gegen Neon. Sync wird gebündelt, „nichts geändert“ darf Neon nie wecken, und jeder Sync ist ein Request mit einer Transaktion. Jede Änderung an API oder Sync muss das einhalten. Weise im PR darauf hin, wie sie sich auf die Weckvorgänge auswirkt.
- **Hosting:** Vercel Hobby (Free). Datenbank: Neon Free in einem eigenen Projekt, Region Frankfurt, 0,25 CU. Keine kostenpflichtigen Dienste.
- **UI auf Deutsch und Englisch:** Keine hart codierten Texte, alles über die i18n-Wörterbücher. Datum und Zahlen über `Intl`.
- **Barrierefreiheit:** Touch-Ziele mindestens 44 px, Kontrast nach WCAG AA, echte `<button>`-Elemente.
- Kein Tracking, keine Analytics, keine Werbung.

## Stack (Vorschlag aus der Spec)
Vite + React + TypeScript, Dexie, vite-plugin-pwa, Vercel Functions (`/api`), `@neondatabase/serverless` (HTTP-Treiber), Vitest, Playwright.

## Vorgehen
Umsetzung in den Etappen aus Spec, Abschnitt 7. Beginne mit Etappe 1 (MVP lokal, ohne Server). Die Logik (Aggregation nach Perioden, ISO-Wochen, Merge/HLC) bekommt Unit-Tests.
