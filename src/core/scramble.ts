import { PuzzleEvent } from '../types/app';

// ── 3x3 Cube Scramble Generator & Exact 54-Sticker Simulator ───────────────

export type CubeColor = 'W' | 'O' | 'G' | 'R' | 'B' | 'Y';
export type CubeFaceName = 'U' | 'L' | 'F' | 'R' | 'B' | 'D';

export interface Cube3x3State {
  U: CubeColor[];
  L: CubeColor[];
  F: CubeColor[];
  R: CubeColor[];
  B: CubeColor[];
  D: CubeColor[];
}

export const CUBE_COLOR_HEX: Record<CubeColor, string> = {
  W: '#e8e2d7',
  O: '#d96b27',
  G: '#1a9363',
  R: '#c93838',
  B: '#2663c7',
  Y: '#e0b82e',
};

const CUBE_FACES: readonly CubeFaceName[] = ['U', 'D', 'L', 'R', 'F', 'B'];
const CUBE_AXIS: Record<CubeFaceName, number> = {
  U: 0,
  D: 0,
  L: 1,
  R: 1,
  F: 2,
  B: 2,
};
const CUBE_MODS = ['', "'", '2'] as const;

export function generate3x3Scramble(length = 20, rng: () => number = Math.random): string {
  const moves: string[] = [];
  let prevFace: CubeFaceName | null = null;
  let prevPrevFace: CubeFaceName | null = null;

  for (let i = 0; i < length; i++) {
    let face: CubeFaceName;
    do {
      face = CUBE_FACES[Math.floor(rng() * CUBE_FACES.length)];
    } while (
      face === prevFace ||
      (prevFace !== null &&
        prevPrevFace !== null &&
        CUBE_AXIS[face] === CUBE_AXIS[prevFace] &&
        CUBE_AXIS[face] === CUBE_AXIS[prevPrevFace])
    );

    const mod = CUBE_MODS[Math.floor(rng() * CUBE_MODS.length)];
    moves.push(`${face}${mod}`);
    prevPrevFace = prevFace;
    prevFace = face;
  }

  return moves.join(' ');
}

export function createSolved3x3(): Cube3x3State {
  return {
    U: Array<CubeColor>(9).fill('W'),
    L: Array<CubeColor>(9).fill('O'),
    F: Array<CubeColor>(9).fill('G'),
    R: Array<CubeColor>(9).fill('R'),
    B: Array<CubeColor>(9).fill('B'),
    D: Array<CubeColor>(9).fill('Y'),
  };
}

function rotateFaceCW(face: CubeColor[]): void {
  const c = face.slice();
  face[0] = c[6];
  face[1] = c[3];
  face[2] = c[0];
  face[3] = c[7];
  face[4] = c[4];
  face[5] = c[1];
  face[6] = c[8];
  face[7] = c[5];
  face[8] = c[2];
}

function applyCycle(
  state: Cube3x3State,
  strips: ReadonlyArray<readonly [CubeFaceName, readonly [number, number, number]]>,
): void {
  const saved = strips[strips.length - 1][1].map((idx) => state[strips[strips.length - 1][0]][idx]);
  for (let s = strips.length - 1; s > 0; s--) {
    const [dstFace, dstIdx] = strips[s];
    const [srcFace, srcIdx] = strips[s - 1];
    for (let k = 0; k < 3; k++) {
      state[dstFace][dstIdx[k]] = state[srcFace][srcIdx[k]];
    }
  }
  const [firstFace, firstIdx] = strips[0];
  for (let k = 0; k < 3; k++) {
    state[firstFace][firstIdx[k]] = saved[k];
  }
}

function apply3x3QuarterCW(state: Cube3x3State, face: CubeFaceName): void {
  rotateFaceCW(state[face]);
  switch (face) {
    case 'U':
      applyCycle(state, [
        ['F', [0, 1, 2]],
        ['L', [0, 1, 2]],
        ['B', [0, 1, 2]],
        ['R', [0, 1, 2]],
      ]);
      break;
    case 'D':
      applyCycle(state, [
        ['F', [6, 7, 8]],
        ['R', [6, 7, 8]],
        ['B', [6, 7, 8]],
        ['L', [6, 7, 8]],
      ]);
      break;
    case 'F':
      applyCycle(state, [
        ['U', [6, 7, 8]],
        ['R', [0, 3, 6]],
        ['D', [2, 1, 0]],
        ['L', [8, 5, 2]],
      ]);
      break;
    case 'B':
      applyCycle(state, [
        ['U', [2, 1, 0]],
        ['L', [0, 3, 6]],
        ['D', [6, 7, 8]],
        ['R', [8, 5, 2]],
      ]);
      break;
    case 'R':
      applyCycle(state, [
        ['U', [8, 5, 2]],
        ['B', [0, 3, 6]],
        ['D', [8, 5, 2]],
        ['F', [8, 5, 2]],
      ]);
      break;
    case 'L':
      applyCycle(state, [
        ['U', [0, 3, 6]],
        ['F', [0, 3, 6]],
        ['D', [0, 3, 6]],
        ['B', [8, 5, 2]],
      ]);
      break;
  }
}

