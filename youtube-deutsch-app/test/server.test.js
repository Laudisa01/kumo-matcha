const test = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const path = require("node:path");
const mock = require("./mock-youtube");
const { parseCaptions, mergeCues } = require("../lib/captions");

async function startApp(ytBase, port) {
  const p = spawn(process.execPath, [path.join(__dirname, "..", "server.js")], {
    env: { ...process.env, PORT: String(port), YT_BASE: ytBase, TRANSLATE_BASE: ytBase },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((r) => p.stdout.once("data", r));
  return p;
}

test("Untertitel parsen: json3, xml, Aufräumen, Sätze", () => {
  const j = parseCaptions(JSON.stringify({ events: [
    { tStartMs: 0, dDurationMs: 5000, segs: [{ utf8: "so " }, { utf8: "today" }] },
    { tStartMs: 1000, dDurationMs: 100, segs: [{ utf8: "\n" }] },
    { tStartMs: 2000, dDurationMs: 2000, segs: [{ utf8: "[Musik] we build" }] },
  ] }));
  assert.deepStrictEqual(j.map((c) => c.text), ["so today", "we build"]);
  assert.strictEqual(j[0].end, 2000); // Überlappung begrenzt
  const x = parseCaptions('<transcript><text start="1.5" dur="2">it&amp;#39;s fine</text></transcript>');
  assert.deepStrictEqual(x, [{ start: 1500, end: 3500, text: "it's fine" }]);
  const m = mergeCues([{ start: 0, end: 1000, text: "Hallo" }, { start: 1100, end: 2000, text: "Welt." }, { start: 2100, end: 3000, text: "Neu" }]);
  assert.deepStrictEqual(m.map((c) => c.text), ["Hallo Welt.", "Neu"]);
});

test("API: Suche, Weiterladen, Übersetzung über YouTube", async () => {
  const yt = await mock.start({ tlangWorks: true });
  const app = await startApp(yt.base, 3911);
  try {
    const s = await (await fetch("http://127.0.0.1:3911/api/search?q=rockets")).json();
    assert.strictEqual(s.items.length, 2);
    assert.strictEqual(s.items[0].title, "Erstes Video: rockets");
    assert.strictEqual(s.continuation, "NEXT");
    const s2 = await (await fetch("http://127.0.0.1:3911/api/search?continuation=NEXT")).json();
    assert.strictEqual(s2.items[0].id, "cccccccccc3");

    const d = await (await fetch("http://127.0.0.1:3911/api/dub?v=aaaaaaaaaa1")).json();
    assert.strictEqual(d.method, "youtube-übersetzung");
    assert.strictEqual(d.title, "How Rockets Work");
    assert.strictEqual(d.germanAudio, false);
    assert.deepStrictEqual(d.cues.map((c) => c.t), ["Hallo zusammen und willkommen.", "Raketen sind toll."]);
    assert.ok(yt.calls.some((c) => c.includes("fmt=json3") && c.includes("tlang=de")));

    const bad = await fetch("http://127.0.0.1:3911/api/dub?v=../etc");
    assert.strictEqual(bad.status, 400);
    const page = await fetch("http://127.0.0.1:3911/watch?v=aaaaaaaaaa1");
    assert.match(await page.text(), /YT Deutsch/);
  } finally {
    app.kill();
    yt.server.close();
  }
});

test("API: Ersatz-Übersetzung, wenn YouTube nichts liefert", async () => {
  const yt = await mock.start({ tlangWorks: false });
  const app = await startApp(yt.base, 3912);
  try {
    const d = await (await fetch("http://127.0.0.1:3912/api/dub?v=aaaaaaaaaa1")).json();
    assert.strictEqual(d.method, "google-übersetzung");
    assert.deepStrictEqual(d.cues.map((c) => c.t), ["Hallo zusammen und willkommen", "Raketen sind toll"]);
  } finally {
    app.kill();
    yt.server.close();
  }
});
