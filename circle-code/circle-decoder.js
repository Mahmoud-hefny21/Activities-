import { crc16, isScheduleRingCode, SCHEDULE_RING_SECTORS } from './circle-schedule.js';

const RING_FRACTIONS_5 = [0.42, 0.54, 0.66, 0.78, 0.9];
const RING_FRACTIONS_6 = [0.38, 0.48, 0.58, 0.68, 0.78, 0.9];
const SECTORS = 16;

function lumaAt(data, width, height, x, y) {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || iy < 0 || ix >= width || iy >= height) return 255;
  const idx = (width * iy + ix) << 2;
  return 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
}

function rgbAt(data, width, height, x, y) {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || iy < 0 || ix >= width || iy >= height) return [255, 255, 255];
  const idx = (width * iy + ix) << 2;
  return [data[idx], data[idx + 1], data[idx + 2]];
}

function findDiscBounds(data, width, height, threshold = 62) {
  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;
  const step = Math.max(1, Math.floor(Math.min(width, height) / 180));
  let count = 0;

  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      if (lumaAt(data, width, height, x, y) < threshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        count++;
      }
    }
  }
  if (count < 20 || maxX <= minX || maxY <= minY) return null;
  const w = maxX - minX;
  const h = maxY - minY;
  if (Math.abs(w - h) > Math.max(w, h) * 0.22) return null;
  return {
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    radius: (w + h) / 4
  };
}

