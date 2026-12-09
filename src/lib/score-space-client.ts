import {
  CAMERA_PRESETS,
  CUBE_CORNERS,
  CUBE_EDGES,
  clamp,
  easeOutCubic,
  hitTestProjectedNodes,
  layoutScoreNodes,
  lerp,
  projectPoint,
  shortestAngleDelta,
  type CameraPresetId,
  type ProjectedNode,
  type ScoreSpaceLaidOutNode,
  type ScoreSpacePayload,
} from './score-space';

export interface BoardStateEventDetail {
  issueId: string;
  visibleIds: string[];
  sortBy: 'rank' | 'reproducibility' | 'impact' | 'consistency';
  filter: string;
  query: string;
}

export interface BoardHoverEventDetail {
  issueId: string;
  personId: string | null;
}

export interface SpaceHighlightEventDetail {
  issueId: string;
  personId: string | null;
  locked: boolean;
}

export interface SpaceLocateEventDetail {
  issueId: string;
  personId: string;
}

const FONT_MONO = "ui-monospace, 'SFMono-Regular', 'Cascadia Mono', 'JetBrains Mono', Consolas, monospace";
const FONT_SANS = "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans SC', 'Segoe UI', system-ui, sans-serif";

function fmtScoreVal(val: number): string {
  return Number.isInteger(val) ? String(val) : val.toFixed(1);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function mountScoreSpace(root: HTMLElement): () => void {
  const payloadEl = root.querySelector<HTMLScriptElement>('[data-score-space-payload]');
  const rawStage = root.querySelector<HTMLElement>('[data-ss-stage]');
  const rawCanvas = root.querySelector<HTMLCanvasElement>('[data-ss-canvas]');
  if (!payloadEl || !rawStage || !rawCanvas) return () => {};

  const rawCtx = rawCanvas.getContext('2d');
  if (!rawCtx) return () => {};

  const stageEl: HTMLElement = rawStage;
  const canvas: HTMLCanvasElement = rawCanvas;
  const ctx: CanvasRenderingContext2D = rawCtx;

  let payload: ScoreSpacePayload;
  try {
    payload = JSON.parse(payloadEl.textContent || '{}') as ScoreSpacePayload;
  } catch {
    return () => {};
  }
  if (!Array.isArray(payload.nodes) || payload.nodes.length === 0) return () => {};

  const isEn = payload.locale === 'en';
  const laidOutNodes: ScoreSpaceLaidOutNode[] = layoutScoreNodes(payload.nodes);
  const nodeById = new Map(laidOutNodes.map((n) => [n.id, n]));

  const presetBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-ss-preset]'));
  const hintEl = root.querySelector<HTMLElement>('[data-ss-hint]');
  const emptyEl = root.querySelector<HTMLElement>('[data-ss-empty]');
  const cardEl = root.querySelector<HTMLElement>('[data-ss-card]');
  const cardRankEl = root.querySelector<HTMLElement>('[data-ss-card-rank]');
  const cardNameEl = root.querySelector<HTMLElement>('[data-ss-card-name]');
  const cardHandleEl = root.querySelector<HTMLElement>('[data-ss-card-handle]');
  const cardTotalEl = root.querySelector<HTMLElement>('[data-ss-card-total]');
  const cardREl = root.querySelector<HTMLElement>('[data-ss-card-r]');
  const cardBEl = root.querySelector<HTMLElement>('[data-ss-card-b]');
  const cardSEl = root.querySelector<HTMLElement>('[data-ss-card-s]');
  const cardTEl = root.querySelector<HTMLElement>('[data-ss-card-t]');
  const cardTChipEl = root.querySelector<HTMLElement>('[data-ss-card-t-chip]');
  const cardReasonEl = root.querySelector<HTMLElement>('[data-ss-card-reason]');
  const cardActionsEl = root.querySelector<HTMLElement>('[data-ss-card-actions]');
  const cardPreviewTipEl = root.querySelector<HTMLElement>('[data-ss-card-preview-tip]');
  const cardCloseBtn = root.querySelector<HTMLButtonElement>('[data-ss-card-close]');
  const cardLocateBtn = root.querySelector<HTMLButtonElement>('[data-ss-locate]');
  const cardProfileLink = root.querySelector<HTMLAnchorElement>('[data-ss-profile]');

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = motionQuery.matches;

  // Camera & interaction state
  let activePreset: CameraPresetId = 'iso';
  let yaw = CAMERA_PRESETS.iso.yaw;
  let pitch = CAMERA_PRESETS.iso.pitch;
  let orthoMix = CAMERA_PRESETS.iso.orthoMix;
  let velYaw = 0;
  let velPitch = 0;
  let parallaxYaw = 0;
  let parallaxPitch = 0;
  let targetParallaxYaw = 0;
  let targetParallaxPitch = 0;

  let transition: {
    startMs: number;
    durationMs: number;
    fromYaw: number;
    fromPitch: number;
    fromOrtho: number;
    toYaw: number;
    toPitch: number;
    toOrtho: number;
  } | null = null;

  let width = Math.max(260, stageEl.clientWidth || 440);
  let height = Math.max(220, stageEl.clientHeight || 310);
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  let visibleIds = new Set<string>(laidOutNodes.map((n) => n.id));
  let activeSort: BoardStateEventDetail['sortBy'] = 'rank';
  let hoverId: string | null = null;
  let lockedId: string | null = null;
  let boardHoverId: string | null = null;
  let interacted = false;

  let isVisibleInViewport = true;
  let rafId = 0;
  let startTimeMs = performance.now();
  let lastFrameMs = startTimeMs;
  let lastDragEndMs = -99999;

  // Pointer drag tracking
  let pointerActive = false;
  let pointerId = -1;
  let pointerType = 'mouse';
  let downX = 0;
  let downY = 0;
  let lastX = 0;
  let lastY = 0;
  let dragging = false;
  let touchMode: 'undecided' | 'orbit' | 'scroll' = 'undecided';

  let lastProjectedNodes: ProjectedNode[] = [];

  function markInteracted(): void {
    if (interacted) return;
    interacted = true;
    hintEl?.classList.add('is-dismissed');
  }

  function dispatchHighlight(personId: string | null, locked: boolean): void {
    const detail: SpaceHighlightEventDetail = {
      issueId: payload.issueId,
      personId,
      locked,
    };
    document.dispatchEvent(new CustomEvent<SpaceHighlightEventDetail>('allin:space-highlight', { detail }));
  }

  function updateCard(): void {
    if (!cardEl) return;
    const focusId = lockedId ?? hoverId;
    const node = focusId ? nodeById.get(focusId) ?? null : null;
    if (!node) {
      cardEl.hidden = true;
      cardEl.classList.remove('is-locked');
      return;
    }

    const isLocked = lockedId === node.id;
    cardEl.hidden = false;
    cardEl.classList.toggle('is-locked', isLocked);
    cardEl.classList.toggle('is-rank-1', node.rank === 1);
    cardEl.classList.toggle('is-tested', node.oliverTested);

    if (cardRankEl) cardRankEl.textContent = `#${pad2(node.rank)}`;
    if (cardNameEl) cardNameEl.textContent = node.name;
    if (cardHandleEl) cardHandleEl.textContent = node.handle;
    if (cardTotalEl) cardTotalEl.textContent = fmtScoreVal(node.scores.total);
    if (cardREl) cardREl.textContent = fmtScoreVal(node.scores.reproducibility);
    if (cardBEl) cardBEl.textContent = fmtScoreVal(node.scores.impact);
    if (cardSEl) cardSEl.textContent = fmtScoreVal(node.scores.consistency);
    if (cardTEl) cardTEl.textContent = node.scores.oliverBonus > 0 ? `+${fmtScoreVal(node.scores.oliverBonus)}` : '0';
    if (cardTChipEl) cardTChipEl.classList.toggle('is-positive', node.scores.oliverBonus > 0);
    if (cardReasonEl) cardReasonEl.textContent = node.oneLineReason;
    if (cardProfileLink) cardProfileLink.href = node.href;
    if (cardActionsEl) cardActionsEl.hidden = !isLocked;
    if (cardPreviewTipEl) cardPreviewTipEl.hidden = isLocked;
    if (cardCloseBtn) cardCloseBtn.hidden = !isLocked;
  }

  function setLocked(personId: string | null): void {
    if (lockedId === personId) return;
    lockedId = personId;
    updateCard();
    dispatchHighlight(lockedId ?? hoverId, Boolean(lockedId));
    scheduleRender();
  }

  function setHovered(personId: string | null): void {
    if (hoverId === personId) return;
    hoverId = personId;
    canvas.style.cursor = dragging ? 'grabbing' : personId ? 'pointer' : 'grab';
    if (!lockedId) {
      updateCard();
      dispatchHighlight(hoverId, false);
    }
    scheduleRender();
  }

  function syncPresetButtons(): void {
    for (const btn of presetBtns) {
      const active = btn.dataset.ssPreset === activePreset;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }

  function goToPreset(presetId: CameraPresetId): void {
    const target = CAMERA_PRESETS[presetId];
    if (!target) return;
    activePreset = presetId;
    syncPresetButtons();
    markInteracted();
    velYaw = 0;
    velPitch = 0;
    targetParallaxYaw = 0;
    targetParallaxPitch = 0;

    if (reducedMotion) {
      transition = null;
      yaw = target.yaw;
      pitch = target.pitch;
      orthoMix = target.orthoMix;
      renderFrame(performance.now());
      return;
    }

    transition = {
      startMs: performance.now(),
      durationMs: 560,
      fromYaw: yaw,
      fromPitch: pitch,
      fromOrtho: orthoMix,
      toYaw: yaw + shortestAngleDelta(yaw, target.yaw),
      toPitch: target.pitch,
      toOrtho: target.orthoMix,
    };
    scheduleRender();
  }

  function resizeCanvas(): void {
    const rect = stageEl.getBoundingClientRect();
    const nextW = Math.max(240, Math.round(rect.width));
    const nextH = Math.max(190, Math.round(rect.height));
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(nextW * nextDpr);
    const targetH = Math.round(nextH * nextDpr);
    if (
      nextW === width &&
      nextH === height &&
      nextDpr === dpr &&
      canvas.width === targetW &&
      canvas.height === targetH
    ) {
      return;
    }
    width = nextW;
    height = nextH;
    dpr = nextDpr;
    canvas.width = targetW;
    canvas.height = targetH;
    renderFrame(performance.now());
  }

  function renderFrame(nowMs: number): void {
    const dt = clamp((nowMs - lastFrameMs) / 1000, 0, 0.05);
    lastFrameMs = nowMs;

    // 1. Update camera transitions, momentum, parallax & gentle auto-orbit
    if (transition) {
      const rawT = (nowMs - transition.startMs) / transition.durationMs;
      const eased = easeOutCubic(rawT);
      yaw = lerp(transition.fromYaw, transition.toYaw, eased);
      pitch = lerp(transition.fromPitch, transition.toPitch, eased);
      orthoMix = lerp(transition.fromOrtho, transition.toOrtho, eased);
      if (rawT >= 1) {
        yaw = transition.toYaw;
        pitch = transition.toPitch;
        orthoMix = transition.toOrtho;
        transition = null;
      }
    } else if (!dragging && !reducedMotion) {
      // Exponential inertial damping
      if (Math.abs(velYaw) > 0.0001 || Math.abs(velPitch) > 0.0001) {
        yaw += velYaw * dt * 60;
        pitch = clamp(pitch + velPitch * dt * 60, -0.08, Math.PI / 2 - 0.002);
        const damp = Math.pow(0.91, dt * 60);
        velYaw *= damp;
        velPitch *= damp;
      } else if (
        activePreset === 'iso' &&
        !hoverId &&
        !lockedId &&
        !boardHoverId &&
        nowMs - lastDragEndMs > 2600
      ) {
        // Dignified calm ambient orbit
        yaw += 0.105 * dt;
      }
    }

    if (!reducedMotion) {
      const pLerp = 1 - Math.exp(-8 * dt);
      parallaxYaw = lerp(parallaxYaw, activePreset === 'iso' && !dragging ? targetParallaxYaw : 0, pLerp);
      parallaxPitch = lerp(parallaxPitch, activePreset === 'iso' && !dragging ? targetParallaxPitch : 0, pLerp);
    } else {
      parallaxYaw = 0;
      parallaxPitch = 0;
    }

    const compact = width < 380;
    const camera = {
      yaw: yaw + parallaxYaw,
      pitch: clamp(pitch + parallaxPitch, -0.1, Math.PI / 2 - 0.002),
      orthoMix,
      distance: 2.85,
      zoom: compact ? 1.24 : 1.36,
    };

    const viewport = {
      width,
      height,
      centerX: width * 0.5,
      centerY: height * (compact ? 0.50 : 0.49),
    };

    const elapsedSec = (nowMs - startTimeMs) / 1000;
    const baseEntrance = reducedMotion ? 1 : clamp(elapsedSec / 0.9, 0, 1);

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // 2. Subtle volumetric center glow behind prism
    const bgGlow = ctx.createRadialGradient(
      viewport.centerX,
      viewport.centerY - 6,
      10,
      viewport.centerX,
      viewport.centerY,
      Math.max(width, height) * 0.56
    );
    bgGlow.addColorStop(0, 'rgba(56, 132, 196, 0.16)');
    bgGlow.addColorStop(0.55, 'rgba(18, 59, 104, 0.06)');
    bgGlow.addColorStop(1, 'rgba(6, 21, 41, 0)');
    ctx.fillStyle = bgGlow;
    ctx.fillRect(0, 0, width, height);

    // 3. Project cube corners
    const corners = CUBE_CORNERS.map((c) => projectPoint(c, camera, viewport));

    // 4. Floor plane (R x B at y = -0.5) + elite quadrant tint + gridlines
    ctx.beginPath();
    ctx.moveTo(corners[0].sx, corners[0].sy);
    ctx.lineTo(corners[1].sx, corners[1].sy);
    ctx.lineTo(corners[2].sx, corners[2].sy);
    ctx.lineTo(corners[3].sx, corners[3].sy);
    ctx.closePath();
    ctx.fillStyle = 'rgba(14, 48, 86, 0.34)';
    ctx.fill();

    // Elite high-R high-B floor zone (R: 25..40, B: 20..30)
    const eliteFloor = [
      { x: 0.125, y: -0.5, z: -0.5 },
      { x: 0.5, y: -0.5, z: -0.5 },
      { x: 0.5, y: -0.5, z: -0.167 },
      { x: 0.125, y: -0.5, z: -0.167 },
    ].map((pt) => projectPoint(pt, camera, viewport));
    ctx.beginPath();
    ctx.moveTo(eliteFloor[0].sx, eliteFloor[0].sy);
    ctx.lineTo(eliteFloor[1].sx, eliteFloor[1].sy);
    ctx.lineTo(eliteFloor[2].sx, eliteFloor[2].sy);
    ctx.lineTo(eliteFloor[3].sx, eliteFloor[3].sy);
    ctx.closePath();
    ctx.fillStyle = 'rgba(245, 197, 91, 0.065)';
    ctx.fill();

    // Floor subdivisions: R ticks (10, 20, 30) and B ticks (10, 20)
    ctx.lineWidth = 0.75;
    ctx.strokeStyle = 'rgba(148, 190, 232, 0.14)';
    for (const rStep of [10, 20, 30]) {
      const gx = rStep / 40 - 0.5;
      const a = projectPoint({ x: gx, y: -0.5, z: -0.5 }, camera, viewport);
      const b = projectPoint({ x: gx, y: -0.5, z: 0.5 }, camera, viewport);
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.stroke();
    }
    for (const bStep of [10, 20]) {
      const gz = 0.5 - bStep / 30;
      const a = projectPoint({ x: -0.5, y: -0.5, z: gz }, camera, viewport);
      const b = projectPoint({ x: 0.5, y: -0.5, z: gz }, camera, viewport);
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.stroke();
    }

    // Back wall subtle S horizontal mid-line (S = 10)
    if (orthoMix < 0.85 || activePreset === 'rs') {
      const sMidA = projectPoint({ x: -0.5, y: 0, z: -0.5 }, camera, viewport);
      const sMidB = projectPoint({ x: 0.5, y: 0, z: -0.5 }, camera, viewport);
      ctx.strokeStyle = 'rgba(148, 190, 232, 0.11)';
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(sMidA.sx, sMidA.sy);
      ctx.lineTo(sMidB.sx, sMidB.sy);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 5. Wireframe prism edges (depth-tinted)
    for (const [ia, ib] of CUBE_EDGES) {
      const pa = corners[ia];
      const pb = corners[ib];
      const avgDepth = (pa.depth + pb.depth) * 0.5;
      const alpha = clamp(0.16 + (avgDepth + 0.6) * 0.12, 0.11, 0.30);
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = `rgba(147, 197, 253, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(pa.sx, pa.sy);
      ctx.lineTo(pb.sx, pb.sy);
      ctx.stroke();
    }

    // 6. Highlighted primary axes: R (3->2), B (3->0), S (0->4)
    const rHighlight = activeSort === 'reproducibility';
    const bHighlight = activeSort === 'impact';
    const sHighlight = activeSort === 'consistency';

    drawAxisSegment(ctx, corners[3], corners[2], rHighlight ? '#F5C55B' : 'rgba(125, 195, 252, 0.72)', rHighlight ? 2 : 1.25);
    if (!(activePreset === 'rs' && orthoMix > 0.7)) {
      drawAxisSegment(ctx, corners[3], corners[0], bHighlight ? '#F5C55B' : 'rgba(114, 175, 228, 0.62)', bHighlight ? 2 : 1.2);
    }
    if (!(activePreset === 'rb' && orthoMix > 0.7)) {
      drawAxisSegment(ctx, corners[0], corners[4], sHighlight ? '#F5C55B' : 'rgba(138, 184, 224, 0.62)', sHighlight ? 2 : 1.2);
    }

    // Axis endpoint labels placed cleanly outside the prism envelope
    const rLabelPt =
      activePreset === 'rb' && orthoMix > 0.65
        ? projectPoint({ x: 0.0, y: -0.5, z: 0.64 }, camera, viewport)
        : activePreset === 'rs' && orthoMix > 0.65
          ? projectPoint({ x: 0.0, y: -0.64, z: 0.5 }, camera, viewport)
          : projectPoint({ x: 0.14, y: -0.58, z: 0.64 }, camera, viewport);
    const bLabelPt =
      activePreset === 'rb' && orthoMix > 0.65
        ? projectPoint({ x: -0.68, y: -0.5, z: 0.0 }, camera, viewport)
        : projectPoint({ x: -0.68, y: -0.52, z: -0.06 }, camera, viewport);
    const sLabelPt =
      activePreset === 'rs' && orthoMix > 0.65
        ? projectPoint({ x: -0.68, y: 0.0, z: -0.5 }, camera, viewport)
        : projectPoint({ x: -0.64, y: 0.58, z: -0.56 }, camera, viewport);

    drawAxisLabel(
      ctx,
      isEn ? 'REPRO R/40' : '可复现 R/40',
      clamp(rLabelPt.sx, 48, width - 48),
      clamp(rLabelPt.sy, 22, height - 12),
      rHighlight ? '#F8D070' : 'rgba(186, 220, 252, 0.88)'
    );
    if (!(activePreset === 'rs' && orthoMix > 0.65)) {
      drawAxisLabel(
        ctx,
        isEn ? 'IMPACT B/30' : '规模 B/30',
        clamp(bLabelPt.sx, 44, width - 44),
        clamp(bLabelPt.sy, 22, height - 14),
        bHighlight ? '#F8D070' : 'rgba(165, 206, 245, 0.84)'
      );
    }
    if (!(activePreset === 'rb' && orthoMix > 0.65)) {
      drawAxisLabel(
        ctx,
        isEn ? '90D S/20' : '持续 S/20',
        clamp(sLabelPt.sx, 44, width - 44),
        clamp(sLabelPt.sy, 16, height - 18),
        sHighlight ? '#F8D070' : 'rgba(165, 206, 245, 0.84)'
      );
    }

    // 7. Project practitioner nodes with staggered 0.9s axis-rise entrance
    const focusId = lockedId ?? hoverId ?? boardHoverId;
    const projected: Array<
      ProjectedNode & {
        floor: { sx: number; sy: number };
        animY: number;
      }
    > = laidOutNodes.map((node, idx) => {
      const stagger = Math.min(idx * 0.025, 0.25);
      const localT = reducedMotion ? 1 : easeOutCubic(clamp((baseEntrance - stagger) / Math.max(0.25, 1 - stagger), 0, 1));
      const animY = lerp(-0.5, node.y, localT);
      const p = projectPoint({ x: node.x, y: animY, z: node.z }, camera, viewport);
      const floor = projectPoint({ x: node.x, y: -0.5, z: node.z }, camera, viewport);
      const matched = visibleIds.has(node.id);
      const baseR = node.rank === 1 ? 6.6 : node.rank <= 3 ? 5.2 : laidOutNodes.length > 35 ? 3.5 : 4.2;
      const radius = baseR * clamp(p.scale, 0.74, 1.32);
      return {
        ...p,
        node,
        radius,
        matched,
        floor,
        animY,
      };
    });

    // Painter's algorithm: back-to-front (lower depth first; active node always on top)
    projected.sort((a, b) => {
      const aFocus = a.node.id === focusId ? 1 : 0;
      const bFocus = b.node.id === focusId ? 1 : 0;
      if (aFocus !== bFocus) return aFocus - bFocus;
      if (Math.abs(a.depth - b.depth) > 1e-4) return a.depth - b.depth;
      return b.node.rank - a.node.rank;
    });
    lastProjectedNodes = projected;

    // 8. Active node 3-plane orthogonal projection guides
    const activeItem = focusId ? projected.find((p) => p.node.id === focusId) ?? null : null;
    if (activeItem) {
      const n = activeItem.node;
      const wallBack = projectPoint({ x: n.x, y: activeItem.animY, z: -0.5 }, camera, viewport);
      const wallLeft = projectPoint({ x: -0.5, y: activeItem.animY, z: n.z }, camera, viewport);
      const guideColor = n.rank === 1 ? 'rgba(248, 208, 112, 0.72)' : n.oliverTested ? 'rgba(235, 102, 107, 0.78)' : 'rgba(147, 197, 253, 0.75)';

      ctx.save();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = guideColor;
      ctx.setLineDash([3, 3]);
      for (const anchor of [activeItem.floor, wallBack, wallLeft]) {
        ctx.beginPath();
        ctx.moveTo(activeItem.sx, activeItem.sy);
        ctx.lineTo(anchor.sx, anchor.sy);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      for (const anchor of [activeItem.floor, wallBack, wallLeft]) {
        ctx.fillStyle = guideColor;
        ctx.beginPath();
        ctx.arc(anchor.sx, anchor.sy, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 9. Draw drop-lines & nodes
    const pulsePhase = reducedMotion ? 0.5 : (Math.sin(elapsedSec * 2.5) + 1) * 0.5;
    for (const item of projected) {
      const { node, sx, sy, floor, radius, matched } = item;
      const isFocus = node.id === focusId;
      const isTop1 = node.rank === 1;
      const isTop3 = node.rank <= 3;

      // Vertical drop-line to floor (suppressed when nearly top-down R×B)
      if (!(activePreset === 'rb' && orthoMix > 0.85)) {
        const dropGrad = ctx.createLinearGradient(sx, sy, floor.sx, floor.sy);
        if (!matched && !isFocus) {
          dropGrad.addColorStop(0, 'rgba(148, 163, 184, 0.14)');
          dropGrad.addColorStop(1, 'rgba(148, 163, 184, 0.03)');
        } else if (isTop1) {
          dropGrad.addColorStop(0, 'rgba(245, 197, 91, 0.72)');
          dropGrad.addColorStop(1, 'rgba(245, 197, 91, 0.14)');
        } else if (isFocus) {
          dropGrad.addColorStop(0, 'rgba(186, 230, 253, 0.85)');
          dropGrad.addColorStop(1, 'rgba(147, 197, 253, 0.18)');
        } else {
          dropGrad.addColorStop(0, isTop3 ? 'rgba(147, 197, 253, 0.42)' : 'rgba(125, 174, 224, 0.28)');
          dropGrad.addColorStop(1, 'rgba(125, 174, 224, 0.05)');
        }
        ctx.lineWidth = isFocus || isTop1 ? 1.25 : 0.85;
        ctx.strokeStyle = dropGrad;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(floor.sx, floor.sy);
        ctx.stroke();

        // Floor anchor crosshair / dot
        ctx.fillStyle = !matched && !isFocus
          ? 'rgba(148, 163, 184, 0.18)'
          : isTop1
            ? 'rgba(245, 197, 91, 0.65)'
            : 'rgba(147, 197, 253, 0.45)';
        ctx.beginPath();
        ctx.arc(floor.sx, floor.sy, isFocus || isTop1 ? 2.1 : 1.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Dimmed ghost node
      if (!matched && !isFocus) {
        ctx.fillStyle = 'rgba(148, 176, 208, 0.17)';
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(2.4, radius * 0.72), 0, Math.PI * 2);
        ctx.fill();
        continue;
      }

      // Soft radial glow halo
      const haloRadius = radius * (isFocus ? 3.5 : isTop1 ? 3.2 : isTop3 ? 2.6 : 2.1);
      const halo = ctx.createRadialGradient(sx, sy, radius * 0.2, sx, sy, haloRadius);
      if (isTop1) {
        halo.addColorStop(0, 'rgba(248, 208, 112, 0.48)');
        halo.addColorStop(0.5, 'rgba(217, 155, 38, 0.16)');
        halo.addColorStop(1, 'rgba(217, 155, 38, 0)');
      } else if (node.oliverTested) {
        halo.addColorStop(0, 'rgba(224, 79, 85, 0.45)');
        halo.addColorStop(0.55, 'rgba(159, 29, 34, 0.16)');
        halo.addColorStop(1, 'rgba(159, 29, 34, 0)');
      } else if (isTop3 || isFocus) {
        halo.addColorStop(0, 'rgba(147, 197, 253, 0.44)');
        halo.addColorStop(0.55, 'rgba(56, 189, 248, 0.14)');
        halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
      } else {
        halo.addColorStop(0, 'rgba(125, 184, 242, 0.28)');
        halo.addColorStop(1, 'rgba(56, 132, 196, 0)');
      }
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sx, sy, haloRadius, 0, Math.PI * 2);
      ctx.fill();

      // #1 Gold calibration ring
      if (isTop1) {
        ctx.save();
        ctx.translate(sx, sy);
        if (!reducedMotion) ctx.rotate(elapsedSec * 0.45);
        ctx.strokeStyle = `rgba(245, 197, 91, ${(0.55 + pulsePhase * 0.3).toFixed(2)})`;
        ctx.lineWidth = 1.1;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(0, 0, radius + 4.8 + pulsePhase * 1.1, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Oliver Field-Test vermilion double pulse ring
      if (node.oliverTested) {
        ctx.strokeStyle = 'rgba(224, 79, 85, 0.92)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(sx, sy, radius + 3.4, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = `rgba(224, 79, 85, ${(0.45 - pulsePhase * 0.32).toFixed(2)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(sx, sy, radius + 5.5 + pulsePhase * 4.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Core node sphere
      const coreR = isFocus ? radius + 1.4 : radius;
      ctx.fillStyle = isTop1
        ? '#F8D070'
        : isFocus
          ? '#FFFFFF'
          : isTop3
            ? '#BAE6FD'
            : '#8AC4FA';
      ctx.beginPath();
      ctx.arc(sx, sy, coreR, 0, Math.PI * 2);
      ctx.fill();

      // Subtle inner specular dot
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.arc(sx - coreR * 0.28, sy - coreR * 0.28, Math.max(1.1, coreR * 0.32), 0, Math.PI * 2);
      ctx.fill();

      // Focus outer ring
      if (isFocus) {
        ctx.strokeStyle = isTop1 ? '#FDE68A' : '#E0F2FE';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(sx, sy, coreR + 3.2, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 10. Screen-space collision-avoiding labels (clean budget: hide background pills while inspection card is visible)
    const cardVisible = Boolean(lockedId ?? hoverId);
    const maxIdleLabels = compact ? 1 : 3;
    const labelTargets: ProjectedNode[] = [];
    if (activeItem) labelTargets.push(activeItem);
    if (!cardVisible) {
      for (const item of projected) {
        if (item.matched && item.node.rank <= maxIdleLabels && item.node.id !== focusId) {
          labelTargets.push(item);
        }
      }
    }
    labelTargets.sort((a, b) => {
      const aF = a.node.id === focusId ? 0 : 1;
      const bF = b.node.id === focusId ? 0 : 1;
      if (aF !== bF) return aF - bF;
      return a.node.rank - b.node.rank;
    });

    const placedBoxes: Array<{ x: number; y: number; w: number; h: number }> = [];
    ctx.font = `600 10.5px ${FONT_MONO}, ${FONT_SANS}`;
    const maxNameChars = compact ? 10 : 12;

    for (const item of labelTargets.slice(0, cardVisible ? 1 : maxIdleLabels + 1)) {
      const { node, sx, sy, radius } = item;
      const isFocus = node.id === focusId;
      const shortName = node.name.length > maxNameChars ? `${node.name.slice(0, maxNameChars - 1)}…` : node.name;
      const text = `#${pad2(node.rank)} ${shortName}`;
      const textW = ctx.measureText(text).width;
      const pillW = Math.ceil(textW + 12);
      const pillH = 19;

      // Try clean outer anchor slots around the node before accepting
      const candidates = [
        { x: sx + radius + 10, y: sy - pillH * 0.5 },
        { x: sx + radius + 10, y: sy - pillH - 6 },
        { x: sx + radius + 10, y: sy + radius + 4 },
        { x: sx - radius - 10 - pillW, y: sy - pillH * 0.5 },
        { x: sx - radius - 10 - pillW, y: sy - pillH - 6 },
        { x: sx - radius - 10 - pillW, y: sy + radius + 4 },
      ];

      const minY = 12;
      const maxY = cardVisible ? Math.max(minY, height - 135) : height - pillH - 12;
      let chosen: { x: number; y: number } | null = null;
      for (const c of candidates) {
        const cx = clamp(c.x, 8, width - pillW - 8);
        const cy = clamp(c.y, minY, maxY);
        const overlaps = placedBoxes.some(
          (b) => cx < b.x + b.w + 5 && cx + pillW + 5 > b.x && cy < b.y + b.h + 4 && cy + pillH + 4 > b.y
        );
        if (!overlaps) {
          chosen = { x: cx, y: cy };
          break;
        }
      }
      if (!chosen) {
        if (!isFocus) continue;
        chosen = {
          x: clamp(sx + radius + 10, 8, width - pillW - 8),
          y: clamp(sy - pillH - 4, minY, maxY),
        };
      }
      const px = chosen.x;
      const py = chosen.y;
      placedBoxes.push({ x: px, y: py, w: pillW, h: pillH });

      // Tiny leader line
      ctx.strokeStyle = isFocus || node.rank === 1 ? 'rgba(245, 197, 91, 0.55)' : 'rgba(147, 197, 253, 0.35)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(px < sx ? px + pillW : px, py + pillH * 0.5);
      ctx.stroke();

      // Pill badge
      drawRoundedRect(ctx, px, py, pillW, pillH, 2);
      ctx.fillStyle = isFocus ? 'rgba(11, 45, 82, 0.94)' : 'rgba(6, 21, 41, 0.84)';
      ctx.fill();
      ctx.strokeStyle = node.rank === 1
        ? 'rgba(245, 197, 91, 0.7)'
        : isFocus
          ? 'rgba(186, 230, 253, 0.8)'
          : 'rgba(147, 197, 253, 0.34)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = node.rank === 1 ? '#FDE68A' : isFocus ? '#FFFFFF' : '#E2EEFA';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(text, px + 6, py + pillH * 0.5 + 0.5);
    }

    ctx.restore();
  }

  function tick(nowMs: number): void {
    rafId = 0;
    renderFrame(nowMs);
    const shouldContinue =
      isVisibleInViewport &&
      (!reducedMotion || transition !== null);
    if (shouldContinue) {
      rafId = window.requestAnimationFrame(tick);
    }
  }

  function scheduleRender(): void {
    if (reducedMotion && !transition) {
      renderFrame(performance.now());
      return;
    }
    if (!rafId && isVisibleInViewport) {
      lastFrameMs = performance.now();
      rafId = window.requestAnimationFrame(tick);
    }
  }

  // Pointer helpers
  function canvasCoords(e: PointerEvent): { x: number; y: number } {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function onPointerDown(e: PointerEvent): void {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    pointerActive = true;
    pointerId = e.pointerId;
    pointerType = e.pointerType;
    const pt = canvasCoords(e);
    downX = lastX = pt.x;
    downY = lastY = pt.y;
    dragging = false;
    touchMode = e.pointerType === 'touch' ? 'undecided' : 'orbit';
    velYaw = 0;
    velPitch = 0;
    transition = null;
    if (e.pointerType !== 'touch') {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture unsupported
      }
    }
  }

  function onPointerMove(e: PointerEvent): void {
    const pt = canvasCoords(e);
    if (pointerActive && e.pointerId === pointerId) {
      const totalDx = pt.x - downX;
      const totalDy = pt.y - downY;

      if (pointerType === 'touch' && touchMode === 'undecided') {
        if (Math.hypot(totalDx, totalDy) < 7) return;
        if (Math.abs(totalDx) > Math.abs(totalDy) * 1.15) {
          touchMode = 'orbit';
        } else {
          touchMode = 'scroll';
          pointerActive = false;
          return;
        }
      }

      if (touchMode === 'scroll') return;

      if (!dragging && Math.hypot(totalDx, totalDy) > 4) {
        dragging = true;
        markInteracted();
        if (activePreset !== 'iso') {
          activePreset = 'iso';
          syncPresetButtons();
        }
        orthoMix = 0;
        canvas.style.cursor = 'grabbing';
      }

      if (dragging) {
        const dx = pt.x - lastX;
        const dy = pt.y - lastY;
        const sens = pointerType === 'touch' ? 0.011 : 0.0095;
        yaw += dx * sens;
        if (pointerType !== 'touch') {
          pitch = clamp(pitch + dy * sens * 0.85, -0.08, Math.PI / 2 - 0.002);
          velPitch = dy * sens * 0.35;
        }
        velYaw = dx * sens * 0.45;
        lastX = pt.x;
        lastY = pt.y;
        scheduleRender();
      }
      return;
    }

    // Hover tracking (mouse/pen only)
    if (e.pointerType === 'touch') return;
    const hit = hitTestProjectedNodes(lastProjectedNodes, pt.x, pt.y, 18);
    setHovered(hit ? hit.node.id : null);

    // Gentle parallax when hovering in 3D mode
    if (activePreset === 'iso' && !reducedMotion) {
      const nx = (pt.x / Math.max(1, width) - 0.5) * 2;
      const ny = (pt.y / Math.max(1, height) - 0.5) * 2;
      targetParallaxYaw = nx * 0.065;
      targetParallaxPitch = ny * 0.045;
    }
  }

  function onPointerUp(e: PointerEvent): void {
    if (!pointerActive || e.pointerId !== pointerId) return;
    const pt = canvasCoords(e);
    const wasDragging = dragging;
    pointerActive = false;
    dragging = false;
    touchMode = 'undecided';
    canvas.style.cursor = hoverId ? 'pointer' : 'grab';

    try {
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    if (wasDragging) {
      lastDragEndMs = performance.now();
      return;
    }

    // Click / tap: lock node or dismiss
    const hitRadius = e.pointerType === 'touch' ? 24 : 18;
    const hit = hitTestProjectedNodes(lastProjectedNodes, pt.x, pt.y, hitRadius);
    if (hit) {
      markInteracted();
      setLocked(lockedId === hit.node.id ? null : hit.node.id);
    } else if (lockedId) {
      setLocked(null);
    }
  }

  function onPointerLeave(): void {
    if (!dragging) {
      targetParallaxYaw = 0;
      targetParallaxPitch = 0;
      setHovered(null);
    }
  }

  // Keyboard navigation on stage
  function onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      if (lockedId) {
        e.preventDefault();
        setLocked(null);
      }
      return;
    }
    const candidates = laidOutNodes.filter((n) => visibleIds.has(n.id));
    if (candidates.length === 0) return;

    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      markInteracted();
      const idx = lockedId ? candidates.findIndex((n) => n.id === lockedId) : -1;
      const next = candidates[(idx + 1) % candidates.length];
      setLocked(next.id);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      markInteracted();
      const idx = lockedId ? candidates.findIndex((n) => n.id === lockedId) : 0;
      const prev = candidates[(idx - 1 + candidates.length) % candidates.length];
      setLocked(prev.id);
    } else if (e.key === 'Enter' && lockedId && document.activeElement === stageEl) {
      const node = nodeById.get(lockedId);
      if (node) {
        e.preventDefault();
        window.location.href = node.href;
      }
    }
  }

  // Bidirectional RankingBoard event listeners
  function onBoardState(evt: Event): void {
    const detail = (evt as CustomEvent<BoardStateEventDetail>).detail;
    if (!detail || detail.issueId !== payload.issueId) return;
    visibleIds = new Set(detail.visibleIds);
    activeSort = detail.sortBy;
    if (emptyEl) emptyEl.hidden = visibleIds.size > 0;
    if (lockedId && !visibleIds.has(lockedId)) {
      setLocked(null);
    }
    scheduleRender();
  }

  function onBoardHover(evt: Event): void {
    const detail = (evt as CustomEvent<BoardHoverEventDetail>).detail;
    if (!detail || detail.issueId !== payload.issueId) return;
    if (boardHoverId === detail.personId) return;
    boardHoverId = detail.personId;
    scheduleRender();
  }

  function onMotionChange(e: MediaQueryListEvent): void {
    reducedMotion = e.matches;
    if (reducedMotion && rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    scheduleRender();
  }

  // Bind controls
  const presetListeners: Array<[HTMLButtonElement, () => void]> = [];
  for (const btn of presetBtns) {
    const handler = () => {
      const id = btn.dataset.ssPreset as CameraPresetId | undefined;
      if (id && id in CAMERA_PRESETS) goToPreset(id);
    };
    btn.addEventListener('click', handler);
    presetListeners.push([btn, handler]);
  }

  const onCloseCard = () => setLocked(null);
  cardCloseBtn?.addEventListener('click', onCloseCard);

  const onLocateClick = () => {
    if (!lockedId) return;
    const detail: SpaceLocateEventDetail = { issueId: payload.issueId, personId: lockedId };
    document.dispatchEvent(new CustomEvent<SpaceLocateEventDetail>('allin:space-locate', { detail }));
  };
  cardLocateBtn?.addEventListener('click', onLocateClick);

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('pointerleave', onPointerLeave);
  stageEl.addEventListener('keydown', onKeyDown);
  document.addEventListener('allin:board-state', onBoardState);
  document.addEventListener('allin:board-hover', onBoardHover);
  motionQuery.addEventListener('change', onMotionChange);

  const ro = new ResizeObserver(() => resizeCanvas());
  ro.observe(stageEl);

  const io = new IntersectionObserver(
    (entries) => {
      const visible = entries.some((entry) => entry.isIntersecting);
      isVisibleInViewport = visible;
      if (visible) {
        scheduleRender();
      } else if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },
    { threshold: 0.05 }
  );
  io.observe(root);

  // Initial sizing and kick-off
  syncPresetButtons();
  resizeCanvas();
  scheduleRender();

  return () => {
    if (rafId) window.cancelAnimationFrame(rafId);
    ro.disconnect();
    io.disconnect();
    for (const [btn, fn] of presetListeners) btn.removeEventListener('click', fn);
    cardCloseBtn?.removeEventListener('click', onCloseCard);
    cardLocateBtn?.removeEventListener('click', onLocateClick);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerUp);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    stageEl.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('allin:board-state', onBoardState);
    document.removeEventListener('allin:board-hover', onBoardHover);
    motionQuery.removeEventListener('change', onMotionChange);
  };
}

export function initAllScoreSpaces(): void {
  document.querySelectorAll<HTMLElement>('[data-score-space]').forEach((el) => {
    if (el.dataset.ssMounted === '1') return;
    el.dataset.ssMounted = '1';
    mountScoreSpace(el);
  });
}

function drawAxisSegment(
  ctx: CanvasRenderingContext2D,
  a: { sx: number; sy: number },
  b: { sx: number; sy: number },
  color: string,
  lineWidth: number
): void {
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.moveTo(a.sx, a.sy);
  ctx.lineTo(b.sx, b.sy);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(b.sx, b.sy, lineWidth + 1.1, 0, Math.PI * 2);
  ctx.fill();
}

function drawAxisLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string
): void {
  ctx.font = `600 9.5px ${FONT_MONO}, ${FONT_SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + 8;
  drawRoundedRect(ctx, x - w * 0.5, y - 7.5, w, 15, 2);
  ctx.fillStyle = 'rgba(6, 21, 41, 0.72)';
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillText(text, x, y + 0.5);
}