export function simulate3x3Scramble(scramble: string): Cube3x3State {
  const state = createSolved3x3();
  const tokens = scramble.trim().split(/\s+/).filter(Boolean);

  for (const token of tokens) {
    const face = token[0] as CubeFaceName;
    if (!CUBE_FACES.includes(face)) continue;
    const mod = token.slice(1);
    const turns = mod === '2' ? 2 : mod === "'" ? 3 : 1;
    for (let t = 0; t < turns; t++) {
      apply3x3QuarterCW(state, face);
    }
  }

  return state;
}

// ── FTO Scramble Generator & Exact 72-Sticker 3D Geometry Simulator ────────

export type FtoFaceName = 'U' | 'L' | 'F' | 'R' | 'B' | 'BL' | 'BR' | 'D';
export type FtoColor = 'W' | 'P' | 'G' | 'R' | 'B' | 'O' | 'S' | 'Y'; // S = Silver/Gray

export const FTO_COLOR_HEX: Record<FtoColor, string> = {
  W: '#e8e2d7',
  P: '#7649cc',
  G: '#1a9363',
  R: '#c93838',
  B: '#2663c7',
  O: '#d96b27',
  S: '#8892a3',
  Y: '#e0b82e',
};

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface FtoFaceSpec {
  name: FtoFaceName;
  color: FtoColor;
  signs: readonly [number, number, number];
}

// Exact match to octahedron normals & colors (White↔Yellow, Purple↔Gray, Blue↔Green, Orange↔Red)
export const FTO_FACES: readonly FtoFaceSpec[] = [
  { name: 'L', color: 'P', signs: [-1, 1, 1] },
  { name: 'U', color: 'W', signs: [1, 1, 1] },
  { name: 'F', color: 'G', signs: [-1, -1, 1] },
  { name: 'R', color: 'R', signs: [1, -1, 1] },
  { name: 'B', color: 'B', signs: [1, 1, -1] },
  { name: 'BL', color: 'O', signs: [-1, 1, -1] },
  { name: 'BR', color: 'S', signs: [1, -1, -1] },
  { name: 'D', color: 'Y', signs: [-1, -1, -1] },
];

const FTO_FACE_NAMES: readonly FtoFaceName[] = ['U', 'L', 'F', 'R', 'B', 'BL', 'BR', 'D'];
const FTO_FACE_BY_NAME = new Map<FtoFaceName, number>(FTO_FACES.map((f, i) => [f.name, i]));

export function generateFtoScramble(length = 22, rng: () => number = Math.random): string {
  const moves: string[] = [];
  let prev: FtoFaceName | null = null;

  for (let i = 0; i < length; i++) {
    let face: FtoFaceName;
    do {
      face = FTO_FACE_NAMES[Math.floor(rng() * FTO_FACE_NAMES.length)];
    } while (face === prev);

    const mod = rng() < 0.5 ? '' : "'";
    moves.push(`${face}${mod}`);
    prev = face;
  }

  return moves.join(' ');
}

export interface FtoStickerSlotDef {
  face: FtoFaceName;
  slotIndex: number;
  // Barycentric coordinates of the 3 corners in (X-axis, Y-axis, Z-axis) space
  bary: readonly [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]];
  centroid: Vec3;
  normal: Vec3;
}

const INV_SQRT3 = 1 / Math.sqrt(3);

function baryPoint(
  signs: readonly [number, number, number],
  b: readonly [number, number, number],
): Vec3 {
  return {
    x: signs[0] * b[0],
    y: signs[1] * b[1],
    z: signs[2] * b[2],
  };
}

// 9 sub-triangles per octahedron face using exact barycentric integer grid (N = 3)
const FTO_TRI_BARY: ReadonlyArray<FtoStickerSlotDef['bary']> = (() => {
  const list: FtoStickerSlotDef['bary'][] = [];
  const N = 3;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N - i; j++) {
      const k = N - 1 - i - j;
      // Up triangle
      list.push([
        [i / N, j / N, (k + 1) / N],
        [(i + 1) / N, j / N, k / N],
        [i / N, (j + 1) / N, k / N],
      ]);
      // Down triangle
      if (i + j < N - 1) {
        list.push([
          [(i + 1) / N, j / N, k / N],
          [(i + 1) / N, (j + 1) / N, (k - 1) / N],
          [i / N, (j + 1) / N, k / N],
        ]);
      }
    }
  }
  return list;
})();

