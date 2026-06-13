const pet = document.getElementById('pet');
const video = document.getElementById('sourceVideo');
const canvas = document.getElementById('petCanvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });

const W = canvas.width;
const H = canvas.height;
const FRAME_COUNT = 72;
const IDLE_PHASE = 0;
const IDLE_RADIUS = 26;

// Mouse angle uses screen coordinates: 0=right, 90=down, 180=left, 270=up.
// These anchors were calibrated from source_pet_contact_sheet.png. The source
// video is not a uniform 360-degree turn, so a linear angle->frame mapping is wrong.
const ANGLE_ANCHORS = [
  { angle: 0, phase: 52 },
  { angle: 45, phase: 48 },
  { angle: 90, phase: 44 },
  { angle: 135, phase: 40 },
  { angle: 180, phase: 37 },
  { angle: 225, phase: 30 },
  { angle: 270, phase: 22 },
  { angle: 315, phase: 14 },
  { angle: 360, phase: 52 }
];

const DEFAULT_ANGLE_OFFSET_DEG = 0;
const DEFAULT_ANGLE_DIRECTION = 1;
const MAPPING_VERSION = '4';

let dragging = false;
let locked = false;
let frames = [];
let currentPhase = IDLE_PHASE;
let targetPhase = IDLE_PHASE;
let building = false;
let started = false;
let lastCursor = null;
let lastBounds = null;
let lastMouseAngleDeg = 0;
let debugVisible = false;

if (localStorage.getItem('mappingVersion') !== MAPPING_VERSION) {
  localStorage.removeItem('angleOffsetDeg');
  localStorage.removeItem('angleDirection');
  localStorage.setItem('mappingVersion', MAPPING_VERSION);
}

let angleOffsetDeg = Number(localStorage.getItem('angleOffsetDeg') ?? DEFAULT_ANGLE_OFFSET_DEG);
let angleDirection = Number(localStorage.getItem('angleDirection') ?? DEFAULT_ANGLE_DIRECTION);

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function wrapPhase(value) {
  return ((value % FRAME_COUNT) + FRAME_COUNT) % FRAME_COUNT;
}

function shortestDelta(from, to) {
  let delta = to - from;
  if (delta > FRAME_COUNT / 2) delta -= FRAME_COUNT;
  if (delta < -FRAME_COUNT / 2) delta += FRAME_COUNT;
  return delta;
}

function sampleBackground(data, width, height) {
  const points = [
    [6, 6],
    [width - 7, 6],
    [6, height - 7],
    [width - 7, height - 7],
    [Math.floor(width / 2), 6]
  ];
  const bg = { r: 0, g: 0, b: 0 };

  for (const [x, y] of points) {
    const i = (y * width + x) * 4;
    bg.r += data[i];
    bg.g += data[i + 1];
    bg.b += data[i + 2];
  }

  bg.r /= points.length;
  bg.g /= points.length;
  bg.b /= points.length;
  return bg;
}

function removeBackground(frame, width, height) {
  const data = frame.data;
  const bg = sampleBackground(data, width, height);

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const pixel = i / 4;
    const y = Math.floor(pixel / width);
    const dr = r - bg.r;
    const dg = g - bg.g;
    const db = b - bg.b;
    const bgDistance = Math.sqrt(dr * dr + dg * dg + db * db);
    const isGreen = g > 72 && g > r * 1.13 && g > b * 1.08;
    const isFlatBg = bgDistance < 62;
    const isTopText = y < height * 0.1;

    if (isGreen || isFlatBg || isTopText) {
      data[i + 3] = 0;
    } else if (g > r && g > b) {
      data[i + 1] = Math.round(g * 0.74);
    }
  }

  return frame;
}

function alphaBounds(frame, width, height) {
  const data = frame.data;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const a = data[(y * width + x) * 4 + 3];
      if (a > 28) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return null;
  }

  return { minX, minY, maxX, maxY };
}

