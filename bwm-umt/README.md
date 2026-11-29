# BWM Umweltmesstechnik – Website

Neugestaltung von bwm-umt.com im Stil des Framer-Templates „STRUKT“. Statisches HTML/CSS/JS: kein Framework, kein CMS.
Alle Texte, Fotos, Kontaktdaten und Rechtstexte stammen von der bisherigen Website.

## Seiten
`index` (Home) · `ueber-uns` · `leistungen` · `team` · `karriere` · `aktuelles` · `downloads` · `kontakt` · `impressum` · `datenschutz`

## Bearbeiten
Inhalte **nicht** in den `*.html` im Hauptordner ändern, denn diese werden erzeugt. Stattdessen:

- Seiteninhalte: `src/pages/*.html`
- Header, Footer, Kontaktformular, News-Karten: `src/partials/*.html`
- Design: `assets/css/style.css` (Farben als Variablen oben, z. B. `--accent`)

Danach neu bauen und lokal ansehen:

```bash
python3 build.py
python3 -m http.server 8000   # http://localhost:8000
```

## Kontaktformulare
Ohne Server öffnen die Formulare das E-Mail-Programm mit vorausgefüllter Nachricht an info@bwm-umt.com.
Für echten Versand ein `data-endpoint="https://…"` (z. B. Formspree) am `<form>` in `src/partials/cta.html`
bzw. `src/pages/karriere.html` ergänzen.

## Schriften
Selbst gehostet (keine Google-Fonts-Abfrage): Switzer (Fontshare, ITF Free Font License), IBM Plex Mono und Inter (SIL OFL).
