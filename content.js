(function () {
  // Ajouter un bouton sur une vidéo
  function addPopupButtonToVideo(video) {
    // Eviter les doublons
    if (video.dataset.vidliftAttached === "true") return;
    video.dataset.vidliftAttached = "true";

    // Créer un wrapper pour pouvoir placer le bouton en relatif
    const parent = video.parentElement;
    if (!parent) return;

    const wrapper = document.createElement("div");
    wrapper.style.position = "relative";
    wrapper.style.display = "inline-block";
    wrapper.style.lineHeight = "0";

    parent.insertBefore(wrapper, video);
    wrapper.appendChild(video);

    // Créer le bouton
    const btn = document.createElement("button");
    btn.innerText = "Pop-up";
    btn.style.position = "absolute";
    btn.style.top = "8px";
    btn.style.right = "8px";
    btn.style.zIndex = "999999";
    btn.style.padding = "4px 8px";
    btn.style.borderRadius = "999px";
    btn.style.border = "none";
    btn.style.fontSize = "12px";
    btn.style.cursor = "pointer";
    btn.style.background = "rgba(0, 0, 0, 0.7)";
    btn.style.color = "#fff";
    btn.style.fontFamily = "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    btn.style.boxShadow = "0 2px 8px rgba(0,0,0,0.4)";
    btn.style.backdropFilter = "blur(6px)";

    wrapper.appendChild(btn);

    // Click = Picture-in-Picture
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      e.preventDefault();

      try {
        // Si déjà en PiP avec cette vidéo → on sort
        if (document.pictureInPictureElement === video) {
          await document.exitPictureInPicture();
          return;
        }

        // Certaines vidéos nécessitent play() avant le PiP
        if (video.paused) {
          await video.play().catch(() => {});
        }

        if (video.requestPictureInPicture) {
          await video.requestPictureInPicture();
        } else {
          alert("Picture-in-Picture non supporté sur cette vidéo.");
        }
      } catch (err) {
        console.error("Erreur VidLift PiP:", err);
        alert(
          "Impossible d’ouvrir cette vidéo en pop-up.\n" +
          "Le site peut utiliser une protection (DRM) ou bloquer ce type d’action."
        );
      }
    });
  }

  // Scanne les vidéos déjà présentes
  function scanVideos() {
    const videos = document.querySelectorAll("video");
    videos.forEach(addPopupButtonToVideo);
  }

  // Scan initial
  scanVideos();

  // Observe les nouvelles vidéos (YouTube SPA, TikTok, etc.)
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      mutation.addedNodes.forEach((node) => {
        if (node.tagName === "VIDEO") {
          addPopupButtonToVideo(node);
        } else if (node.querySelectorAll) {
          node.querySelectorAll("video").forEach(addPopupButtonToVideo);
        }
      });
    }
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true
  });
})();
