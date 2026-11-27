# YT Deutsch – Web-App

Eine App fürs Handy (und den PC), in der du YouTube-Videos suchst und anschaust.
**Englische Videos werden automatisch ins Deutsche übersetzt und von einer deutschen Stimme
vorgelesen.** Der englische Originalton wird dabei stummgeschaltet.

- Suche, Themen zum Entdecken, „Weiterschauen“-Verlauf
- YouTube-Link einfügen (auch `youtu.be/…` und Shorts) → Video öffnet sich direkt
- Schalter **„Deutsche Stimme“** unter jedem Video
- Deutsche Untertitel im Bild, Vollbild mit Untertiteln (Android)
- Einstellungen: Originalton-Lautstärke, Stimme, Tempo, Lautstärke
- Lässt sich wie eine App auf den Startbildschirm legen

## Starten (auf deinem PC)

Du brauchst [Node.js](https://nodejs.org) (Version 18 oder neuer). Zusätzliche Pakete sind nicht nötig.

```bash
cd youtube-deutsch-app
npm start
```

Danach zeigt das Fenster zwei Adressen an:

```
YouTube Deutsch läuft:  http://localhost:3000
Auf dem Handy (gleiches WLAN):  http://192.168.178.23:3000
```

Die zweite Adresse öffnest du auf dem Handy. Handy und PC müssen dafür im selben WLAN sein.

### Als App auf den Startbildschirm

- **iPhone (Safari):** Teilen-Knopf → „Zum Home-Bildschirm“
- **Android (Chrome):** Menü ⋮ → „Zum Startbildschirm hinzufügen“ bzw. „App installieren“

## Kostenlos online stellen (Render.com)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/laudisa01/kumo-matcha/tree/claude/practical-tesla-1fj1kt)

1. Auf den Knopf oben klicken und kostenlos mit dem GitHub-Konto bei Render anmelden.
2. Render liest die Datei `render.yaml` und schlägt den Dienst **yt-deutsch** (Plan „Free“) vor.
   Mit **„Apply“** bzw. **„Deploy Blueprint“** bestätigen.
3. Nach 2–3 Minuten erscheint die Adresse, z. B. `https://yt-deutsch.onrender.com`.
   Diese Adresse auf dem Handy öffnen.

Falls der Knopf nicht klappt, geht es auch von Hand: Render-Dashboard → **New → Web Service** → Repo
`kumo-matcha` wählen. Danach diese Werte eintragen:

- Branch: `claude/practical-tesla-1fj1kt`
- Root Directory: `youtube-deutsch-app`
- Build Command: `npm install`
- Start Command: `node server.js`
- Instance Type: **Free**

Beim kostenlosen Tarif „schläft“ die App nach 15 Minuten ohne Besucher ein.
Der erste Aufruf danach dauert deshalb etwa 1 Minute.

## Andere Anbieter

Die App ist ein kleiner Node-Server und kann z. B. bei Render, Railway, Fly.io oder auf einem
eigenen Server laufen. Ein `Dockerfile` liegt bei.

- Startbefehl: `node server.js`
- Port über die Umgebungsvariable `PORT`
- Für „Zum Startbildschirm“ mit vollem App-Gefühl braucht es **HTTPS**. Das bieten die
  genannten Anbieter automatisch.

**Wichtig:** YouTube blockiert manchmal Server in Rechenzentren („Bestätige, dass du kein Bot bist“).
Dann lädt die Übersetzung nicht. Am zuverlässigsten läuft die App deshalb zu Hause auf dem eigenen PC.
Optional kann man in der Umgebungsvariable `YT_COOKIES` die Cookies eines YouTube-Logins mitgeben.

## So funktioniert es

1. **Der Server** (`server.js`, `lib/`) sucht über die YouTube-eigene Schnittstelle nach Videos.
   Außerdem holt er die Untertitel eines Videos und lässt YouTube sie ins Deutsche übersetzen.
   Liefert YouTube keine Übersetzung, übersetzt ersatzweise Google Translate.
   Bruchstücke werden zu ganzen Sätzen zusammengefasst.
2. **Die App** (`public/`) spielt das Video mit dem offiziellen YouTube-Player ab.
   Jeder deutsche Satz wird genau dann mit der Sprachausgabe des Handys gesprochen, wenn er im
   Video vorkommt (`public/dub.js`). Bei schnellen Sprechern wird die Stimme automatisch schneller.
   Pause und Spulen werden erkannt.

Gibt es deutsche Untertitel vom Ersteller, werden diese statt der automatischen Übersetzung vorgelesen.

## Tests

```bash
npm test
```

Die Tests laufen gegen ein nachgebautes YouTube (`test/mock-youtube.js`) und prüfen Suche,
Untertitel, Übersetzung und den Ersatzweg.

## Grenzen

- Das Video braucht Untertitel. Fast alle englischen Videos haben zumindest automatische.
- Einige Videos dürfen nur direkt auf youtube.com laufen (vom Ersteller so eingestellt).
  Die App zeigt dann einen Link zu YouTube.
- Es ist eine Computerstimme. Am iPhone klingt sie besser, wenn du unter Einstellungen →
  Bedienungshilfen → Gesprochene Inhalte → Stimmen → Deutsch eine „Premium“- oder
  „Erweitert“-Stimme lädt.
- Ohne YouTube-Login: Abos und eigene Playlists gibt es in der App nicht.
