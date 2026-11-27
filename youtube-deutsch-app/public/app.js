// YT Deutsch – Web-App
(function () {
  "use strict";

  // ------------------------------------------------------------------ Hilfen & Speicher
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const store = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem("ytde." + key);
        return v == null ? fallback : JSON.parse(v);
      } catch (_) {
        return fallback;
      }
    },
    set(key, value) {
      try { localStorage.setItem("ytde." + key, JSON.stringify(value)); } catch (_) {}
    },
  };

  const DEFAULTS = { autoStart: true, originalVolume: 0, voiceVolume: 100, rate: 1.05, voiceName: "", showSubs: true };
  const settings = { ...DEFAULTS, ...store.get("settings", {}) };
  const saveSettings = () => store.set("settings", settings);

  function addHistory(video) {
    const list = store.get("history", []).filter((v) => v.id !== video.id);
    list.unshift({ id: video.id, title: video.title, channel: video.channel, thumb: video.thumb });
    store.set("history", list.slice(0, 30));
  }

  let toastTimer;
  function toast(text) {
    const el = $("#toast");
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 3000);
  }

  async function api(path) {
    const res = await fetch(path);
    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) throw new Error((data && data.error) || "Server nicht erreichbar");
    return data;
  }

  // Sprachausgabe bei der ersten Berührung freischalten (iOS/Android)
  ["pointerdown", "keydown", "touchend"].forEach((ev) =>
    document.addEventListener(ev, () => window.Dub.unlock(), { once: true, capture: true })
  );

  // ------------------------------------------------------------------ YouTube-Link erkennen
  function parseVideoId(input) {
    const s = input.trim();
    if (/^[\w-]{11}$/.test(s)) return s;
    try {
      const u = new URL(s.startsWith("http") ? s : "https://" + s);
      if (/(^|\.)youtu\.be$/.test(u.hostname)) return u.pathname.slice(1, 12) || null;
      if (/(^|\.)youtube(-nocookie)?\.com$/.test(u.hostname)) {
        if (u.searchParams.get("v")) return u.searchParams.get("v");
        const m = u.pathname.match(/^\/(?:shorts|live|embed|v)\/([\w-]{11})/);
        if (m) return m[1];
      }
    } catch (_) {}
    return null;
  }

  // ------------------------------------------------------------------ Router
  let cleanup = null;
  function navigate(url, replace) {
    if (replace) history.replaceState(null, "", url);
    else history.pushState(null, "", url);
    render();
  }

  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-link]");
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    navigate(a.getAttribute("href"));
  });
  window.addEventListener("popstate", render);

  function render() {
    if (cleanup) { cleanup(); cleanup = null; }
    const url = new URL(location.href);
    const view = $("#view");
    window.scrollTo(0, 0);
    if (url.pathname === "/watch" && url.searchParams.get("v")) {
      cleanup = renderWatch(view, url.searchParams.get("v"));
    } else if (url.pathname === "/search" && url.searchParams.get("q")) {
      $("#searchInput").value = url.searchParams.get("q");
      cleanup = renderSearch(view, url.searchParams.get("q"));
    } else {
      cleanup = renderHome(view);
    }
  }

  $("#searchForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = $("#searchInput").value.trim();
    if (!q) return;
    $("#searchInput").blur();
    const id = parseVideoId(q);
    if (id) {
      $("#searchInput").value = "";
      return navigate("/watch?v=" + id);
    }
    const recent = store.get("searches", []).filter((s) => s.toLowerCase() !== q.toLowerCase());
    recent.unshift(q);
    store.set("searches", recent.slice(0, 8));
    navigate("/search?q=" + encodeURIComponent(q));
  });

  // ------------------------------------------------------------------ Video-Karten
  function card(v, compact) {
    return `
      <a class="card${compact ? " compact" : ""}" href="/watch?v=${esc(v.id)}" data-link>
        <div class="thumb">
          <img src="${esc(v.thumb || `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`)}" alt="" loading="lazy">
          ${v.duration ? `<span class="dur">${esc(v.duration)}</span>` : v.live ? '<span class="dur live">LIVE</span>' : ""}
        </div>
        <div class="meta">
          <h3>${esc(v.title)}</h3>
          <p>${esc(v.channel)}${v.views ? " · " + esc(v.views) : ""}${v.published ? " · " + esc(v.published) : ""}</p>
        </div>
      </a>`;
  }

  // Lädt Suchergebnisse in ein Raster, mit "endlosem" Nachladen
  function resultList(container, query, { exclude, limit } = {}) {
    let continuation = null;
    let loading = false;
    let done = false;
    let count = 0;
    const seen = new Set(exclude ? [exclude] : []);
    const sentinel = document.createElement("div");
    sentinel.className = "sentinel";

    async function load() {
      if (loading || done) return;
      loading = true;
      sentinel.innerHTML = '<div class="spinner"></div>';
      try {
        const qs = continuation ? "continuation=" + encodeURIComponent(continuation) : "q=" + encodeURIComponent(query);
        const data = await api("/api/search?" + qs);
        const html = data.items.filter((v) => !seen.has(v.id) && seen.add(v.id)).map((v) => card(v)).join("");
        container.insertAdjacentHTML("beforeend", html);
        count += data.items.length;
        continuation = data.continuation;
        if (!continuation || !data.items.length || (limit && count >= limit)) done = true;
        if (!container.children.length) container.innerHTML = '<p class="empty">Keine Videos gefunden.</p>';
        sentinel.innerHTML = "";
      } catch (err) {
        done = true;
        sentinel.innerHTML = `<p class="empty">${esc(err.message)}</p>`;
      }
      loading = false;
    }

    container.after(sentinel);
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) load();
    }, { rootMargin: "600px" });
    io.observe(sentinel);
    load();
    return () => io.disconnect();
  }

  // ------------------------------------------------------------------ Startseite
  const TOPICS = ["TED Talks", "Wissenschaft erklärt englisch", "Kurzgesagt", "Tech Review", "Dokumentation englisch", "Kochen Rezepte english", "Podcast english", "History documentary"];

  function renderHome(view) {
    const hist = store.get("history", []);
    const recent = store.get("searches", []);
    const topic = store.get("topic", TOPICS[0]);
    view.innerHTML = `
      <section class="hero">
        <h1>Englische Videos.<br><span class="flag-text">Auf Deutsch gesprochen.</span></h1>
        <p>Such ein Video oder füg einen YouTube-Link ein. Englische Videos werden automatisch übersetzt und vorgelesen.</p>
      </section>
      ${hist.length ? `
        <h2 class="section-title">Weiterschauen</h2>
        <div class="row-scroll">${hist.slice(0, 12).map((v) => card(v, true)).join("")}</div>` : ""}
      ${recent.length ? `
        <h2 class="section-title">Zuletzt gesucht</h2>
        <div class="chips">${recent.map((q) => `<a class="chip" data-link href="/search?q=${encodeURIComponent(q)}">${esc(q)}</a>`).join("")}</div>` : ""}
      <h2 class="section-title">Entdecken</h2>
      <div class="chips" id="topics">${TOPICS.map((t) => `<button class="chip${t === topic ? " active" : ""}" data-topic="${esc(t)}">${esc(t)}</button>`).join("")}</div>
      <div class="grid" id="homeGrid"></div>`;

    let stop = resultList($("#homeGrid", view), topic, { limit: 40 });
    $("#topics", view).addEventListener("click", (e) => {
      const b = e.target.closest("[data-topic]");
      if (!b) return;
      view.querySelectorAll("#topics .chip").forEach((c) => c.classList.toggle("active", c === b));
      store.set("topic", b.dataset.topic);
      stop();
      $("#homeGrid", view).innerHTML = "";
      view.querySelectorAll(".sentinel").forEach((s) => s.remove());
      stop = resultList($("#homeGrid", view), b.dataset.topic, { limit: 40 });
    });
    return () => stop();
  }

  // ------------------------------------------------------------------ Suche
  function renderSearch(view, q) {
    document.title = q + " – YT Deutsch";
    view.innerHTML = `<h2 class="section-title">Ergebnisse für „${esc(q)}“</h2><div class="grid" id="results"></div>`;
    return resultList($("#results", view), q);
  }

  // ------------------------------------------------------------------ YouTube-Player laden
  let ytReady = null;
  function loadYouTubeApi() {
    if (ytReady) return ytReady;
    ytReady = new Promise((resolve, reject) => {
      if (window.YT && window.YT.Player) return resolve(window.YT);
      window.onYouTubeIframeAPIReady = () => resolve(window.YT);
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      s.onerror = () => { ytReady = null; reject(new Error("YouTube-Player konnte nicht geladen werden")); };
      document.head.appendChild(s);
    });
    return ytReady;
  }

  // ------------------------------------------------------------------ Video ansehen
  function renderWatch(view, videoId) {
    let alive = true;
    let player = null;
    let dub = null;           // geladene Übersetzung (Antwort von /api/dub)
    let dubError = null;
    let dubOn = false;        // Nutzer möchte deutsche Stimme
    let savedVolume = 100;
    let volTimer = null;
    let started = false;

    const hist = store.get("history", []).find((v) => v.id === videoId);
    document.title = (hist ? hist.title : "Video") + " – YT Deutsch";

    view.innerHTML = `
      <div class="watch">
        <div class="stage" id="stage">
          <div class="player-wrap"><div id="ytplayer"></div></div>
          <button class="play-overlay" id="playOverlay" aria-label="Abspielen">
            <span class="play-circle"><svg viewBox="0 0 24 24" width="38" height="38"><path fill="currentColor" d="M8 5v14l11-7z"/></svg></span>
            <span class="play-label" id="playLabel">Abspielen</span>
          </button>
          <div class="subs" id="subs" aria-live="off"></div>
          <button class="fs-btn" id="fsBtn" aria-label="Vollbild mit Untertiteln" hidden>
            <svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/></svg>
          </button>
        </div>

        <div class="dubbar">
          <button class="dub-toggle" id="dubToggle" aria-pressed="false">
            <span class="flag"></span>
            <span class="dub-text"><b>Deutsche Stimme</b><small id="dubStatus">Übersetzung wird geladen …</small></span>
            <span class="switch-ui"></span>
          </button>
        </div>

        <div class="video-info">
          <h1 id="vTitle">${esc(hist ? hist.title : "")}</h1>
          <p id="vChannel">${esc(hist ? hist.channel : "")}</p>
          <a class="yt-link" href="https://www.youtube.com/watch?v=${esc(videoId)}" target="_blank" rel="noopener">Auf YouTube öffnen ↗</a>
        </div>

        <h2 class="section-title">Weitere Videos</h2>
        <div class="grid" id="related"></div>
      </div>`;

    const stage = $("#stage", view);
    const overlay = $("#playOverlay", view);
    const subsEl = $("#subs", view);
    const toggleBtn = $("#dubToggle", view);
    const statusEl = $("#dubStatus", view);
    let stopRelated = null;

    const setStatus = (txt) => { statusEl.textContent = txt; };
    const updateToggle = () => {
      toggleBtn.setAttribute("aria-pressed", String(dubOn));
      toggleBtn.classList.toggle("on", dubOn);
      $("#playLabel", view).textContent = dubOn && dub ? "Auf Deutsch abspielen" : "Abspielen";
    };

    // Fullscreen mit eigenen Untertiteln (wo der Browser es erlaubt, z. B. Android)
    if (document.fullscreenEnabled && stage.requestFullscreen) {
      const fsBtn = $("#fsBtn", view);
      fsBtn.hidden = false;
      fsBtn.addEventListener("click", () => {
        if (document.fullscreenElement) document.exitFullscreen();
        else stage.requestFullscreen().then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock("landscape").catch(() => {})).catch(() => {});
      });
    }

    const dubber = new window.Dub.Dubber({
      settings,
      getTime: () => (player && player.getCurrentTime ? player.getCurrentTime() : 0),
      isPlaying: () => !!(player && player.getPlayerState && player.getPlayerState() === 1),
      getRate: () => (player && player.getPlaybackRate ? player.getPlaybackRate() : 1),
      onSub: (text) => {
        if (text && settings.showSubs) {
          subsEl.textContent = text;
          subsEl.classList.add("show");
        } else subsEl.classList.remove("show");
      },
    });

    function applyVolume() {
      if (!player || !player.mute) return;
      const target = settings.originalVolume;
      if (target <= 0) {
        if (!player.isMuted()) player.mute();
      } else {
        if (player.isMuted()) player.unMute();
        if (Math.abs(player.getVolume() - target) > 1) player.setVolume(target);
      }
    }

    function enableDub() {
      if (!dub) return;
      if (!player || !player.mute) { setStatus("Bereit · startet mit dem Video"); return; }
      if (!window.Dub.supported) { setStatus("Dein Browser hat keine Sprachausgabe"); return; }
      if (!dubber.running) {
        savedVolume = player.getVolume ? player.getVolume() || 100 : 100;
        dubber.setCues(dub.cues);
        dubber.start();
        applyVolume();
        clearInterval(volTimer);
        volTimer = setInterval(applyVolume, 600);
      }
      const how = dub.method === "de-untertitel" ? "deutsche Untertitel" : "übersetzt";
      setStatus(`Aktiv · ${how} · ${dub.cues.length} Sätze`);
    }

    function disableDub() {
      clearInterval(volTimer);
      volTimer = null;
      if (dubber.running) {
        dubber.stop();
        if (player && player.unMute) {
          player.unMute();
          player.setVolume(savedVolume);
        }
      }
      if (dub) setStatus("Aus · Originalton");
    }

    function setDub(on) {
      dubOn = on;
      updateToggle();
      if (on && dub) enableDub();
      else if (on && dubError) { setStatus(dubError); }
      else if (on) setStatus("Übersetzung wird geladen …");
      else disableDub();
    }

    toggleBtn.addEventListener("click", () => {
      window.Dub.unlock();
      setDub(!dubOn);
      toast(dubOn ? "🇩🇪 Deutsche Stimme an" : "Originalton");
    });

    overlay.addEventListener("click", () => {
      window.Dub.unlock();
      if (!player || !player.playVideo) return;
      if (dubOn && dub && settings.originalVolume <= 0) player.mute(); // stumm starten ist immer erlaubt
      player.playVideo();
      overlay.classList.add("hidden");
    });

    // Übersetzung parallel zum Player laden
    api("/api/dub?v=" + encodeURIComponent(videoId))
      .then((data) => {
        if (!alive) return;
        dub = data;
        if (data.title) {
          $("#vTitle", view).textContent = data.title;
          $("#vChannel", view).textContent = data.channel;
          document.title = data.title + " – YT Deutsch";
          addHistory({ id: videoId, title: data.title, channel: data.channel, thumb: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` });
          if (!stopRelated) stopRelated = resultList($("#related", view), data.channel || data.title, { exclude: videoId, limit: 20 });
        }
        if (data.spokenGerman) {
          setStatus("Video ist schon auf Deutsch – antippen zum Vorlesen");
          setDub(false);
        } else if (data.germanAudio && !dubOn) {
          setStatus("Es gibt eine deutsche YouTube-Tonspur – antippen für Vorlesen");
          setDub(settings.autoStart);
        } else {
          if (!dubOn) setStatus("Bereit – antippen zum Einschalten");
          if (settings.autoStart || dubOn) setDub(true);
        }
      })
      .catch((err) => {
        if (!alive) return;
        dubError = err.message;
        setStatus(err.message);
        toggleBtn.classList.add("error");
        if (!stopRelated) stopRelated = resultList($("#related", view), hist ? hist.channel : "english", { exclude: videoId, limit: 20 });
      });

    loadYouTubeApi()
      .then((YT) => {
        if (!alive) return;
        player = new YT.Player("ytplayer", {
          videoId,
          host: "https://www.youtube.com",
          playerVars: { playsinline: 1, rel: 0, modestbranding: 1, cc_load_policy: 0, iv_load_policy: 3, hl: "de", fs: 1 },
          events: {
            onReady: () => {
              if (!alive) return;
              if (dubOn && dub) enableDub();
            },
            onStateChange: (e) => {
              if (e.data === 1 && !started) {
                started = true;
                overlay.classList.add("hidden");
                if (dubOn && dub) enableDub();
              }
            },
            onError: (e) => {
              const msg = e.data === 101 || e.data === 150
                ? "Dieses Video darf nur direkt auf YouTube abgespielt werden."
                : e.data === 100 ? "Video nicht gefunden oder privat." : "Video kann nicht abgespielt werden.";
              overlay.classList.add("hidden");
              stage.insertAdjacentHTML("beforeend", `<div class="player-error"><p>${esc(msg)}</p><a class="btn" href="https://www.youtube.com/watch?v=${esc(videoId)}" target="_blank" rel="noopener">Auf YouTube öffnen</a></div>`);
            },
          },
        });
      })
      .catch((err) => toast(err.message));

    updateToggle();

    return () => {
      alive = false;
      clearInterval(volTimer);
      dubber.stop();
      if (stopRelated) stopRelated();
      try { player && player.destroy && player.destroy(); } catch (_) {}
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }

  // ------------------------------------------------------------------ Einstellungen
  const sheet = $("#settingsSheet");
  const backdrop = $("#sheetBackdrop");
  const outputs = {
    originalVolume: (v) => v + " %",
    voiceVolume: (v) => v + " %",
    rate: (v) => Number(v).toFixed(2) + "×",
  };

  function fillVoices() {
    const sel = $("#set-voiceName");
    const voices = window.Dub.germanVoices();
    sel.length = 1;
    for (const v of voices) sel.add(new Option(`${v.name} (${v.lang})`, v.name));
    sel.value = voices.some((v) => v.name === settings.voiceName) ? settings.voiceName : "";
  }
  if (window.speechSynthesis) speechSynthesis.addEventListener("voiceschanged", fillVoices);

  for (const key of Object.keys(DEFAULTS)) {
    const el = $("#set-" + key);
    if (!el) continue;
    if (el.type === "checkbox") el.checked = !!settings[key];
    else el.value = settings[key];
    if (outputs[key]) $("#out-" + key).textContent = outputs[key](settings[key]);
    el.addEventListener("input", () => {
      let val = el.type === "checkbox" ? el.checked : el.value;
      if (el.type === "range") val = Number(val);
      settings[key] = val;
      if (outputs[key]) $("#out-" + key).textContent = outputs[key](val);
      if (key === "showSubs" && !val) document.querySelectorAll(".subs").forEach((s) => s.classList.remove("show"));
      saveSettings();
    });
  }

  function openSheet() {
    fillVoices();
    sheet.hidden = backdrop.hidden = false;
    requestAnimationFrame(() => { sheet.classList.add("open"); backdrop.classList.add("open"); });
  }
  function closeSheet() {
    sheet.classList.remove("open");
    backdrop.classList.remove("open");
    setTimeout(() => { sheet.hidden = backdrop.hidden = true; }, 220);
  }
  $("#settingsBtn").addEventListener("click", openSheet);
  $("#closeSheet").addEventListener("click", closeSheet);
  backdrop.addEventListener("click", closeSheet);

  $("#testVoice").addEventListener("click", () => {
    if (!window.speechSynthesis) return toast("Keine Sprachausgabe verfügbar");
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance("Hallo! So klingt die deutsche Übersetzung deiner Videos.");
    const v = window.Dub.bestVoice(settings.voiceName);
    if (v) u.voice = v;
    u.lang = v ? v.lang : "de-DE";
    u.rate = settings.rate;
    u.volume = settings.voiceVolume / 100;
    speechSynthesis.speak(u);
    if (!window.Dub.germanVoices().length) toast("Keine deutsche Stimme installiert – Gerät nutzt Standardstimme");
  });

  // ------------------------------------------------------------------ Start
  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }
  render();
})();
