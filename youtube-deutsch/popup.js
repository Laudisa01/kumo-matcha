const DEFAULTS = {
  autoStart: true,
  originalVolume: 0,
  voiceVolume: 100,
  rate: 1.05,
  voiceName: "",
  showSubs: false,
  engine: "youtube",
};

const $ = (id) => document.getElementById(id);
const outputs = {
  originalVolume: (v) => v + " %",
  voiceVolume: (v) => v + " %",
  rate: (v) => Number(v).toFixed(2) + "×",
};

function fillVoices(selected) {
  const sel = $("voiceName");
  const voices = speechSynthesis.getVoices().filter((v) => /^de(-|_|$)/i.test(v.lang));
  sel.length = 1;
  for (const v of voices) {
    const o = new Option(`${v.name} (${v.lang})`, v.name);
    sel.add(o);
  }
  sel.value = selected || "";
}

chrome.storage.sync.get(DEFAULTS, (s) => {
  for (const key of Object.keys(DEFAULTS)) {
    const el = $(key);
    if (!el) continue;
    if (el.type === "checkbox") el.checked = !!s[key];
    else el.value = s[key];
    if (outputs[key]) $(key + "Out").textContent = outputs[key](s[key]);

    el.addEventListener("input", () => {
      let val = el.type === "checkbox" ? el.checked : el.value;
      if (el.type === "range") val = Number(val);
      if (outputs[key]) $(key + "Out").textContent = outputs[key](val);
      chrome.storage.sync.set({ [key]: val });
    });
  }
  fillVoices(s.voiceName);
  speechSynthesis.addEventListener("voiceschanged", () => fillVoices($("voiceName").value));
});

$("testVoice").addEventListener("click", () => {
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance("Hallo! So klingt die deutsche Übersetzung deiner YouTube-Videos.");
  const v = speechSynthesis.getVoices().find((x) => x.name === $("voiceName").value) ||
            speechSynthesis.getVoices().find((x) => /^de/i.test(x.lang));
  if (v) u.voice = v;
  u.lang = v ? v.lang : "de-DE";
  u.rate = Number($("rate").value);
  u.volume = Number($("voiceVolume").value) / 100;
  speechSynthesis.speak(u);
});