function unionBounds(boundsList, width, height) {
  const valid = boundsList.filter(Boolean);
  const union = valid.reduce(
    (acc, bounds) => ({
      minX: Math.min(acc.minX, bounds.minX),
      minY: Math.min(acc.minY, bounds.minY),
      maxX: Math.max(acc.maxX, bounds.maxX),
      maxY: Math.max(acc.maxY, bounds.maxY)
    }),
    { minX: width, minY: height, maxX: 0, maxY: 0 }
  );

  const padX = Math.round((union.maxX - union.minX) * 0.05);
  const padY = Math.round((union.maxY - union.minY) * 0.04);

  return {
    minX: clamp(union.minX - padX, 0, width - 1),
    minY: clamp(union.minY - padY, 0, height - 1),
    maxX: clamp(union.maxX + padX, 0, width - 1),
    maxY: clamp(union.maxY + padY, 0, height - 1)
  };
}

function seekVideo(time) {
  return new Promise((resolve) => {
    const done = () => resolve();
    video.addEventListener('seeked', done, { once: true });
    video.currentTime = clamp(time, 0, Math.max(0, video.duration - 0.04));
  });
}

async function captureKeyedFrames() {
  const width = video.videoWidth;
  const height = video.videoHeight;
  const source = document.createElement('canvas');
  source.width = width;
  source.height = height;
  const sourceCtx = source.getContext('2d', { willReadFrequently: true });
  const captured = [];

  for (let i = 0; i < FRAME_COUNT; i += 1) {
    const time = video.duration * (i / FRAME_COUNT);
    await seekVideo(time);
    sourceCtx.clearRect(0, 0, width, height);
    sourceCtx.drawImage(video, 0, 0, width, height);
    const frame = removeBackground(sourceCtx.getImageData(0, 0, width, height), width, height);
    const bounds = alphaBounds(frame, width, height);
    const keyed = document.createElement('canvas');
    keyed.width = width;
    keyed.height = height;
    keyed.getContext('2d').putImageData(frame, 0, 0);
    captured.push({ keyed, bounds });
  }

  return { captured, width, height };
}

function normalizeFrames(captured, width, height) {
  const bounds = unionBounds(captured.map((item) => item.bounds), width, height);
  const sourceW = bounds.maxX - bounds.minX + 1;
  const sourceH = bounds.maxY - bounds.minY + 1;
  const scale = Math.min(180 / sourceW, 190 / sourceH);
  const destW = sourceW * scale;
  const destH = sourceH * scale;
  const destX = Math.round((W - destW) / 2);
  const destY = Math.round(H - destH - 16);

  frames = captured.map(({ keyed }) => {
    const frameCanvas = document.createElement('canvas');
    frameCanvas.width = W;
    frameCanvas.height = H;
    const frameCtx = frameCanvas.getContext('2d');
    frameCtx.imageSmoothingEnabled = true;
    frameCtx.imageSmoothingQuality = 'high';
    frameCtx.drawImage(
      keyed,
      bounds.minX,
      bounds.minY,
      sourceW,
      sourceH,
      destX,
      destY,
      destW,
      destH
    );
    return frameCanvas;
  });
}

async function buildFrameRing() {
  if (building) return;
  building = true;
  video.pause();
  const { captured, width, height } = await captureKeyedFrames();
  normalizeFrames(captured, width, height);
  building = false;
  draw();
  if (!started) {
    started = true;
    requestAnimationFrame(tick);
  }
}

function cursorToPhase(cursor, bounds) {
  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;
  const dx = cursor.x - centerX;
  const dy = cursor.y - centerY;

  if (Math.hypot(dx, dy) < IDLE_RADIUS) {
    return IDLE_PHASE;
  }

  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  lastMouseAngleDeg = (angleDeg + 360) % 360;
  const directed = angleDirection === -1 ? 360 - lastMouseAngleDeg : lastMouseAngleDeg;
  const normalized = (directed + angleOffsetDeg + 360) % 360;
  return angleToAnchoredPhase(normalized);
}

function angleToAnchoredPhase(angle) {
  for (let i = 0; i < ANGLE_ANCHORS.length - 1; i += 1) {
    const from = ANGLE_ANCHORS[i];
    const to = ANGLE_ANCHORS[i + 1];
    if (angle >= from.angle && angle <= to.angle) {
      const span = to.angle - from.angle || 1;
      const t = (angle - from.angle) / span;
      return wrapPhase(from.phase + shortestDelta(from.phase, to.phase) * t);
    }
  }

  return ANGLE_ANCHORS[0].phase;
}

