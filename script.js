import { FilesetResolver, HandLandmarker } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/vision_bundle.mjs";

const $ = (id) => document.getElementById(id);
const moves = {
  rock: { label: "ROCK", emoji: "✊" },
  paper: { label: "PAPER", emoji: "✋" },
  scissors: { label: "SCISSORS", emoji: "✌️" }
};

const state = {
  player: 0, cpu: 0, draws: 0, roundCount: 0, history: [], mode: "best",
  cameraStream: null, landmarker: null, landmarkerPromise: null, cameraOn: false,
  detectedMove: null, stableMove: null, stableSince: 0,
  busy: false, countdownTimer: null, sound: true, audioCtx: null,
  lastVideoTime: -1, lastTimestamp: 0, animationFrame: null
};

const video = $("webcam");
const canvas = $("landmarkCanvas");
const ctx = canvas.getContext("2d");

function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove("show"), 2800);
}

function beep(freq = 440, duration = .09, type = "sine") {
  if (!state.sound) return;
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    if (!state.audioCtx || state.audioCtx.state === "closed") {
      state.audioCtx = new AudioContext();
    }
    const audio = state.audioCtx;
    if (audio.state === "suspended") audio.resume();
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type; osc.frequency.value = freq;
    gain.gain.setValueAtTime(.07, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(.001, audio.currentTime + duration);
    osc.connect(gain); gain.connect(audio.destination);
    osc.start(); osc.stop(audio.currentTime + duration);
  } catch (_) {}
}

function setBanner(text, result = "") {
  const banner = $("resultBanner");
  banner.className = `result-banner ${result}`;
  $("resultText").textContent = text;
}

function updateScoreboard() {
  $("playerScore").textContent = state.player;
  $("cpuScore").textContent = state.cpu;
  $("drawScore").textContent = state.draws;
  $("matchInfo").textContent = state.mode === "best"
    ? "BEST OF 5 · FIRST TO 3 WINS"
    : "FREE PLAY · UNLIMITED ROUNDS";
}

function renderHistory() {
  $("historyCount").textContent = `${state.history.length} / 5`;
  if (!state.history.length) {
    $("historyList").innerHTML = '<div class="empty-history">No rounds played yet. Your victories will appear here.</div>';
    return;
  }
  $("historyList").innerHTML = state.history.map((item) => `
    <div class="history-item">
      <span class="round-number">ROUND ${item.round}</span>
      <span class="history-moves">${moves[item.player].emoji} ${moves[item.player].label} <span style="color:#687493">vs</span> ${moves[item.cpu].emoji} ${moves[item.cpu].label}</span>
      <span class="history-result ${item.result}">${item.result.toUpperCase()}</span>
    </div>`).join("");
}

function updateFighter(side, move, sub) {
  const prefix = side === "player" ? "player" : "cpu";
  const emoji = $(prefix === "player" ? "playerMove" : "cpuMove");
  const name = $(prefix === "player" ? "playerMoveName" : "cpuMoveName");
  const caption = $(prefix === "player" ? "playerSub" : "cpuSub");
  emoji.textContent = move ? moves[move].emoji : "?";
  name.textContent = move ? moves[move].label : (side === "player" ? "YOUR MOVE" : "NEON BOT");
  caption.textContent = sub;
  emoji.classList.remove("pop"); void emoji.offsetWidth; emoji.classList.add("pop");
}

function decide(player, cpu) {
  if (player === cpu) return "draw";
  if ((player === "rock" && cpu === "scissors") ||
      (player === "paper" && cpu === "rock") ||
      (player === "scissors" && cpu === "paper")) return "win";
  return "lose";
}

