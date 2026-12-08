# Notch – Konzept (Entwurf v0.2)

Stand: 8. Dezember 2026 · App-Name: **Notch** · Grundlage für die spätere Umsetzung in Claude Code

## 1. Ziel

Eine kostenlose, werbefreie Web-App (PWA), mit der Andreas berufliche (und optional private) Dinge zählt, z. B. Kundeninterviews, Onboarding-Calls oder positive Momente, und diese Zahlen später auswertet: für sich selbst und als Datengrundlage für berufliche Gespräche.

- Eine Codebasis für iPhone (als installierte PWA vom Homescreen) und Desktop-Browser.
- Kein nativer Code, kein App Store, keine Widgets.
- Funktioniert ohne Account auf einem Gerät. Sync über mehrere Geräte ist optional und läuft über einen Sync-Key.
- Hosting im Vercel Free-Tier (Hobby).
- UI auf Deutsch und Englisch.

### Nicht-Ziele (v1)
Erinnerungen und Push, Widgets und Deep-Link-Shortcuts, Serien und Streaks, andere Werttypen (Dauer, Bewertung), Teamfunktionen und geteilte Zähler, Ende-zu-Ende-Verschlüsselung, App-Sperre und PIN.

## 2. Begriffe und Datenmodell

Jeder Klick wird als **Ereignis** mit Zeitstempel gespeichert. Summen für Heute, Woche, Monat und so weiter werden immer daraus berechnet. Zähler werden nie zurückgesetzt.

```ts
type Category = { id: string; name: string; order: number; updatedAt: string; deleted?: boolean }

type Counter = {
  id: string            // UUID
  name: string
  color: string         // aus fester, kontrastgeprüfter Palette
  categoryId?: string   // optional, höchstens eine Kategorie
  step: number          // Standard 1
  goal?: { period: 'day' | 'week' | 'month'; target: number }
  archived: boolean
  order: number
  updatedAt: string     // HLC-Zeitstempel für Merge
  deleted?: boolean     // Löschmarkierung (nur aus dem Archiv)
}

type CountEvent = {
  id: string            // UUID, auf dem Gerät erzeugt
  counterId: string
  at: string            // Zeitpunkt der Zählung (ISO inkl. Zeitzonen-Offset), nachtragbar
  delta: number         // +step oder −1
  note?: string         // optional
  updatedAt: string
  deleted?: boolean
}

type Settings = { lang: 'de' | 'en'; theme: 'system' | 'light' | 'dark'; weekStart: 1 }
```

- Undo entfernt das letzte Ereignis des Zählers (Löschmarkierung).
- −1 erzeugt ein Ereignis mit delta −1. Ein Tageswert wird nie negativ.
- Nachtragen: Datum und Uhrzeit wählen. Einzelne Ereignisse lassen sich in der Historie bearbeiten oder löschen.
- Die Woche beginnt am Montag, mit Kalenderwochen nach ISO 8601. Maßgeblich ist die lokale Zeitzone des Geräts zum Zeitpunkt der Zählung.

## 3. Funktionen v1

### Zählen
- Liste aller aktiven Zähler, gruppiert nach Kategorie (einklappbar, mit Zwischensumme). Zähler ohne Kategorie stehen unter „Ohne Kategorie“.
- **Ein Tap auf den Zähler = +Schrittweite.** Ein separater Pfeil öffnet das Detail.
- Umschalter für die angezeigte Zahl: Heute / Woche / Monat.
- Kurzes visuelles Feedback (Animation), optional ein Klick-Ton. Vibration gibt es auf dem iPhone nicht verlässlich.
- Detail: große Zahl, +1, −1, Undo, Nachtragen, Notiz zur letzten Zählung, letzte Zählungen, Fortschritt zum Ziel.
- Zähler anlegen, bearbeiten (Name, Farbe, Kategorie, Schrittweite, Ziel), sortieren (Drag & Drop), archivieren, aus dem Archiv endgültig löschen.

### Auswertung
- Zeiträume: Woche, Monat, Quartal, Jahr und ein freier Zeitraum.
- Ansichten: Balken pro Periode (einzeln oder gestapelt), Vergleich mit der Vorperiode in %, Summen pro Kategorie, Kalender-Heatmap pro Zähler und eine Tabelle Zähler × Perioden.
- KPIs: Summe, Durchschnitt pro Periode, stärkste Periode, Veränderung zur Vorperiode, Zielerreichung.
- Am Handy stehen die Inhalte untereinander, am Desktop als breites Dashboard (siehe Prototyp „Auswertung am Desktop“).
- **Berichtsansicht** (Monat oder Quartal), druckoptimiert, sodass man sie über „Drucken“ als PDF speichern kann. Gedacht für berufliche Gespräche.

