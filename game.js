const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const speedText = document.getElementById("speedText");
const scoreText = document.getElementById("scoreText");
const comboText = document.getElementById("comboText");
const boostFill = document.getElementById("boostFill");
const startOverlay = document.getElementById("startOverlay");
const gameOverOverlay = document.getElementById("gameOverOverlay");
const finalScore = document.getElementById("finalScore");
const startButton = document.getElementById("startButton");
const restartButton = document.getElementById("restartButton");
const pauseButton = document.getElementById("pauseButton");

const DPR = Math.min(window.devicePixelRatio || 1, 2);
const keys = new Set();
const lanes = [-0.52, -0.18, 0.18, 0.52];
const trafficColors = ["#f7fbff", "#ff6b8b", "#ffd166", "#90f7ec", "#c5a6ff"];

let W = 1280;
let H = 720;
let last = 0;
let running = false;
let paused = false;
let spawnTimer = 0;
let roadPulse = 0;
let pointerActive = false;
let pointerBoost = false;

const player = {
  x: 0,
  y: 0.76,
  width: 0.16,
  height: 0.18,
  targetX: 0,
  speed: 0,
  boost: 1,
  invulnerable: 0,
};

const state = {
  score: 0,
  combo: 1,
  distance: 0,
  maxSpeed: 286,
  traffic: [],
  particles: [],
  flash: 0,
};