function checkMatchOver() {
  if (state.mode !== "best") return false;
  if (state.player >= 3 || state.cpu >= 3) {
    const won = state.player >= 3;
    setBanner(won ? "YOU WON THE MATCH! CHAMPION!" : "CPU WON THE MATCH. REMATCH?", won ? "win" : "lose");
    $("playerSub").textContent = won ? "MATCH CHAMPION" : "MATCH COMPLETE";
    $("cpuSub").textContent = won ? "DEFEATED" : "MATCH CHAMPION";
    toast(won ? "🏆 You are the arena champion!" : "The Neon Bot wins this match.");
    return true;
  }
  return false;
}

function setRoundControlsBusy(busy) {
  document.querySelectorAll(".move-btn").forEach(btn => { btn.disabled = busy; });
  $("gesturePlayButton").disabled = busy || !state.detectedMove;
}

function playRound(playerMove) {
  if (state.busy) return;
  if (state.mode === "best" && (state.player >= 3 || state.cpu >= 3)) {
    toast("Reset the match to play another Best of 5.");
    return;
  }
  clearInterval(state.countdownTimer);
  state.busy = true;
  setRoundControlsBusy(true);
  const cpuMove = Object.keys(moves)[Math.floor(Math.random() * 3)];
  updateFighter("player", playerMove, "LOCKED IN");
  updateFighter("cpu", null, "CPU IS THINKING…");
  setBanner("3…");
  beep(330, .08);

  let count = 3;
  state.countdownTimer = setInterval(() => {
    count--;
    if (count > 0) { setBanner(`${count}…`); beep(330 + count * 80, .08); return; }
    clearInterval(state.countdownTimer);
    state.countdownTimer = null;
    const result = decide(playerMove, cpuMove);
    updateFighter("cpu", cpuMove, "MOVE SELECTED");
    if (result === "win") state.player++;
    else if (result === "lose") state.cpu++;
    else state.draws++;
    state.roundCount++;
    state.history.unshift({ round: state.roundCount, player: playerMove, cpu: cpuMove, result });
    state.history = state.history.slice(0, 5);
    updateScoreboard();
    renderHistory();
    if (result === "win") { setBanner("✦ ROUND WON — NICE MOVE! ✦", "win"); beep(740, .18); }
    else if (result === "lose") { setBanner("CPU TAKES THIS ROUND", "lose"); beep(180, .2, "triangle"); }
    else { setBanner("IT'S A DRAW — GREAT MINDS!", "draw"); beep(500, .12); }
    const ended = checkMatchOver();
    state.busy = false;
    setRoundControlsBusy(false);
    if (!ended && state.mode === "best") $("playerSub").textContent = `${3 - state.player} more win${3 - state.player === 1 ? "" : "s"} needed`;
  }, 650);
}

function resetGame() {
  clearInterval(state.countdownTimer);
  state.countdownTimer = null;
  state.player = 0; state.cpu = 0; state.draws = 0; state.roundCount = 0; state.history = [];
  state.busy = false;
  setRoundControlsBusy(false);
  updateFighter("player", null, "Choose a move to begin");
  updateFighter("cpu", null, "Waiting for your move");
  updateScoreboard(); renderHistory();
  setBanner("PICK YOUR MOVE TO START THE MATCH");
  toast("Match reset. Good luck!");
}

function setMode(mode) {
  state.mode = mode;
  $("bestMode").classList.toggle("active", mode === "best");
  $("freeMode").classList.toggle("active", mode === "free");
  $("bestMode").setAttribute("aria-pressed", String(mode === "best"));
  $("freeMode").setAttribute("aria-pressed", String(mode === "free"));
  resetGame();
}

$("bestMode").addEventListener("click", () => setMode("best"));
$("freeMode").addEventListener("click", () => setMode("free"));
$("resetButton").addEventListener("click", resetGame);
document.querySelectorAll(".move-btn").forEach(btn => btn.addEventListener("click", () => playRound(btn.dataset.move)));
$("soundToggle").addEventListener("click", () => {
  state.sound = !state.sound;
  const label = state.sound ? "Sound on" : "Sound off";
  $("soundToggle").setAttribute("aria-pressed", String(state.sound));
  $("soundToggle").setAttribute("aria-label", label);
  $("soundToggle").innerHTML = `♫ <span>${label}</span>`;
  if (state.sound) beep(600, .1);
});

