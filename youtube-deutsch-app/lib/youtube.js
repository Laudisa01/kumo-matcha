// Zugriff auf YouTube (Suche, Video-Infos, Untertitel) über die interne "Innertube"-Schnittstelle,
// die auch youtube.com selbst benutzt. Kein API-Schlüssel nötig.
const { parseCaptions, mergeCues } = require("./captions");

const YT = (process.env.YT_BASE || "https://www.youtube.com").replace(/\/$/, "");
const TRANSLATE = (process.env.TRANSLATE_BASE || "https://translate.googleapis.com").replace(/\/$/, "");
const COOKIE = process.env.YT_COOKIES || ""; // optional, hilft falls YouTube den Server blockiert

const WEB_CLIENT = { clientName: "WEB", clientVersion: "2.20251120.01.00", hl: "de", gl: "DE" };
const ANDROID_CLIENT = {
  clientName: "ANDROID",
  clientVersion: "20.10.38",
  androidSdkVersion: 30,
  osName: "Android",
  osVersion: "11",
  hl: "en",
  gl: "US",
};
const ANDROID_UA = "com.google.android.youtube/20.10.38 (Linux; U; Android 11) gzip";
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function headers(extra = {}) {
  const h = { "User-Agent": BROWSER_UA, "Accept-Language": "de-DE,de;q=0.9,en;q=0.8", ...extra };
  h.Cookie = [COOKIE, "SOCS=CAI", "CONSENT=YES+1"].filter(Boolean).join("; ");
  return h;
}

async function innertube(endpoint, body, client = WEB_CLIENT, ua) {
  const res = await fetch(`${YT}/youtubei/v1/${endpoint}?prettyPrint=false`, {
    method: "POST",
    headers: headers({
      "Content-Type": "application/json",
      ...(ua ? { "User-Agent": ua } : {}),
      "X-Youtube-Client-Name": client.clientName === "ANDROID" ? "3" : "1",
      "X-Youtube-Client-Version": client.clientVersion,
      Origin: "https://www.youtube.com",
    }),
    body: JSON.stringify({ context: { client }, ...body }),
  });
  if (!res.ok) throw new Error(`YouTube ${endpoint}: HTTP ${res.status}`);
  return res.json();
}

// Durchsucht ein beliebiges JSON nach Objekten mit einem bestimmten Schlüssel.
function findAll(obj, key, out = []) {
  if (!obj || typeof obj !== "object") return out;
  if (Array.isArray(obj)) {
    for (const v of obj) findAll(v, key, out);
    return out;
  }
  for (const [k, v] of Object.entries(obj)) {
    if (k === key) out.push(v);
    else if (v && typeof v === "object") findAll(v, key, out);
  }
  return out;
}

const text = (n) => (!n ? "" : n.simpleText || (n.runs || []).map((r) => r.text).join(""));

