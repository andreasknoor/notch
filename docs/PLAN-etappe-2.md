# Plan Etappe 2: Auswertung und Desktop-Layout

Grundlage: `SPEC.md` (Abschnitte 3, 6, 7) und `prototype/prototype-b-responsive.dc.html`.
Alles rechnet lokal aus IndexedDB; keine Server- oder Neon-Auswirkung.

## Umfang
Zeiträume Woche/Monat/Quartal/Jahr/frei, Balken (gestapelt oder je Zähler), Kennzahlen,
Tabelle Zähler × Perioden, Kategoriesummen, Kalender-Heatmap, Berichtsansicht (Druck),
aggregierte CSV, Mobile-First-Layout mit Desktop-Stufen (700 px, 1040 px), Logo E.

## Auslegungen
- Woche/Monat zeigen 12 Perioden, Quartal 12, Jahr 5. Freier Zeitraum: Balken je Tag
  (bis 31 Tage), Woche (bis 26 Wochen), Monat (bis 3 Jahre), sonst Quartal.
- **Vorperiodenvergleich ist fair bei laufenden Perioden:** verglichen wird bis zum selben Tag
  der Vorperiode (Dienstag gegen Dienstag), nicht ein halber Zeitraum gegen einen ganzen.
- Durchschnitt: nur Perioden ab der ersten Zählung.
- Zielerreichung: erreichte Zielzeiträume (Tag/Woche/Monat) innerhalb des Zeitraums. Laufende
  zählen erst, wenn das Ziel erreicht ist. Es gilt das heutige Ziel.
- Archivierte Zähler bleiben in Auswertung und Bericht, wenn sie Daten im Zeitraum haben.
