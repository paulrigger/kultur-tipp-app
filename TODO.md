# Kultur – To-do

## Wichtig: Job-Prompt anpassen (Paul)
Der geplante Claude-Task (Sonntags-Recherche) muss angepasst werden, sonst passt er nicht zu den neuen Funktionen.
- [ ] **Orte aus dem Sheet-Tab `Quellen` lesen** (Spalten: Quelle | Ort/Typ | Priorität). Nur diese Orte durchsuchen. Hinzugefügte oder entfernte Orte gelten ab dem nächsten Lauf.
- [ ] **Kategorie-Werte nur aus dem Tab `Kategorien` nehmen** (Spalten: Kategorie | Schlüsselwörter). Die Sparte so wählen, dass sie zu einem Schlüsselwort passt.
- [ ] **Pro Tipp die Detailseite der Veranstaltung** als `link` liefern, nicht die Übersichtsseite.
- [ ] **Pro Tipp das Veranstaltungsbild** als `bild_url` (Inbox, Spalte M) liefern. Kein Logo, kein Platzhalter.
- [ ] **Feedback-Tab lesen** (`Feedback`: id | termin | titel | sparte | venue | ort | preis | kategorie | bewertung | kommentar | bewertet_am). Daraus den Geschmack lernen: 👍 bzw. ✓ mögen, 👎 nicht. Kommentare beachten. Ortsnamen aus `Quellen` übernehmen, damit die App sie zuordnen kann.
- [ ] Datum ISO oder deutsch (`Sa. 29.11.2026 20:00`), VVK-Ende als `vvk_bis` (Spalte N).
- [ ] **Ticket-Link** (Inbox, Spalte R `ticket_url`): direkter Link zum Vorverkauf oder zur Kasse. Ohne Link erscheint kein Ticket-Knopf.
- [ ] **Preis** (Spalte H `preis`) immer ausfüllen, mit dem tatsächlichen Preis oder „frei“.
- [ ] **Spotify-Link** (Inbox, Spalte P `spotify_url`): direkter Link zum Interpreten oder Album. Ohne Link zeigt die App eine Suche.
- [ ] **YouTube-Link** (Inbox, Spalte Q `youtube_url`): direkter Link zu einem Video des Acts. Ohne Link zeigt die App eine Suche.
- [ ] Spalten P und Q in der Überschrift der Inbox-Zeile 1 ergänzen (`spotify_url`, `youtube_url`), falls der Tab älter ist.

## Offen (App)
- [ ] Logo exakt ersetzen: Eine Annäherung aus dem Screenshot ist eingebaut (`public/logo-mark.svg`, Icons, Kopfzeile). Die Originaldatei von Paul (SVG oder 1024-px-PNG) ersetzt sie.
- [ ] Anreicherung: Tipps ohne Bild nach einigen Tagen erneut prüfen.
- [ ] Testzeile in `Inbox` schreiben, um Import, Push und Badge end-to-end zu prüfen.
- [ ] Echte Bewertung im Tab `Feedback` prüfen.
- [ ] Oberfläche auf dem iPhone prüfen (Menü, Kategorien, Karte, Merkliste mit Kalender, Plakat, Highlights, Profil).
- [ ] Push auf dem iPhone aktivieren und Testnachricht prüfen.

## Erledigt (Auswahl)
- Sheet-Sync, Migration, Inbox-Import, Feedback-Spiegel, Profil- und Quellen-Spiegel.
- Auto-Deploy über lokales Repo `~/git/kultur.git` und Timer (5 Min.), mit Tests vor dem Neustart.
- Merkliste mit Kalender, Kategorien, Karte, Archiv, Filter im Menü, Plakat-Detail, Highlights.
- Veranstalter-Logos, Orte und Kategorien in der App verwaltbar.