function resize() {
  const rect = canvas.getBoundingClientRect();
  W = Math.max(360, Math.floor(rect.width));
  H = Math.max(520, Math.floor(rect.height));
  canvas.width = Math.floor(W * DPR);
  canvas.height = Math.floor(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}

function reset() {
  player.x = 0;
  player.targetX = 0;
  player.speed = 82;
  player.boost = 1;
  player.invulnerable = 1.4;
  state.score = 0;
  state.combo = 1;
  state.distance = 0;
  state.traffic = [];
  state.particles = [];
  state.flash = 0;
  spawnTimer = 0;
  roadPulse = 0;
  gameOverOverlay.classList.add("hidden");
}

function start() {
  reset();
  running = true;
  paused = false;
  startOverlay.classList.add("hidden");
  last = performance.now();
  requestAnimationFrame(loop);
}

function endGame() {
  running = false;
  finalScore.textContent = `Score ${Math.floor(state.score).toLocaleString()}`;
  gameOverOverlay.classList.remove("hidden");
}

function pauseToggle() {
  if (!running) return;
  paused = !paused;
  pauseButton.setAttribute("aria-label", paused ? "Resume game" : "Pause game");
  if (!paused) {
    last = performance.now();
    requestAnimationFrame(loop);
  }
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function raceProgress() {
  return clamp(state.distance / 28000, 0, 1);
}

function roadX(n) {
  const curve = Math.sin(state.distance * 0.0009 + n * 1.8) * 0.08;
  return W * (0.5 + n * 0.34 + curve);
}

function roadWidth(n) {
  return W * (0.08 + n * 0.86);
}

function project(car) {
  const n = Math.max(car.z, 0.02);
  const cx = roadX(n);
  const width = roadWidth(n);
  const y = lerp(H * 0.35, H * 1.08, n);
  const scale = n * n;
  return {
    x: cx + car.lane * width * 0.45,
    y,
    w: W * car.width * (0.2 + scale * 1.25),
    h: H * car.height * (0.16 + scale * 1.45),
    scale,
  };
}

function playerBox() {
  const car = { lane: player.x, z: player.y, width: player.width, height: player.height };
  return project(car);
}

function spawnTraffic() {
  const progress = raceProgress();
  const maxTraffic = 4 + Math.floor(progress * 2);
  const verticalGap = 0.4 - progress * 0.08;
  const safeGap = 0.34 - progress * 0.06;

  if (state.traffic.length >= maxTraffic) return;
  if (state.traffic.some((car) => car.z < verticalGap)) return;

  const occupied = new Set(state.traffic.filter((car) => car.z < safeGap).map((car) => car.laneIndex));
  const nearbyCars = state.traffic.filter((car) => car.z < safeGap * 0.9);
  const blockedLanes = new Set(nearbyCars.map((car) => car.laneIndex));

  if (blockedLanes.size >= lanes.length - 1) return;

  const options = lanes.map((_, i) => i).filter((i) => !occupied.has(i));
  if (!options.length) return;
  const laneIndex = options[Math.floor(Math.random() * options.length)];
  state.traffic.push({
    laneIndex,
    lane: lanes[laneIndex],
    z: 0.02,
    width: 0.13 + Math.random() * 0.018,
    height: 0.18,
    color: trafficColors[Math.floor(Math.random() * trafficColors.length)],
    speed: 0.28 + progress * 0.16 + Math.random() * 0.14,
    scored: false,
  });
}

function update(dt) {
  const steerLeft = keys.has("ArrowLeft") || keys.has("a");
  const steerRight = keys.has("ArrowRight") || keys.has("d");
  const boost = (keys.has(" ") || pointerBoost) && player.boost > 0.04;
  const progress = raceProgress();
  const cruiseSpeed = 132 + progress * 106;
  const boostSpeed = Math.min(state.maxSpeed, cruiseSpeed + 48 + progress * 24);
  const desiredSpeed = boost ? boostSpeed : cruiseSpeed;

  if (steerLeft) player.targetX -= dt * 1.35;
  if (steerRight) player.targetX += dt * 1.35;
  player.targetX = clamp(player.targetX, -0.68, 0.68);
  player.x = lerp(player.x, player.targetX, 1 - Math.pow(0.001, dt));
  player.speed = lerp(player.speed, desiredSpeed, 1 - Math.pow(0.16, dt));
  player.boost = clamp(player.boost + (boost ? -0.34 : 0.16) * dt, 0, 1);
  player.invulnerable = Math.max(0, player.invulnerable - dt);

  const pace = player.speed / state.maxSpeed;
  state.distance += player.speed * dt;
  state.score += (18 + player.speed * 0.19) * state.combo * dt;
  state.combo = clamp(state.combo - 0.035 * dt, 1, 6.5);
  state.flash = Math.max(0, state.flash - dt * 2.8);
  roadPulse += dt * (7.5 + pace * 8);
  spawnTimer -= dt;

  if (spawnTimer <= 0) {
    spawnTraffic();
    spawnTimer = 1.15 + Math.random() * 0.7 - progress * 0.34;
  }

  for (const car of state.traffic) {
    const passBoost = car.z > player.y ? 1 + (car.z - player.y) * 5.5 : 1;
    car.z += dt * car.speed * (0.55 + pace * 0.82) * passBoost;
    if (!car.scored && car.z > player.y + 0.08) {
      car.scored = true;
      state.combo = clamp(state.combo + 0.22, 1, 6.5);
      state.score += 120 * state.combo;
      makeSparks(project(car).x, H * 0.78, car.color, 10);
    }
  }

  state.traffic = state.traffic.filter((car) => car.z < 1.04);

  const p = playerBox();
  for (const car of state.traffic) {
    const c = project(car);
    const sameLane = Math.abs(player.x - car.lane) < 0.2;
    const bodyDepth = car.z > player.y - 0.13 && car.z < player.y + 0.3;
    const overlapX = sameLane && Math.abs(p.x - c.x) < (p.w + c.w) * 0.32;
    const overlapY = bodyDepth && Math.abs(p.y - c.y) < (p.h + c.h) * 0.62;
    if (overlapX && overlapY && player.invulnerable <= 0) {
      makeSparks(p.x, p.y, "#ffffff", 42);
      state.flash = 1;
      endGame();
      break;
    }
  }

  for (const particle of state.particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.life -= dt;
    particle.vy += 90 * dt;
  }
  state.particles = state.particles.filter((particle) => particle.life > 0);
}

function makeSparks(x, y, color, amount) {
  for (let i = 0; i < amount; i += 1) {
    state.particles.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 420,
      vy: (Math.random() - 0.75) * 360,
      life: 0.32 + Math.random() * 0.45,
      size: 2 + Math.random() * 5,
      color,
    });
  }
}

function roundedRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawSky() {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#eefdff");
  sky.addColorStop(0.22, "#aeefff");
  sky.addColorStop(0.48, "#50c5ff");
  sky.addColorStop(0.78, "#15294a");
  sky.addColorStop(1, "#07111f");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  ctx.globalAlpha = 0.75;
  drawSun(W * 0.74, H * 0.18, Math.min(W, H) * 0.095);
  ctx.globalAlpha = 1;

  for (let i = 0; i < 42; i += 1) {
    const n = (i / 42 + (state.distance * 0.000025)) % 1;
    const y = H * (0.08 + n * 0.44);
    const x = (Math.sin(i * 17.1) * 0.5 + 0.5) * W;
    const size = 1 + n * 2.2;
    ctx.fillStyle = `rgba(255,255,255,${0.12 + n * 0.3})`;
    ctx.fillRect(x, y, size, size);
  }

  drawMountains();
}

function drawSun(x, y, r) {
  const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 2.9);
  glow.addColorStop(0, "rgba(255,255,255,0.95)");
  glow.addColorStop(0.28, "rgba(205,247,255,0.6)");
  glow.addColorStop(1, "rgba(205,247,255,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r * 2.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f8ffff";
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawMountains() {
  for (let layer = 0; layer < 3; layer += 1) {
    const base = H * (0.42 + layer * 0.06);
    const amp = H * (0.09 + layer * 0.025);
    const parallax = state.distance * (0.012 + layer * 0.008);
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = -60; x <= W + 80; x += 36) {
      const y = base - Math.abs(Math.sin((x + parallax) * 0.009 + layer)) * amp;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fillStyle = `rgba(${12 + layer * 10}, ${48 + layer * 22}, ${78 + layer * 24}, ${0.32 + layer * 0.12})`;
    ctx.fill();
  }
}

function drawRoad() {
  const slices = 88;
  for (let i = slices; i >= 0; i -= 1) {
    const n1 = i / slices;
    const n2 = (i + 1) / slices;
    const x1 = roadX(n1);
    const x2 = roadX(n2);
    const w1 = roadWidth(n1);
    const w2 = roadWidth(n2);
    const y1 = lerp(H * 0.35, H * 1.08, n1);
    const y2 = lerp(H * 0.35, H * 1.08, n2);

    ctx.beginPath();
    ctx.moveTo(x1 - w1 * 0.5, y1);
    ctx.lineTo(x1 + w1 * 0.5, y1);
    ctx.lineTo(x2 + w2 * 0.5, y2);
    ctx.lineTo(x2 - w2 * 0.5, y2);
    ctx.closePath();
    ctx.fillStyle = i % 2 ? "#102340" : "#0c1b32";
    ctx.fill();

    const edgeGlow = i % 2 ? "rgba(153,234,255,0.5)" : "rgba(255,255,255,0.18)";
    ctx.strokeStyle = edgeGlow;
    ctx.lineWidth = 2 + n1 * 6;
    ctx.beginPath();
    ctx.moveTo(x1 - w1 * 0.5, y1);
    ctx.lineTo(x2 - w2 * 0.5, y2);
    ctx.moveTo(x1 + w1 * 0.5, y1);
    ctx.lineTo(x2 + w2 * 0.5, y2);
    ctx.stroke();
  }

  for (const lane of [-0.34, 0, 0.34]) {
    for (let i = 0; i < 34; i += 1) {
      const n = ((i / 34 + roadPulse * 0.03) % 1) ** 1.35;
      const x = roadX(n) + lane * roadWidth(n) * 0.45;
      const y = lerp(H * 0.35, H * 1.08, n);
      const h = 16 + n * 72;
      ctx.fillStyle = `rgba(221, 249, 255, ${0.08 + n * 0.7})`;
      roundedRect(x - (1 + n * 6), y - h * 0.5, 2 + n * 12, h, 20);
      ctx.fill();
    }
  }
}

function drawCar(car, isPlayer = false) {
  const p = isPlayer ? playerBox() : project(car);
  const tilt = isPlayer ? (player.targetX - player.x) * 0.22 : 0;
  const paint = isPlayer ? "#55d2ff" : car.color;
  const darkPaint = isPlayer ? "#0b5794" : "#111a2b";
  const glass = ctx.createLinearGradient(0, -p.h * 0.36, 0, p.h * 0.18);
  glass.addColorStop(0, "rgba(222, 251, 255, 0.86)");
  glass.addColorStop(0.28, "rgba(80, 188, 226, 0.42)");
  glass.addColorStop(1, "rgba(4, 13, 28, 0.88)");

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(tilt);

  ctx.shadowColor = "rgba(0, 0, 0, 0.48)";
  ctx.shadowBlur = 18;
  ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
  ctx.beginPath();
  ctx.ellipse(0, p.h * 0.45, p.w * 0.48, p.h * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  const wheelW = p.w * 0.16;
  const wheelH = p.h * 0.28;
  const wheelY = [-p.h * 0.25, p.h * 0.25];
  for (const y of wheelY) {
    ctx.fillStyle = "#050914";
    roundedRect(-p.w * 0.53, y - wheelH * 0.5, wheelW, wheelH, wheelW * 0.42);
    ctx.fill();
    roundedRect(p.w * 0.37, y - wheelH * 0.5, wheelW, wheelH, wheelW * 0.42);
    ctx.fill();

    ctx.fillStyle = "rgba(255,255,255,0.16)";
    roundedRect(-p.w * 0.49, y - wheelH * 0.35, wheelW * 0.24, wheelH * 0.7, wheelW * 0.2);
    ctx.fill();
    roundedRect(p.w * 0.45, y - wheelH * 0.35, wheelW * 0.24, wheelH * 0.7, wheelW * 0.2);
    ctx.fill();
  }

  const body = ctx.createLinearGradient(-p.w * 0.5, -p.h * 0.52, p.w * 0.55, p.h * 0.56);
  body.addColorStop(0, "#f8ffff");
  body.addColorStop(0.18, paint);
  body.addColorStop(0.58, isPlayer ? "#168bd5" : paint);
  body.addColorStop(1, darkPaint);

  ctx.shadowColor = isPlayer ? "rgba(92, 212, 255, 0.62)" : `${paint}77`;
  ctx.shadowBlur = isPlayer ? 22 : 13;
  ctx.beginPath();
  ctx.moveTo(-p.w * 0.21, -p.h * 0.53);
  ctx.bezierCurveTo(-p.w * 0.42, -p.h * 0.49, -p.w * 0.5, -p.h * 0.28, -p.w * 0.48, -p.h * 0.04);
  ctx.lineTo(-p.w * 0.43, p.h * 0.32);
  ctx.bezierCurveTo(-p.w * 0.38, p.h * 0.51, -p.w * 0.21, p.h * 0.57, 0, p.h * 0.58);
  ctx.bezierCurveTo(p.w * 0.21, p.h * 0.57, p.w * 0.38, p.h * 0.51, p.w * 0.43, p.h * 0.32);
  ctx.lineTo(p.w * 0.48, -p.h * 0.04);
  ctx.bezierCurveTo(p.w * 0.5, -p.h * 0.28, p.w * 0.42, -p.h * 0.49, p.w * 0.21, -p.h * 0.53);
  ctx.bezierCurveTo(p.w * 0.1, -p.h * 0.56, -p.w * 0.1, -p.h * 0.56, -p.w * 0.21, -p.h * 0.53);
  ctx.closePath();
  ctx.fillStyle = body;
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = "rgba(255,255,255,0.5)";
  ctx.lineWidth = Math.max(1, p.w * 0.018);
  ctx.stroke();

  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.beginPath();
  ctx.moveTo(-p.w * 0.29, -p.h * 0.37);
  ctx.lineTo(-p.w * 0.08, -p.h * 0.48);
  ctx.lineTo(-p.w * 0.02, p.h * 0.5);
  ctx.lineTo(-p.w * 0.22, p.h * 0.43);
  ctx.closePath();
  ctx.fill();

  roundedRect(-p.w * 0.27, -p.h * 0.25, p.w * 0.54, p.h * 0.34, p.w * 0.11);
  ctx.fillStyle = glass;
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.26)";
  ctx.lineWidth = Math.max(1, p.w * 0.012);
  ctx.stroke();

  ctx.fillStyle = "rgba(5, 13, 28, 0.38)";
  roundedRect(-p.w * 0.33, p.h * 0.16, p.w * 0.66, p.h * 0.18, p.w * 0.08);
  ctx.fill();

  ctx.strokeStyle = "rgba(234,250,255,0.32)";
  ctx.lineWidth = Math.max(1, p.w * 0.014);
  ctx.beginPath();
  ctx.moveTo(0, -p.h * 0.48);
  ctx.lineTo(0, p.h * 0.52);
  ctx.stroke();

  ctx.fillStyle = "rgba(4, 12, 24, 0.7)";
  roundedRect(-p.w * 0.22, -p.h * 0.52, p.w * 0.44, p.h * 0.06, p.w * 0.04);
  ctx.fill();

  const lightColor = isPlayer ? "#ecffff" : "#fff6d8";
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = lightColor;
  roundedRect(-p.w * 0.39, -p.h * 0.48, p.w * 0.17, p.h * 0.07, p.w * 0.04);
  ctx.fill();
  roundedRect(p.w * 0.22, -p.h * 0.48, p.w * 0.17, p.h * 0.07, p.w * 0.04);
  ctx.fill();

  ctx.fillStyle = isPlayer ? "rgba(142, 232, 255, 0.8)" : "rgba(255, 94, 112, 0.82)";
  roundedRect(-p.w * 0.34, p.h * 0.47, p.w * 0.22, p.h * 0.07, p.w * 0.04);
  ctx.fill();
  roundedRect(p.w * 0.12, p.h * 0.47, p.w * 0.22, p.h * 0.07, p.w * 0.04);
  ctx.fill();
  ctx.restore();

  if (isPlayer) {
    ctx.fillStyle = "rgba(226, 252, 255, 0.86)";
    roundedRect(-p.w * 0.18, p.h * 0.54, p.w * 0.36, p.h * 0.07, p.w * 0.05);
    ctx.fill();

    ctx.fillStyle = "rgba(98, 217, 255, 0.62)";
    roundedRect(-p.w * 0.31, p.h * 0.33, p.w * 0.62, p.h * 0.08, p.w * 0.06);
    ctx.fill();
  }

  ctx.restore();
}

function drawParticles() {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const particle of state.particles) {
    ctx.globalAlpha = clamp(particle.life * 2.4, 0, 1);
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

function drawVignette() {
  const g = ctx.createRadialGradient(W * 0.5, H * 0.5, H * 0.2, W * 0.5, H * 0.5, W * 0.72);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(1,5,14,0.44)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  if (state.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${state.flash * 0.55})`;
    ctx.fillRect(0, 0, W, H);
  }
}

function draw() {
  drawSky();
  drawRoad();
  [...state.traffic].sort((a, b) => a.z - b.z).forEach((car) => drawCar(car));
  drawCar(null, true);
  drawParticles();
  drawVignette();

  speedText.textContent = Math.floor(player.speed).toString();
  scoreText.textContent = Math.floor(state.score).toLocaleString();
  comboText.textContent = `x${state.combo.toFixed(1)}`;
  boostFill.style.transform = `scaleX(${player.boost})`;
}

function loop(now) {
  if (!running || paused) return;
  const dt = Math.min(0.033, (now - last) / 1000 || 0);
  last = now;
  update(dt);
  draw();
  if (running) requestAnimationFrame(loop);
}

window.addEventListener("resize", resize);
window.addEventListener("keydown", (event) => {
  if (["ArrowLeft", "ArrowRight", " ", "a", "d"].includes(event.key)) event.preventDefault();
  keys.add(event.key);
  keys.add(event.key.toLowerCase());
  if (event.key === "Escape") pauseToggle();
});
window.addEventListener("keyup", (event) => {
  keys.delete(event.key);
  keys.delete(event.key.toLowerCase());
});

canvas.addEventListener("pointerdown", (event) => {
  if (!running) return;
  pointerActive = true;
  canvas.setPointerCapture(event.pointerId);
  handlePointer(event);
});

canvas.addEventListener("pointermove", (event) => {
  if (pointerActive) handlePointer(event);
});

canvas.addEventListener("pointerup", () => {
  pointerActive = false;
  pointerBoost = false;
});

canvas.addEventListener("pointercancel", () => {
  pointerActive = false;
  pointerBoost = false;
});

function handlePointer(event) {
  const rect = canvas.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width;
  const y = (event.clientY - rect.top) / rect.height;
  player.targetX = clamp((x - 0.5) * 1.55, -0.68, 0.68);
  pointerBoost = y > 0.68;
}

startButton.addEventListener("click", start);
restartButton.addEventListener("click", start);
pauseButton.addEventListener("click", pauseToggle);

resize();
reset();
draw();
