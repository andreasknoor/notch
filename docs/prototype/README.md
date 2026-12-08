# Design-Referenz

Gewählt: **Prototyp A „Farbliste“** (8.12.2026).

- `prototype-a-mobile.dc.html`: Handy-UI (Zählerliste nach Kategorie, Detail, Auswertung, Sync & Daten), 390×844.
- `prototype-desktop-insights.dc.html`: Auswertung am Desktop (Seitenleiste zum Zählen, Verlauf, Tabelle, Kategorien).
  Das Layout mit Seitenleiste ist **überholt**, siehe nächster Punkt.
- `prototype-b-responsive.dc.html` (**maßgeblich für das Layout**, abgenommen 8.12.2026): Mobile-First, ab 700 px
  Navigation oben und Kachelraster, ab 1040 px Detail als Spalte rechts; Auswertung und Bericht.
  Klickbar: https://claude.ai/artifact/46KgZvBtL29ku584cTPqLG
  Abweichend davon gilt (8.12.2026): Kopfleiste mit Logo und DE/EN-Schalter auf jedem Bildschirm, auch am Handy;
  in der Auswertung ein Dropdown statt der Zähler-Chips.
- Klickbarer Canvas (nur im Browser mit Claude-Login): https://claude.ai/artifact/PqagUbqZUhZwfowsWBoXed

Die Dateien sind im „Design Component“-Format des Canvas geschrieben und laufen nicht eigenständig im Browser.
Sie dienen als Referenz für Layout, Farben, Abstände, Texte (DE/EN) und Interaktionen:
Markup zwischen `<x-dc>` und `</x-dc>`, Logik und Beispieldaten in der Klasse `Component` am Ende.
Nicht übernehmen: Beispieldaten, Platzhalter-QR-Code, das Template-Format selbst.

`../reference/` enthält Screenshots des Vorbilds („Counter, Klickzähler“ von Mikrasya) nur zur Orientierung.