async function setupHandLandmarker() {
  if (state.landmarker) return state.landmarker;
  if (!state.landmarkerPromise) {
    state.landmarkerPromise = (async () => {
      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
      );
      state.landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
          delegate: "GPU"
        },
        runningMode: "VIDEO",
        numHands: 1
      });
      return state.landmarker;
    })().catch((err) => {
      state.landmarkerPromise = null;
      throw err;
    });
  }
  return state.landmarkerPromise;
}

// Landmark line segments for a hand skeleton.
const handConnections = [
  [0,1],[1,2],[2,3],[3,4], [0,5],[5,6],[6,7],[7,8],
  [5,9],[9,10],[10,11],[11,12], [9,13],[13,14],[14,15],[15,16],
  [13,17],[17,18],[18,19],[19,20],[0,17]
];

function drawHand(landmarks) {
  const rect = video.getBoundingClientRect();
  const w = rect.width, h = rect.height;
  if (!w || !h) return;
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (!landmarks) return;

  // Match object-fit: cover scaling and centering between the video stream and container.
  const vw = video.videoWidth || w;
  const vh = video.videoHeight || h;
  const scale = Math.max(w / vw, h / vh);
  const drawW = vw * scale;
  const drawH = vh * scale;
  const offsetX = (w - drawW) / 2;
  const offsetY = (h - drawH) / 2;
  const px = (p) => offsetX + p.x * drawW;
  const py = (p) => offsetY + p.y * drawH;

  ctx.lineWidth = 2;
  ctx.strokeStyle = "#45e6df";
  ctx.shadowColor = "#45e6df";
  ctx.shadowBlur = 8;
  for (const [a,b] of handConnections) {
    ctx.beginPath();
    ctx.moveTo(px(landmarks[a]), py(landmarks[a]));
    ctx.lineTo(px(landmarks[b]), py(landmarks[b]));
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
  for (const p of landmarks) {
    ctx.beginPath(); ctx.arc(px(p), py(p), 2.4, 0, Math.PI * 2);
    ctx.fillStyle = "#f4ffff"; ctx.fill();
  }
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// For index/middle/ring/pinky, a fingertip further from the wrist than its PIP joint means extended.
// Using wrist-relative distances keeps classification scale- and tilt-invariant.
function classifyHand(lm) {
  const wrist = lm[0];
  const extended = [
    dist(lm[8], wrist) > dist(lm[6], wrist) * 1.12,
    dist(lm[12], wrist) > dist(lm[10], wrist) * 1.12,
    dist(lm[16], wrist) > dist(lm[14], wrist) * 1.12,
    dist(lm[20], wrist) > dist(lm[18], wrist) * 1.12
  ];
  const count = extended.filter(Boolean).length;
  if (count === 0) return "rock";
  if (count >= 3) return "paper";
  if (extended[0] && extended[1] && !extended[2] && !extended[3]) return "scissors";
  return null;
}

function setGestureStatus(move, ready = false) {
  state.detectedMove = move;
  const readout = $("gestureReadout");
  if (move) {
    readout.textContent = `${ready ? "READY" : "DETECTED"}: ${moves[move].label}`;
    $("gesturePlayButton").disabled = state.busy;
  } else {
    readout.textContent = "SHOW ROCK, PAPER OR SCISSORS";
    $("gesturePlayButton").disabled = true;
  }
}

function cameraLoop() {
  if (!state.cameraOn || !state.landmarker) return;
  if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0 && video.currentTime !== state.lastVideoTime) {
    state.lastVideoTime = video.currentTime;
    const now = performance.now();
    const ts = now > state.lastTimestamp ? now : state.lastTimestamp + 1;
    state.lastTimestamp = ts;
    try {
      const result = state.landmarker.detectForVideo(video, ts);
      const landmarks = result.landmarks?.[0];
      drawHand(landmarks);
      const move = landmarks ? classifyHand(landmarks) : null;
      if (move && move === state.stableMove) {
        const ready = now - state.stableSince > 700;
        setGestureStatus(move, ready);
      } else {
        state.stableMove = move;
        state.stableSince = now;
        setGestureStatus(move, false);
      }
    } catch (err) {
      console.error("Hand detection error:", err);
    }
  }
  state.animationFrame = requestAnimationFrame(cameraLoop);
}

async function startCamera() {
  if (state.cameraOn) { stopCamera(); return; }
  $("cameraButton").disabled = true;
  $("cameraButton").textContent = "LOADING CAMERA…";
  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Camera access requires HTTPS or localhost in a supported browser.");
    }
    $("cameraHelp").textContent = state.landmarker ? "Starting camera…" : "Loading hand tracking model…";
    await setupHandLandmarker();
    state.cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false
    });
    state.cameraStream.getVideoTracks().forEach(track => {
      track.onended = () => {
        if (state.cameraOn) {
          stopCamera();
          toast("Camera disconnected.");
        }
      };
    });
    video.srcObject = state.cameraStream;
    await video.play();
    state.cameraOn = true;
    state.lastVideoTime = -1;
    video.style.display = "block";
    $("cameraPlaceholder").style.display = "none";
    $("cameraStatus").classList.add("on");
    $("cameraStatus").innerHTML = "<i></i> CAMERA LIVE";
    $("cameraButton").textContent = "■ STOP CAMERA";
    $("cameraHelp").textContent = "Hold a clear gesture in frame. Press Play Gesture when it is detected.";
    cameraLoop();
    toast("Camera connected. Show your hand!");
  } catch (error) {
    console.error(error);
    state.cameraStream?.getTracks().forEach(track => track.stop());
    state.cameraStream = null;
    $("cameraHelp").textContent = error.message || "Could not start camera. Check browser permissions.";
    toast(error.message || "Camera could not start.");
    $("cameraButton").textContent = "◎ START CAMERA";
  } finally {
    $("cameraButton").disabled = false;
  }
}

