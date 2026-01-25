// content.js — VidLift (Final) ✅
// - Mini overlay premium (same design)
// - Auto PiP when leaving tab/page ONLY if video is playing
// - YouTube "leave page" fix: visibilitychange + pagehide triggers
// - TikTok/Shorts: ArrowDown/ArrowUp scroll when overlay is open (no broken buttons)
// - Resize by grabbing BORDER (no visible handles)
// - IMPORTANT: overlay anchored with LEFT/TOP so resizing grows in the same direction
// - ✅ Buttons auto-change based on: paused/playing + muted/unmuted (+ speed sync)
// - ✅ ALL BUTTONS SCALE with overlay size (controls + header actions)
// - ✅ Aspect ratio LOCK during resize (overlay keeps same shape)

console.log("VidLift: content.js injected on", window.location.href);

(function () {
  const CONFIG = {
    buttonId: "vidlift-floating-button",
    overlayId: "vidlift-mini-overlay",
    scanIntervalMs: 1000,
    defaultWidth: 420,
    defaultHeight: 240,
    minWidth: 260,
    minHeight: 160,
    defaultOpacity: 0.92,
    resizeEdgePx: 10
  };

  let currentVideo = null;
  let mode = "normal"; // normal | mini | pip
  const originalVideoMap = new WeakMap();

  let uiSettings = {
    width: CONFIG.defaultWidth,
    height: CONFIG.defaultHeight,
    opacity: CONFIG.defaultOpacity
  };

  // ---------------------------------------------------------
  // Runtime settings (from popup/background)
  // ---------------------------------------------------------
  let runtimeSettings = {
    vidliftDefaultMode: "pip",              // pip | mini
    vidliftAutoPiPOnTabChange: true,        // used as global autoPiP enable
    vidliftReturnToMiniOnFocus: true
  };

  function loadRuntimeSettings() {
    try {
      chrome.storage?.sync?.get(
        {
          vidliftDefaultMode: "pip",
          vidliftAutoPiPOnTabChange: true,
          vidliftReturnToMiniOnFocus: true
        },
        (s) => { runtimeSettings = { ...runtimeSettings, ...s }; }
      );
    } catch {}
  }
  loadRuntimeSettings();

  try {
    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area !== "sync") return;
      for (const k of ["vidliftDefaultMode","vidliftAutoPiPOnTabChange","vidliftReturnToMiniOnFocus"]) {
        if (changes[k]) runtimeSettings[k] = changes[k].newValue;
      }
    });
  } catch {}

  // ---------------------------------------------------------
  // User activation tracking (PiP security)
  // ---------------------------------------------------------
  let vlLastUserActivation = 0;
  function vlMarkUserActivation() { vlLastUserActivation = Date.now(); }
  function vlHasRecentUserActivation(ms = 8000) {
    return Date.now() - vlLastUserActivation <= ms;
  }
  window.addEventListener("pointerdown", vlMarkUserActivation, { capture: true });
  window.addEventListener("keydown", vlMarkUserActivation, { capture: true });
  window.addEventListener("touchend", vlMarkUserActivation, { capture: true });

  // ---------------------------------------------------------
  // Premium toast
  // ---------------------------------------------------------
  let vlToastEl = null;
  let vlToastTimer = null;
  function vlShowToast(text) {
    try {
      if (!vlToastEl) {
        vlToastEl = document.createElement("div");
        Object.assign(vlToastEl.style, {
          position: "fixed",
          left: "20px",
          bottom: "20px",
          zIndex: "999999",
          padding: "10px 12px",
          borderRadius: "14px",
          border: "1px solid rgba(255,255,255,.16)",
          background: "rgba(2,6,23,.72)",
          color: "rgba(255,255,255,.92)",
          font: "700 12px/1.2 system-ui",
          boxShadow: "0 18px 50px rgba(0,0,0,.45)",
          backdropFilter: "blur(14px)",
          WebkitBackdropFilter: "blur(14px)",
          maxWidth: "360px"
        });
        document.body.appendChild(vlToastEl);
      }
      vlToastEl.textContent = text;
      vlToastEl.style.display = "block";
      clearTimeout(vlToastTimer);
      vlToastTimer = setTimeout(() => {
        if (vlToastEl) vlToastEl.style.display = "none";
      }, 2400);
    } catch {}
  }

  // ---------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------
  function isVideoPlaying(v) {
    return !!v && !v.paused && !v.ended && v.readyState >= 2;
  }
  function wasPlayingBeforeMove(v) {
    return !!v && !v.paused && !v.ended;
  }
  function isGoodCandidate(v) {
    const r = v.getBoundingClientRect();
    return r.width >= 160 && r.height >= 100;
  }
  function vlIsMuted(v) {
    return !!v && (v.muted || v.volume === 0);
  }

  // TikTok sometimes disables PiP
  function vlForceEnablePiP(video) {
    try {
      video.removeAttribute?.("disablepictureinpicture");
      if ("disablePictureInPicture" in video) video.disablePictureInPicture = false;
      return true;
    } catch {
      return false;
    }
  }

  function pickBestVideo(videos) {
    const playing = videos.filter((v) => isGoodCandidate(v) && isVideoPlaying(v));
    if (playing.length) {
      let best = playing[0], bestArea = 0;
      for (const v of playing) {
        const r = v.getBoundingClientRect();
        const a = r.width * r.height;
        if (a > bestArea) { bestArea = a; best = v; }
      }
      return best;
    }

    let best = null, bestArea = 0;
    for (const v of videos) {
      if (!isGoodCandidate(v)) continue;
      const r = v.getBoundingClientRect();
      const a = r.width * r.height;
      if (a > bestArea) { bestArea = a; best = v; }
    }
    return best;
  }

  // ---------------------------------------------------------
  // Storage (UI size)
  // ---------------------------------------------------------
  function loadUiSettings(cb) {
    try {
      chrome.storage?.sync?.get(
        {
          vidliftMiniWidth: CONFIG.defaultWidth,
          vidliftMiniHeight: CONFIG.defaultHeight,
          vidliftMiniOpacity: CONFIG.defaultOpacity
        },
        (data) => {
          uiSettings.width = Number(data.vidliftMiniWidth) || CONFIG.defaultWidth;
          uiSettings.height = Number(data.vidliftMiniHeight) || CONFIG.defaultHeight;
          const op = Number(data.vidliftMiniOpacity);
          uiSettings.opacity = Number.isFinite(op) ? op : CONFIG.defaultOpacity;
          cb?.();
        }
      );
    } catch {
      cb?.();
    }
  }
  function saveUiSettings() {
    try {
      chrome.storage?.sync?.set({
        vidliftMiniWidth: uiSettings.width,
        vidliftMiniHeight: uiSettings.height,
        vidliftMiniOpacity: uiSettings.opacity
      });
    } catch {}
  }

  // ---------------------------------------------------------
  // ✅ Responsive scaling of all buttons based on overlay size
  // ---------------------------------------------------------
  function vlApplyResponsiveScale(overlay) {
    if (!overlay) return;

    const r = overlay.getBoundingClientRect();
    const scaleW = r.width / CONFIG.defaultWidth;
    const scaleH = r.height / CONFIG.defaultHeight;

    // clamp to keep UI readable (smaller)
    const s = Math.max(0.70, Math.min(1.15, (scaleW + scaleH) / 2));

    // compact mode: when overlay is small, hide pill text to prevent overflow
    overlay.classList.toggle("vl-compact", r.width < 360);

    // smaller base sizes
    const btn = Math.round(30 * s);
    const pill = btn;
    const icon = Math.round(16 * s);
    const pad = Math.round(9 * s);
    const gap = Math.round(9 * s);

    const headH = Math.round(36 * s);
    const headPad = Math.round(10 * s);
    const headTitle = Math.round(11 * s);

    overlay.style.setProperty("--vl-btn", `${btn}px`);
    overlay.style.setProperty("--vl-pill", `${pill}px`);
    overlay.style.setProperty("--vl-icon", `${icon}px`);
    overlay.style.setProperty("--vl-pad", `${pad}px`);
    overlay.style.setProperty("--vl-gap", `${gap}px`);
    overlay.style.setProperty("--vl-head-h", `${headH}px`);
    overlay.style.setProperty("--vl-head-pad", `${headPad}px`);
    overlay.style.setProperty("--vl-head-title", `${headTitle}px`);
  }

  // ---------------------------------------------------------
  // Premium CSS (same design) + ✅ uses CSS vars for scaling
  // ---------------------------------------------------------
  let premiumCssInjected = false;
  function injectPremiumStyles() {
    if (premiumCssInjected) return;
    premiumCssInjected = true;

    const style = document.createElement("style");
    style.textContent = `
      :root{
        --vl-stroke: rgba(255,255,255,.14);
        --vl-text: rgba(255,255,255,.92);
        --vl-sub: rgba(255,255,255,.70);
        --vl-shadow: 0 18px 60px rgba(0,0,0,.45);
        --vl-radius: 18px;

        /* base sizes (overridden per overlay by vlApplyResponsiveScale) */
        --vl-btn: 34px;
        --vl-pill: 34px;
        --vl-pad: 10px;
        --vl-gap: 10px;
        --vl-icon: 18px;

        --vl-head-h: 40px;
        --vl-head-pad: 12px;
        --vl-head-title: 12px;
      }

      /* box sizing safety */
      #${CONFIG.overlayId}, #${CONFIG.overlayId} *{ box-sizing: border-box; }

      #${CONFIG.overlayId}{
        border-radius: var(--vl-radius);
        border: 1px solid var(--vl-stroke);
        box-shadow: var(--vl-shadow);
        overflow: hidden;
        backdrop-filter: blur(18px) saturate(1.25);
        -webkit-backdrop-filter: blur(18px) saturate(1.25);
      }

      .vl-header{
        position:absolute; left:0; right:0; top:0;
        height: var(--vl-head-h, 40px);
        display:flex; align-items:center; justify-content:space-between;
        padding: 0 var(--vl-head-pad, 12px);
        color: var(--vl-text);
        background: linear-gradient(180deg, rgba(2,6,23,.62), rgba(2,6,23,.06));
        cursor: move;
        user-select:none;
        z-index: 6;
      }

      .vl-title{
        font: 700 var(--vl-head-title, 12px)/1.2 system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
        letter-spacing:.2px;
        white-space: nowrap;
        overflow:hidden;
        text-overflow: ellipsis;
        max-width: 72%;
        opacity:.95;
      }
      .vl-actions{ display:flex; gap:8px; align-items:center; }

      .vl-iconbtn{
        width: calc(var(--vl-btn, 34px) - 8px);
        height: calc(var(--vl-btn, 34px) - 8px);
        border-radius: 10px;
        border: 1px solid rgba(255,255,255,.10);
        background: rgba(255,255,255,.06);
        color: var(--vl-text);
        display:flex; align-items:center; justify-content:center;
        padding: 0;
        cursor:pointer;
        transition: transform .15s ease, background .15s ease, border-color .15s ease;
      }
      .vl-iconbtn:hover{
        transform: translateY(-1px);
        background: rgba(255,255,255,.10);
        border-color: rgba(255,255,255,.18);
      }

      .vl-body{
        position:relative;
        width:100%; height:100%;
        background: rgba(0,0,0,.35);
      }

      /* controls: wrap + never overflow */
      .vl-controls{
        position:absolute; left:12px; right:12px; bottom:12px;
        display:flex;
        align-items:center;
        justify-content:center;
        flex-wrap: wrap;
        gap: var(--vl-gap, 10px);
        row-gap: calc(var(--vl-gap, 10px) - 2px);
        padding: var(--vl-pad, 10px) calc(var(--vl-pad, 10px) + 2px);
        border-radius: 14px;
        border: 1px solid rgba(255,255,255,.12);
        background: linear-gradient(180deg, rgba(2,6,23,.55), rgba(2,6,23,.25));
        backdrop-filter: blur(16px) saturate(1.25);
        -webkit-backdrop-filter: blur(16px) saturate(1.25);
        max-width: 100%;
        overflow: hidden;
        opacity: 0;
        transform: translateY(6px);
        transition: opacity .18s ease, transform .18s ease;
        z-index: 6;
      }
      #${CONFIG.overlayId}:hover .vl-controls{ opacity: 1; transform: translateY(0); }

      .vl-btn{
        width: var(--vl-btn, 34px);
        height: var(--vl-btn, 34px);
        border-radius: 12px;
        border: 1px solid rgba(255,255,255,.12);
        background: rgba(255,255,255,.06);
        color: var(--vl-text);
        display:flex; align-items:center; justify-content:center;
        padding: 0;
        line-height: 0;
        cursor:pointer;
        transition: transform .15s ease, background .15s ease, border-color .15s ease;
        flex: 0 0 auto;
      }
      .vl-btn:hover{
        transform: translateY(-1px);
        background: rgba(255,255,255,.10);
        border-color: rgba(255,255,255,.18);
      }

      .vl-pill{
        height: var(--vl-pill, 34px);
        padding: 0 8px;
        border-radius: 999px;
        border: 1px solid rgba(255,255,255,.12);
        background: rgba(255,255,255,.06);
        color: var(--vl-text);
        display:flex; align-items:center; justify-content:center;
        gap:6px;
        font: 700 12px/1 system-ui;
        cursor:pointer;
        transition: transform .15s ease, background .15s ease, border-color .15s ease;
        flex: 0 0 auto;
        white-space: nowrap;
      }
      .vl-pill:hover{
        transform: translateY(-1px);
        background: rgba(255,255,255,.10);
        border-color: rgba(255,255,255,.18);
      }

      /* compact: hide pill text to avoid overflow */
      #${CONFIG.overlayId}.vl-compact .vl-pill span{ display:none; }
      #${CONFIG.overlayId}.vl-compact .vl-pill{ padding: 0 8px; }

      .vl-opacity{
        position:absolute; left:12px; right:12px; bottom:64px;
        display:flex; gap:10px; align-items:center;
        padding: 8px 10px;
        border-radius: 12px;
        border: 1px solid rgba(255,255,255,.12);
        background: rgba(2,6,23,.35);
        backdrop-filter: blur(16px);
        -webkit-backdrop-filter: blur(16px);
        opacity:0;
        transform: translateY(6px);
        transition: opacity .18s ease, transform .18s ease;
        z-index:6;
      }
      #${CONFIG.overlayId}.vl-show-opacity .vl-opacity{ opacity:1; transform: translateY(0); }
      .vl-opacity label{ font: 800 11px/1 system-ui; color: var(--vl-sub); min-width: 54px; }
      .vl-opacity input[type="range"]{ width: 100%; accent-color: #7c3aed; }

      .vl-btn svg, .vl-iconbtn svg, .vl-pill svg{
        width: var(--vl-icon, 18px);
        height: var(--vl-icon, 18px);
        display:block;
      }

      #${CONFIG.buttonId}{ border:none !important; outline:none !important; }
    `;
    document.documentElement.appendChild(style);
  }

  // ---------------------------------------------------------
  // Auto PiP when leaving tab/page
  // ---------------------------------------------------------
  function shouldAutoPiPNow() {
    return (
      runtimeSettings.vidliftDefaultMode === "pip" &&
      !!runtimeSettings.vidliftAutoPiPOnTabChange &&
      mode === "mini" &&
      !!currentVideo &&
      isVideoPlaying(currentVideo)
    );
  }

  function handleLeavePageTryPiP() {
  if (!shouldAutoPiPNow()) return;

  // ✅ Important: PiP doit être déclenché juste après un geste utilisateur récent
  if (!vlHasRecentUserActivation(12000)) {
    vlShowToast("Auto PiP : clique une fois sur la page puis quitte l’onglet/la page.");
    return;
  }

  // ✅ Try with a tiny delay (helps YouTube / pagehide timing)
  setTimeout(() => {
    vlTryEnterPiP({ requirePlaying: true }).then((res) => {
      // ✅ one retry (some sites delay video readiness)
      if (!res?.ok) {
        setTimeout(() => vlTryEnterPiP({ requirePlaying: true }), 120);
      }
    });
  }, 30);
}


  window.addEventListener("blur", () => {
  // parfois plus fiable que visibilitychange
  if (document.visibilityState === "hidden") handleLeavePageTryPiP();
});


  // ---------------------------------------------------------
  // TikTok/Shorts: ArrowDown / ArrowUp scroll only while overlay exists
  // ---------------------------------------------------------
  function overlayExists() {
    return !!document.getElementById(CONFIG.overlayId);
  }

  window.addEventListener("keydown", (e) => {
    if (!overlayExists()) return;
    if (e.altKey || e.ctrlKey || e.metaKey) return;

    const tag = (e.target?.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || e.target?.isContentEditable) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      window.scrollBy({ top: Math.round(window.innerHeight * 0.92), behavior: "smooth" });
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      window.scrollBy({ top: -Math.round(window.innerHeight * 0.92), behavior: "smooth" });
    }
  }, { capture: true });

  // ---------------------------------------------------------
  // Start scanning
  // ---------------------------------------------------------
  loadUiSettings(() => {
    scanForVideo();
    setInterval(scanForVideo, CONFIG.scanIntervalMs);
  });

  function scanForVideo() {
    const videos = Array.from(document.querySelectorAll("video"));
    if (!videos.length) return;

    const best = pickBestVideo(videos);
    if (best && best !== currentVideo) {
      currentVideo = best;

      vlForceEnablePiP(currentVideo);
      currentVideo.addEventListener("loadedmetadata", () => vlForceEnablePiP(currentVideo), { once: true });

      bindPiPEvents(currentVideo);
      bindStateEvents(currentVideo);
      bindOverlayShortcuts(currentVideo);

      ensureButtonExists();
      vlUpdateOverlayButtons();
    }
  }

  // ---------------------------------------------------------
  // Dynamic overlay buttons (Play/Pause, Mute/Unmute, Speed)
  // ---------------------------------------------------------
  function vlUpdateOverlayButtons() {
    const ov = document.getElementById(CONFIG.overlayId);
    if (!ov || !currentVideo) return;

    const btnPlay = ov.querySelector('[data-vl="play"]');
    if (btnPlay) {
      const paused = currentVideo.paused || currentVideo.ended;
      btnPlay.innerHTML = paused ? svgIcon("play") : svgIcon("pause");
      btnPlay.title = paused ? "Lecture" : "Pause";
    }

    const btnMute = ov.querySelector('[data-vl="mute"]');
    if (btnMute) {
      const muted = vlIsMuted(currentVideo);
      btnMute.innerHTML = muted ? svgIcon("muted") : svgIcon("volume");
      btnMute.title = muted ? "Activer le son" : "Muet";
    }

    const spSpan = ov.querySelector('[data-vl="speed"] span');
    if (spSpan) {
      const txt = (currentVideo.playbackRate || 1).toFixed(2).replace(/\.00$/, ".0");
      spSpan.textContent = `${txt}x`;
    }
  }

  function bindStateEvents(video) {
    if (!video || video.__vlStateBound) return;
    video.__vlStateBound = true;

    const sync = () => vlUpdateOverlayButtons();

    video.addEventListener("play", sync);
    video.addEventListener("pause", sync);
    video.addEventListener("ended", sync);
    video.addEventListener("volumechange", sync);
    video.addEventListener("ratechange", sync);
    video.addEventListener("loadedmetadata", sync);
  }

  // ---------------------------------------------------------
  // Keyboard + double click shortcuts
  // ---------------------------------------------------------
  function bindOverlayShortcuts(video) {
    if (!video || video.__vlShortcutsBound) return;
    video.__vlShortcutsBound = true;

    window.addEventListener("keydown", (e) => {
      if (!currentVideo || currentVideo !== video) return;

      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || e.target?.isContentEditable) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;

      if (e.key === "ArrowRight") {
        currentVideo.currentTime = Math.min(
          (currentVideo.duration || currentVideo.currentTime + 5),
          currentVideo.currentTime + 5
        );
      }
      if (e.key === "ArrowLeft") {
        currentVideo.currentTime = Math.max(0, currentVideo.currentTime - 5);
      }
    }, { capture: true });

    let lastClick = 0;
    video.addEventListener("click", (e) => {
      const now = Date.now();
      if (now - lastClick < 300) {
        const rect = video.getBoundingClientRect();
        const x = e.clientX - rect.left;

        if (x < rect.width / 2) {
          video.currentTime = Math.max(0, video.currentTime - 5);
        } else {
          video.currentTime = Math.min(
            (video.duration || video.currentTime + 5),
            video.currentTime + 5
          );
        }
      }
      lastClick = now;
    }, true);
  }

  // ---------------------------------------------------------
  // Floating button
  // ---------------------------------------------------------
  function ensureButtonExists() {
    if (!currentVideo) return;
    if (document.getElementById(CONFIG.buttonId)) return;

    const btn = document.createElement("button");
    btn.id = CONFIG.buttonId;
    btn.type = "button";
    btn.title = "VidLift - Pop-up vidéo";
    btn.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="3" y="5" width="18" height="14" rx="3"></rect>
        <path d="M10 9l5 3-5 3V9z"></path>
      </svg>
    `;

    Object.assign(btn.style, {
      position: "fixed",
      bottom: "22px",
      right: "22px",
      zIndex: "999999",
      width: "46px",
      height: "46px",
      borderRadius: "16px",
      cursor: "pointer",
      border: "1px solid rgba(255,255,255,.18)",
      background: "linear-gradient(135deg, rgba(99,102,241,.92), rgba(168,85,247,.86))",
      color: "#fff",
      fontFamily: "system-ui, sans-serif",
      boxShadow: "0 18px 42px rgba(0,0,0,0.42)",
      display: "grid",
      placeItems: "center",
      opacity: "0.98",
      transition: "transform 0.16s ease, box-shadow 0.16s ease, filter .16s ease"
    });

    btn.querySelector("svg").style.width = "20px";
    btn.querySelector("svg").style.height = "20px";

    btn.addEventListener("mouseenter", () => {
      btn.style.transform = "translateY(-2px) scale(1.02)";
      btn.style.boxShadow = "0 22px 52px rgba(0,0,0,0.55)";
      btn.style.filter = "brightness(1.06)";
    });
    btn.addEventListener("mouseleave", () => {
      btn.style.transform = "translateY(0) scale(1)";
      btn.style.boxShadow = "0 18px 42px rgba(0,0,0,0.42)";
      btn.style.filter = "brightness(1)";
    });

    btn.addEventListener("click", () => {
      vlMarkUserActivation();
      if (!currentVideo) return;

      if (mode === "mini") {
        restoreFromMiniPlayer();
        mode = "normal";
        return;
      }
      enterMiniPlayer();
      mode = "normal";
    });

    document.body.appendChild(btn);
  }

  // ---------------------------------------------------------
  // Mini overlay
  // ---------------------------------------------------------
  function enterMiniPlayer() {
    if (!currentVideo) return;
    vlMarkUserActivation();
    injectPremiumStyles();
    bindPiPEvents(currentVideo);
    bindStateEvents(currentVideo);

    const shouldResume = wasPlayingBeforeMove(currentVideo);

    if (!originalVideoMap.has(currentVideo)) {
      originalVideoMap.set(currentVideo, {
        parent: currentVideo.parentNode,
        nextSibling: currentVideo.nextSibling,
        style: currentVideo.getAttribute("style") || ""
      });
    }

    let overlay = document.getElementById(CONFIG.overlayId);
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = CONFIG.overlayId;

      Object.assign(overlay.style, {
        position: "fixed",
        left: "20px",
        top: "80px",
        width: `${uiSettings.width}px`,
        height: `${uiSettings.height}px`,
        zIndex: "999998",
        background: "linear-gradient(180deg, rgba(15,23,42,.18), rgba(2,6,23,.32))",
        opacity: String(uiSettings.opacity)
      });

      const body = document.createElement("div");
      body.className = "vl-body";

      const controls = document.createElement("div");
      controls.className = "vl-controls";

      const btnBack = mkBtn(svgIcon("back"), "Reculer 5s", () => {
        vlMarkUserActivation();
        if (!currentVideo) return;
        currentVideo.currentTime = Math.max(0, currentVideo.currentTime - 5);
      });

      const btnPlay = mkBtn(svgIcon("pause"), "Lecture / Pause", () => {
        vlMarkUserActivation();
        if (!currentVideo) return;
        if (currentVideo.paused) currentVideo.play().catch(() => {});
        else currentVideo.pause();
        vlUpdateOverlayButtons();
      });
      btnPlay.dataset.vl = "play";

      const btnMute = mkBtn(svgIcon("volume"), "Muet / Son", () => {
        vlMarkUserActivation();
        if (!currentVideo) return;
        currentVideo.muted = !currentVideo.muted;
        vlUpdateOverlayButtons();
      });
      btnMute.dataset.vl = "mute";

      const btnFwd = mkBtn(svgIcon("forward"), "Avancer 5s", () => {
        vlMarkUserActivation();
        if (!currentVideo) return;
        currentVideo.currentTime = Math.min(
          currentVideo.duration || currentVideo.currentTime + 5,
          currentVideo.currentTime + 5
        );
      });

      const btnPiP = document.createElement("button");
      btnPiP.className = "vl-pill";
      btnPiP.title = "PiP";
      btnPiP.innerHTML = `${svgIcon("pip")} <span>PiP</span>`;
      btnPiP.addEventListener("click", () => {
        vlMarkUserActivation();
        vlTryEnterPiP({ requirePlaying: false });
      });

      const btnSpeed = document.createElement("button");
      btnSpeed.className = "vl-pill";
      btnSpeed.title = "Vitesse";
      btnSpeed.innerHTML = `${svgIcon("speed")} <span>1.0x</span>`;
      btnSpeed.dataset.vl = "speed";

      const speeds = [1, 1.25, 1.5, 2];
      btnSpeed.addEventListener("click", () => {
        vlMarkUserActivation();
        if (!currentVideo) return;

        const cur = currentVideo.playbackRate || 1;
        const idx = speeds.findIndex((s) => Math.abs(s - cur) < 0.001);
        const next = (idx >= 0 ? idx : 0) + 1;
        currentVideo.playbackRate = speeds[next % speeds.length];
        vlUpdateOverlayButtons();
      });

      controls.append(btnBack, btnPlay, btnMute, btnFwd, btnPiP, btnSpeed);

      const opacityPanel = document.createElement("div");
      opacityPanel.className = "vl-opacity";

      const opLabel = document.createElement("label");
      opLabel.textContent = "Opacity";

      const opInput = document.createElement("input");
      opInput.type = "range";
      opInput.min = "0.35";
      opInput.max = "1";
      opInput.step = "0.01";
      opInput.value = String(uiSettings.opacity);
      opInput.addEventListener("input", () => {
        uiSettings.opacity = Number(opInput.value);
        overlay.style.opacity = String(uiSettings.opacity);
      });
      opInput.addEventListener("change", saveUiSettings);

      opacityPanel.append(opLabel, opInput);

      const header = document.createElement("div");
      header.className = "vl-header";

      const title = document.createElement("div");
      title.className = "vl-title";
      title.textContent = `VidLift · ${window.location.hostname}`;

      const actions = document.createElement("div");
      actions.className = "vl-actions";

      const btnOpacity = document.createElement("button");
      btnOpacity.className = "vl-iconbtn";
      btnOpacity.title = "Transparence";
      btnOpacity.innerHTML = svgIcon("sliders");
      btnOpacity.addEventListener("click", () => {
        vlMarkUserActivation();
        overlay.classList.toggle("vl-show-opacity");
      });

      const closeBtn = document.createElement("button");
      closeBtn.className = "vl-iconbtn";
      closeBtn.title = "Fermer";
      closeBtn.innerHTML = svgIcon("x");
      closeBtn.addEventListener("click", () => {
        vlMarkUserActivation();
        restoreFromMiniPlayer();
        mode = "normal";
      });

      actions.append(btnOpacity, closeBtn);
      header.append(title, actions);

      body.append(controls, opacityPanel);
      overlay.append(body, header);
      document.body.appendChild(overlay);

      makeDraggable(overlay, header);
      makeResizableByBorder(overlay);

      vlApplyResponsiveScale(overlay);
    }

    const body = overlay.querySelector(".vl-body");
    if (!body) return;

    body.insertBefore(currentVideo, body.firstChild);
    Object.assign(currentVideo.style, {
      width: "100%",
      height: "100%",
      objectFit: "contain",       // ✅ no distortion
      objectPosition: "center",
      background: "black"
    });

    bindStateEvents(currentVideo);
    vlUpdateOverlayButtons();
    vlApplyResponsiveScale(overlay);

    if (shouldResume) {
      setTimeout(() => currentVideo?.play?.().catch(() => {}), 60);
    }
  }

  function restoreFromMiniPlayer() {
    if (!currentVideo) return;
    const original = originalVideoMap.get(currentVideo);
    const overlay = document.getElementById(CONFIG.overlayId);

    try {
      if (original && original.parent) {
        if (original.nextSibling && original.parent.contains(original.nextSibling)) {
          original.parent.insertBefore(currentVideo, original.nextSibling);
        } else {
          original.parent.appendChild(currentVideo);
        }
        if (original.style) currentVideo.setAttribute("style", original.style);
        else currentVideo.removeAttribute("style");
      }
    } catch {}

    overlay?.remove();
  }

  function mkBtn(inner, title, onClick) {
    const b = document.createElement("button");
    b.className = "vl-btn";
    b.title = title;
    b.innerHTML = inner;
    b.addEventListener("click", onClick);
    return b;
  }

  // ---------------------------------------------------------
  // Drag (LEFT/TOP) — ONLY MOVE
  // ---------------------------------------------------------
  function makeDraggable(target, handle) {
    let dragging = false;
    let startX = 0, startY = 0;
    let startLeft = 0, startTop = 0;

    handle.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      if (isNearBorder(target, e.clientX, e.clientY)) return;

      dragging = true;

      const rect = target.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      startLeft = rect.left;
      startTop = rect.top;

      const onMove = (ev) => {
        if (!dragging) return;

        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;

        const left = Math.max(0, Math.round(startLeft + dx));
        const top = Math.max(0, Math.round(startTop + dy));

        target.style.left = `${left}px`;
        target.style.top = `${top}px`;
      };

      const onUp = () => {
        dragging = false;
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", onUp);
      };

      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
      e.preventDefault();
    });
  }

  // ---------------------------------------------------------
  // Resize by grabbing BORDER — ✅ LOCK ASPECT RATIO
  // ---------------------------------------------------------
  function isNearBorder(el, x, y) {
    const r = el.getBoundingClientRect();
    const e = CONFIG.resizeEdgePx;
    const nearLeft = x >= r.left && x <= r.left + e;
    const nearRight = x <= r.right && x >= r.right - e;
    const nearTop = y >= r.top && y <= r.top + e;
    const nearBottom = y <= r.bottom && y >= r.bottom - e;
    return nearLeft || nearRight || nearTop || nearBottom;
  }

  function getResizeDir(el, x, y) {
    const r = el.getBoundingClientRect();
    const e = CONFIG.resizeEdgePx;

    const left = x >= r.left && x <= r.left + e;
    const right = x <= r.right && x >= r.right - e;
    const top = y >= r.top && y <= r.top + e;
    const bottom = y <= r.bottom && y >= r.bottom - e;

    if (top && left) return "nw";
    if (top && right) return "ne";
    if (bottom && left) return "sw";
    if (bottom && right) return "se";
    if (top) return "n";
    if (bottom) return "s";
    if (left) return "w";
    if (right) return "e";
    return "";
  }

  function setCursorForDir(el, dir) {
    const map = {
      n: "ns-resize", s: "ns-resize",
      e: "ew-resize", w: "ew-resize",
      ne: "nesw-resize", sw: "nesw-resize",
      nw: "nwse-resize", se: "nwse-resize"
    };
    el.style.cursor = map[dir] || "";
  }

  function makeResizableByBorder(target) {
    if (target.__vlBorderResizeBound) return;
    target.__vlBorderResizeBound = true;

    let resizing = false;
    let dir = "";
    let startX = 0, startY = 0;
    let startW = 0, startH = 0;
    let startLeft = 0, startTop = 0;

    target.addEventListener("mousemove", (e) => {
      if (resizing) return;
      const d = getResizeDir(target, e.clientX, e.clientY);
      setCursorForDir(target, d);
    });

    target.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;

      dir = getResizeDir(target, e.clientX, e.clientY);
      if (!dir) return;

      resizing = true;

      startX = e.clientX;
      startY = e.clientY;

      const r = target.getBoundingClientRect();
      startW = r.width;
      startH = r.height;
      startLeft = r.left;
      startTop = r.top;

      const onMove = (ev) => {
        if (!resizing) return;

        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;

        const aspect = startW / startH; // ✅ ratio fixed

        let w = startW, h = startH;
        let left = startLeft, top = startTop;

        // tentative resize
        if (dir.includes("e")) w = Math.max(CONFIG.minWidth, Math.round(startW + dx));
        if (dir.includes("w")) {
          w = Math.max(CONFIG.minWidth, Math.round(startW - dx));
          left = Math.max(0, Math.round(startLeft + dx));
        }

        if (dir.includes("s")) h = Math.max(CONFIG.minHeight, Math.round(startH + dy));
        if (dir.includes("n")) {
          h = Math.max(CONFIG.minHeight, Math.round(startH - dy));
          top = Math.max(0, Math.round(startTop + dy));
        }

        // ✅ lock ratio: choose dominant axis
        const absDx = Math.abs(dx);
        const absDy = Math.abs(dy);

        if (absDx >= absDy) {
          h = Math.max(CONFIG.minHeight, Math.round(w / aspect));
          if (dir.includes("n")) top = Math.max(0, Math.round(startTop + (startH - h)));
        } else {
          w = Math.max(CONFIG.minWidth, Math.round(h * aspect));
          if (dir.includes("w")) left = Math.max(0, Math.round(startLeft + (startW - w)));
        }

        target.style.width = `${w}px`;
        target.style.height = `${h}px`;
        target.style.left = `${left}px`;
        target.style.top = `${top}px`;

        uiSettings.width = w;
        uiSettings.height = h;

        vlApplyResponsiveScale(target);
      };

      const onUp = () => {
        resizing = false;
        dir = "";
        saveUiSettings();
        vlApplyResponsiveScale(target);
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", onUp);
      };

      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);

      e.preventDefault();
      e.stopPropagation();
    }, true);
  }

  // ---------------------------------------------------------
  // Icons
  // ---------------------------------------------------------
  function svgIcon(name) {
    const common = `width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`;

    if (name === "x") return `<svg ${common}><path d="M18 6 6 18"/><path d="M6 6l12 12"/></svg>`;
    if (name === "sliders") return `<svg ${common}><path d="M4 21v-7"/><path d="M4 10V3"/><path d="M12 21v-9"/><path d="M12 8V3"/><path d="M20 21v-5"/><path d="M20 12V3"/><path d="M2 14h4"/><path d="M10 12h4"/><path d="M18 16h4"/></svg>`;
    if (name === "back") return `<svg ${common}><path d="M11 19l-9-7 9-7v14z"/><path d="M22 19V5"/></svg>`;
    if (name === "forward") return `<svg ${common}><path d="M13 5l9 7-9 7V5z"/><path d="M2 5v14"/></svg>`;

    if (name === "play") return `<svg ${common}><path d="M8 5v14l11-7z"/></svg>`;
    if (name === "pause") return `<svg ${common}><path d="M6 4h4v16H6z"/><path d="M14 4h4v16h-4z"/></svg>`;

    if (name === "muted") return `<svg ${common}>
      <path d="M11 5 6 9H2v6h4l5 4z"/>
      <path d="M23 9l-6 6"/><path d="M17 9l6 6"/>
    </svg>`;
    if (name === "volume") return `<svg ${common}><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a9 9 0 0 1 0 14"/></svg>`;

    if (name === "speed") return `<svg ${common}><path d="M20 13a8 8 0 1 1-16 0"/><path d="M12 9v4l3 2"/></svg>`;
    if (name === "pip") return `<svg ${common}><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M13 11h6v5h-6z"/></svg>`;
    return "";
  }

  // ---------------------------------------------------------
  // PiP robust
  // ---------------------------------------------------------
  let vlHadMiniBeforePip = false;

  function vlOverlay() {
    return document.getElementById(CONFIG.overlayId);
  }
  function vlShowOverlay() {
    const ov = vlOverlay();
    if (ov) ov.style.display = "block";
  }
  function vlHideOverlay() {
    const ov = vlOverlay();
    if (ov) ov.style.display = "none";
  }

  async function vlTryEnterPiP({ requirePlaying = false } = {}) {
    try {
      if (!currentVideo) return { ok: false, reason: "NO_VIDEO" };

      if (requirePlaying && (currentVideo.paused || currentVideo.ended)) {
        return { ok: false, reason: "NOT_PLAYING" };
      }

      if (requirePlaying && !vlHasRecentUserActivation(8000)) {
        return { ok: false, reason: "NO_RECENT_GESTURE" };
      }

      vlForceEnablePiP(currentVideo);

      if (document.pictureInPictureElement) {
        vlHideOverlay();
        return { ok: true, already: true };
      }

      const ov = vlOverlay();
      vlHadMiniBeforePip = !!(ov && ov.style.display !== "none");

      if (!currentVideo.requestPictureInPicture) {
        vlShowToast("PiP non supporté sur cette page.");
        return { ok: false, reason: "PIP_UNSUPPORTED" };
      }

      await currentVideo.requestPictureInPicture();
      vlHideOverlay();
      mode = "pip";
      return { ok: true };
    } catch (e) {
      console.warn("VidLift: PiP failed:", e);
      vlShowToast("PiP refusé. Clique puis réessaie, sinon reste en pop-up.");
      return { ok: false, reason: "PIP_FAILED" };
    }
  }

  async function vlExitPiPIfAny() {
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
    } catch {}
  }

  function bindPiPEvents(video) {
    if (!video || video.__vlPipBound) return;
    video.__vlPipBound = true;

    video.addEventListener("enterpictureinpicture", () => {
      mode = "pip";
      vlHideOverlay();
    });

    video.addEventListener("leavepictureinpicture", () => {
      if (mode === "pip") mode = "normal";
      if (vlHadMiniBeforePip) vlShowOverlay();
    });
  }

  // Messages from background/popup
  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg?.type) return;

    if (msg.type === "VIDLIFT_AUTO_PIP") {
      if (shouldAutoPiPNow()) {
        if (!vlHasRecentUserActivation(8000)) {
          vlShowToast("Auto PiP : clique une fois sur la page puis change d’onglet.");
        } else {
          vlTryEnterPiP({ requirePlaying: true });
        }
      }
    }

    if (msg.type === "VIDLIFT_RETURN_MINI") {
      vlExitPiPIfAny().finally(() => {
        if (vlHadMiniBeforePip) vlShowOverlay();
      });
    }

    if (msg.type === "VIDLIFT_FORCE_PIP_NOW") {
      vlMarkUserActivation();
      vlTryEnterPiP({ requirePlaying: false });
    }
  });

})();
