const statusEl = document.getElementById("status");
const timeEl = document.getElementById("time");
const rangeEl = document.getElementById("range");

const btnPlay = document.getElementById("play");
const btnMute = document.getElementById("mute");
const btnRate = document.getElementById("rate");
const rateText = document.getElementById("rateText");

const opEl = document.getElementById("opacity");
const btnClose = document.getElementById("btnClose");

let lastState = null;
let seeking = false;

function sendToTab(payload) {
  chrome.runtime.sendMessage({ type: "VIDLIFT_TO_TAB", payload }, () => {});
}

function fmt(s) {
  s = Math.max(0, Math.floor(s || 0));
  const m = Math.floor(s / 60);
  const ss = String(s % 60).padStart(2, "0");
  return `${m}:${ss}`;
}

function setPlayState(paused) {
  // paused=true => show PLAY icon
  btnPlay.dataset.state = paused ? "paused" : "playing";
  btnPlay.setAttribute("aria-label", paused ? "Play" : "Pause");
  btnPlay.title = paused ? "Play" : "Pause";
}

function setMuteState(muted) {
  // muted=true => show MUTE icon
  btnMute.dataset.state = muted ? "muted" : "unmuted";
  btnMute.setAttribute("aria-label", muted ? "Unmute" : "Mute");
  btnMute.title = muted ? "Unmute" : "Mute";
}

function setUI(state) {
  lastState = state;

  const t = state?.t ?? 0;
  const d = state?.d ?? 0;

  statusEl.textContent = d > 0 ? "Connected ✅" : "Waiting for a playing video…";
  timeEl.textContent = `${fmt(t)} / ${fmt(d)}`;

  if (!seeking) {
    const max = 1000;
    rangeEl.max = String(max);
    rangeEl.value = d > 0 ? String(Math.round((t / d) * max)) : "0";
  }

  setPlayState(!!state?.paused);
  setMuteState(!!state?.muted);
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "VIDLIFT_PLAYER_STATE") {
    setUI(msg.payload);
  }
});

function poll() {
  sendToTab({ type: "PLAYER_GET_STATE" });
}

// Actions
btnPlay.addEventListener("click", () => sendToTab({ type: "PLAYER_PLAY_PAUSE" }));
btnMute.addEventListener("click", () => sendToTab({ type: "PLAYER_MUTE" }));

// Speed toggle
const rates = [1, 1.25, 1.5, 2];
let rateIndex = 0;

btnRate.addEventListener("click", () => {
  rateIndex = (rateIndex + 1) % rates.length;
  const label = `${rates[rateIndex].toFixed(2).replace(/\.00$/, ".0")}x`;
  rateText.textContent = label;
  sendToTab({ type: "PLAYER_RATE", rate: rates[rateIndex] });
});

// Seek bar
rangeEl.addEventListener("input", () => {
  seeking = true;
});

rangeEl.addEventListener("change", () => {
  if (!lastState) return;
  const d = lastState.d || 0;
  const v = Number(rangeEl.value || 0);
  const t = d > 0 ? (v / 1000) * d : 0;
  sendToTab({ type: "PLAYER_SEEK_ABS", t });
  seeking = false;
});

// Opacity
opEl.addEventListener("input", () => {
  const op = Number(opEl.value || 0.92);
  document.body.style.opacity = String(op);
});

// Close
btnClose.addEventListener("click", () => window.close());

// ✅ Initial states (icons correct before first state arrives)
setPlayState(true);     // paused => show Play icon
setMuteState(false);    // unmuted => show volume icon

// Start polling
poll();
setInterval(poll, 400);
