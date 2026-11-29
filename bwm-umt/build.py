#!/usr/bin/env python3
"""Baut die statischen Seiten der BWM-Website.

Quellen:  src/pages/*.html   (Seiteninhalt, beginnt mit <!--meta {...}-->)
          src/partials/*.html (Header, Footer, Kontaktbox …)
Ausgabe:  *.html im Ordner bwm-umt/

Platzhalter:
  {{> name}}     bindet src/partials/name.html ein
  {{arrow}}      Pfeil-Icon (doppelt, für die Hover-Animation)
  {{i:name}}     einzelnes Icon (mail, phone, ext, pin, download, clock, ...)
  {{title}} {{description}} {{canonical}}  Seitenmetadaten

Aufruf:  python3 build.py
"""
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / "src"
SITE_URL = "https://bwm-umt.com/"

ICONS = {
    "arrow": '<path d="M2 7h10M8 3l4 4-4 4" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    "ext": '<path d="M4 10 10 4M5 4h5v5" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    "mail": '<rect x="1.5" y="3" width="11" height="8" rx="1.5" stroke="currentColor" stroke-width="1.3" fill="none"/><path d="m2 4 5 3.6L12 4" stroke="currentColor" stroke-width="1.3" fill="none" stroke-linejoin="round"/>',
    "phone": '<path d="M4.6 1.8 3 2.1c-.9.2-1.4 1-1.2 1.9.9 4 4 7.1 8 8 .9.2 1.7-.3 1.9-1.2l.3-1.6-2.6-1.2-1.2 1.2c-1.6-.7-2.8-1.9-3.5-3.5l1.2-1.2z" stroke="currentColor" stroke-width="1.3" fill="none" stroke-linejoin="round"/>',
    "pin": '<path d="M7 12.6s4.2-3.8 4.2-7A4.2 4.2 0 0 0 2.8 5.6c0 3.2 4.2 7 4.2 7z" stroke="currentColor" stroke-width="1.3" fill="none"/><circle cx="7" cy="5.6" r="1.5" stroke="currentColor" stroke-width="1.3" fill="none"/>',
    "download": '<path d="M7 1.8v7.4M3.8 6.2 7 9.4l3.2-3.2M2 12.2h10" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    "clock": '<circle cx="7" cy="7" r="5.4" stroke="currentColor" stroke-width="1.3" fill="none"/><path d="M7 4v3.2l2 1.3" stroke="currentColor" stroke-width="1.3" fill="none" stroke-linecap="round"/>',
    "leaf": '<path d="M2.5 11.5C2 6 5.5 2.5 11.8 2.2c.3 6.3-3.2 9.8-8.7 9.3M2.5 11.5 8 6" stroke="currentColor" stroke-width="1.3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    "users": '<circle cx="5" cy="4.6" r="2" stroke="currentColor" stroke-width="1.3" fill="none"/><path d="M1.6 11.6c.4-2 1.8-3.2 3.4-3.2s3 1.2 3.4 3.2M9.4 2.8a2 2 0 0 1 0 3.7M10.4 8.6c1 .4 1.8 1.4 2 3" stroke="currentColor" stroke-width="1.3" fill="none" stroke-linecap="round"/>',
    "cap": '<path d="m1.5 5.2 5.5-2.6 5.5 2.6L7 7.8zM3.8 6.4v3c1.9 1.6 4.5 1.6 6.4 0v-3M12.5 5.2v3.6" stroke="currentColor" stroke-width="1.3" fill="none" stroke-linejoin="round" stroke-linecap="round"/>',
    "sun": '<circle cx="7" cy="7" r="2.6" stroke="currentColor" stroke-width="1.3" fill="none"/><path d="M7 1v1.5M7 11.5V13M1 7h1.5M11.5 7H13M2.8 2.8l1 1M10.2 10.2l1 1M2.8 11.2l1-1M10.2 3.8l1-1" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
    "cup": '<path d="M2.5 5h7.5v3.5A3 3 0 0 1 7 11.5H5.5a3 3 0 0 1-3-3zM10 6h.8a1.6 1.6 0 0 1 0 3.2H10M4.5 1.6v1.6M7 1.6v1.6" stroke="currentColor" stroke-width="1.3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    "hand": '<path d="m1.5 6.5 3-3 2 1 1.5-1 4.5 3.5M1.5 6.5l4 4c.4.4 1 .4 1.4 0l.3-.3M12.5 7l-2.8 2.8M8.8 4.7 6.6 6.9c-.4.4-1 .4-1.4 0" stroke="currentColor" stroke-width="1.3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    "star": '<path d="m7 1.6 1.6 3.4 3.7.4-2.8 2.5.8 3.7L7 9.8l-3.3 1.8.8-3.7-2.8-2.5 3.7-.4z" stroke="currentColor" stroke-width="1.3" fill="none" stroke-linejoin="round"/>',
    "car": '<path d="M2 9.6V7.4l1.2-3a1.5 1.5 0 0 1 1.4-1h4.8a1.5 1.5 0 0 1 1.4 1l1.2 3v2.2zM2 9.6v1.6h1.8V9.6M10.2 9.6v1.6H12V9.6M2.2 7.2h9.6" stroke="currentColor" stroke-width="1.3" fill="none" stroke-linejoin="round"/>',
    "tool": '<path d="M8.6 2.2a3 3 0 0 0-2.8 4L1.9 10.1a1.1 1.1 0 0 0 1.6 1.6l3.9-3.9a3 3 0 0 0 4-2.8l-1.7 1.7-1.6-.4-.4-1.6z" stroke="currentColor" stroke-width="1.3" fill="none" stroke-linejoin="round"/>',
    "check": '<path d="m2.5 7.2 3 3 6-6.4" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    "play": '<path d="M4 2.5v9l7.5-4.5z" fill="currentColor"/>',
    "up": '<path d="M7 12V2M3 6l4-4 4 4" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
}


