// VidLift Premium Mini-Player (Shadow DOM + Save position + Keyboard)
console.log("VidLift: content.js injected on", window.location.href);

(function () {
  const CONFIG = {
    buttonId: "vidlift-floating-button",
    hostId: "vidlift-shadow-host",
    overlayId: "vidlift-mini-overlay",
    scanIntervalMs: 1200,
    icon: "📺",
    // seek steps
    seekSeconds: 5
  };

  const STORE_DEFAULTS = {
    vidliftEnableGlobal: true,
    vidliftDisabledHosts: [],
    // force mini for consistent UI
    vidliftDefaultMode: "mini",
    // saved positions
    vidliftBtnPos: null,   // { right, bottom }
    vidliftMiniPos: null   // { right, bottom }
  };

  let currentVideo = null;
  let mode = "normal"; // normal | mini
  const originalVideoMap = new WeakMap();

  // Shadow DOM refs
  let shadowHost = null;
  let shadowRoot = null;

  // UI refs
  let ui = {
    overlay: null,
    header: null,
    body: null,
    controls: null,
    btnClose: null,
    btnPlay: null,
    btnBack: null,
    btnFwd: null,
    btnMute: null,
    time: null,
    progress: null,
    progressFill: null,
    toast: null
  };

  // state
  let rafId = null;
  let isDragging = false;
  let dragStart = { x: 0, y: 0, right: 0, bottom: 0 };
  let isBtnDragging = false;
  let btnDragStart = { x: 0, y: 0, right: 0, bottom: 0 };

  ////////////////////////////////////////////////////////
  // 1) Options (respect enable/disabled hosts)
  ////////////////////////////////////////////////////////
  function readSettings(cb) {
    try {
      if (!chrome?.storage?.sync) return cb(STORE_DEFAULTS);
      chrome.storage.sync.get(STORE_DEFAULTS, (data) => cb(data));
    } catch {
      cb(STORE_DEFAULTS);
    }
  }

  readSettings((data) => {
    const host = window.location.hostname;
    if (!data.vidliftEnableGlobal) return;
    if (data.vidliftDisabledHosts?.includes(host)) return;

    ensureShadow();
    startScan();
    ensureFloatingButton(data.vidliftBtnPos);
  });

  ////////////////////////////////////////////////////////
  // 2) Scan video
  ////////////////////////////////////////////////////////
  function startScan() {
    scanForVideo();
    setInterval(scanForVideo, CONFIG.scanIntervalMs);
  }

  function scanForVideo() {
    const videos = Array.from(document.querySelectorAll("video"));
    if (!videos.length) return;

    let best = null;
    let bestArea = 0;

    for (const v of videos) {
      const rect = v.getBoundingClientRect();
      if (rect.width < 120 || rect.height < 90) continue;
      const area = rect.width * rect.height;
      if (area > bestArea) {
        bestArea = area;
        best = v;
      }
    }

    if (best && best !== currentVideo) {
      currentVideo = best;
      // console.log("VidLift: main video detected");
    }
  }

  ////////////////////////////////////////////////////////
  // 3) Shadow DOM (isolation totale du style)
  ////////////////////////////////////////////////////////
  function ensureShadow() {
    if (shadowRoot) return;

    shadowHost = document.getElementById(CONFIG.hostId);
    if (!shadowHost) {
      shadowHost = document.createElement("div");
      shadowHost.id = CONFIG.hostId;
      shadowHost.style.all = "initial";
      shadowHost.style.position = "fixed";
      shadowHost.style.inset = "0";
      shadowHost.style.zIndex = "2147483647";
      shadowHost.style.pointerEvents = "none";
      document.documentElement.appendChild(shadowHost);
    }

    shadowRoot = shadowHost.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = `
      :host { all: initial; }
      .vdl-btn {
        pointer-events: auto;
        position: fixed;
        width: 50px; height: 50px;
        border-radius: 999px;
        border: 1px solid rgba(255,255,255,.16);
        background: radial-gradient(120% 120% at 30% 20%, rgba(99,102,241,.95), rgba(168,85,247,.92));
        box-shadow: 0 18px 50px rgba(0,0,0,.45);
        display: grid; place-items: center;
        cursor: pointer;
        user-select: none;
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        transition: transform .16s ease, box-shadow .16s ease, filter .16s ease, opacity .16s ease;
        opacity: .96;
      }
      .vdl-btn:hover { transform: translateY(-2px) scale(1.02); box-shadow: 0 24px 66px rgba(0,0,0,.56); filter: saturate(1.1); opacity: 1; }
      .vdl-btn:active { transform: translateY(0) scale(.98); }
      .vdl-btn .ic { font-family: system-ui, sans-serif; font-size: 18px; color: white; }

      .overlay {
        pointer-events: auto;
        position: fixed;
        width: 420px; height: 260px;
        border-radius: 18px;
        overflow: hidden;
        border: 1px solid rgba(148,163,184,.18);
        box-shadow: 0 26px 90px rgba(0,0,0,.62);
        background:
          radial-gradient(1200px 400px at top left, rgba(99,102,241,.22), transparent 55%),
          radial-gradient(900px 300px at bottom right, rgba(168,85,247,.18), transparent 55%),
          rgba(2,6,23,.78);
        backdrop-filter: blur(14px);
        -webkit-backdrop-filter: blur(14px);
        display: flex;
        flex-direction: column;
      }

      .header {
        height: 38px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0 10px;
        background: linear-gradient(90deg, rgba(15,23,42,.86), rgba(2,6,23,.62));
        border-bottom: 1px solid rgba(148,163,184,.12);
        color: rgba(229,231,235,.92);
        font-family: system-ui, sans-serif;
        font-size: 12px;
        user-select: none;
        cursor: move;
      }
      .title {
        min-width: 0;
        display:flex;
        align-items:center;
        gap:10px;
      }
      .title .site {
        max-width: 220px;
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
        letter-spacing: .2px;
        font-weight: 600;
      }
      .title .kbd {
        font-size: 11px;
        color: rgba(229,231,235,.62);
        border: 1px solid rgba(148,163,184,.14);
        padding: 3px 8px;
        border-radius: 999px;
        background: rgba(2,6,23,.35);
      }

      .close {
        width: 28px; height: 28px;
        border-radius: 10px;
        border: 1px solid rgba(148,163,184,.14);
        background: rgba(2,6,23,.25);
        color: rgba(229,231,235,.78);
        cursor: pointer;
        display:grid; place-items:center;
        transition: transform .12s ease, background .12s ease, color .12s ease;
      }
      .close:hover { background: rgba(2,6,23,.45); color: rgba(248,113,113,.95); transform: translateY(-1px); }

      .body {
        flex: 1 1 auto;
        background: black;
        display:flex;
        align-items:center;
        justify-content:center;
      }

      .controls {
        height: 54px;
        display:flex;
        flex-direction: column;
        gap: 8px;
        padding: 10px 12px;
        background: rgba(2,6,23,.70);
        border-top: 1px solid rgba(148,163,184,.12);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        font-family: system-ui, sans-serif;
      }

      .row {
        display:flex;
        align-items:center;
        justify-content: space-between;
        gap: 10px;
      }

      .btns { display:flex; gap: 8px; align-items:center; }

      .cbtn {
        min-width: 44px;
        height: 32px;
        border-radius: 999px;
        border: 1px solid rgba(148,163,184,.16);
        background: rgba(31,41,55,.42);
        color: rgba(229,231,235,.92);
        cursor: pointer;
        transition: transform .12s ease, background .12s ease, border .12s ease;
        display:grid; place-items:center;
        font-size: 12px;
      }
      .cbtn:hover { background: rgba(55,65,81,.70); border-color: rgba(148,163,184,.26); transform: translateY(-1px); }
      .cbtn:active { transform: translateY(0) scale(.98); }

      .time {
        font-size: 12px;
        color: rgba(229,231,235,.82);
        letter-spacing: .2px;
        min-width: 94px;
        text-align: right;
      }

      .progress {
        height: 6px;
        border-radius: 999px;
        background: rgba(148,163,184,.14);
        overflow: hidden;
        cursor: pointer;
      }
      .fill {
        height: 100%;
        width: 0%;
        background: linear-gradient(90deg, rgba(99,102,241,.95), rgba(168,85,247,.92));
        border-radius: 999px;
      }

      .toast {
        pointer-events: none;
        position: fixed;
        padding: 7px 12px;
        border-radius: 999px;
        font-family: system-ui, sans-serif;
        font-size: 12px;
        font-weight: 650;
        color: rgba(229,231,235,.92);
        background: rgba(2,6,23,.72);
        border: 1px solid rgba(148,163,184,.18);
        box-shadow: 0 18px 50px rgba(0,0,0,.45);
        opacity: 0;
        transform: translateY(-6px);
        transition: opacity .16s ease, transform .16s ease;
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
      }
      .toast.show { opacity: 1; transform: translateY(0); }
    `;
    shadowRoot.appendChild(style);
  }

  ////////////////////////////////////////////////////////
  // 4) Floating button (shadow UI)
  ////////////////////////////////////////////////////////
  function ensureFloatingButton(savedPos) {
    const existing = shadowRoot.querySelector(".vdl-btn");
    if (existing) return;

    const btn = document.createElement("div");
    btn.className = "vdl-btn";
    btn.setAttribute("role", "button");
    btn.setAttribute("tabindex", "0");

    const ic = document.createElement("div");
    ic.className = "ic";
    ic.textContent = CONFIG.icon;
    btn.appendChild(ic);

    // apply position
    const pos = savedPos || { right: 20, bottom: 20 };
    btn.style.right = `${pos.right}px`;
    btn.style.bottom = `${pos.bottom}px`;

    // drag
    btn.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      isBtnDragging = true;
      const rect = btn.getBoundingClientRect();
      btnDragStart = {
        x: e.clientX,
        y: e.clientY,
        right: window.innerWidth - rect.right,
        bottom: window.innerHeight - rect.bottom
      };
      e.preventDefault();
    });

    window.addEventListener("mousemove", (e) => {
      if (!isBtnDragging) return;
      const dx = e.clientX - btnDragStart.x;
      const dy = e.clientY - btnDragStart.y;
      const newRight = Math.max(0, btnDragStart.right - dx);
      const newBottom = Math.max(0, btnDragStart.bottom - dy);
      btn.style.right = `${newRight}px`;
      btn.style.bottom = `${newBottom}px`;
    });

    window.addEventListener("mouseup", () => {
      if (!isBtnDragging) return;
      isBtnDragging = false;
      // save
      saveToSync({ vidliftBtnPos: { right: px(btn.style.right), bottom: px(btn.style.bottom) } });
    });

    // click toggle
    btn.addEventListener("click", () => toggleMini());

    shadowRoot.appendChild(btn);
  }

  ////////////////////////////////////////////////////////
  // 5) Mini-player UI (shadow)
  ////////////////////////////////////////////////////////
  function toggleMini() {
    if (!currentVideo) {
      toast("Aucune vidéo détectée");
      return;
    }
    if (mode === "mini") {
      restoreFromMini();
      mode = "normal";
      return;
    }
    enterMini();
    mode = "mini";
  }

  function enterMini() {
    ensureShadow();
    if (!currentVideo) return;

    if (!originalVideoMap.has(currentVideo)) {
      originalVideoMap.set(currentVideo, {
        parent: currentVideo.parentNode,
        nextSibling: currentVideo.nextSibling,
        style: currentVideo.getAttribute("style") || ""
      });
    }

    // build overlay if needed
    if (!ui.overlay) buildOverlay();

    // attach video inside body
    ui.body.innerHTML = "";
    ui.body.appendChild(currentVideo);

    currentVideo.style.width = "100%";
    currentVideo.style.height = "100%";
    currentVideo.style.objectFit = "contain";

    // ensure playing state UI
    syncPlayIcon();
    syncMuteIcon();

    // start UI loop
    startUiLoop();

    toast("Mini-player activé · J/L = ±5s · K = Play/Pause");
  }

  function buildOverlay() {
    const overlay = document.createElement("div");
    overlay.className = "overlay";

    // load saved position
    readSettings((data) => {
      const pos = data.vidliftMiniPos || { right: 20, bottom: 90 };
      overlay.style.right = `${pos.right}px`;
      overlay.style.bottom = `${pos.bottom}px`;
    });

    const header = document.createElement("div");
    header.className = "header";

    const title = document.createElement("div");
    title.className = "title";

    const site = document.createElement("div");
    site.className = "site";
    site.textContent = `VidLift · ${window.location.hostname}`;

    const kbd = document.createElement("div");
    kbd.className = "kbd";
    kbd.textContent = "J/L ±5s · K";

    title.appendChild(site);
    title.appendChild(kbd);

    const close = document.createElement("button");
    close.className = "close";
    close.type = "button";
    close.textContent = "✕";
    close.addEventListener("click", () => {
      restoreFromMini();
      mode = "normal";
    });

    header.appendChild(title);
    header.appendChild(close);

    const body = document.createElement("div");
    body.className = "body";

    const controls = document.createElement("div");
    controls.className = "controls";

    // progress
    const progress = document.createElement("div");
    progress.className = "progress";
    const fill = document.createElement("div");
    fill.className = "fill";
    progress.appendChild(fill);

    // progress seek on click
    progress.addEventListener("click", (e) => {
      if (!currentVideo || !Number.isFinite(currentVideo.duration)) return;
      const rect = progress.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      currentVideo.currentTime = ratio * currentVideo.duration;
    });

    const row = document.createElement("div");
    row.className = "row";

    const btns = document.createElement("div");
    btns.className = "btns";

    const bBack = mkBtn("«", "Reculer 5s (J)");
    const bPlay = mkBtn("⏯", "Play/Pause (K)");
    const bMute = mkBtn("🔊", "Mute/Unmute");
    const bFwd  = mkBtn("»", "Avancer 5s (L)");

    bBack.addEventListener("click", () => seekBy(-CONFIG.seekSeconds));
    bFwd.addEventListener("click",  () => seekBy(CONFIG.seekSeconds));
    bPlay.addEventListener("click", () => togglePlay());
    bMute.addEventListener("click", () => toggleMute());

    btns.appendChild(bBack);
    btns.appendChild(bPlay);
    btns.appendChild(bMute);
    btns.appendChild(bFwd);

    const time = document.createElement("div");
    time.className = "time";
    time.textContent = "0:00 / 0:00";

    row.appendChild(btns);
    row.appendChild(time);

    controls.appendChild(progress);
    controls.appendChild(row);

    overlay.appendChild(header);
    overlay.appendChild(body);
    overlay.appendChild(controls);

    // toast
    const toastEl = document.createElement("div");
    toastEl.className = "toast";

    shadowRoot.appendChild(overlay);
    shadowRoot.appendChild(toastEl);

    ui.overlay = overlay;
    ui.header = header;
    ui.body = body;
    ui.controls = controls;
    ui.btnClose = close;
    ui.btnPlay = bPlay;
    ui.btnBack = bBack;
    ui.btnFwd = bFwd;
    ui.btnMute = bMute;
    ui.time = time;
    ui.progress = progress;
    ui.progressFill = fill;
    ui.toast = toastEl;

    // Drag overlay by header
    header.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      isDragging = true;
      const rect = overlay.getBoundingClientRect();
      dragStart = {
        x: e.clientX,
        y: e.clientY,
        right: window.innerWidth - rect.right,
        bottom: window.innerHeight - rect.bottom
      };
      e.preventDefault();
    });

    window.addEventListener("mousemove", (e) => {
      if (!isDragging) return;
      const dx = e.clientX - dragStart.x;
      const dy = e.clientY - dragStart.y;
      const newRight = Math.max(0, dragStart.right - dx);
      const newBottom = Math.max(0, dragStart.bottom - dy);
      overlay.style.right = `${newRight}px`;
      overlay.style.bottom = `${newBottom}px`;
    });

    window.addEventListener("mouseup", () => {
      if (!isDragging) return;
      isDragging = false;
      saveToSync({ vidliftMiniPos: { right: px(overlay.style.right), bottom: px(overlay.style.bottom) } });
    });
  }

  function mkBtn(label, title) {
    const b = document.createElement("button");
    b.className = "cbtn";
    b.type = "button";
    b.textContent = label;
    b.title = title;
    return b;
  }

  ////////////////////////////////////////////////////////
  // 6) Player actions
  ////////////////////////////////////////////////////////
  function seekBy(delta) {
    if (!currentVideo || !Number.isFinite(currentVideo.currentTime)) return;
    const dur = Number.isFinite(currentVideo.duration) ? currentVideo.duration : null;
    const next = Math.max(0, currentVideo.currentTime + delta);
    currentVideo.currentTime = dur != null ? Math.min(dur, next) : next;
    toast(delta > 0 ? `+${Math.abs(delta)}s` : `-${Math.abs(delta)}s`);
  }

  function togglePlay() {
    if (!currentVideo) return;
    if (currentVideo.paused) currentVideo.play().catch(() => {});
    else currentVideo.pause();
    syncPlayIcon();
  }

  function toggleMute() {
    if (!currentVideo) return;
    currentVideo.muted = !currentVideo.muted;
    syncMuteIcon();
  }

  function syncPlayIcon() {
    if (!ui.btnPlay || !currentVideo) return;
    ui.btnPlay.textContent = currentVideo.paused ? "▶" : "⏸";
  }

  function syncMuteIcon() {
    if (!ui.btnMute || !currentVideo) return;
    ui.btnMute.textContent = currentVideo.muted ? "🔇" : "🔊";
  }

  function restoreFromMini() {
    stopUiLoop();

    const overlay = ui.overlay;
    if (!overlay || !currentVideo) {
      // cleanup UI if any
      cleanupUI();
      return;
    }

    const original = originalVideoMap.get(currentVideo);
    if (original?.parent) {
      if (original.nextSibling && original.parent.contains(original.nextSibling)) {
        original.parent.insertBefore(currentVideo, original.nextSibling);
      } else {
        original.parent.appendChild(currentVideo);
      }

      if (original.style) currentVideo.setAttribute("style", original.style);
      else currentVideo.removeAttribute("style");
    }

    cleanupUI();
  }

  function cleanupUI() {
    if (ui.overlay) ui.overlay.remove();
    if (ui.toast) ui.toast.remove();
    ui = {
      overlay: null, header: null, body: null, controls: null,
      btnClose: null, btnPlay: null, btnBack: null, btnFwd: null, btnMute: null,
      time: null, progress: null, progressFill: null, toast: null
    };
  }

  ////////////////////////////////////////////////////////
  // 7) UI loop (progress/time)
  ////////////////////////////////////////////////////////
  function startUiLoop() {
    stopUiLoop();
    const loop = () => {
      if (ui.overlay && currentVideo) {
        // time
        const cur = safeTime(currentVideo.currentTime);
        const dur = safeTime(currentVideo.duration);
        if (ui.time) ui.time.textContent = `${fmt(cur)} / ${fmt(dur)}`;

        // progress
        if (ui.progressFill && Number.isFinite(currentVideo.duration) && currentVideo.duration > 0) {
          const p = (currentVideo.currentTime / currentVideo.duration) * 100;
          ui.progressFill.style.width = `${Math.max(0, Math.min(100, p))}%`;
        }

        // icons
        syncPlayIcon();
        syncMuteIcon();
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
  }

  function stopUiLoop() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
  }

  function safeTime(t) {
    return Number.isFinite(t) && t >= 0 ? t : 0;
  }
  function fmt(sec) {
    sec = Math.floor(sec);
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  ////////////////////////////////////////////////////////
  // 8) Toast
  ////////////////////////////////////////////////////////
  function toast(text) {
    if (!shadowRoot) return;
    // create if missing (in case mini not built yet)
    if (!ui.toast) {
      const t = document.createElement("div");
      t.className = "toast";
      shadowRoot.appendChild(t);
      ui.toast = t;
    }
    const t = ui.toast;

    // position near overlay if open, else top-right
    let top = 18, right = 22;
    if (ui.overlay) {
      const r = ui.overlay.getBoundingClientRect();
      top = Math.max(12, r.top + 12);
      right = Math.max(12, window.innerWidth - r.right + 12);
    }

    t.style.top = `${top}px`;
    t.style.right = `${right}px`;
    t.textContent = text;

    t.classList.add("show");
    clearTimeout(t._tt);
    t._tt = setTimeout(() => t.classList.remove("show"), 750);
  }

  ////////////////////////////////////////////////////////
  // 9) Keyboard (works in overlay)
  ////////////////////////////////////////////////////////
  document.addEventListener(
    "keydown",
    (e) => {
      if (isTyping(e.target)) return;

      // Only when mini is open: J/L/K
      if (mode === "mini" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === "j") { e.preventDefault(); seekBy(-CONFIG.seekSeconds); }
        if (k === "l") { e.preventDefault(); seekBy(CONFIG.seekSeconds); }
        if (k === "k") { e.preventDefault(); togglePlay(); }
      }
    },
    true
  );

  function isTyping(target) {
    if (!target) return false;
    const tag = (target.tagName || "").toLowerCase();
    return tag === "input" || tag === "textarea" || tag === "select" || target.isContentEditable;
  }

  ////////////////////////////////////////////////////////
  // 10) Optional: commands (si tu utilises background.js + manifest commands)
  ////////////////////////////////////////////////////////
  if (chrome?.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((msg) => {
      if (!msg || msg.type !== "VIDLIFT_CMD") return;
      if (msg.command === "vidlift_toggle") toggleMini();
      if (msg.command === "vidlift_seek_back_5") seekBy(-CONFIG.seekSeconds);
      if (msg.command === "vidlift_seek_forward_5") seekBy(CONFIG.seekSeconds);
    });
  }

  ////////////////////////////////////////////////////////
  // utils storage
  ////////////////////////////////////////////////////////
  function saveToSync(obj) {
    try {
      if (!chrome?.storage?.sync) return;
      chrome.storage.sync.set(obj);
    } catch {}
  }
  function px(v) {
    const n = parseInt(String(v || "0").replace("px", ""), 10);
    return Number.isFinite(n) ? n : 0;
  }
})();