function stopCamera() {
  state.cameraOn = false;
  if (state.animationFrame) cancelAnimationFrame(state.animationFrame);
  state.animationFrame = null;
  state.cameraStream?.getTracks().forEach(track => track.stop());
  state.cameraStream = null;
  video.srcObject = null;
  video.style.display = "none";
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  $("cameraPlaceholder").style.display = "grid";
  $("cameraStatus").classList.remove("on");
  $("cameraStatus").innerHTML = "<i></i> CAMERA OFF";
  $("cameraButton").textContent = "◎ START CAMERA";
  $("gesturePlayButton").disabled = true;
  $("gestureReadout").textContent = "SHOW YOUR HAND";
  $("cameraHelp").textContent = "Camera stopped. Start it again whenever you're ready.";
  state.detectedMove = null;
  state.stableMove = null;
  state.lastVideoTime = -1;
}

$("cameraButton").addEventListener("click", startCamera);
$("gesturePlayButton").addEventListener("click", () => {
  const move = state.detectedMove;
  if (!move) { toast("Show a clear Rock, Paper or Scissors gesture first."); return; }
  if (performance.now() - state.stableSince < 350) {
    toast("Hold your gesture steady for a moment.");
    return;
  }
  playRound(move);
});

window.addEventListener("beforeunload", () => {
  clearInterval(state.countdownTimer);
  state.cameraStream?.getTracks().forEach(track => track.stop());
  if (state.landmarker) state.landmarker.close();
  if (state.audioCtx && state.audioCtx.state !== "closed") state.audioCtx.close();
});

updateScoreboard();
renderHistory();