### Export und Backup
- CSV: eine Zeile pro Ereignis (Datum, Uhrzeit, Zähler, Kategorie, Delta, Notiz) sowie eine aggregierte CSV des gewählten Zeitraums.
- JSON: vollständiges Backup, das sich wieder importieren lässt (beim Import werden die Daten über die IDs zusammengeführt).

### Sprache und Darstellung
- DE und EN. Die Sprache folgt anfangs dem Browser und ist in den Einstellungen umschaltbar. Texte liegen in einfachen JSON-Wörterbüchern.
- Datums- und Zahlenformate über `Intl`.
- Dark Mode folgt dem System und ist zusätzlich manuell umschaltbar.
- Touch-Ziele mindestens 44 px, Kontrast nach WCAG AA, Zählerfarben aus einer geprüften Palette.

## 4. Identität und Sync

### Grundsatz
- **Standard:** Alles liegt lokal in IndexedDB. Es gibt keinen Account, keinen Key und keinen Serverkontakt.
- **Sync aktivieren:** Die App erzeugt einen zufälligen Sync-Key mit 80 Bit Zufall, Format `N-4F9K-QM2X-7HDR-PW3C` (Crockford-Base32, ohne verwechselbare Zeichen) und lädt den lokalen Stand hoch.
- Der Key *ist* die Identität. Wer ihn kennt, hat Zugriff. Der Server speichert nur `SHA-256(key)` als Konto-ID, nie den Key selbst.

### Ein weiteres Gerät verbinden (drei Wege)
1. **QR-Code** scannen (Handy ↔ Handy, Desktop → Handy).
2. **Key als Text** kopieren und auf dem anderen Gerät einfügen oder eintippen. Das ist der Weg für zwei Rechner.
3. **Link teilen**: `https://<app>/connect#k=N-…`. Der Key steht im Fragment und geht deshalb nicht an den Server oder in Logs. Gedacht für AirDrop, Mail an sich selbst oder einen Passwortmanager.

Beim Verbinden fragt die App, ob die lokalen Daten des neuen Geräts mit dem Sync-Konto **zusammengeführt** oder **verworfen** werden sollen.

### Key-Verwaltung
- Jedes verbundene Gerät kann den Key jederzeit wieder anzeigen.
- Die App empfiehlt, den Key im Passwortmanager zu speichern, und erinnert einmalig daran.
- **Key erneuern:** Es entsteht ein neues Konto mit denselben Daten, das alte wird gelöscht. Alle anderen Geräte müssen neu verbunden werden. Das ist auch der Weg, wenn ein Gerät verloren geht.
- **Sync beenden:** Das Gerät wird getrennt. Optional werden dabei die Serverdaten gelöscht.
- Bei Verlust des Keys gibt es keine Wiederherstellung über den Server. Ein noch verbundenes Gerät oder ein JSON-Backup reicht aber aus.
- Keine Ende-zu-Ende-Verschlüsselung (bewusst weggelassen). Die Daten liegen im Klartext in der Datenbank, verschlüsselt sind nur die Übertragung (TLS) und die Ablage beim Datenbankanbieter.

### Sync-Protokoll
- Offline-first: Jede Änderung landet zuerst lokal und in einer Outbox.
- Gesynct wird **ohne Polling**: beim Start bzw. beim Wechsel in den Vordergrund (höchstens alle 15 min), nach lokalen Änderungen gebündelt (2 min Verzögerung, **automatisch höchstens alle 2 h**), beim Wechsel in den Hintergrund (`visibilitychange` + `fetch(..., {keepalive: true})`) und manuell über „Jetzt synchronisieren“. Details siehe Abschnitt 5a.
- `POST /api/sync` mit Header `Authorization: Bearer <key>` und Body `{ cursor, changes[] }`. Die Antwort ist `{ cursor, changes[] }`, also alle Änderungen anderer Geräte seit dem Cursor.
- Merge pro Datensatz nach dem Prinzip „letzte Änderung gewinnt“ über einen Hybrid Logical Clock (`updatedAt`). Ereignisse werden praktisch nur angehängt, deshalb entstehen fast nie echte Konflikte. Löschungen bleiben als Löschmarkierung erhalten.
- Grenzen pro Konto, damit das Free-Tier reicht: z. B. höchstens 200 Zähler, 200.000 Ereignisse und 60 Requests pro Minute.
- Schutz gegen Missbrauch von außen (8.12.2026): höchstens 60 Requests pro Minute und IP (nur im Arbeitsspeicher, nichts wird gespeichert), höchstens 20 dem Server unbekannte Keys pro Tag insgesamt, und Neon wird an höchstens 40 Fünf-Minuten-Fenstern pro Tag überhaupt benutzt. Darüber antwortet die API mit `429`, die Daten bleiben lokal.