function saveCalibration() {
  localStorage.setItem('mappingVersion', MAPPING_VERSION);
  localStorage.setItem('angleOffsetDeg', String(angleOffsetDeg));
  localStorage.setItem('angleDirection', String(angleDirection));
}

function refreshTargetFromLastCursor() {
  if (lastCursor && lastBounds && frames.length) {
    targetPhase = cursorToPhase(lastCursor, lastBounds);
  }
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  if (!frames.length) return;

  const base = Math.floor(currentPhase) % FRAME_COUNT;
  const next = (base + 1) % FRAME_COUNT;
  const blend = currentPhase - Math.floor(currentPhase);

  ctx.globalAlpha = 1;
  ctx.drawImage(frames[base], 0, 0);

  if (blend > 0.01) {
    ctx.globalAlpha = blend;
    ctx.drawImage(frames[next], 0, 0);
    ctx.globalAlpha = 1;
  }

  if (debugVisible) {
    drawDebugOverlay();
  }
}

function drawDebugOverlay() {
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(255, 0, 0, 0.85)';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(W / 2, H / 2, 44, 0, Math.PI * 2);
  ctx.stroke();
  const radians = (lastMouseAngleDeg * Math.PI) / 180;
  ctx.beginPath();
  ctx.moveTo(W / 2, H / 2);
  ctx.lineTo(W / 2 + Math.cos(radians) * 58, H / 2 + Math.sin(radians) * 58);
  ctx.stroke();
  ctx.fillRect(8, 8, 154, 58);
  ctx.fillStyle = '#fff';
  ctx.font = '12px Arial';
  ctx.fillText(`mouse ${Math.round(lastMouseAngleDeg)} deg`, 16, 28);
  ctx.fillText(`phase ${currentPhase.toFixed(1)} -> ${targetPhase.toFixed(1)}`, 16, 44);
  ctx.fillText(`offset ${angleOffsetDeg} dir ${angleDirection}`, 16, 60);
  ctx.restore();
}

function tick() {
  if (frames.length) {
    const delta = shortestDelta(currentPhase, targetPhase);
    if (Math.abs(delta) > 0.01) {
      currentPhase = wrapPhase(currentPhase + delta * 0.16);
      draw();
    }
  }

  requestAnimationFrame(tick);
}

window.desktopPet.onCursorPoint(({ cursor, bounds }) => {
  lastCursor = cursor;
  lastBounds = bounds;
  if (!dragging && frames.length) {
    targetPhase = cursorToPhase(cursor, bounds);
  }
});

window.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || locked) return;
  dragging = true;
  pet.classList.add('dragging');
  window.desktopPet.dragStart({
    screenX: event.screenX,
    screenY: event.screenY
  });
});

window.addEventListener('pointermove', (event) => {
  if (!dragging) return;
  window.desktopPet.dragMove({
    screenX: event.screenX,
    screenY: event.screenY
  });
});

window.addEventListener('pointerup', () => {
  if (!dragging) return;
  dragging = false;
  pet.classList.remove('dragging');
  window.desktopPet.dragEnd();
  if (lastCursor && lastBounds) {
    targetPhase = cursorToPhase(lastCursor, lastBounds);
  }
});

window.addEventListener('contextmenu', (event) => {
  event.preventDefault();
  window.desktopPet.showMenu();
});

window.desktopPet.onLockChanged((isLocked) => {
  locked = isLocked;
  pet.classList.toggle('locked', locked);
});

window.desktopPet.onCalibrateMapping((payload) => {
  if (payload.type === 'rotate') {
    angleOffsetDeg = (angleOffsetDeg + payload.degrees + 360) % 360;
  }

  if (payload.type === 'flip') {
    angleDirection *= -1;
  }

  if (payload.type === 'reset') {
    angleOffsetDeg = DEFAULT_ANGLE_OFFSET_DEG;
    angleDirection = DEFAULT_ANGLE_DIRECTION;
  }

  saveCalibration();
  refreshTargetFromLastCursor();
});

window.desktopPet.onToggleDebug(() => {
  debugVisible = !debugVisible;
  draw();
});

video.addEventListener(
  'loadedmetadata',
  () => {
    buildFrameRing().catch((error) => console.error(error));
  },
  { once: true }
);