def icon(name):
    return f'<svg viewBox="0 0 14 14" aria-hidden="true">{ICONS[name]}</svg>'


def render(text, ctx, depth=0):
    if depth > 6:
        raise RecursionError("Partials zu tief verschachtelt")

    def partial(m):
        p = SRC / "partials" / f"{m.group(1).strip()}.html"
        return render(p.read_text(encoding="utf-8"), ctx, depth + 1)

    text = re.sub(r"\{\{>\s*([\w-]+)\s*\}\}", partial, text)
    text = text.replace("{{arrow}}", icon("arrow") + icon("arrow"))
    text = re.sub(r"\{\{i:([\w-]+)\}\}", lambda m: icon(m.group(1)), text)
    for k, v in ctx.items():
        text = text.replace("{{" + k + "}}", str(v))
    return text


def build():
    layout = (SRC / "layout.html").read_text(encoding="utf-8")
    pages = sorted((SRC / "pages").glob("*.html"))
    for page in pages:
        raw = page.read_text(encoding="utf-8")
        m = re.match(r"\s*<!--meta\s*(\{.*?\})\s*-->", raw, re.S)
        meta = json.loads(m.group(1)) if m else {}
        body = raw[m.end():] if m else raw
        slug = page.stem
        ctx = {
            "title": meta.get("title", "BWM Umweltmesstechnik GmbH"),
            "description": meta.get("description", ""),
            "canonical": SITE_URL + ("" if slug == "index" else f"{slug}.html"),
            "body_class": meta.get("body_class", ""),
        }
        html = render(layout.replace("{{content}}", body), ctx)
        # aktiven Menüpunkt markieren
        nav = meta.get("nav")
        if nav:
            html = re.sub(rf'data-nav="{nav}"', 'data-nav="%s" aria-current="page"' % nav, html)
        leftovers = re.findall(r"\{\{[^}]*\}\}", html)
        if leftovers:
            raise ValueError(f"{page.name}: unaufgelöste Platzhalter {leftovers}")
        (ROOT / f"{slug}.html").write_text(html, encoding="utf-8")
        print(f"  ✓ {slug}.html")


if __name__ == "__main__":
    build()
