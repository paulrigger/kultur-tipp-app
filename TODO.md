# Kultur – To-do

## Auf Pauls Seite
- [ ] **iPhone prüfen:** Menü, Kategorien mit Filter, Karte, Merkliste mit Kalender, Plakat, Highlights, Einstellungen. Besonders Wischen zum Ausblenden und Bildgrößen in der Liste.
- [ ] **Push aktivieren:** Einstellungen → „Benachrichtigungen aktivieren“, dann „Testnachricht“.
- [ ] **Logo-Originaldatei** liefern (SVG oder 1024-px-PNG). Ersetzt die Annäherung in `public/logo-mark.svg`.
- [ ] **Pi-Passwort ändern** (`passwd`), Standard-Passwort für `pi` ist noch gesetzt.
- [ ] **Testzeile in `Inbox`** freigeben, damit Import, Push und Badge end-to-end geprüft werden.

## Job „Kulturtipps Wochenvorschau“ (Task läuft alle 3 Tage)
- [x] Prompt aktualisiert: Orte (`Quellen`), Kategorien, Feedback lesen, Inbox A:R, Preis, Ticket-, Spotify- und YouTube-Link.
- [ ] Ersten Lauf prüfen: kommen die Zeilen in `Inbox` richtig an?
- [ ] Überschriften P1, Q1, R1 im Tab `Inbox` prüfen (`spotify_url`, `youtube_url`, `ticket_url`).

## Offen (App)
- [ ] Anreicherung: Tipps ohne Bild nach einigen Tagen erneut prüfen (Neuversuch noch nicht gebaut).
- [ ] Echte Bewertung im Tab `Feedback` prüfen.
- [ ] Logos für die 5 Orte ohne Logo: Eigene Logo-Quelle suchen oder bei Initialen bleiben.

## Erledigt (Auswahl)
- Sheet-Sync, Migration, Inbox-Import, Feedback-, Profil-, Quellen- und Kategorien-Spiegel.
- Auto-Deploy über `~/git/kultur.git` und Timer (5 Min.), mit Tests vor dem Neustart.
- Merkliste mit Kalender, Kategorien mit klickbarem Filter, Karte, Archiv, Plakat-Detail, Highlights.
- Ausblenden per Wischen („Nicht interessant“, mit Rückgängig).
- Veranstalter-Logos (17 von 23 Orten, SVG/ICO/PNG), Einstellungen mit Orten und Kategorien.
- Update-Overlay „Neu in Kultur“ je Version, Ticket-Link, Spotify/YouTube-Suche.
- Textbereinigung: HTML-Codes, „null“, Preis nur wenn vorhanden.
