// Läuft in der Seite selbst (MAIN world), damit wir an den YouTube-Player kommen.
// 1) Fängt die Untertitel-Anfragen des Players ab (die enthalten das nötige "pot"-Token).
// 2) Beantwortet Anfragen des Content-Scripts (Video-Infos, Untertitel laden).
(() => {
  if (window.__ytdeInjected) return;
  window.__ytdeInjected = true;

  const post = (msg) => window.postMessage({ source: "ytde-main", ...msg }, location.origin);

  const report = (input) => {
    try {
      const raw = typeof input === "string" ? input : input && (input.url || String(input));
      if (raw && raw.includes("/api/timedtext")) {
        post({ type: "timedtext", url: new URL(raw, location.href).href });
      }
    } catch (_) {}
  };

  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    report(url);
    return origOpen.apply(this, arguments);
  };

  const origFetch = window.fetch;
  window.fetch = function (input) {
    report(input);
    return origFetch.apply(this, arguments);
  };

  const getPlayer = () => document.getElementById("movie_player");

  const textOf = (n) => (n ? n.simpleText || (n.runs || []).map((r) => r.text).join("") : "");

  const handlers = {
    info() {
      const p = getPlayer();
      if (!p || typeof p.getPlayerResponse !== "function") return null;
      const pr = p.getPlayerResponse() || {};
      const vd = typeof p.getVideoData === "function" ? p.getVideoData() || {} : {};
      const tracks = (pr.captions && pr.captions.playerCaptionsTracklistRenderer &&
        pr.captions.playerCaptionsTracklistRenderer.captionTracks) || [];

      const audio = new Map();
      for (const f of (pr.streamingData && pr.streamingData.adaptiveFormats) || []) {
        if (f.audioTrack && !audio.has(f.audioTrack.id)) {
          audio.set(f.audioTrack.id, {
            id: f.audioTrack.id || "",
            name: f.audioTrack.displayName || "",
            isDefault: !!f.audioTrack.audioIsDefault,
          });
        }
      }

      return {
        videoId: vd.video_id || (pr.videoDetails && pr.videoDetails.videoId) || null,
        title: vd.title || (pr.videoDetails && pr.videoDetails.title) || "",
        tracks: tracks.map((t) => ({
          baseUrl: t.baseUrl,
          lang: t.languageCode || "",
          kind: t.kind || "",
          name: textOf(t.name) || t.languageCode,
        })),
        audioTracks: [...audio.values()],
      };
    },

    // Schaltet Untertitel im Player ein, damit er selbst die Anfrage (mit Token) stellt.
    loadCaptions({ lang }) {
      const p = getPlayer();
      if (!p) throw new Error("Kein Player gefunden");
      let wasOn = false;
      try {
        const cur = p.getOption && p.getOption("captions", "track");
        wasOn = !!(cur && cur.languageCode);
      } catch (_) {}
      try { p.loadModule && p.loadModule("captions"); } catch (_) {}
      try { p.setOption && p.setOption("captions", "track", { languageCode: lang }); } catch (_) {}
      return { wasOn };
    },

    unloadCaptions() {
      const p = getPlayer();
      try { p && p.unloadModule && p.unloadModule("captions"); } catch (_) {}
      return true;
    },
  };

  window.addEventListener("message", async (e) => {
    if (e.source !== window || !e.data || e.data.source !== "ytde-content") return;
    const { id, cmd, args } = e.data;
    let result = null;
    let error = null;
    try {
      if (!handlers[cmd]) throw new Error("Unbekannter Befehl: " + cmd);
      result = await handlers[cmd](args || {});
    } catch (err) {
      error = String((err && err.message) || err);
    }
    post({ type: "reply", id, result, error });
  });
})();
