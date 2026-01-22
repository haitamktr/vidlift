document.addEventListener("DOMContentLoaded", async () => {
  const globalCheckbox = document.getElementById("enable-global");
  const disableCurrentCheckbox = document.getElementById("disable-current");
  const currentHostLabel = document.getElementById("current-host");
  const modePip = document.getElementById("mode-pip");
  const modeMini = document.getElementById("mode-mini");
  const planLabel = document.getElementById("plan-label");

  // Récupérer l'onglet actif pour connaître le hostname
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let host = "";
  try {
    const url = new URL(tab.url);
    host = url.hostname;
    currentHostLabel.textContent = "Site actuel : " + host;
  } catch {
    currentHostLabel.textContent = "Site actuel non reconnu";
  }

  // Charger les paramètres
  chrome.storage.sync.get(
    {
      vidliftEnableGlobal: true,
      vidliftDisabledHosts: [],
      vidliftDefaultMode: "pip",
      vidliftPlan: "free"
    },
    (data) => {
      globalCheckbox.checked = data.vidliftEnableGlobal;

      const isDisabledHere = data.vidliftDisabledHosts.includes(host);
      disableCurrentCheckbox.checked = isDisabledHere;

      if (data.vidliftDefaultMode === "mini") {
        modeMini.checked = true;
      } else {
        modePip.checked = true;
      }

      planLabel.textContent =
        data.vidliftPlan === "pro" ? "VidLift Pro" : "VidLift Free";
    }
  );

  // Sauvegarde : activation globale
  globalCheckbox.addEventListener("change", () => {
    chrome.storage.sync.set({ vidliftEnableGlobal: globalCheckbox.checked });
  });

  // Sauvegarde : désactiver / activer ce site
  disableCurrentCheckbox.addEventListener("change", () => {
    chrome.storage.sync.get(
      { vidliftDisabledHosts: [] },
      ({ vidliftDisabledHosts }) => {
        const set = new Set(vidliftDisabledHosts);
        if (disableCurrentCheckbox.checked) {
          set.add(host);
        } else {
          set.delete(host);
        }
        chrome.storage.sync.set({
          vidliftDisabledHosts: Array.from(set)
        });
      }
    );
  });

  // Sauvegarde : mode par défaut
  modePip.addEventListener("change", () => {
    if (modePip.checked) {
      chrome.storage.sync.set({ vidliftDefaultMode: "pip" });
    }
  });

  modeMini.addEventListener("change", () => {
    if (modeMini.checked) {
      chrome.storage.sync.set({ vidliftDefaultMode: "mini" });
    }
  });
});
