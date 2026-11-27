// YouTube Deutsch – Content-Script
// Holt die Untertitel eines Videos, lässt sie ins Deutsche übersetzen und spricht sie
// synchron zum Video mit einer deutschen Stimme. Der Originalton wird leiser/stumm gestellt.
(() => {
  "use strict";

  const DEFAULTS = {
    autoStart: true,        // automatisch bei englischen Videos ohne deutsche Tonspur
    originalVolume: 0,      // 0–100 % Lautstärke des Originaltons während der Übersetzung
    voiceVolume: 100,       // 0–100 % Lautstärke der deutschen Stimme
    rate: 1.05,             // Grund-Sprechtempo
    voiceName: "",          // leer = beste deutsche Stimme automatisch
    showSubs: false,        // deutsche Untertitel zusätzlich einblenden
    engine: "youtube",      // "youtube" = YouTube-Übersetzung, "chrome" = Chrome-Übersetzer (auf dem Gerät)
  };

  let settings = { ...DEFAULTS };
  const storage = (typeof chrome !== "undefined" && chrome.storage && chrome.storage.sync) || null;

  // ---------------------------------------------------------------- Kommunikation mit inject.js
  let reqCounter = 0;
  const pending = new Map();
  const captured = []; // abgefangene timedtext-URLs des Players
  const captureWaiters = new Set();

  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || e.data.source !== "ytde-main") return;
    const d = e.data;
    if (d.type === "timedtext") {
      captured.push(d.url);
      if (captured.length > 50) captured.shift();
      for (const w of [...captureWaiters]) w(d.url);
    } else if (d.type === "reply" && pending.has(d.id)) {
      const { resolve, reject, timer } = pending.get(d.id);
      clearTimeout(timer);
      pending.delete(d.id);
      d.error ? reject(new Error(d.error)) : resolve(d.result);
    }
  });

  function callMain(cmd, args, timeout = 3000) {
    return new Promise((resolve, reject) => {
      const id = ++reqCounter;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error("Zeitüberschreitung: " + cmd));
      }, timeout);
      pending.set(id, { resolve, reject, timer });
      window.postMessage({ source: "ytde-content", id, cmd, args }, location.origin);
    });
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function currentVideoId() {
    const u = new URL(location.href);
    if (u.pathname === "/watch") return u.searchParams.get("v");
    const m = u.pathname.match(/^\/(?:shorts|live)\/([\w-]{6,})/);
    return m ? m[1] : null;
  }

  // ---------------------------------------------------------------- Untertitel laden
  function capturedFor(videoId) {
    for (let i = captured.length - 1; i >= 0; i--) {
      try {
        const u = new URL(captured[i]);
        if (u.searchParams.get("v") === videoId && u.searchParams.get("pot")) return u;
      } catch (_) {}
    }
    return null;
  }

  function waitForCapture(videoId, timeout) {
    const existing = capturedFor(videoId);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve) => {
      const done = (val) => {
        captureWaiters.delete(waiter);
        clearTimeout(timer);
        resolve(val);
      };
      const waiter = () => {
        const u = capturedFor(videoId);
        if (u) done(u);
      };
      const timer = setTimeout(() => done(null), timeout);
      captureWaiters.add(waiter);
    });
  }

  function buildUrl(baseUrl, tokenUrl, tlang) {
    const u = new URL(baseUrl, location.href);
    if (tokenUrl) {
      // Token- und Client-Parameter vom echten Player-Request übernehmen
      for (const [k, v] of tokenUrl.searchParams) {
        if (!u.searchParams.has(k) && k !== "tlang" && k !== "fmt") u.searchParams.set(k, v);
      }
    }
    u.searchParams.set("fmt", "json3");
    if (tlang) u.searchParams.set("tlang", tlang);
    else u.searchParams.delete("tlang");
    return u.href;
  }

  async function fetchEvents(url) {
    try {
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) return null;
      const text = await res.text();
      if (!text.trim()) return null;
      const json = JSON.parse(text);
      return Array.isArray(json.events) && json.events.length ? json.events : null;
    } catch (_) {
      return null;
    }
  }

  function parseEvents(events) {
    const cues = [];
    for (const ev of events) {
      if (!ev.segs) continue;
      let text = ev.segs.map((s) => s.utf8 || "").join("");
      text = text
        .replace(/\[[^\]]*\]/g, " ")   // [Musik], [Applaus] …
        .replace(/\([^)]*\)/g, (m) => (/musik|music|applaus|applause|lachen|laughter/i.test(m) ? " " : m))
        .replace(/♪+/g, " ")
        .replace(/>>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (!text) continue;
      const start = ev.tStartMs || 0;
      cues.push({ start, end: start + (ev.dDurationMs || 2000), text });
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

  async function translateWithChrome(cues, session) {
    const T = self.Translator;
    if (!T || typeof T.create !== "function") throw new Error("Chrome-Übersetzer nicht verfügbar");
    const avail = await T.availability({ sourceLanguage: "en", targetLanguage: "de" });
    if (avail === "unavailable") throw new Error("Chrome-Übersetzer kann Englisch→Deutsch nicht");
    const translator = await T.create({ sourceLanguage: "en", targetLanguage: "de" });
    // Im Hintergrund übersetzen – die Wiedergabe startet sofort, mit dem aktuellen Abschnitt zuerst.
    (async () => {
      const order = [...cues.keys()];
      const video = getVideo();
      const now = video ? video.currentTime * 1000 : 0;
      order.sort((a, b) => (cues[a].end < now) - (cues[b].end < now) || a - b);
      for (const i of order) {
        if (session !== state.session) return;
        try {
          cues[i].text = await translator.translate(cues[i].src);
        } catch (_) {
          cues[i].text = "";
        }
        cues[i].ready = true;
      }
    })();
  }

  function pickSourceTrack(info, manual) {
    const t = info.tracks;
    const de = t.find((x) => x.lang.startsWith("de") && x.kind !== "asr");
    const en = t.find((x) => x.lang.startsWith("en") && x.kind !== "asr") ||
               t.find((x) => x.lang.startsWith("en"));
    if (de) return { track: de, translate: false };
    if (en) return { track: en, translate: true };
    if (!manual) return null;
    const any = t.find((x) => x.kind === "asr") || t[0];
    if (!any) return null;
    return { track: any, translate: !any.lang.startsWith("de") };
  }

  async function loadCues(info, src, session) {
    const { track, translate } = src;
    const useChrome = translate && settings.engine === "chrome" && track.lang.startsWith("en");
    const tlang = translate && !useChrome ? "de" : null;

    // 1) Direkter Versuch
    let events = await fetchEvents(buildUrl(track.baseUrl, null, tlang));

    // 2) Mit Token aus dem echten Player-Request
    if (!events) {
      let token = capturedFor(info.videoId);
      if (!token) {
        setStatus("loading", "Lade Untertitel …");
        let wasOn = true;
        try {
          ({ wasOn } = await callMain("loadCaptions", { lang: track.lang }));
        } catch (_) {}
        token = await waitForCapture(info.videoId, 10000);
        if (!wasOn) callMain("unloadCaptions").catch(() => {});
      }
      if (session !== state.session) return null;
      if (token) events = await fetchEvents(buildUrl(track.baseUrl, token, tlang));
    }
    if (!events) throw new Error("Untertitel konnten nicht geladen werden");

    let cues = parseEvents(events);
    if (useChrome) {
      cues = mergeCues(cues, 6000).map((c) => ({ ...c, src: c.text, text: "", ready: false }));
      await translateWithChrome(cues, session);
    } else {
      cues = mergeCues(cues).map((c) => ({ ...c, ready: true }));
    }
    return cues;
  }

  // ---------------------------------------------------------------- Sprachausgabe
  const synth = window.speechSynthesis;
  let voices = [];
  function refreshVoices() {
    voices = synth ? synth.getVoices() : [];
  }
  refreshVoices();
  if (synth) synth.addEventListener("voiceschanged", refreshVoices);

  function pickVoice() {
    const de = voices.filter((v) => /^de(-|_|$)/i.test(v.lang));
    if (settings.voiceName) {
      const v = voices.find((x) => x.name === settings.voiceName);
      if (v) return v;
    }
    const score = (v) =>
      (/natural|neural|online/i.test(v.name) ? 4 : 0) +
      (/google/i.test(v.name) ? 3 : 0) +
      (/de-DE/i.test(v.lang) ? 1 : 0) +
      (v.localService ? 0 : 1);
    return de.sort((a, b) => score(b) - score(a))[0] || null;
  }

  // ---------------------------------------------------------------- Zustand & Synchronisation
  const state = {
    session: 0,
    active: false,
    cues: [],
    idx: 0,
    timer: null,
    video: null,
    savedVolume: null,
    utter: null,          // { index, started, estSec }
    cps: 14,              // gemessene Zeichen pro Sekunde bei Tempo 1 (passt sich an)
    listeners: [],
  };

  const getVideo = () =>
    document.querySelector("#movie_player video.html5-main-video") || document.querySelector("video");
  const isAd = () => !!document.querySelector("#movie_player.ad-showing");

  function firstCueAfter(t) {
    const c = state.cues;
    let lo = 0, hi = c.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (c[mid].end <= t) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  function cancelSpeech() {
    state.utter = null;
    if (synth) synth.cancel();
  }

  function speak(i) {
    const cue = state.cues[i];
    const video = state.video;
    const next = state.cues[i + 1];
    const playRate = video.playbackRate || 1;

    // Wie viel Zeit (echte Sekunden) bleibt bis zum nächsten Satz?
    const nowMs = video.currentTime * 1000;
    let available = ((next ? next.start : cue.end + 2500) - nowMs) / 1000 / playRate;

    // Läuft noch ein vorheriger Satz? Dann ziehen wir dessen Restzeit ab.
    if (state.utter && synth.speaking) {
      const remaining = state.utter.estSec - (performance.now() - state.utter.started) / 1000;
      if (remaining > 3.5) {
        cancelSpeech(); // zu weit hinterher – lieber aufholen
      } else if (remaining > 0) {
        available -= remaining;
      }
    }

    const base = settings.rate * Math.min(playRate, 2);
    const needed = cue.text.length / state.cps / Math.max(available, 0.6);
    const rate = Math.max(0.5, Math.min(2.2, Math.max(base, needed)));

    const u = new SpeechSynthesisUtterance(cue.text);
    const voice = pickVoice();
    if (voice) u.voice = voice;
    u.lang = voice ? voice.lang : "de-DE";
    u.rate = rate;
    u.volume = Math.max(0, Math.min(1, settings.voiceVolume / 100));

    const info = { index: i, started: performance.now(), estSec: cue.text.length / state.cps / rate, rate, spokeStart: 0 };
    u.onstart = () => { info.spokeStart = performance.now(); };
    u.onend = () => {
      // Sprechgeschwindigkeit der Stimme lernen, damit das Timing immer besser passt
      if (info.spokeStart && cue.text.length > 25) {
        const secs = (performance.now() - info.spokeStart) / 1000;
        if (secs > 0.5) {
          const measured = cue.text.length / (secs * info.rate);
          state.cps = Math.max(8, Math.min(25, state.cps * 0.7 + measured * 0.3));
        }
      }
      if (state.utter === info) state.utter = null;
    };
    u.onerror = () => { if (state.utter === info) state.utter = null; };

    state.utter = info;
    synth.speak(u);
    showSub(cue.text);
  }

  function applyVolume() {
    const v = state.video;
    if (!v) return;
    if (isAd()) {
      if (state.savedVolume != null && Math.abs(v.volume - state.savedVolume) > 0.01) v.volume = state.savedVolume;
      return;
    }
    const target = Math.max(0, Math.min(1, settings.originalVolume / 100));
    if (Math.abs(v.volume - target) > 0.01) v.volume = target;
  }

  function tick() {
    const video = getVideo();
    if (!video) return;
    if (video !== state.video) attachVideo(video);
    applyVolume();
    ensureButton();
    if (video.paused || isAd() || !state.cues.length) return;

    const t = video.currentTime * 1000;
    while (state.idx < state.cues.length && state.cues[state.idx].start <= t + 150) {
      const i = state.idx;
      const cue = state.cues[i];
      if (!cue.ready) return; // Übersetzung läuft noch – kurz warten
      state.idx++;
      if (t > cue.end + 1500 || !cue.text) continue; // verpasst/leer – überspringen
      speak(i);
    }
    if (!state.utter || !synth.speaking) hideSubLater();
  }

  function onSeek() {
    cancelSpeech();
    hideSub();
    if (state.video) state.idx = firstCueAfter(state.video.currentTime * 1000);
  }

  function onPause() {
    // Unterbrochenen Satz beim Weiterspielen nochmal sprechen
    if (state.utter && synth.speaking) state.idx = Math.min(state.idx, state.utter.index);
    cancelSpeech();
  }

  function attachVideo(video) {
    detachVideo();
    state.video = video;
    if (state.savedVolume == null) state.savedVolume = video.volume;
    const add = (ev, fn) => { video.addEventListener(ev, fn); state.listeners.push([ev, fn]); };
    add("seeking", onSeek);
    add("pause", onPause);
    add("ratechange", () => { /* Tempo wird beim nächsten Satz berücksichtigt */ });
  }

  function detachVideo() {
    if (state.video) for (const [ev, fn] of state.listeners) state.video.removeEventListener(ev, fn);
    state.listeners = [];
  }

  function stopDub(restore = true) {
    state.session++;
    state.active = false;
    clearInterval(state.timer);
    state.timer = null;
    cancelSpeech();
    hideSub();
    if (restore && state.video && state.savedVolume != null) state.video.volume = state.savedVolume;
    detachVideo();
    state.video = null;
    state.savedVolume = null;
    state.cues = [];
    state.idx = 0;
  }

  async function start(manual) {
    stopDub();
    const session = state.session;
    const videoId = currentVideoId();
    if (!videoId) { setStatus("off"); return; }
    if (!synth) { setStatus("error", "Dein Browser unterstützt keine Sprachausgabe"); return; }

    setStatus("loading", "Prüfe Video …");
    let info = null;
    for (let i = 0; i < 40 && session === state.session; i++) {
      try { info = await callMain("info", {}, 1500); } catch (_) { info = null; }
      if (info && info.videoId === videoId) break;
      info = null;
      await sleep(250);
    }
    if (session !== state.session) return;
    if (!info) { setStatus(manual ? "error" : "off", "Video-Infos nicht gefunden – Seite neu laden?"); return; }

    const hasGermanAudio = info.audioTracks.some((a) => /^de([.\-_]|$)/i.test(a.id));
    const spokenGerman = info.tracks.some((x) => x.kind === "asr" && x.lang.startsWith("de"));

    if (!manual) {
      if (!settings.autoStart) { setStatus("off", "Klicken zum Übersetzen"); return; }
      if (hasGermanAudio) { setStatus("off", "YouTube hat schon eine deutsche Tonspur – klicken zum Übersetzen"); return; }
      if (spokenGerman) { setStatus("off", "Video ist bereits auf Deutsch"); return; }
      const english = info.tracks.some((x) => x.lang.startsWith("en"));
      if (!english) { setStatus("off", "Kein englisches Video – klicken zum Übersetzen"); return; }
    }

    const src = pickSourceTrack(info, manual);
    if (!src) { setStatus(manual ? "error" : "off", "Für dieses Video gibt es keine Untertitel"); if (manual) toast("Für dieses Video gibt es keine Untertitel – Übersetzung nicht möglich."); return; }

    setStatus("loading", src.translate ? "Übersetze ins Deutsche …" : "Lade deutsche Untertitel …");
    let cues;
    try {
      cues = await loadCues(info, src, session);
    } catch (err) {
      if (session !== state.session) return;
      if (settings.engine === "chrome" && src.translate) {
        // Rückfall auf YouTube-Übersetzung
        const prev = settings.engine;
        try {
          settings.engine = "youtube";
          cues = await loadCues(info, src, session);
          toast("Chrome-Übersetzer nicht verfügbar – nutze YouTube-Übersetzung.");
        } catch (err2) {
          err = err2;
        } finally {
          settings.engine = prev;
        }
      }
      if (!cues) {
        setStatus("error", err.message);
        toast("Fehler: " + err.message);
        return;
      }
    }
    if (session !== state.session || !cues) return;
    if (!cues.length) { setStatus("error", "Untertitel sind leer"); return; }

    state.cues = cues;
    state.active = true;
    const video = getVideo();
    if (video) {
      attachVideo(video);
      state.idx = firstCueAfter(video.currentTime * 1000);
    }
    state.timer = setInterval(tick, 120);
    setStatus("on", "Deutsche Übersetzung aktiv – klicken zum Ausschalten");
    toast("🇩🇪 Deutsche Übersetzung aktiv" + (src.translate ? "" : " (deutsche Untertitel)"));
  }

  // ---------------------------------------------------------------- Oberfläche im Player
  let btn = null;
  let status = { mode: "off", text: "Klicken zum Übersetzen" };

  function setStatus(mode, text) {
    status = { mode, text: text || status.text };
    ensureButton();
    if (btn) {
      btn.dataset.mode = mode;
      btn.title = "YouTube Deutsch: " + status.text;
      btn.setAttribute("aria-label", btn.title);
    }
  }

  function ensureButton() {
    const controls = document.querySelector("#movie_player .ytp-right-controls");
    if (!controls) return;
    if (btn && controls.contains(btn)) return;
    if (!btn) {
      btn = document.createElement("button");
      btn.className = "ytp-button ytde-btn";
      btn.innerHTML = '<span class="ytde-btn-label">DE</span><span class="ytde-btn-dot"></span>';
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (state.active || status.mode === "loading") {
          stopDub();
          setStatus("off", "Aus – klicken zum Übersetzen");
          toast("Originalton");
        } else {
          start(true);
        }
      });
    }
    controls.prepend(btn);
    btn.dataset.mode = status.mode;
    btn.title = "YouTube Deutsch: " + status.text;
  }

  let toastEl = null, toastTimer = null;
  function toast(text) {
    const player = document.getElementById("movie_player");
    if (!player) return;
    if (!toastEl || !player.contains(toastEl)) {
      toastEl = document.createElement("div");
      toastEl.className = "ytde-toast";
      player.appendChild(toastEl);
    }
    toastEl.textContent = text;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl && toastEl.classList.remove("show"), 3200);
  }

  let subEl = null, subTimer = null;
  function showSub(text) {
    if (!settings.showSubs) return;
    const player = document.getElementById("movie_player");
    if (!player) return;
    if (!subEl || !player.contains(subEl)) {
      subEl = document.createElement("div");
      subEl.className = "ytde-subs";
      player.appendChild(subEl);
    }
    clearTimeout(subTimer);
    subTimer = null;
    subEl.textContent = text;
    subEl.classList.add("show");
  }
  function hideSub() {
    clearTimeout(subTimer);
    subTimer = null;
    if (subEl) subEl.classList.remove("show");
  }
  function hideSubLater() {
    if (subEl && subEl.classList.contains("show") && !subTimer) subTimer = setTimeout(hideSub, 1200);
  }

  // ---------------------------------------------------------------- Einstellungen & Navigation
  function loadSettings() {
    return new Promise((resolve) => {
      if (!storage) return resolve();
      storage.get(DEFAULTS, (s) => {
        settings = { ...DEFAULTS, ...s };
        resolve();
      });
    });
  }

  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "sync") return;
      const engineChanged = "engine" in changes;
      for (const [k, { newValue }] of Object.entries(changes)) settings[k] = newValue;
      if (!settings.showSubs) hideSub();
      if (engineChanged && state.active) start(true);
    });
  }

  let lastVideoId = null;
  function onNavigate() {
    const id = currentVideoId();
    if (id === lastVideoId) return;
    lastVideoId = id;
    stopDub();
    setStatus("off", "Klicken zum Übersetzen");
    if (id) start(false);
  }

  document.addEventListener("yt-navigate-start", () => {
    if (currentVideoId() !== lastVideoId) stopDub();
  });
  document.addEventListener("yt-navigate-finish", onNavigate);
  // Sicherheitsnetz, falls ein Navigations-Event fehlt
  setInterval(() => {
    ensureButton();
    if (currentVideoId() !== lastVideoId) onNavigate();
  }, 1000);

  loadSettings().then(onNavigate);

  // Für Tests
  window.__ytde = { parseEvents, mergeCues, buildUrl, pickSourceTrack };
})();
