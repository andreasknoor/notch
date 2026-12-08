# Plan Etappe 3: Sync

Grundlage: `SPEC.md` (Abschnitte 4, 5, 5a). Entschieden am 8.12.2026: automatisch höchstens alle
2 Stunden senden; Key mit 80 Bit; Änderungszähler in Upstash Redis.

## Umfang
Key erzeugen, verbinden (Text, QR, Link), `POST /api/sync` und `DELETE /api/sync`, Neon-Schema,
Outbox, Merge per HLC, Key erneuern, Sync beenden.

## Auslegungen
- Konten entstehen nur beim Einschalten (`create`). Ein vertippter Key legt nichts an.
- Nach einem Fehlschlag nächster automatischer Versuch frühestens nach 15 Minuten.
- Sehr große Bestände werden in Blöcken zu 5000 übertragen (mehrere Requests beim ersten Upload).
- Die Antwort lässt nur das weg, was derselbe Request gerade geschickt hat.
- Kontogrenzen werden über Zähler in Redis geprüft (keine Aggregation in Postgres); ein einzelner
  Block kann die Grenze überschreiten.
- Sprache und Darstellung werden mitgesynct (Entität `settings`).
- Beispieldaten des Entwicklungsservers werden nie übertragen.

## Offen
- Aufräumen inaktiver Konten (Spec 5a, Regel 9): nicht umgesetzt, solange nicht feststeht, ab wann ein
  Konto als inaktiv gilt. Geräte, die nur „nichts Neues“ erfahren, berühren `last_seen_at` nicht.
- ~~Kein Schutz gegen massenhaftes Anlegen von Konten~~ → nachgerüstet am 8.12.2026 (siehe Spec, Abschnitt 4).
  Nicht abgedeckt: gezieltes Vollschreiben des Neon-Speichers über selbst angelegte Konten.