// Camera-resilient disc detector: finds circular dark clusters using an adaptive threshold
// so dark phone bezels, shadows, or bright screen glare around the pass do not distort bounds.
function findAdaptiveDiscCandidates(data, width, height) {
  const grid = 96;
  const gw = Math.max(24, Math.min(grid, Math.round((width / Math.max(width, height)) * grid)));
  const gh = Math.max(24, Math.min(grid, Math.round((height / Math.max(width, height)) * grid)));
  const lumas = new Float32Array(gw * gh);
  let minL = 255;
  let maxL = 0;
  for (let gy = 0; gy < gh; gy++) {
    const sy = Math.min(height - 1, Math.floor(((gy + 0.5) * height) / gh));
    for (let gx = 0; gx < gw; gx++) {
      const sx = Math.min(width - 1, Math.floor(((gx + 0.5) * width) / gw));
      const l = lumaAt(data, width, height, sx, sy);
      lumas[gy * gw + gx] = l;
      if (l < minL) minL = l;
      if (l > maxL) maxL = l;
    }
  }
  if (maxL - minL < 38) return [];
  const thresholds = [Math.max(68, Math.min(135, minL + (maxL - minL) * 0.34)), Math.max(85, Math.min(150, minL + (maxL - minL) * 0.45))];
  const candidates = [];
  const frameCx = width / 2;
  const frameCy = height / 2;

  for (const th of thresholds) {
    const visited = new Uint8Array(gw * gh);
    const queue = new Int32Array(gw * gh);
    for (let start = 0; start < gw * gh; start++) {
      if (visited[start] || lumas[start] >= th) continue;
      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;
      let minGx = gw,
        maxGx = -1,
        minGy = gh,
        maxGy = -1,
        area = 0;
      while (head < tail) {
        const idx = queue[head++];
        const gx = idx % gw;
        const gy = (idx - gx) / gw;
        area++;
        if (gx < minGx) minGx = gx;
        if (gx > maxGx) maxGx = gx;
        if (gy < minGy) minGy = gy;
        if (gy > maxGy) maxGy = gy;
        if (gx > 0 && !visited[idx - 1] && lumas[idx - 1] < th) {
          visited[idx - 1] = 1;
          queue[tail++] = idx - 1;
        }
        if (gx + 1 < gw && !visited[idx + 1] && lumas[idx + 1] < th) {
          visited[idx + 1] = 1;
          queue[tail++] = idx + 1;
        }
        if (gy > 0 && !visited[idx - gw] && lumas[idx - gw] < th) {
          visited[idx - gw] = 1;
          queue[tail++] = idx - gw;
        }
        if (gy + 1 < gh && !visited[idx + gw] && lumas[idx + gw] < th) {
          visited[idx + gw] = 1;
          queue[tail++] = idx + gw;
        }
      }
      if (area < 28) continue;
      const touchesAllEdges = minGx === 0 && maxGx === gw - 1 && minGy === 0 && maxGy === gh - 1;
      if (touchesAllEdges) continue;
      const bw = ((maxGx - minGx + 1) * width) / gw;
      const bh = ((maxGy - minGy + 1) * height) / gh;
      const maxDim = Math.max(bw, bh);
      if (maxDim < 80 || Math.abs(bw - bh) > maxDim * 0.28) continue;
      const cx = (((minGx + maxGx + 1) / 2) * width) / gw;
      const cy = (((minGy + maxGy + 1) / 2) * height) / gh;
      const radius = (bw + bh) / 4;
      const dist = Math.hypot(cx - frameCx, cy - frameCy) / Math.max(width, height);
      candidates.push({ cx, cy, radius, score: radius - dist * 120 });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, 4);
}

function findOrientationAngleAt(data, width, height, cx, cy, discRadius, fraction) {
  const r = discRadius * fraction;
  const samples = 180;
  // Try strict MIU Burgundy first, then camera-tolerant burgundy for phone screens under glare.
  const profiles = [
    [110, 55, 45],
    [88, 34, 26]
  ];
  for (const [minRed, minRG, minRB] of profiles) {
    let sumSin = 0;
    let sumCos = 0;
    let hits = 0;
    for (let i = 0; i < samples; i++) {
      const a = (i / samples) * Math.PI * 2;
      const [red, green, blue] = rgbAt(data, width, height, cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      if (red > minRed && red - green > minRG && red - blue > minRB) {
        sumCos += Math.cos(a);
        sumSin += Math.sin(a);
        hits++;
      }
    }
    if (hits >= 2) {
      const anchorCenter = Math.atan2(sumSin, sumCos);
      return anchorCenter - Math.PI / SECTORS;
    }
  }
  return null;
}

function decodeLayout(data, width, height, disc, fractions) {
  const baseAngle = findOrientationAngleAt(data, width, height, disc.cx, disc.cy, disc.radius, fractions[4]);
  if (baseAngle === null) return null;

  const step = (Math.PI * 2) / SECTORS;
  const lumas = [];

  for (let ring = 0; ring < 4; ring++) {
    const r = disc.radius * fractions[ring];
    for (let s = 0; s < SECTORS; s++) {
      const a = baseAngle + (s + 0.5) * step;
      const l0 = lumaAt(data, width, height, disc.cx + Math.cos(a) * r, disc.cy + Math.sin(a) * r);
      const l1 = lumaAt(data, width, height, disc.cx + Math.cos(a - 0.03) * r, disc.cy + Math.sin(a - 0.03) * r);
      const l2 = lumaAt(data, width, height, disc.cx + Math.cos(a + 0.03) * r, disc.cy + Math.sin(a + 0.03) * r);
      lumas.push((l0 + l1 + l2) / 3);
    }
  }

  const minL = Math.min(...lumas);
  const maxL = Math.max(...lumas);
  if (maxL - minL < 40) return null;
  const threshold = (minL + maxL) / 2;

  const bytes = new Uint8Array(8);
  for (let i = 0; i < 64; i++) {
    if (lumas[i] >= threshold) {
      bytes[i >> 3] |= 1 << (7 - (i & 7));
    }
  }

  const payload = bytes.slice(0, 6);
  const expectedCrc = (bytes[6] << 8) | bytes[7];
  if (crc16(payload) !== expectedCrc) return null;

  const code = Array.from(payload, b => b.toString(16).padStart(2, '0')).join('');
  if (fractions.length < 6) return code;

  // Decode seamless 6th schedule ring using 3x3 cluster adaptive luma + micro-angle sweep
  const ringStep = (Math.PI * 2) / SCHEDULE_RING_SECTORS;
  const ringFraction = fractions[5];

  function sampleLumaRing(angleOffset) {
    const vals = [];
    for (let sector = 0; sector < SCHEDULE_RING_SECTORS; sector++) {
      const a = baseAngle + angleOffset + (sector + 0.5) * ringStep;
      let sum = 0;
      let count = 0;
      for (const dr of [-0.008, 0, 0.008]) {
        const rr = disc.radius * (ringFraction + dr);
        for (const da of [-0.014, 0, 0.014]) {
          sum += lumaAt(data, width, height, disc.cx + Math.cos(a + da) * rr, disc.cy + Math.sin(a + da) * rr);
          count++;
        }
      }
      vals.push(sum / count);
    }
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    if (hi - lo < 35) return null;
    const mid = (lo + hi) / 2;
    let ring = '';
    let digit = 0;
    for (let sector = 0; sector < SCHEDULE_RING_SECTORS; sector++) {
      digit = (digit << 1) | Number(vals[sector] >= mid);
      if (sector % 4 === 3) {
        ring += digit.toString(16);
        digit = 0;
      }
    }
    return ring;
  }

  for (const offset of [0, -0.025, 0.025, -0.05, 0.05]) {
    const ring = sampleLumaRing(offset);
    if (ring && isScheduleRingCode(code, ring)) return code + '.' + ring;
  }
  return null;
}

// Where a pass is in the picture, also when it is too blurred or too far to read: a dark disc with the burgundy
// marks on its ring. Null when there is none.
export function findMiuCirclePass(data, width, height) {
  return (
    findAdaptiveDiscCandidates(data, width, height).find(({ cx, cy, radius }) =>
      [RING_FRACTIONS_6, RING_FRACTIONS_5].some(
        fractions => findOrientationAngleAt(data, width, height, cx, cy, radius, fractions[4]) !== null
      )
    ) || null
  );
}

export function decodeMiuCircleCode(data, width, height) {
  const tryDisc = disc => {
    if (!disc || disc.radius < 38) return null;
    return decodeLayout(data, width, height, disc, RING_FRACTIONS_6) ?? decodeLayout(data, width, height, disc, RING_FRACTIONS_5);
  };
  const direct = tryDisc(findDiscBounds(data, width, height, 62));
  if (direct) return direct;
  const softer = tryDisc(findDiscBounds(data, width, height, 92));
  if (softer) return softer;
  for (const candidate of findAdaptiveDiscCandidates(data, width, height)) {
    const decoded = tryDisc(candidate);
    if (decoded) return decoded;
  }
  return null;
}
