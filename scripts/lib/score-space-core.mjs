/**
 * Pure 3D Score Space math, deterministic anti-overlap layout, camera presets,
 * and perspective/orthogonal projection helpers.
 * Zero external dependencies — shared by unit tests and the browser Canvas 2D engine.
 */

export const AXIS_LIMITS = Object.freeze({
  reproducibility: 40,
  impact: 30,
  consistency: 20,
  oliverBonus: 10,
});

export const CAMERA_PRESETS = Object.freeze({
  iso: Object.freeze({ id: 'iso', yaw: 0.56, pitch: 0.39, orthoMix: 0 }),
  rb: Object.freeze({ id: 'rb', yaw: 0, pitch: Math.PI / 2 - 0.002, orthoMix: 1 }),
  rs: Object.freeze({ id: 'rs', yaw: 0, pitch: 0, orthoMix: 1 }),
});

export const CUBE_CORNERS = Object.freeze([
  { x: -0.5, y: -0.5, z: -0.5 }, // 0: R=0,  S=0,  B=30
  { x: 0.5, y: -0.5, z: -0.5 },  // 1: R=40, S=0,  B=30
  { x: 0.5, y: -0.5, z: 0.5 },   // 2: R=40, S=0,  B=0
  { x: -0.5, y: -0.5, z: 0.5 },  // 3: R=0,  S=0,  B=0
  { x: -0.5, y: 0.5, z: -0.5 },  // 4: R=0,  S=20, B=30
  { x: 0.5, y: 0.5, z: -0.5 },   // 5: R=40, S=20, B=30
  { x: 0.5, y: 0.5, z: 0.5 },    // 6: R=40, S=20, B=0
  { x: -0.5, y: 0.5, z: 0.5 },   // 7: R=0,  S=20, B=0
]);

export const CUBE_EDGES = Object.freeze([
  // Floor (y = -0.5)
  [0, 1], [1, 2], [2, 3], [3, 0],
  // Ceiling (y = +0.5)
  [4, 5], [5, 6], [6, 7], [7, 4],
  // Vertical pillars
  [0, 4], [1, 5], [2, 6], [3, 7],
]);

