// popup.js — VidLift Settings (Fixed ✅)
// - Fix syntax errors
// - Fix "2 modes selected" visual issue by always setting aria-selected properly
// - Disable AutoPiP toggles when mode=mini (UX: mutually exclusive behavior)
// - Ensure UI reflects storage immediately (no "works only after I click")

const DEFAULTS = {
  vidliftEnableGlobal: true,
  vidliftDisabledHosts: [],
  vidliftDefaultMode: "pip", // "mini" | "pip"

  vidliftAutoPiPOnTabChange: true,
  vidliftReturnToMiniOnFocus: true,
  vidliftAutoPiPOnBrowserBlur: false,

  vidliftBmacUrl: "https://www.buymeacoffee.com/yourpage"
};

const $ = (id) => document.getElementById(id);

const elEnable = $("enableGlobal");
const elDisableSite = $("disableOnSite");
const elHost = $("currentHost");

const btnMini = $("modeMini");
const btnPiP = $("modePiP");

const elAutoTab = $("autoPipOnTab");
const elReturnMini = $("returnMiniOnFocus");
const elAutoBlur = $("autoPipOnBlur");

const btnReset = $("btnReset");
const btnTestPip = $("btnTestPip");

const bmacLink = $("bmacLink");
const bmacLinkAlt = $("bmacLinkAlt");

let currentHost = "";
let state = { ...DEFAULTS };

function save() {
  chrome.storage.sync.set(state);
}

function setSelectedMode(mode) {
  state.vidliftDefaultMode = mode;

  // ✅ never let both be selected
  btnMini.setAttribute("aria-selected", String(mode === "mini"));
  btnPiP.setAttribute("aria-selected", String(mode === "pip"));

  applyModeDependencies();
  save();
}

function applyModeDependencies() {
  // ✅ Si mode mini => les options Auto-PiP n'ont pas de sens => on les grise
  const isPipMode = state.vidliftDefaultMode === "pip";

  // UI disable
  elAutoTab.disabled = !isPipMode;
  elAutoBlur.disabled = !isPipMode;

  // Optionnel: si on passe en mini, on peut forcer OFF pour éviter confusion
  if (!isPipMode) {
    state.vidliftAutoPiPOnTabChange = false;
    state.vidliftAutoPiPOnBrowserBlur = false;
    elAutoTab.checked = false;
    elAutoBlur.checked = false;
  }

  // Return mini on focus reste utile (quand on revient après PiP)
  // => on le laisse activable (mais tu peux aussi le griser si tu veux)
}

async function getActiveTabHost() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const url = tab?.url || "";
    const u = new URL(url);
    return u.hostname || "";
  } catch {
    return "";
  }
}

function updateDisableSiteToggle() {
  const list = Array.isArray(state.vidliftDisabledHosts) ? state.vidliftDisabledHosts : [];
  elDisableSite.checked = !!currentHost && list.includes(currentHost);
}

function toggleDisableForCurrentSite(disabled) {
  const list = new Set(Array.isArray(state.vidliftDisabledHosts) ? state.vidliftDisabledHosts : []);
  if (!currentHost) return;

  if (disabled) list.add(currentHost);
  else list.delete(currentHost);

  state.vidliftDisabledHosts = Array.from(list);
  save();
}

async function init() {
  currentHost = await getActiveTabHost();
  elHost.textContent = `Site actuel : ${currentHost || "—"}`;

  chrome.storage.sync.get(DEFAULTS, (data) => {
    state = { ...DEFAULTS, ...data };

    // ✅ apply UI
    elEnable.checked = !!state.vidliftEnableGlobal;
    elAutoTab.checked = !!state.vidliftAutoPiPOnTabChange;
    elReturnMini.checked = !!state.vidliftReturnToMiniOnFocus;
    elAutoBlur.checked = !!state.vidliftAutoPiPOnBrowserBlur;

    updateDisableSiteToggle();
    setSelectedMode(state.vidliftDefaultMode || "pip"); // also calls applyModeDependencies()

    // BuyMeACoffee links
    if (bmacLink) bmacLink.href = state.vidliftBmacUrl || DEFAULTS.vidliftBmacUrl;
    if (bmacLinkAlt) bmacLinkAlt.href = (bmacLink && bmacLink.href) ? bmacLink.href : DEFAULTS.vidliftBmacUrl;
  });

  elEnable.addEventListener("change", () => {
    state.vidliftEnableGlobal = elEnable.checked;
    save();
  });

  elDisableSite.addEventListener("change", () => {
    toggleDisableForCurrentSite(elDisableSite.checked);
  });

  btnMini.addEventListener("click", () => setSelectedMode("mini"));
  btnPiP.addEventListener("click", () => setSelectedMode("pip"));

  elAutoTab.addEventListener("change", () => {
    state.vidliftAutoPiPOnTabChange = elAutoTab.checked;
    save();
  });

  elReturnMini.addEventListener("change", () => {
    state.vidliftReturnToMiniOnFocus = elReturnMini.checked;
    save();
  });

  elAutoBlur.addEventListener("change", () => {
    state.vidliftAutoPiPOnBrowserBlur = elAutoBlur.checked;
    save();
  });

  btnReset.addEventListener("click", () => {
    state = { ...DEFAULTS }; // ✅ FIX
    chrome.storage.sync.set(state, () => window.location.reload());
  });

  // user-gesture PiP attempt (helps when auto PiP is blocked)
  btnTestPip.addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) return;
      chrome.tabs.sendMessage(tab.id, { type: "VIDLIFT_FORCE_PIP_NOW" }, () => {});
      window.close();
    } catch {}
  });
}

init();
