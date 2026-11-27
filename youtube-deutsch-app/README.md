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

## Im Internet bereitstellen (von überall erreichbar)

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