export function clamp(val, min, max) {
  return val < min ? min : val > max ? max : val;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function easeOutCubic(t) {
  const c = clamp(t, 0, 1);
  return 1 - (1 - c) ** 3;
}

/**
 * Deterministic 32-bit FNV-1a hash for stable per-practitioner jitter seeds.
 */
export function hashString(str) {
  let h = 2166136261;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Map raw scores (R/40, B/30, S/20) into centered unit cube [-0.5, +0.5]^3:
 *   x = R (left -> right)
 *   y = S (floor -> ceiling)
 *   z = B (front z=+0.5 is B=0, back z=-0.5 is B=30 so top-down R×B has B going upward)
 */
export function normalizeScorePoint(scores) {
  const rNorm = clamp((Number(scores.reproducibility) || 0) / AXIS_LIMITS.reproducibility, 0, 1);
  const bNorm = clamp((Number(scores.impact) || 0) / AXIS_LIMITS.impact, 0, 1);
  const sNorm = clamp((Number(scores.consistency) || 0) / AXIS_LIMITS.consistency, 0, 1);
  return {
    x: rNorm - 0.5,
    y: sNorm - 0.5,
    z: 0.5 - bNorm,
  };
}

/**
 * Compute deterministic 3D display coordinates with minimal anti-overlap separation.
 * - Never mutates raw scores.
 * - Identical (R, B, S) tuples spread on a golden-angle spiral anchored on the highest-ranked node.
 * - Near-colliding neighbors (e.g. R separated by 1/40) gently separate in the Y-Z plane.
 * - Displacement is strictly bounded so nodes stay within their visual tier and cube bounds.
 */
export function layoutScoreNodes(nodes, options = {}) {
  const maxOffset = options.maxOffset ?? 0.058;
  const minSeparation = options.minSeparation ?? 0.044;
  const bound = options.cubeBound ?? 0.485;

  const working = nodes.map((node) => {
    const raw = normalizeScorePoint(node.scores);
    return {
      ...node,
      rawX: raw.x,
      rawY: raw.y,
      rawZ: raw.z,
      x: raw.x,
      y: raw.y,
      z: raw.z,
      seed: hashString(node.id),
    };
  });

  // Stage 1: Exact coordinate buckets get deterministic golden-angle spiral offsets
  const buckets = new Map();
  for (const item of working) {
    const key = `${Math.round(item.rawX * 1000)}|${Math.round(item.rawY * 1000)}|${Math.round(item.rawZ * 1000)}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(item);
  }

  const GOLDEN_ANGLE = 2.399963229728653;
  for (const group of buckets.values()) {
    if (group.length <= 1) continue;
    group.sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id));
    for (let i = 1; i < group.length; i++) {
      const item = group[i];
      const baseAngle = (item.seed % 360) * (Math.PI / 180);
      const theta = baseAngle + i * GOLDEN_ANGLE;
      const phi = (((item.seed >>> 8) % 100) / 100 - 0.5) * Math.PI * 0.65;
      const radius = Math.min(maxOffset, 0.028 * Math.sqrt(i));
      const dx = Math.cos(theta) * Math.cos(phi) * radius;
      const dy = Math.sin(phi) * radius;
      const dz = Math.sin(theta) * Math.cos(phi) * radius;
      item.x = clamp(item.rawX + dx, -bound, bound);
      item.y = clamp(item.rawY + dy, -bound, bound);
      item.z = clamp(item.rawZ + dz, -bound, bound);
    }
  }

  // Stage 2: Gentle deterministic relaxation for near-colliding pairs (e.g. R=13,14,15 at same B,S)
  const ordered = [...working].sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id));
  for (let iter = 0; iter < 6; iter++) {
    for (let i = 0; i < ordered.length; i++) {
      for (let j = i + 1; j < ordered.length; j++) {
        const a = ordered[i];
        const b = ordered[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dz = b.z - a.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist >= minSeparation) continue;

        const push = (minSeparation - dist) * 0.52;
        if (dist < 1e-5) {
          const angle = ((a.seed ^ b.seed) % 360) * (Math.PI / 180);
          dx = Math.cos(angle) * 0.35;
          dy = Math.sin(angle) * 0.7;
          dz = Math.cos(angle + 1.1) * 0.7;
          const len = Math.hypot(dx, dy, dz) || 1;
          dx /= len;
          dy /= len;
          dz /= len;
        } else {
          // Bias separation slightly into Y-Z so X (Reproducibility) stays maximally truthful
          const ny = Math.abs(dy) < 1e-4 ? ((((a.seed ^ b.seed) & 1) ? 1 : -1) * 0.5) : dy / dist;
          const nz = Math.abs(dz) < 1e-4 ? ((((a.seed ^ b.seed) & 2) ? 1 : -1) * 0.5) : dz / dist;
          const nx = (dx / dist) * 0.45;
          const len = Math.hypot(nx, ny, nz) || 1;
          dx = nx / len;
          dy = ny / len;
          dz = nz / len;
        }

        // Anchor higher-ranked node more strongly than lower-ranked neighbor
        const aWeight = 0.3;
        const bWeight = 0.7;
        applyBoundedShift(a, -dx * push * aWeight, -dy * push * aWeight, -dz * push * aWeight, maxOffset, bound);
        applyBoundedShift(b, dx * push * bWeight, dy * push * bWeight, dz * push * bWeight, maxOffset, bound);
      }
    }
  }

  return working.map(({ seed: _seed, ...rest }) => rest);
}

function applyBoundedShift(item, sx, sy, sz, maxOffset, bound) {
  let nx = item.x + sx;
  let ny = item.y + sy;
  let nz = item.z + sz;
  const ox = nx - item.rawX;
  const oy = ny - item.rawY;
  const oz = nz - item.rawZ;
  const distFromRaw = Math.hypot(ox, oy, oz);
  if (distFromRaw > maxOffset) {
    const scale = maxOffset / distFromRaw;
    nx = item.rawX + ox * scale;
    ny = item.rawY + oy * scale;
    nz = item.rawZ + oz * scale;
  }
  item.x = clamp(nx, -bound, bound);
  item.y = clamp(ny, -bound, bound);
  item.z = clamp(nz, -bound, bound);
}

/**
 * Rotate a 3D point by camera yaw (around Y) then pitch (around X),
 * and project onto 2D viewport coordinates.
 */
export function projectPoint(point, camera, viewport) {
  const cosY = Math.cos(camera.yaw);
  const sinY = Math.sin(camera.yaw);
  const rx = point.x * cosY - point.z * sinY;
  const rz = point.x * sinY + point.z * cosY;

  const cosP = Math.cos(camera.pitch);
  const sinP = Math.sin(camera.pitch);
  const ry = point.y * cosP - rz * sinP;
  const rz2 = point.y * sinP + rz * cosP;

  const distance = camera.distance ?? 2.75;
  const orthoMix = clamp(camera.orthoMix ?? 0, 0, 1);
  const perspDepth = Math.max(0.4, distance - rz2);
  const effectiveDepth = lerp(perspDepth, distance, orthoMix);

  const minDim = Math.min(viewport.width, viewport.height);
  const focal = minDim * (camera.zoom ?? 1.52);
  const scale = focal / effectiveDepth;
  const cx = viewport.centerX ?? viewport.width * 0.5;
  const cy = viewport.centerY ?? viewport.height * 0.52;

  return {
    sx: cx + rx * scale,
    sy: cy - ry * scale,
    depth: rz2,
    scale: distance / effectiveDepth,
  };
}

/**
 * Normalize shortest angular difference into [-PI, +PI] for smooth preset transitions.
 */
export function shortestAngleDelta(from, to) {
  let diff = ((to - from + Math.PI) % (Math.PI * 2));
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

/**
 * Find the closest projected node to pointer (px, py) within hitRadius.
 * Prefers matched (non-dimmed) nodes and front-most depth on ties.
 */
export function hitTestProjectedNodes(projectedNodes, px, py, hitRadius = 20) {
  let best = null;
  let bestScore = Number.POSITIVE_INFINITY;
  const maxD2 = hitRadius * hitRadius;

  for (const node of projectedNodes) {
    const dx = node.sx - px;
    const dy = node.sy - py;
    const d2 = dx * dx + dy * dy;
    const r = Math.max(hitRadius, (node.radius ?? 6) + 12);
    if (d2 > Math.max(maxD2, r * r)) continue;
    // Matched nodes strongly win over ghosted background nodes; closer pointer distance wins
    const penalty = node.matched === false ? 10000 : 0;
    const depthTie = -node.depth * 2;
    const score = d2 + penalty + depthTie;
    if (score < bestScore) {
      bestScore = score;
      best = node;
    }
  }
  return best;
}
