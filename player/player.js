let isRunning = false;
let remaining = 25 * 60; // 25 minutes
let intervalId = null;

function startPomodoro() {
  if (isRunning) return;
  isRunning = true;
  intervalId = setInterval(() => {
    remaining--;
    updateTimerUI();

    if (remaining <= 0) {
      clearInterval(intervalId);
      isRunning = false;
      notifyPomodoroFinished();
      // Ici tu peux mettre la vidéo en pause, etc.
    }
  }, 1000);
}

function resetPomodoro() {
  clearInterval(intervalId);
  isRunning = false;
  remaining = 25 * 60;
  updateTimerUI();
}

function updateTimerUI() {
  const minutes = String(Math.floor(remaining / 60)).padStart(2, "0");
  const seconds = String(remaining % 60).padStart(2, "0");
  document.getElementById("pomodoro-timer").innerText = `${minutes}:${seconds}`;
}
