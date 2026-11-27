# YouTube Deutsch – Live-Übersetzung

Browser-Erweiterung für **Chrome, Edge, Brave und Opera**. Du schaust YouTube ganz normal.
Bei englischen Videos ohne deutsche Tonspur übersetzt die Erweiterung automatisch ins
Deutsche und **spricht es mit einer deutschen Stimme**. Der englische Originalton wird
stummgeschaltet.

## Installation (2 Minuten)

1. Diesen Ordner `youtube-deutsch` auf deinen Computer laden (Repo als ZIP herunterladen und entpacken).
2. In Chrome `chrome://extensions` öffnen (in Edge: `edge://extensions`).
3. Oben rechts den **Entwicklermodus** einschalten.
4. **„Entpackte Erweiterung laden“** klicken und den Ordner `youtube-deutsch` auswählen.
5. YouTube öffnen (bzw. neu laden). Fertig.

## Benutzung

- Startest du ein englisches Video, wird es **automatisch** übersetzt. Unten rechts im Player
  leuchtet dann **DE** in Schwarz-Rot-Gold.
- Ein Klick auf **DE** schaltet zwischen deutscher Übersetzung und Originalton um.
  Per Klick lassen sich auch andere Sprachen (z. B. Spanisch) ins Deutsche übersetzen.
- Hat YouTube schon eine deutsche Tonspur oder ist das Video bereits deutsch, macht die
  Erweiterung nichts von selbst.
- Gibt es deutsche Untertitel vom Ersteller, werden diese vorgelesen (bessere Qualität).

Über das Erweiterungs-Symbol in der Browserleiste kannst du einstellen:

| Einstellung | Bedeutung |
|---|---|
| Automatisch | an/aus: automatisch bei englischen Videos |
| Originalton | 0 % = Originalsprache weg; z. B. 15 % = Musik/Geräusche leise im Hintergrund |
| Stimme / Tempo / Lautstärke | Wahl der deutschen Stimme, mit ▶ zum Probehören |
| Übersetzung | YouTube-Übersetzung (Standard) oder Chrome-Übersetzer auf dem Gerät (Chrome 138+, übersetzt ganze Sätze) |
| Deutsche Untertitel | zeigt zusätzlich den gesprochenen Text an |

**Tipp für die beste Stimme:** In **Microsoft Edge** gibt es kostenlos sehr natürliche
Stimmen („Microsoft Katja/Conrad Online (Natural)“). In Chrome klingt „Google Deutsch“ gut.

## So funktioniert es

1. Die Erweiterung liest die Untertitel des Videos (auch die automatisch erzeugten).
2. YouTube übersetzt sie ins Deutsche. Alternativ übernimmt das der Chrome-Übersetzer auf deinem Gerät.
3. Bruchstücke werden zu Sätzen zusammengefasst. Jeder Satz wird genau dann gesprochen,
   wenn er im Video vorkommt. Bei schnellen Sprechern spricht die Stimme automatisch schneller.
   Pause, Vor- und Zurückspulen sowie die Wiedergabegeschwindigkeit werden berücksichtigt.
4. Während Werbung läuft, ist der Ton normal.

Alles läuft lokal im Browser. Es gibt keinen Server, kein Konto und keine Kosten.

## Grenzen

- Funktioniert nur, wenn das Video Untertitel hat (auch automatische). Das trifft auf fast
  alle englischen Videos zu.
- Die Stimme ist eine Computerstimme. Es ist nicht die Original-Stimme des Sprechers.
- Bei 0 % Originalton sind auch Musik und Geräusche weg. Dafür den Regler etwas höher stellen.
- Nur für Desktop-Browser. Die YouTube-App auf Handy oder Fernseher wird nicht unterstützt.
