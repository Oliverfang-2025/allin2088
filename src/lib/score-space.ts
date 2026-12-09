import {
  AXIS_LIMITS as AXIS_LIMITS_CORE,
  CAMERA_PRESETS as CAMERA_PRESETS_CORE,
  CUBE_CORNERS as CUBE_CORNERS_CORE,
  CUBE_EDGES as CUBE_EDGES_CORE,
  clamp as clampCore,
  easeOutCubic as easeOutCubicCore,
  hashString as hashStringCore,
  hitTestProjectedNodes as hitTestProjectedNodesCore,
  layoutScoreNodes as layoutScoreNodesCore,
  lerp as lerpCore,
  normalizeScorePoint as normalizeScorePointCore,
  projectPoint as projectPointCore,
  shortestAngleDelta as shortestAngleDeltaCore,
} from '../../scripts/lib/score-space-core.mjs';

export interface ScorePoint3D {
  x: number;
  y: number;
  z: number;
}

export interface ScoreSpaceScores {
  reproducibility: number;
  impact: number;
  consistency: number;
  oliverBonus: number;
  total: number;
}

export interface ScoreSpaceNodeInput {
  id: string;
  rank: number;
  name: string;
  handle: string;
  href: string;
  oneLineReason: string;
  oliverTested: boolean;
  isBenchmark: boolean;
  scores: ScoreSpaceScores;
}

export interface ScoreSpaceLaidOutNode extends ScoreSpaceNodeInput {
  rawX: number;
  rawY: number;
  rawZ: number;
  x: number;
  y: number;
  z: number;
}

export type CameraPresetId = 'iso' | 'rb' | 'rs';

export interface CameraPreset {
  id: CameraPresetId;
  yaw: number;
  pitch: number;
  orthoMix: number;
}

export interface CameraState {
  yaw: number;
  pitch: number;
  orthoMix?: number;
  distance?: number;
  zoom?: number;
}

export interface ViewportSpec {
  width: number;
  height: number;
  centerX?: number;
  centerY?: number;
}

export interface ProjectedPoint {
  sx: number;
  sy: number;
  depth: number;
  scale: number;
}

export interface ProjectedNode extends ProjectedPoint {
  node: ScoreSpaceLaidOutNode;
  radius: number;
  matched: boolean;
}

export interface ScoreSpacePayload {
  issueId: string;
  locale: 'zh' | 'en';
  testedCount: number;
  nodes: ScoreSpaceNodeInput[];
}

export const AXIS_LIMITS = AXIS_LIMITS_CORE as Readonly<{
  reproducibility: number;
  impact: number;
  consistency: number;
  oliverBonus: number;
}>;

export const CAMERA_PRESETS = CAMERA_PRESETS_CORE as Readonly<Record<CameraPresetId, CameraPreset>>;
export const CUBE_CORNERS = CUBE_CORNERS_CORE as ReadonlyArray<ScorePoint3D>;
export const CUBE_EDGES = CUBE_EDGES_CORE as unknown as ReadonlyArray<readonly [number, number]>;

export const clamp = (val: number, min: number, max: number): number => clampCore(val, min, max);
export const lerp = (a: number, b: number, t: number): number => lerpCore(a, b, t);
export const easeOutCubic = (t: number): number => easeOutCubicCore(t);
export const hashString = (str: string): number => hashStringCore(str);
export const normalizeScorePoint = (scores: ScoreSpaceScores): ScorePoint3D => normalizeScorePointCore(scores);

export const layoutScoreNodes = (
  nodes: ScoreSpaceNodeInput[],
  options?: { maxOffset?: number; minSeparation?: number; cubeBound?: number }
): ScoreSpaceLaidOutNode[] => layoutScoreNodesCore(nodes, options) as ScoreSpaceLaidOutNode[];

export const projectPoint = (
  point: ScorePoint3D,
  camera: CameraState,
  viewport: ViewportSpec
): ProjectedPoint => projectPointCore(point, camera, viewport);

export const shortestAngleDelta = (from: number, to: number): number => shortestAngleDeltaCore(from, to);

export const hitTestProjectedNodes = (
  projectedNodes: ProjectedNode[],
  px: number,
  py: number,
  hitRadius = 20
): ProjectedNode | null => hitTestProjectedNodesCore(projectedNodes, px, py, hitRadius) as ProjectedNode | null;
