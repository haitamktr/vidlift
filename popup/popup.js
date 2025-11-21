document.addEventListener("DOMContentLoaded", () => {
  const planLabel = document.getElementById("plan-label");
  const goProBtn = document.getElementById("go-pro");

  chrome.runtime.sendMessage({ type: "GET_PLAN" }, (response) => {
    const plan = response?.plan || "free";
    planLabel.innerText = plan === "pro" ? "VidLift Pro" : "VidLift Free";
  });

  goProBtn.addEventListener("click", () => {
    // Pour l’instant, rediriger vers ton futur site
    chrome.tabs.create({
      url: "https://ton-futur-site-vidlift.com/pricing"
    });
  });
});