export const FTO_STICKER_SLOTS: readonly FtoStickerSlotDef[] = (() => {
  const slots: FtoStickerSlotDef[] = [];
  for (const face of FTO_FACES) {
    const normal: Vec3 = {
      x: face.signs[0] * INV_SQRT3,
      y: face.signs[1] * INV_SQRT3,
      z: face.signs[2] * INV_SQRT3,
    };
    FTO_TRI_BARY.forEach((bary, slotIndex) => {
      const p0 = baryPoint(face.signs, bary[0]);
      const p1 = baryPoint(face.signs, bary[1]);
      const p2 = baryPoint(face.signs, bary[2]);
      slots.push({
        face: face.name,
        slotIndex,
        bary,
        centroid: {
          x: (p0.x + p1.x + p2.x) / 3,
          y: (p0.y + p1.y + p2.y) / 3,
          z: (p0.z + p1.z + p2.z) / 3,
        },
        normal,
      });
    });
  }
  return slots;
})();

function rotateVecAroundAxis(v: Vec3, axis: Vec3, angleRad: number): Vec3 {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const dot = v.x * axis.x + v.y * axis.y + v.z * axis.z;
  const crossX = axis.y * v.z - axis.z * v.y;
  const crossY = axis.z * v.x - axis.x * v.z;
  const crossZ = axis.x * v.y - axis.y * v.x;
  return {
    x: v.x * c + crossX * s + axis.x * dot * (1 - c),
    y: v.y * c + crossY * s + axis.y * dot * (1 - c),
    z: v.z * c + crossZ * s + axis.z * dot * (1 - c),
  };
}

function findNearestFtoSlot(centroid: Vec3, normal: Vec3): number {
  let bestIdx = 0;
  let bestScore = Infinity;
  for (let i = 0; i < FTO_STICKER_SLOTS.length; i++) {
    const slot = FTO_STICKER_SLOTS[i];
    const ndot =
      normal.x * slot.normal.x + normal.y * slot.normal.y + normal.z * slot.normal.z;
    if (ndot < 0.9) continue;
    const dx = centroid.x - slot.centroid.x;
    const dy = centroid.y - slot.centroid.y;
    const dz = centroid.z - slot.centroid.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq < bestScore) {
      bestScore = distSq;
      bestIdx = i;
    }
  }
  return bestIdx;
}

// Precompute exact 72-element permutation map for each face CW turn (-120° around outward normal)
const FTO_CW_PERMS: readonly (readonly number[])[] = FTO_FACES.map((face) => {
  const axis: Vec3 = {
    x: face.signs[0] * INV_SQRT3,
    y: face.signs[1] * INV_SQRT3,
    z: face.signs[2] * INV_SQRT3,
  };
  const angle = (-2 * Math.PI) / 3;
  return FTO_STICKER_SLOTS.map((slot, idx) => {
    const depth =
      slot.centroid.x * axis.x + slot.centroid.y * axis.y + slot.centroid.z * axis.z;
    // Half-space layer of the turned face (face stickers have depth = +1/√3, adjacent ring > 0)
    if (depth <= 0.01) return idx;
    const rotC = rotateVecAroundAxis(slot.centroid, axis, angle);
    const rotN = rotateVecAroundAxis(slot.normal, axis, angle);
    return findNearestFtoSlot(rotC, rotN);
  });
});

export type FtoState = Record<FtoFaceName, FtoColor[]>;

export function createSolvedFto(): FtoState {
  const state = {} as FtoState;
  for (const face of FTO_FACES) {
    state[face.name] = Array<FtoColor>(9).fill(face.color);
  }
  return state;
}

function flatToFtoState(colors: FtoColor[]): FtoState {
  const state = {} as FtoState;
  FTO_FACES.forEach((face, fi) => {
    state[face.name] = colors.slice(fi * 9, fi * 9 + 9);
  });
  return state;
}

export function simulateFtoScramble(scramble: string): FtoState {
  let colors: FtoColor[] = FTO_FACES.flatMap((face) => Array<FtoColor>(9).fill(face.color));
  const tokens = scramble.trim().split(/\s+/).filter(Boolean);

  for (const token of tokens) {
    const isPrime = token.endsWith("'");
    const rawName = (isPrime ? token.slice(0, -1) : token) as FtoFaceName;
    const faceIdx = FTO_FACE_BY_NAME.get(rawName);
    if (faceIdx === undefined) continue;
    const perm = FTO_CW_PERMS[faceIdx];
    const turns = isPrime ? 2 : 1; // 2 CW 120° turns = 1 CCW 120° turn
    for (let t = 0; t < turns; t++) {
      const next = colors.slice();
      for (let i = 0; i < 72; i++) {
        next[perm[i]] = colors[i];
      }
      colors = next;
    }
  }

  return flatToFtoState(colors);
}

export function generateScramble(event: PuzzleEvent, rng: () => number = Math.random): string {
  return event === 'fto' ? generateFtoScramble(22, rng) : generate3x3Scramble(20, rng);
}