// ------------------------------------------------------------------ Suche
function mapVideo(v) {
  const thumbs = (v.thumbnail && v.thumbnail.thumbnails) || [];
  return {
    id: v.videoId,
    title: text(v.title),
    channel: text(v.ownerText || v.longBylineText || v.shortBylineText),
    duration: text(v.lengthText) || (v.badges ? "" : ""),
    views: text(v.shortViewCountText || v.viewCountText),
    published: text(v.publishedTimeText),
    thumb: thumbs.length ? thumbs[thumbs.length - 1].url : `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
    live: !v.lengthText && /live/i.test(JSON.stringify(v.badges || v.thumbnailOverlays || "")),
  };
}

async function search(query, continuation) {
  const body = continuation ? { continuation } : { query, params: "EgIQAQ%3D%3D" }; // nur Videos
  const data = await innertube("search", body);
  const seen = new Set();
  const items = [];
  for (const v of findAll(data, "videoRenderer")) {
    if (!v.videoId || seen.has(v.videoId)) continue;
    seen.add(v.videoId);
    items.push(mapVideo(v));
  }
  const tokens = findAll(data, "continuationCommand").map((c) => c.token).filter(Boolean);
  return { items, continuation: tokens[tokens.length - 1] || null };
}

// ------------------------------------------------------------------ Video-Infos & Untertitel
async function playerInfo(videoId, trace = []) {
  const names = ["android", "web", "watch-seite"];
  const attempts = [
    () => innertube("player", { videoId, contentCheckOk: true, racyCheckOk: true }, ANDROID_CLIENT, ANDROID_UA),
    () => innertube("player", { videoId, contentCheckOk: true, racyCheckOk: true }, WEB_CLIENT),
    async () => {
      const res = await fetch(`${YT}/watch?v=${encodeURIComponent(videoId)}&hl=en`, { headers: headers() });
      const html = await res.text();
      const m = html.match(/ytInitialPlayerResponse\s*=\s*(\{.+?\})\s*;\s*(?:var\s|<\/script>)/s);
      if (!m) throw new Error("Watch-Seite ohne Player-Daten");
      return JSON.parse(m[1]);
    },
  ];
  let best = null;
  let lastErr = null;
  for (const [n, attempt] of attempts.entries()) {
    try {
      const pr = await attempt();
      const tracks = findAll(pr, "captionTracks")[0];
      const ps = pr && pr.playabilityStatus;
      trace.push(`player/${names[n]}: ${ps ? ps.status : "?"}${ps && ps.reason ? " (" + ps.reason + ")" : ""}, Untertitel-Spuren: ${tracks ? tracks.length : 0}`);
      if (tracks && tracks.length) return pr;
      if (!best && pr && pr.videoDetails) best = pr;
    } catch (err) {
      trace.push(`player/${names[n]}: Fehler ${err.message}`);
      lastErr = err;
    }
  }
  if (best) return best;
  throw lastErr || new Error("Video nicht gefunden");
}

function describe(pr) {
  const vd = pr.videoDetails || {};
  const tracks = (findAll(pr, "captionTracks")[0] || []).map((t) => ({
    baseUrl: t.baseUrl,
    lang: t.languageCode || "",
    kind: t.kind || "",
    name: text(t.name) || t.languageCode,
  }));
  const audio = new Map();
  for (const f of (pr.streamingData && pr.streamingData.adaptiveFormats) || []) {
    if (f.audioTrack && f.audioTrack.id) audio.set(f.audioTrack.id, f.audioTrack.displayName || "");
  }
  return {
    title: vd.title || "",
    channel: vd.author || "",
    lengthSeconds: Number(vd.lengthSeconds) || 0,
    playable: !pr.playabilityStatus || pr.playabilityStatus.status === "OK",
    reason: pr.playabilityStatus && pr.playabilityStatus.reason,
    tracks,
    germanAudio: [...audio.keys()].some((id) => /^de([.\-_]|$)/i.test(id)),
  };
}

function pickTrack(tracks) {
  const de = tracks.find((t) => t.lang.startsWith("de") && t.kind !== "asr");
  if (de) return { track: de, translate: false };
  const en = tracks.find((t) => t.lang.startsWith("en") && t.kind !== "asr") || tracks.find((t) => t.lang.startsWith("en"));
  if (en) return { track: en, translate: true };
  const any = tracks.find((t) => t.kind === "asr") || tracks[0];
  return any ? { track: any, translate: !any.lang.startsWith("de") } : null;
}

async function fetchTrack(baseUrl, tlang, trace = []) {
  const base = new URL(baseUrl, YT);
  const variants = [];
  for (const fmt of ["json3", null]) {
    const u = new URL(base);
    if (fmt) u.searchParams.set("fmt", fmt);
    else u.searchParams.delete("fmt");
    if (tlang) u.searchParams.set("tlang", tlang);
    variants.push(u.href);
  }
  for (const url of variants) {
    try {
      const res = await fetch(url, { headers: headers() });
      const body = res.ok ? await res.text() : "";
      const cues = res.ok ? parseCaptions(body) : [];
      trace.push(`timedtext ${new URL(url).searchParams.get("fmt") || "xml"}${tlang ? "+" + tlang : ""}: HTTP ${res.status}, ${body.length} Bytes, ${cues.length} Sätze`);
      if (cues.length) return cues;
    } catch (err) {
      trace.push(`timedtext: Fehler ${err.message}`);
    }
  }
  return [];
}

// Ersatzweg: Transkript über das "Transkript anzeigen"-Panel von YouTube.
async function transcriptFallback(videoId) {
  const next = await innertube("next", { videoId });
  const params = findAll(next, "getTranscriptEndpoint").map((e) => e.params).filter(Boolean)[0];
  if (!params) return [];
  const data = await innertube("get_transcript", { params });
  const cues = [];
  for (const s of findAll(data, "transcriptSegmentRenderer")) {
    const t = text(s.snippet);
    if (!t) continue;
    cues.push({ start: Number(s.startMs) || 0, end: Number(s.endMs) || Number(s.startMs) + 2000, text: t });
  }
  const { cleanText } = require("./captions");
  return cues.map((c) => ({ ...c, text: cleanText(c.text) })).filter((c) => c.text);
}

// Ersatz-Übersetzung, falls YouTube die Übersetzung nicht liefert.
async function translateTexts(texts, from = "auto", to = "de") {
  const out = new Array(texts.length);
  let i = 0;
  while (i < texts.length) {
    const batch = [];
    let len = 0;
    while (i + batch.length < texts.length && batch.length < 60 && len < 3500) {
      const t = texts[i + batch.length];
      batch.push(t);
      len += t.length + 1;
    }
    const translated = await translateBatch(batch, from, to);
    for (let k = 0; k < batch.length; k++) out[i + k] = translated[k] || batch[k];
    i += batch.length;
  }
  return out;
}

async function translateOne(q, from, to) {
  const body = new URLSearchParams({ q });
  const res = await fetch(`${TRANSLATE}/translate_a/single?client=gtx&sl=${from}&tl=${to}&dt=t`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8", "User-Agent": BROWSER_UA },
    body,
  });
  if (!res.ok) throw new Error("Übersetzung: HTTP " + res.status);
  const data = await res.json();
  return (data[0] || []).map((seg) => seg[0] || "").join("");
}

async function translateBatch(batch, from, to) {
  const joined = await translateOne(batch.join("\n"), from, to);
  const lines = joined.split("\n").map((s) => s.trim());
  if (lines.length === batch.length) return lines;
  // Zeilen passen nicht zusammen – einzeln übersetzen
  const res = [];
  for (const t of batch) res.push(await translateOne(t, from, to).catch(() => t));
  return res;
}

async function getDub(videoId, trace = []) {
  const pr = await playerInfo(videoId, trace);
  const info = describe(pr);
  const spokenGerman = info.tracks.some((t) => t.kind === "asr" && t.lang.startsWith("de"));
  const result = {
    videoId,
    title: info.title,
    channel: info.channel,
    germanAudio: info.germanAudio,
    spokenGerman,
    sourceLang: null,
    method: null,
    cues: [],
  };

  const choice = pickTrack(info.tracks);
  let cues = [];
  if (choice) {
    result.sourceLang = choice.track.lang;
    if (!choice.translate) {
      cues = await fetchTrack(choice.track.baseUrl, null, trace);
      result.method = "de-untertitel";
    } else {
      cues = await fetchTrack(choice.track.baseUrl, "de", trace);
      result.method = "youtube-übersetzung";
      if (!cues.length) {
        const orig = await fetchTrack(choice.track.baseUrl, null, trace);
        if (orig.length) {
          cues = mergeCues(orig, 6000);
          const de = await translateTexts(cues.map((c) => c.text), choice.track.lang.slice(0, 2));
          cues = cues.map((c, i) => ({ ...c, text: de[i] }));
          result.method = "google-übersetzung";
        }
      }
    }
  }

  if (!cues.length) {
    // Letzter Versuch: Transkript-Panel + Übersetzung
    const orig = await transcriptFallback(videoId).catch((e) => { trace.push("transkript: Fehler " + e.message); return []; });
    trace.push("transkript: " + orig.length + " Sätze");
    if (orig.length) {
      cues = mergeCues(orig, 6000);
      const de = await translateTexts(cues.map((c) => c.text));
      cues = cues.map((c, i) => ({ ...c, text: de[i] }));
      result.method = "transkript+übersetzung";
    }
  }

  if (!cues.length) {
    const err = new Error(
      !info.playable && info.reason
        ? "YouTube: " + info.reason
        : choice
        ? "Untertitel konnten nicht geladen werden"
        : "Für dieses Video gibt es keine Untertitel"
    );
    err.status = 404;
    err.trace = trace;
    throw err;
  }

  result.cues = mergeCues(cues).map((c) => ({ s: c.start, e: c.end, t: c.text }));
  return result;
}

module.exports = { search, getDub, findAll, mapVideo, pickTrack, translateTexts };
