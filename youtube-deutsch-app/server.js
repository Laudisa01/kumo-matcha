// YouTube Deutsch – Web-App-Server (keine externen Pakete, Node 18+)
const http = require("http");
const fs = require("fs");
const path = require("path");
const yt = require("./lib/youtube");

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, "public");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

// Kleiner Zwischenspeicher, damit beliebte Videos/Suchen sofort da sind
const cache = new Map();
async function cached(key, ttlMs, fn) {
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const value = await fn();
  cache.set(key, { value, until: Date.now() + ttlMs });
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return value;
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": MIME[".json"],
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function serveStatic(req, res, pathname) {
  let file = path.normalize(path.join(PUBLIC, decodeURIComponent(pathname)));
  if (!file.startsWith(PUBLIC)) return sendJson(res, 403, { error: "Verboten" });
  fs.stat(file, (err, st) => {
    if (!err && st.isDirectory()) file = path.join(file, "index.html");
    else if (err) file = path.join(PUBLIC, "index.html"); // Single-Page-App
    fs.readFile(file, (err2, data) => {
      if (err2) return sendJson(res, 404, { error: "Nicht gefunden" });
      const ext = path.extname(file);
      res.writeHead(200, {
        "Content-Type": MIME[ext] || "application/octet-stream",
        "Cache-Control": ext === ".png" ? "public, max-age=604800" : "no-cache",
      });
      res.end(data);
    });
  });
}

const VIDEO_ID = /^[\w-]{11}$/;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const p = url.pathname;
  try {
    if (p === "/api/search") {
      const q = (url.searchParams.get("q") || "").trim().slice(0, 200);
      const cont = url.searchParams.get("continuation");
      if (!q && !cont) return sendJson(res, 400, { error: "Suchbegriff fehlt" });
      const data = await cached(`s:${q}:${cont || ""}`, 10 * 60e3, () => yt.search(q, cont));
      console.log(`[suche] "${q}" -> ${data.items.length} Videos`);
      return sendJson(res, 200, data);
    }
    if (p === "/api/dub") {
      const v = url.searchParams.get("v") || "";
      if (!VIDEO_ID.test(v)) return sendJson(res, 400, { error: "Ungültige Video-ID" });
      const t0 = Date.now();
      const trace = [];
      try {
        const data = await cached(`d:${v}`, 6 * 3600e3, () => yt.getDub(v, trace));
        console.log(`[dub] ${v} OK ${data.method}, ${data.cues.length} Sätze, ${Date.now() - t0} ms | ${trace.join(" | ")}`);
        return sendJson(res, 200, data);
      } catch (err) {
        console.log(`[dub] ${v} FEHLER ${err.message} | ${trace.join(" | ")}`);
        throw err;
      }
    }
    if (p === "/api/health") return sendJson(res, 200, { ok: true });
    if (p.startsWith("/api/")) return sendJson(res, 404, { error: "Unbekannt" });
    return serveStatic(req, res, p);
  } catch (err) {
    console.error(p, err.message);
    return sendJson(res, err.status || 502, { error: err.message || "Fehler" });
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    const nets = require("os").networkInterfaces();
    const ips = Object.values(nets).flat().filter((n) => n && n.family === "IPv4" && !n.internal).map((n) => n.address);
    console.log(`YouTube Deutsch läuft:  http://localhost:${PORT}`);
    for (const ip of ips) console.log(`Auf dem Handy (gleiches WLAN):  http://${ip}:${PORT}`);
    // Selbsttest: kann dieser Server Untertitel von YouTube holen?
    if (process.env.SELFTEST_VIDEO) {
      const trace = [];
      yt.getDub(process.env.SELFTEST_VIDEO, trace)
        .then((d) => console.log(`[selbsttest] OK ${d.method}, ${d.cues.length} Sätze: "${(d.cues[0] || {}).t}" | ${trace.join(" | ")}`))
        .catch((e) => console.log(`[selbsttest] FEHLER ${e.message} | ${trace.join(" | ")}`));
    }
  });
}

module.exports = server;
