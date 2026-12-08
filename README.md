# Notch

Kostenlose, werbefreie PWA zum Zählen beruflicher Dinge. Konzept: `docs/SPEC.md`.

## Entwickeln

```sh
npm install
npm run dev       # Entwicklungsserver, inkl. lokaler Sync-API (eingebettetes Postgres in .dev-db/)
npm test          # Unit-Tests (Vitest)
npm run e2e       # Browser-Tests (Playwright); einmalig vorher: npx playwright install chromium webkit
npm run build     # Typprüfung und Produktions-Build nach dist/
npm run preview   # Build lokal ansehen, inkl. Service Worker
```

Zum Testen des Sync lokal: die App in zwei Browser-Profilen (oder einem privaten Fenster) öffnen.

## Stand
Etappen 1 bis 4 sind umgesetzt (lokal, Auswertung, Sync, Feinschliff), siehe `docs/PLAN-etappe-*.md`.
Live: https://notch.andreasknoor.com (ein Push auf `main` deployt automatisch).
Ohne eingeschalteten Sync spricht die App mit keinem Server.

## Deployment (Vercel Hobby)
1. **Neon:** eigenes Projekt, Region Frankfurt, Compute min = max = 0,25 CU. Connection-String nach `.env.local`
   (Vorlage: `.env.example`), dann einmalig `npm run db:setup`.
2. **Upstash:** Redis-Datenbank im Free-Plan, Region Frankfurt; REST-URL und -Token.
3. **Vercel:** Projekt anlegen, die drei Variablen aus `.env.example` setzen, deployen. `vercel.json` legt die
   Region `fra1` fest.

## Neon-Verbrauch prüfen (Zielwert unter 5 CU-h im Monat)
Neon-Konsole → Projekt → **Monitoring / Usage**: „Compute“ zeigt die verbrauchten CU-Stunden des Monats.
Im Diagramm der Compute-Aktivität ist jeder Block ein Weckvorgang; an einem normalen Tag sollten es höchstens
10 sein. Ein Weckvorgang kostet rund 0,02 CU-h. Deutlich höhere Werte deuten auf eine Verletzung von
Spec, Abschnitt 5a hin (die Simulation dazu ist `tests/acceptance.test.ts`).
