const $ = (id) => document.getElementById(id);

const DEFAULTS = {
  vidliftEnableGlobal: true,
  vidliftDisabledHosts: [],
  vidliftDefaultMode: "pip",
  vidliftTheme: "dark",

  vidliftAutoPiPOnTabChange: true,
  vidliftReturnToMiniOnFocus: true,
  vidliftPomodoroEnabled: false,

  vidliftBmacUrl: "https://www.buymeacoffee.com/yourpage"
};

let state = {};
let currentHost = null;

/* DOM */
const elEnableGlobal = $("enableGlobal");
const elEnableOnSite = $("enableOnSite");
const elHost = $("currentHost");

const btnMini = $("modeMini");
const btnPiP = $("modePiP");
const btnPomo = $("modePomo");

const elAutoTab = $("autoPipOnTab");
const elReturnMini = $("returnMiniOnFocus");

const themeBtn = $("themeToggleBtn");
const themeIcon = $("themeIcon");
const bmacLink = $("bmacLink");

/* SVG ICONS */
const SUN = `
  <path d="M6.76 4.84l-1.8-1.79-1.41 1.41 1.79 1.8 1.42-1.42ZM1 11h3v2H1v-2Zm10-9h2v3h-2V2Zm8.66 3.46-1.41-1.41-1.79 1.79 1.41 1.41 1.79-1.79ZM17 11h3v2h-3v-2Zm-5 3a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm-1 8h2v-3h-2v3Zm6.24-2.84 1.79 1.8 1.41-1.41-1.8-1.79-1.4 1.4ZM4.34 17.66l-1.79 1.79 1.41 1.41 1.79-1.8-1.41-1.4Z"/>
`;

const MOON = `
  <path d="M12.5 2a9.5 9.5 0 1 0 9 13a1 1 0 0 0-1.3-1.3a7.5 7.5 0 0 1-7.7-9.4A1 1 0 0 0 12.5 2Z"/>
`;

/* storage */
function save() {
  chrome.storage.sync.set(state);
}

/* theme */
function applyTheme(theme) {
  document.body.classList.toggle("theme-dark", theme === "dark");
  themeIcon.innerHTML = theme === "dark" ? MOON : SUN;
}

function toggleTheme() {
  state.vidliftTheme = state.vidliftTheme === "dark" ? "light" : "dark";
  applyTheme(state.vidliftTheme);
  save();
}

/* site */
function isSiteEnabled() {
  if (!currentHost || !state.vidliftEnableGlobal) return false;
  return !state.vidliftDisabledHosts.includes(currentHost);
}

function refreshSiteUI() {
  elEnableOnSite.checked = isSiteEnabled();
  elEnableOnSite.disabled = !state.vidliftEnableGlobal;
  elHost.textContent = currentHost || "—";
}

/* mode */
function setMode(mode) {
  state.vidliftDefaultMode = mode;
  state.vidliftPomodoroEnabled = false;
  save();
  // UI (PiP/Mini = uniquement selon le mode vidéo)
btnMini.setAttribute("aria-selected", state.vidliftDefaultMode === "mini");
btnPiP.setAttribute("aria-selected", state.vidliftDefaultMode === "pip");

}

function togglePomo(enabled) {
  state.vidliftPomodoroEnabled = enabled;
  save();
}
const togglePomoEl = document.getElementById("togglePomo");

togglePomoEl.checked = !!state.vidliftPomodoroEnabled;

togglePomoEl.addEventListener("change", () => {
  state.vidliftPomodoroEnabled = togglePomoEl.checked;
  save();
});

/* init */
async function init() {
  // get current host safely (chrome:// pages will fail)
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const url = tabs[0]?.url || "";
    currentHost = url.startsWith("http") ? new URL(url).hostname : null;
  } catch {
    currentHost = null;
  }

  chrome.storage.sync.get(DEFAULTS, (data) => {
    state = { ...DEFAULTS, ...data };

    applyTheme(state.vidliftTheme);

    // activation
    elEnableGlobal.checked = !!state.vidliftEnableGlobal;

    // mode + switches
    btnMini.setAttribute("aria-selected", state.vidliftDefaultMode === "mini");
    btnPiP.setAttribute("aria-selected", state.vidliftDefaultMode === "pip");
    if (btnPomo) btnPomo.setAttribute("aria-selected", !!state.vidliftPomodoroEnabled);

    elAutoTab.checked = !!state.vidliftAutoPiPOnTabChange;
    elReturnMini.checked = !!state.vidliftReturnToMiniOnFocus;

    // site
    refreshSiteUI();

    // support link
    if (bmacLink) bmacLink.href = state.vidliftBmacUrl;
  });
}

/* events */
themeBtn.addEventListener("click", toggleTheme);

btnMini.addEventListener("click", () => setMode("mini"));
btnPiP.addEventListener("click", () => setMode("pip"));
const btnPomoEl = document.getElementById("modePomo");
if (btnPomoEl) btnPomoEl.addEventListener("click", () => setMode("pomo"));

elEnableGlobal.addEventListener("change", () => {
  state.vidliftEnableGlobal = elEnableGlobal.checked;
  save();
  refreshSiteUI();
});

elEnableOnSite.addEventListener("change", () => {
  if (!currentHost) return;                 // ✅ évite null
  if (!state.vidliftEnableGlobal) return;   // ✅ si global off => rien

  const set = new Set(state.vidliftDisabledHosts);
  elEnableOnSite.checked ? set.delete(currentHost) : set.add(currentHost);
  state.vidliftDisabledHosts = [...set];

  save();
  refreshSiteUI();
});

// ✅ THESE WERE MISSING (this is your problem)
elAutoTab.addEventListener("change", () => {
  state.vidliftAutoPiPOnTabChange = elAutoTab.checked;
  save();
});

elReturnMini.addEventListener("change", () => {
  state.vidliftReturnToMiniOnFocus = elReturnMini.checked;
  save();
});

init();
