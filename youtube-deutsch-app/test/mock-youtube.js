// Nachgebautes YouTube für Tests (Innertube + timedtext + Übersetzer)
const http = require("http");

function start({ tlangWorks = true } = {}) {
  const calls = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const url = new URL(req.url, "http://x");
      calls.push(url.pathname + url.search);
      const json = (o) => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
      const base = `http://127.0.0.1:${server.address().port}`;
      if (url.pathname === "/youtubei/v1/search") {
        const b = JSON.parse(body);
        const vid = (id, t) => ({ videoRenderer: { videoId: id, title: { runs: [{ text: t }] }, ownerText: { runs: [{ text: "Kanal" }] }, lengthText: { simpleText: "10:01" }, shortViewCountText: { simpleText: "1 Mio. Aufrufe" }, thumbnail: { thumbnails: [{ url: "https://i.ytimg.com/vi/" + id + "/hq.jpg" }] } } });
        const items = b.continuation ? [vid("cccccccccc3", "Drittes Video")] : [vid("aaaaaaaaaa1", "Erstes Video: " + b.query), vid("bbbbbbbbbb2", "Zweites Video")];
        return json({ contents: { twoColumnSearchResultsRenderer: { primaryContents: { sectionListRenderer: { contents: [
          { itemSectionRenderer: { contents: items } },
          ...(b.continuation ? [] : [{ continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: "NEXT" } } } }]),
        ] } } } } });
      }
      if (url.pathname === "/youtubei/v1/player") {
        return json({
          playabilityStatus: { status: "OK" },
          videoDetails: { videoId: "aaaaaaaaaa1", title: "How Rockets Work", author: "Science Channel", lengthSeconds: "60" },
          captions: { playerCaptionsTracklistRenderer: { captionTracks: [
            { baseUrl: base + "/api/timedtext?v=aaaaaaaaaa1&lang=en&kind=asr&fmt=srv3", languageCode: "en", kind: "asr", name: { simpleText: "English (auto)" } },
          ] } },
          streamingData: { adaptiveFormats: [{ audioTrack: { id: "en.4", displayName: "English original" } }] },
        });
      }
      if (url.pathname === "/api/timedtext") {
        const de = url.searchParams.get("tlang") === "de";
        if (de && !tlangWorks) { res.writeHead(200); return res.end(""); }
        if (url.searchParams.get("fmt") !== "json3") { res.writeHead(200); return res.end('<?xml version="1.0"?><transcript><text start="0.5" dur="2">hello &amp;amp; welcome</text></transcript>'); }
        return json({ events: [
          { tStartMs: 500, dDurationMs: 4000, segs: [{ utf8: de ? "Hallo zusammen" : "hello everyone" }] },
          { tStartMs: 1500, dDurationMs: 3000, segs: [{ utf8: de ? " und willkommen." : " and welcome" }] },
          { tStartMs: 3000, dDurationMs: 2000, segs: [{ utf8: "[Music]" }] },
          { tStartMs: 9000, dDurationMs: 3000, segs: [{ utf8: de ? "Raketen sind toll." : "rockets are great" }] },
        ] });
      }
      if (url.pathname === "/translate_a/single") {
        const q = new URLSearchParams(body).get("q");
        const map = { "hello everyone and welcome": "Hallo zusammen und willkommen", "rockets are great": "Raketen sind toll" };
        const out = q.split("\n").map((l) => map[l] || "DE:" + l).join("\n");
        return json([[[out, q]]]);
      }
      res.writeHead(404); res.end();
    });
  });
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r({ server, calls, base: `http://127.0.0.1:${server.address().port}` })));
}
module.exports = { start };
if (require.main === module) start().then(({ base }) => console.log(base));
