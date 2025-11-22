// Debug pour vérifier que le script est injecté
console.log("VidLift: content.js injected on", window.location.href);

(function () {
  // Ne pas s'exécuter dans les iframes (pubs, widgets)
  const CONFIG = {
    buttonId: "vidlift-floating-button",
    icon: "📺",
    scanIntervalMs: 1500
  };

  let currentVideo = null;
  let mode = "normal"; // "normal" | "pip" | "mini"
  const originalVideoMap = new WeakMap();

  // ==== DÉMARRAGE ====
  start();

  function start() {
    scanForVideo();
    setInterval(scanForVideo, CONFIG.scanIntervalMs);
  }

  // Cherche la vidéo principale (<video>) sur la page
  function scanForVideo() {
    const videos = Array.from(document.querySelectorAll("video"));

    if (!videos.length) {
      return;
    }

    let best = null;
    let bestArea = 0;

    for (const v of videos) {
      const rect = v.getBoundingClientRect();
      const area = rect.width * rect.height;

      // On évite les vidéos minuscules / icônes
      if (rect.width < 120 || rect.height < 90) continue;

      if (area > bestArea) {
        bestArea = area;
        best = v;
      }
    }

    if (best && best !== currentVideo) {
      currentVideo = best;
      console.log("VidLift: main video detected on", window.location.hostname);
      ensureButtonExists();
    }
  }

  // Crée le bouton flottant s'il n'existe pas
  function ensureButtonExists() {
    if (!currentVideo) return;

    let btn = document.getElementById(CONFIG.buttonId);
    if (!btn) {
      btn = createFloatingButton();
      document.body.appendChild(btn);
    }
  }

  // Création du bouton flottant (UI)
  function createFloatingButton() {
    const btn = document.createElement("button");
    btn.id = CONFIG.buttonId;
    btn.type = "button";
    btn.title = "VidLift - Pop-up vidéo";

    const iconSpan = document.createElement("span");
    iconSpan.textContent = CONFIG.icon;
    iconSpan.style.fontSize = "18px";

    btn.appendChild(iconSpan);

    Object.assign(btn.style, {
      position: "fixed",
      bottom: "20px",
      right: "20px",
      zIndex: "999999",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      width: "46px",
      height: "46px",
      borderRadius: "999px",
      border: "none",
      cursor: "pointer",
      backgroundImage: "linear-gradient(135deg, #6366F1, #A855F7)",
      color: "#FFFFFF",
      fontFamily:
        "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      fontSize: "14px",
      fontWeight: "600",
      boxShadow: "0 8px 20px rgba(0, 0, 0, 0.30)",
      transition:
        "transform 0.15s ease-out, box-shadow 0.15s ease-out, opacity 0.2s",
      opacity: "0.95"
    });

    btn.addEventListener("mouseenter", () => {
      btn.style.transform = "translateY(-2px)";
      btn.style.boxShadow = "0 10px 24px rgba(0, 0, 0, 0.35)";
      btn.style.opacity = "1";
    });

    btn.addEventListener("mouseleave", () => {
      btn.style.transform = "translateY(0)";
      btn.style.boxShadow = "0 8px 20px rgba(0, 0, 0, 0.30)";
      btn.style.opacity = "0.95";
    });

    makeDraggable(btn);
    btn.addEventListener("click", onButtonClick);

    return btn;
  }

  // Clic sur le bouton : PIP d'abord, sinon mini-player
  async function onButtonClick() {
    if (!currentVideo) {
      alert("VidLift : aucune vidéo détectée sur cette page.");
      return;
    }

    // Si on est déjà en mini-player → on revient au mode normal
    if (mode === "mini") {
      restoreFromMiniPlayer();
      mode = "normal";
      return;
    }

    // Si on est déjà en PIP → on sort du PIP
    if (mode === "pip" && document.pictureInPictureElement === currentVideo) {
      await document.exitPictureInPicture().catch(() => {});
      mode = "normal";
      return;
    }

    // 1) Essayer le Picture-in-Picture classique
    try {
      if (currentVideo.paused) {
        await currentVideo.play().catch(() => {});
      }

      if (currentVideo.requestPictureInPicture) {
        await currentVideo.requestPictureInPicture();
        console.log("VidLift: PIP activated.");
        mode = "pip";

        // Quand on quitte le PIP, on repasse en mode normal
        currentVideo.addEventListener(
          "leavepictureinpicture",
          () => {
            mode = "normal";
          },
          { once: true }
        );
        return;
      }
    } catch (err) {
      console.warn("VidLift PIP error:", err);
      // on passera en fallback
    }

    // 2) Fallback : mini-player flottant dans la page
    console.log("VidLift: fallback to mini-player mode.");
    enterMiniPlayer();
    mode = "mini";
  }

  // ====== MODE MINI-PLAYER (fallback, sans bypass DRM) ======

  function enterMiniPlayer() {
    if (!currentVideo) return;

    // Sauvegarder la position originale du <video> une seule fois
    if (!originalVideoMap.has(currentVideo)) {
      originalVideoMap.set(currentVideo, {
        parent: currentVideo.parentNode,
        nextSibling: currentVideo.nextSibling,
        style: currentVideo.getAttribute("style") || ""
      });
    }

    // Créer le conteneur flottant si nécessaire
    let overlay = document.getElementById("vidlift-mini-overlay");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "vidlift-mini-overlay";
      Object.assign(overlay.style, {
        position: "fixed",
        bottom: "80px", // un peu au-dessus du bouton
        right: "20px",
        width: "320px",
        height: "180px",
        backgroundColor: "rgba(0,0,0,0.85)",
        borderRadius: "12px",
        overflow: "hidden",
        zIndex: "999998",
        boxShadow: "0 10px 30px rgba(0, 0, 0, 0.5)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center"
      });
      document.body.appendChild(overlay);
    }

    // Déplacer la vidéo dans le conteneur flottant
    overlay.appendChild(currentVideo);

    // Adapter la vidéo
    currentVideo.style.width = "100%";
    currentVideo.style.height = "100%";
    currentVideo.style.objectFit = "contain";
  }

  function restoreFromMiniPlayer() {
    if (!currentVideo) return;

    const original = originalVideoMap.get(currentVideo);
    const overlay = document.getElementById("vidlift-mini-overlay");

    if (original && original.parent) {
      if (original.nextSibling && original.parent.contains(original.nextSibling)) {
        original.parent.insertBefore(currentVideo, original.nextSibling);
      } else {
        original.parent.appendChild(currentVideo);
      }

      if (original.style) {
        currentVideo.setAttribute("style", original.style);
      } else {
        currentVideo.removeAttribute("style");
      }
    }

    if (overlay && overlay.parentNode) {
      overlay.parentNode.removeChild(overlay);
    }
  }

  // Rendre le bouton flottant déplaçable
  function makeDraggable(el) {
    let isDragging = false;
    let startX = 0;
    let startY = 0;
    let initialRight = 0;
    let initialBottom = 0;

    el.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return; // clic gauche seulement

      isDragging = true;
      const rect = el.getBoundingClientRect();

      startX = e.clientX;
      startY = e.clientY;

      initialRight = window.innerWidth - rect.right;
      initialBottom = window.innerHeight - rect.bottom;

      document.addEventListener("mousemove", onMouseMove);
      document.addEventListener("mouseup", onMouseUp);

      e.preventDefault();
    });

    function onMouseMove(e) {
      if (!isDragging) return;

      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      const newRight = Math.max(0, initialRight - dx);
      const newBottom = Math.max(0, initialBottom - dy);

      el.style.right = `${newRight}px`;
      el.style.bottom = `${newBottom}px`;
    }

    function onMouseUp() {
      if (!isDragging) return;
      isDragging = false;
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
    }
  }
})();
