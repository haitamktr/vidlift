// background.js — VidLift (MV3 Service Worker) ✅
// - Detect tab change + browser blur
// - Send VIDLIFT_AUTO_PIP to the tab you just left
// - Send VIDLIFT_RETURN_MINI when you come back (optional)
// - Keep settings synced

const DEFAULTS = {
  vidliftEnableGlobal: true,
  vidliftDisabledHosts: [],
  vidliftDefaultMode: "pip",

  vidliftAutoPiPOnTabChange: true,
  vidliftReturnToMiniOnFocus: true,
  vidliftAutoPiPOnBrowserBlur: false
};

let settings = { ...DEFAULTS };

// windowId -> last active tabId
const lastActiveTabByWindow = new Map();
// last focused window id
let lastFocusedWindowId = null;

function loadSettings() {
  chrome.storage.sync.get(DEFAULTS, (data) => {
    settings = { ...DEFAULTS, ...data };
  });
}
loadSettings();

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "sync") return;
  for (const k of Object.keys(DEFAULTS)) {
    if (changes[k]) settings[k] = changes[k].newValue;
  }
});

function isHostDisabled(url) {
  try {
    const host = new URL(url).hostname;
    const list = Array.isArray(settings.vidliftDisabledHosts) ? settings.vidliftDisabledHosts : [];
    return list.includes(host);
  } catch {
    return true;
  }
}

async function safeSend(tabId, msg) {
  try {
    if (!tabId) return;
    const tab = await chrome.tabs.get(tabId);
    if (!tab?.url) return;
    if (!settings.vidliftEnableGlobal) return;
    if (isHostDisabled(tab.url)) return;

    chrome.tabs.sendMessage(tabId, msg, () => {});
  } catch {
    // ignore (tab closed / no content script)
  }
}

async function getActiveTabId(windowId) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, windowId });
    return tab?.id || null;
  } catch {
    return null;
  }
}

// --- TAB CHANGE: send AutoPiP to previous tab ---
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  const { tabId, windowId } = activeInfo;

  const prevTabId = lastActiveTabByWindow.get(windowId);
  lastActiveTabByWindow.set(windowId, tabId);

  // We only AutoPiP when default mode is pip
  if (settings.vidliftDefaultMode !== "pip") return;
  if (!settings.vidliftAutoPiPOnTabChange) return;

  // send to the tab you LEFT (prev)
  if (prevTabId && prevTabId !== tabId) {
    await safeSend(prevTabId, { type: "VIDLIFT_AUTO_PIP" });
  }

  // optional: when you switch TO a tab, try to restore mini (if that tab had mini before pip)
  if (settings.vidliftReturnToMiniOnFocus) {
    await safeSend(tabId, { type: "VIDLIFT_RETURN_MINI" });
  }
});

// --- BROWSER BLUR / FOCUS CHANGE ---
chrome.windows.onFocusChanged.addListener(async (windowId) => {
  // WINDOW_ID_NONE => browser lost focus (alt-tab to another app)
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    if (settings.vidliftDefaultMode !== "pip") return;
    if (!settings.vidliftAutoPiPOnBrowserBlur) return;

    if (lastFocusedWindowId != null) {
      const tabId = await getActiveTabId(lastFocusedWindowId);
      await safeSend(tabId, { type: "VIDLIFT_AUTO_PIP" });
    }
    return;
  }

  // browser regained focus
  lastFocusedWindowId = windowId;

  if (settings.vidliftReturnToMiniOnFocus) {
    const tabId = await getActiveTabId(windowId);
    await safeSend(tabId, { type: "VIDLIFT_RETURN_MINI" });
  }
});

// init lastActiveTabByWindow on startup
chrome.runtime.onStartup?.addListener(async () => {
  try {
    const wins = await chrome.windows.getAll({ populate: true });
    for (const w of wins) {
      const active = w.tabs?.find((t) => t.active);
      if (active?.id) lastActiveTabByWindow.set(w.id, active.id);
    }
  } catch {}
});
