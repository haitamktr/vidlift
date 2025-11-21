chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "GET_PLAN") {
    // Plus tard : lire depuis chrome.storage ("free" / "pro")
    sendResponse({ plan: "free" });
    return true;
  }
});
