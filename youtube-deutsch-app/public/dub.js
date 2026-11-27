// Spricht deutsche Untertitel synchron zum Video mit der Sprachausgabe des Geräts.
// Unabhängig vom Player: braucht nur getTime() (Sekunden), isPlaying() und getRate().
(function () {
  "use strict";

  const synth = window.speechSynthesis || null;

  function germanVoices() {
    return synth ? synth.getVoices().filter((v) => /^de(-|_|$)/i.test(v.lang)) : [];
  }

  function bestVoice(name) {
    const all = synth ? synth.getVoices() : [];
    if (name) {
      const v = all.find((x) => x.name === name);
      if (v) return v;
    }
    const score = (v) =>
      (/natural|neural|online|premium|enhanced/i.test(v.name) ? 4 : 0) +
      (/google/i.test(v.name) ? 3 : 0) +
      (/de-DE/i.test(v.lang) ? 1 : 0) +
      (v.localService ? 0 : 1);
    return germanVoices().sort((a, b) => score(b) - score(a))[0] || null;
  }

  // iOS/Android erlauben Sprachausgabe erst nach einer Berührung – einmal "aufwecken".
  let unlocked = false;
  function unlock() {
    if (unlocked || !synth) return;
    unlocked = true;
    try {
      const u = new SpeechSynthesisUtterance(" ");
      u.volume = 0;
      synth.speak(u);
    } catch (_) {}
  }

  class Dubber {
    constructor(opts) {
      this.getTime = opts.getTime;
      this.isPlaying = opts.isPlaying;
      this.getRate = opts.getRate || (() => 1);
      this.onSub = opts.onSub || (() => {});
      this.settings = opts.settings; // { rate, voiceName, voiceVolume }
      this.cues = [];
      this.idx = 0;
      this.timer = null;
      this.utter = null;
      this.cps = 14; // Zeichen pro Sekunde bei Tempo 1 – wird gemessen und angepasst
      this.lastT = null;
      this.lastNow = 0;
      this.wasPlaying = false;
      this.subTimer = null;
    }

    setCues(cues) {
      this.cues = cues.map((c) => ({ start: c.s, end: c.e, text: c.t }));
      this.resync();
    }

    start() {
      if (this.timer || !synth) return;
      this.timer = setInterval(() => this.tick(), 120);
    }

    stop() {
      clearInterval(this.timer);
      this.timer = null;
      this.cancel();
      this.onSub(null);
    }

    get running() {
      return !!this.timer;
    }

    cancel() {
      this.utter = null;
      if (synth) synth.cancel();
    }

    firstCueAfter(ms) {
      const c = this.cues;
      let lo = 0, hi = c.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (c[mid].end <= ms) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    }

    resync() {
      this.cancel();
      const t = this.getTime();
      this.idx = this.firstCueAfter((Number.isFinite(t) ? t : 0) * 1000);
      this.lastT = null;
    }

    tick() {
      const playing = this.isPlaying();
      const t = this.getTime();
      const now = performance.now();

      if (!playing) {
        if (this.wasPlaying) {
          // Pausiert: Satz abbrechen und beim Weiterspielen wiederholen
          if (this.utter && synth.speaking) this.idx = Math.min(this.idx, this.utter.index);
          this.cancel();
          this.onSub(null);
        }
        this.wasPlaying = false;
        this.lastT = null;
        return;
      }

      // Spulen erkennen (Zeitsprung)
      if (this.lastT != null) {
        const expected = this.lastT + ((now - this.lastNow) / 1000) * this.getRate();
        if (Math.abs(t - expected) > 1.5) {
          this.resync();
          this.onSub(null);
        }
      } else if (!this.wasPlaying) {
        // Gerade gestartet – Position prüfen
        const pos = this.firstCueAfter(t * 1000);
        if (Math.abs(pos - this.idx) > 1) this.idx = pos;
      }
      this.wasPlaying = true;
      this.lastT = t;
      this.lastNow = now;

      const ms = t * 1000;
      while (this.idx < this.cues.length && this.cues[this.idx].start <= ms + 150) {
        const i = this.idx++;
        const cue = this.cues[i];
        if (ms > cue.end + 1500 || !cue.text) continue; // verpasst – überspringen
        this.speak(i, ms);
      }

      if ((!this.utter || !synth.speaking) && !this.subTimer) {
        this.subTimer = setTimeout(() => {
          this.subTimer = null;
          if (!this.utter) this.onSub(null);
        }, 1200);
      }
    }

    speak(i, nowMs) {
      const cue = this.cues[i];
      const next = this.cues[i + 1];
      const playRate = this.getRate() || 1;
      let available = ((next ? next.start : cue.end + 2500) - nowMs) / 1000 / playRate;

      if (this.utter && synth.speaking) {
        const remaining = this.utter.estSec - (performance.now() - this.utter.started) / 1000;
        if (remaining > 3.5) this.cancel(); // zu weit hinterher – aufholen
        else if (remaining > 0) available -= remaining;
      }

      const s = this.settings;
      const base = (s.rate || 1) * Math.min(playRate, 2);
      const needed = cue.text.length / this.cps / Math.max(available, 0.6);
      const rate = Math.max(0.5, Math.min(2.2, Math.max(base, needed)));

      const u = new SpeechSynthesisUtterance(cue.text);
      const voice = bestVoice(s.voiceName);
      if (voice) u.voice = voice;
      u.lang = voice ? voice.lang : "de-DE";
      u.rate = rate;
      u.volume = Math.max(0, Math.min(1, (s.voiceVolume ?? 100) / 100));

      const info = { index: i, started: performance.now(), estSec: cue.text.length / this.cps / rate, rate, spokeStart: 0 };
      u.onstart = () => { info.spokeStart = performance.now(); };
      u.onend = () => {
        if (info.spokeStart && cue.text.length > 25) {
          const secs = (performance.now() - info.spokeStart) / 1000;
          if (secs > 0.5) {
            const measured = cue.text.length / (secs * info.rate);
            this.cps = Math.max(8, Math.min(25, this.cps * 0.7 + measured * 0.3));
          }
        }
        if (this.utter === info) this.utter = null;
      };
      u.onerror = () => { if (this.utter === info) this.utter = null; };

      this.utter = info;
      clearTimeout(this.subTimer);
      this.subTimer = null;
      synth.speak(u);
      this.onSub(cue.text);
    }
  }

  window.Dub = { Dubber, germanVoices, bestVoice, unlock, supported: !!synth };
})();