## 5. Technik

| Bereich | Vorschlag |
|---|---|
| Frontend | Vite + React + TypeScript |
| Lokale Daten | IndexedDB über Dexie |
| PWA | vite-plugin-pwa (Workbox): Manifest, Offline-Cache, Update-Hinweis |
| Diagramme | leichtgewichtige Bibliothek (z. B. Chart.js oder uPlot) oder eigene SVG-Balken |
| i18n | eigene kleine Lösung mit JSON-Wörterbüchern + `Intl` |
| Backend | Vercel Functions (`/api/*`, Node runtime), Region Frankfurt (`fra1`) |
| Datenbank | Neon Postgres (Free), **eigenes Neon-Projekt**, Region EU (Frankfurt), Compute fest auf 0,25 CU. Zusätzlich ein kleiner Änderungszähler außerhalb von Neon (siehe 5a) |
| Tests | Vitest (Logik: Aggregation, Merge), Playwright (Kernflüsse) |

Warum nicht Supabase Free: Projekte werden nach etwa 7 Tagen ohne Aktivität pausiert (https://supabase.com/docs/guides/platform/free-project-pausing). Für eine App, die vielleicht nur ein Gerät synct, ist das unpraktisch.

### Datenbankschema (Server)
```sql
accounts(id text primary key,            -- sha256(key)
         created_at timestamptz, last_seen_at timestamptz)
changes(seq bigserial primary key,
        account_id text references accounts on delete cascade,
        entity text,                       -- 'counter' | 'category' | 'event' | 'settings'
        entity_id text, updated_at text,   -- HLC
        payload jsonb, device_id text)
-- Index: (account_id, seq); eindeutig: (account_id, entity, entity_id) → Upsert, nur wenn updated_at neuer
```

### Hinweise zum Free-Tier
- Vercel Hobby ist für persönliche, nicht-kommerzielle Nutzung gedacht. Für ein privates Produktivitätswerkzeug passt das.
- Neon Free bietet 0,5 GB Speicher. Ein Ereignis braucht rund 200 Byte, das reicht also für Millionen Zählungen.
- Kein Tracking, keine Analytics, keine Cookies. Der Server speichert nur den Key-Hash und die Daten.

## 5a. Design-Ziel: minimale DB-Compute-Zeit (verbindlich)

Andreas nutzt das Neon Free-Tier auch für andere Projekte, und die knappe Ressource ist die **Compute-Zeit**. Jede Entscheidung in Client, API und Datenbank muss deshalb die Neon-Compute-Zeit minimieren. Das hat Vorrang vor Komfort wie Echtzeit-Sync.

**Warum Weckvorgänge teuer sind:** Neon Free bietet 100 CU-Stunden pro Projekt und Monat. Ein Compute schläft erst nach 5 Minuten ohne Aktivität wieder ein, und dieser Wert ist im Free-Tier nicht änderbar (https://neon.com/faqs/free-plan-limits-and-quotas). Jede einzelne Abfrage nach einer Ruhephase kostet also mindestens etwa 5 Minuten × 0,25 CU ≈ 0,02 CU-h. Teuer ist nicht die Dauer einer Abfrage, sondern **jedes Aufwecken**. Daraus folgen diese Regeln:

1. **Eigenes Neon-Projekt** für diese App, damit sie ein eigenes Kontingent von 100 CU-h hat und die anderen Projekte nicht belastet (sofern das Free-Konto noch ein Projekt zulässt). Compute-Größe min = max = 0,25 CU, kein Autoscaling nach oben.
2. **Kein Polling, keine Cronjobs, keine Health-Checks und keine Keep-alive-Pings gegen Neon.** Auch keine Analytics, Logs oder Sessions in der DB.
3. **Lokal ist die Wahrheit:** Die App liest und rechnet ausschließlich aus IndexedDB. Auswertungen, Berichte und Exporte erzeugen nie Serverlast.
4. **Bündeln statt einzeln senden:** Klicks sammeln sich in der Outbox. Automatisch wird **höchstens alle 2 Stunden** gesendet (frühestens 2 Minuten nach der letzten Änderung bzw. beim Wechsel in den Hintergrund); manuell jederzeit. (Entschieden 8.12.2026: Ohne diese Grenze wäre das Abnahmekriterium nicht erreichbar.) Ein Sync-Vorgang ist genau **ein** HTTP-Request und genau **eine** DB-Transaktion (Push und Pull zusammen).
5. **„Nichts geändert“ weckt Neon nie:** Pro Konto liegt die aktuelle Änderungsnummer (`seq`) in einem Speicher ohne Compute-Abrechnung, z. B. Upstash Redis Free (500.000 Befehle pro Monat) oder Vercel Edge Config. Die API vergleicht den Cursor des Clients damit. Gibt es weder etwas zu senden noch zu holen, antwortet sie `204`, ohne Neon zu berühren. Beim Öffnen der App auf einem zweiten Gerät wird Neon also nur geweckt, wenn es dort wirklich etwas Neues gibt.
6. **Drosselung beim Öffnen:** Ein Pull beim Start oder im Vordergrund erfolgt höchstens alle 15 Minuten pro Gerät (manuell jederzeit).
7. **Schlanke Abfragen:** Es gibt nur zwei Statements pro Sync, einen Bulk-Upsert (`INSERT ... ON CONFLICT ... WHERE excluded.updated_at > changes.updated_at`) und einen Index-Range-Select `WHERE account_id = $1 AND seq > $2 LIMIT 5000`. Keine Aggregationen auf dem Server, kein ORM mit Zusatzabfragen, keine Migrationen zur Laufzeit.
8. **Verbindungen:** Der Neon-Serverless-Treiber über HTTP (`@neondatabase/serverless`, `neon()`) ohne Connection-Pool und ohne offene Verbindungen.
9. **Konten-Wartung ohne Cron:** Inaktive Konten werden nicht per Zeitplan aufgeräumt, sondern höchstens gelegentlich beim nächsten echten Sync (z. B. bei 1 % der Requests) mit erledigt.
10. **Messbar machen:** In der Projektbeschreibung wird festgehalten, wie der Verbrauch im Neon-Dashboard geprüft wird. Zielwert: unter 5 CU-h pro Monat bei normaler Nutzung durch eine Person mit zwei bis drei Geräten.

**Abnahmekriterium:** Ein Tag mit 30 Zählungen auf einem Gerät und gelegentlichem Öffnen des zweiten Geräts führt zu höchstens 10 Neon-Weckvorgängen.

**Entschieden (8.12.2026): Sync-Speicher ist Neon.** Postgres in einem eigenen Neon-Projekt ist die Datenbasis. Der Änderungszähler (Regel 5) liegt in einem Speicher ohne Compute-Abrechnung (Upstash Redis Free oder Vercel Edge Config), damit Neon nur bei echten Änderungen geweckt wird. Upstash Redis als alleiniger Speicher ist damit verworfen.

## 6. Screens
1. **Zähler** (Startscreen): farbige Liste nach Kategorie, wie in Prototyp A.
2. **Zähler-Detail:** Zählen, Undo, Nachtragen, Notiz, Historie.
3. **Zähler bearbeiten / neu**
4. **Auswertung:** Handy und Desktop.
5. **Bericht** (Druckansicht)
6. **Einstellungen:** Sprache, Theme, Kategorien verwalten, Archiv, Sync & Daten (Key, QR, Verbinden, Export/Import).

## 7. Umsetzung in Etappen
1. **MVP lokal:** Zähler, Kategorien, Zählen, Detail, Ziele, Archiv, DE/EN, Dark Mode, PWA offline, JSON/CSV-Export.
2. **Auswertung:** Perioden, Diagramme, Tabelle, Heatmap, Vorperiodenvergleich, Berichtsansicht.
3. **Sync:** Key erzeugen, verbinden über QR, Text oder Link, Sync-API, Neon, Key erneuern und Sync beenden.
4. **Feinschliff:** Import, Drag & Drop, Ton-Feedback, Performance, Playwright-Tests.

## 8. Offene Punkte
- ~~Wahl der UI-Richtung~~ → **Prototyp A (Farbliste)** ist gewählt.
- ~~Speicher für den Sync~~ → **Neon** + Änderungszähler (siehe 5a).
- ~~App-Name~~ → **Notch** (8.12.2026).
- ~~Ab wann werden inaktive Sync-Konten gelöscht (5a)?~~ → **Vorerst gar nicht (8.12.2026).**
- ~~Soll die Desktop-Startseite auch zählen?~~ → **Ja (8.12.2026).** Zählen ist auch am Desktop die Hauptfunktion. Die Auswertung ist dort als gleichwertige Funktion sichtbar und direkt aufrufbar.
- ~~Nachtragen auch als Long-Press in der Liste?~~ → **Nein (8.12.2026)**, nur per Datumsauswahl im Detail.
