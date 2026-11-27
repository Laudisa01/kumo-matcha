// Untertitel parsen, aufräumen und zu Sätzen zusammenfassen.

function decodeEntities(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function cleanText(text) {
  return text
    .replace(/<[^>]+>/g, " ")
    .replace(/\[[^\]]*\]/g, " ") // [Musik], [Applaus] …
    .replace(/\(([^)]*)\)/g, (m, inner) =>
      /musik|music|applaus|applause|lachen|laughter|gelächter/i.test(inner) ? " " : m)
    .replace(/♪+/g, " ")
    .replace(/>>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Akzeptiert json3, srv3 (<p t= d=>) und das klassische XML (<text start= dur=>).
function parseCaptions(body) {
  if (!body || !body.trim()) return [];
  const raw = [];
  const trimmed = body.trim();

  if (trimmed.startsWith("{")) {
    const json = JSON.parse(trimmed);
    for (const ev of json.events || []) {
      if (!ev.segs) continue;
      const text = ev.segs.map((s) => s.utf8 || "").join("");
      raw.push({ start: ev.tStartMs || 0, dur: ev.dDurationMs || 2000, text });
    }
  } else if (/<p\s[^>]*\bt="/.test(trimmed)) {
    const re = /<p\s([^>]*)>([\s\S]*?)<\/p>/g;
    let m;
    while ((m = re.exec(trimmed))) {
      const t = /\bt="(\d+)"/.exec(m[1]);
      const d = /\bd="(\d+)"/.exec(m[1]);
      raw.push({ start: t ? +t[1] : 0, dur: d ? +d[1] : 2000, text: decodeEntities(m[2]) });
    }
  } else {
    const re = /<text\s([^>]*)>([\s\S]*?)<\/text>/g;
    let m;
    while ((m = re.exec(trimmed))) {
      const s = /\bstart="([\d.]+)"/.exec(m[1]);
      const d = /\bdur="([\d.]+)"/.exec(m[1]);
      raw.push({
        start: s ? Math.round(parseFloat(s[1]) * 1000) : 0,
        dur: d ? Math.round(parseFloat(d[1]) * 1000) : 2000,
        text: decodeEntities(decodeEntities(m[2])),
      });
    }
  }

  const cues = [];
  for (const r of raw) {
    const text = cleanText(r.text);
    if (text) cues.push({ start: r.start, end: r.start + r.dur, text });
  }
  cues.sort((a, b) => a.start - b.start);
  // Automatische Untertitel überlappen sich (Rollmodus) – Enden begrenzen
  for (let i = 0; i < cues.length - 1; i++) {
    if (cues[i + 1].start > cues[i].start) cues[i].end = Math.min(cues[i].end, cues[i + 1].start);
  }
  return cues;
}

// Kleine Bruchstücke zu ganzen Sätzen zusammenfassen – klingt viel natürlicher.
function mergeCues(cues, maxMs = 7000) {
  const out = [];
  let cur = null;
  for (const c of cues) {
    if (
      cur &&
      c.start - cur.end < 900 &&
      c.end - cur.start <= maxMs &&
      !/[.!?…:;]["“”»«']?$/.test(cur.text)
    ) {
      cur.text += " " + c.text;
      cur.end = Math.max(cur.end, c.end);
    } else {
      if (cur) out.push(cur);
      cur = { ...c };
    }
  }
  if (cur) out.push(cur);
  return out;
}

module.exports = { parseCaptions, mergeCues, cleanText, decodeEntities };
