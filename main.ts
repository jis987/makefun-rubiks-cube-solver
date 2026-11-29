import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Two-phase (Kociemba) solver core, stage 1.
// Single file, erasable TypeScript only, no dependencies, deterministic:
// no clock, no randomness, no environment access. Node budget is the only
// limit. Facelet order is Kociemba U,R,F,D,L,B; moves are HTM (18 moves).

export const FACES: string = "URFDLB";
export const MOVE_NAMES: string[] = [];
for (let f = 0; f < 6; f++) {
  for (let p = 0; p < 3; p++) MOVE_NAMES.push(FACES[f] + ["", "2", "'"][p]);
}

export type Cubie = { cp: number[]; co: number[]; ep: number[]; eo: number[] };

export function solvedCubie(): Cubie {
  return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}

export function isSolved(c: Cubie): boolean {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

// Six clockwise quarter turns (face order U,R,F,D,L,B), as cubie data.
// cp/ep: for each destination position, the source position it takes from.
const BASIC_CP: number[][] = [
  [3, 0, 1, 2, 4, 5, 6, 7],
  [4, 1, 2, 0, 7, 5, 6, 3],
  [1, 5, 2, 3, 0, 4, 6, 7],
  [0, 1, 2, 3, 5, 6, 7, 4],
  [0, 2, 6, 3, 4, 1, 5, 7],
  [0, 1, 3, 7, 4, 5, 2, 6],
];
const BASIC_CO: number[][] = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [2, 0, 0, 1, 1, 0, 0, 2],
  [1, 2, 0, 0, 2, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 2, 0, 0, 2, 1, 0],
  [0, 0, 1, 2, 0, 0, 2, 1],
];
const BASIC_EP: number[][] = [
  [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11],
  [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0],
  [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11],
  [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11],
  [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11],
  [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7],
];
const BASIC_EO: number[][] = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
];

// Apply one basic face turn (face 0..5) to a cubie, in place, reusing
// module scratch buffers so table generation does not allocate per turn.
const SCR_CP: number[] = new Array(8);
const SCR_CO: number[] = new Array(8);
const SCR_EP: number[] = new Array(12);
const SCR_EO: number[] = new Array(12);
function turnFace(c: Cubie, face: number): void {
  for (let i = 0; i < 8; i++) {
    const s: number = BASIC_CP[face][i];
    SCR_CP[i] = c.cp[s];
    SCR_CO[i] = (c.co[s] + BASIC_CO[face][i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    const s: number = BASIC_EP[face][i];
    SCR_EP[i] = c.ep[s];
    SCR_EO[i] = (c.eo[s] + BASIC_EO[face][i]) % 2;
  }
  for (let i = 0; i < 8; i++) { c.cp[i] = SCR_CP[i]; c.co[i] = SCR_CO[i]; }
  for (let i = 0; i < 12; i++) { c.ep[i] = SCR_EP[i]; c.eo[i] = SCR_EO[i]; }
}

// Apply move number m (face*3+power, power 0=quarter, 1=half, 2=anti-quarter).
export function applyMove(c: Cubie, m: number): void {
  const face: number = (m / 3) | 0;
  const reps: number = (m % 3) + 1;
  for (let k = 0; k < reps; k++) turnFace(c, face);
}

export function applyMoves(c: Cubie, moves: number[]): void {
  for (let i = 0; i < moves.length; i++) applyMove(c, moves[i]);
}

export function moveNumber(name: string): number {
  const f: number = FACES.indexOf(name[0]);
  if (f < 0) return -1;
  if (name.length === 1) return f * 3;
  if (name === FACES[f] + "2") return f * 3 + 1;
  if (name === FACES[f] + "'") return f * 3 + 2;
  return -1;
}

// ---- facelet parsing (Kociemba order U,R,F,D,L,B, 9 facelets per face) ----
const FL = (face: string, n: number): number => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET: number[][] = [
  [FL("U", 9), FL("R", 1), FL("F", 3)], [FL("U", 7), FL("F", 1), FL("L", 3)],
  [FL("U", 1), FL("L", 1), FL("B", 3)], [FL("U", 3), FL("B", 1), FL("R", 3)],
  [FL("D", 3), FL("F", 9), FL("R", 7)], [FL("D", 1), FL("L", 9), FL("F", 7)],
  [FL("D", 7), FL("B", 9), FL("L", 7)], [FL("D", 9), FL("R", 9), FL("B", 7)],
];
const EDGE_FACELET: number[][] = [
  [FL("U", 6), FL("R", 2)], [FL("U", 8), FL("F", 2)], [FL("U", 4), FL("L", 2)], [FL("U", 2), FL("B", 2)],
  [FL("D", 6), FL("R", 8)], [FL("D", 2), FL("F", 8)], [FL("D", 4), FL("L", 8)], [FL("D", 8), FL("B", 8)],
  [FL("F", 6), FL("R", 4)], [FL("F", 4), FL("L", 6)], [FL("B", 6), FL("L", 4)], [FL("B", 4), FL("R", 6)],
];
const CORNER_COLOR: string[] = ["URF", "UFL", "ULB", "UBR", "DFR", "DLF", "DBL", "DRB"];
const EDGE_COLOR: string[] = ["UR", "UF", "UL", "UB", "DR", "DF", "DL", "DB", "FR", "FL", "BL", "BR"];

export function parseFacelets(s: string): Cubie | null {
  if (typeof s !== "string" || s.length !== 54) return null;
  for (let i = 0; i < 54; i++) if (FACES.indexOf(s[i]) < 0) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c: Cubie = solvedCubie();
  const seenC: boolean[] = new Array(8).fill(false);
  for (let i = 0; i < 8; i++) {
    let ori: number = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== "U" && s[CORNER_FACELET[i][ori]] !== "D") ori++;
    if (ori === 3) return null;
    const a: string = s[CORNER_FACELET[i][ori]];
    const b: string = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const d: string = s[CORNER_FACELET[i][(ori + 2) % 3]];
    let j: number = -1;
    for (let k = 0; k < 8; k++) if (CORNER_COLOR[k][0] === a && CORNER_COLOR[k][1] === b && CORNER_COLOR[k][2] === d) j = k;
    if (j < 0 || seenC[j]) return null;
    seenC[j] = true;
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE: boolean[] = new Array(12).fill(false);
  for (let i = 0; i < 12; i++) {
    const a: string = s[EDGE_FACELET[i][0]];
    const b: string = s[EDGE_FACELET[i][1]];
    let j: number = -1;
    let o: number = 0;
    for (let k = 0; k < 12; k++) if (EDGE_COLOR[k][0] === a && EDGE_COLOR[k][1] === b) j = k;
    if (j < 0) {
      for (let k = 0; k < 12; k++) if (EDGE_COLOR[k][0] === b && EDGE_COLOR[k][1] === a) j = k;
      o = 1;
    }
    if (j < 0 || seenE[j]) return null;
    seenE[j] = true;
    c.ep[i] = j;
    c.eo[i] = o;
  }
  return c;
}

export function toFacelets(c: Cubie): string {
  const out: string[] = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  return out.join("");
}

// ---- Kociemba coordinates ----
const CNK_CACHE: number[][] = [];
for (let i = 0; i < 13; i++) { CNK_CACHE.push(new Array(13).fill(-1)); }
function cnk(n: number, k: number): number {
  if (n < k || k < 0) return 0;
  if (k > n - k) k = n - k;
  if (CNK_CACHE[n][k] >= 0) return CNK_CACHE[n][k];
  let s: number = 1;
  for (let i = n, j = 1; i > n - k; i--, j++) { s *= i; s /= j; }
  CNK_CACHE[n][k] = s;
  return s;
}
const FACT: number[] = [1, 1, 2, 6, 24, 120, 720, 5040, 40320, 362880, 3628800, 39916800, 479001600];
function fact(n: number): number { return FACT[n]; }
const OUR_SCR: number[] = new Array(12);

function twistOf(c: Cubie): number {
  let v: number = 0;
  for (let i = 0; i < 7; i++) v = 3 * v + c.co[i];
  return v;
}
function flipOf(c: Cubie): number {
  let v: number = 0;
  for (let i = 0; i < 11; i++) v = 2 * v + c.eo[i];
  return v;
}
function setTwist(c: Cubie, v: number): void {
  let parity: number = 0;
  for (let i = 6; i >= 0; i--) { const o: number = v % 3; v = (v / 3) | 0; c.co[i] = o; parity += o; }
  c.co[7] = (3 - (parity % 3)) % 3;
}
function setFlip(c: Cubie, v: number): void {
  let parity: number = 0;
  for (let i = 10; i >= 0; i--) { const o: number = v % 2; v = (v / 2) | 0; c.eo[i] = o; parity += o; }
  c.eo[11] = (2 - (parity % 2)) % 2;
}

// Generic permutation coordinate for the cubies start..end (inclusive) of
// the corners (corners=true, 8 positions) or edges (12 positions).
// index = comb * k! + perm, where comb selects which positions hold the
// tracked cubies (combinatorial number system) and perm orders them.
// fromEnd=true uses the reversed numbering (used for the FR..BR edges).
type PermCoord = { corners: boolean; start: number; end: number; fromEnd: boolean; size: number };
function permCoord(corners: boolean, start: number, end: number, fromEnd: boolean): PermCoord {
  const k: number = end - start + 1;
  const n: number = corners ? 8 : 12;
  return { corners, start, end, fromEnd, size: cnk(n, k) * fact(k) };
}
function permGet(p: PermCoord, c: Cubie): number {
  const perm: number[] = p.corners ? c.cp : c.ep;
  const n: number = p.corners ? 8 : 12;
  const k: number = p.end - p.start + 1;
  const our: number[] = OUR_SCR;
  for (let i = 0; i < k; i++) our[i] = -1;
  let a: number = 0;
  let x: number = 0;
  if (p.fromEnd) {
    for (let j = n - 1; j >= 0; j--) {
      if (perm[j] >= p.start && perm[j] <= p.end) { a += cnk(n - 1 - j, x + 1); our[k - 1 - x] = perm[j]; x++; }
    }
  } else {
    for (let j = 0; j < n; j++) {
      if (perm[j] >= p.start && perm[j] <= p.end) { a += cnk(j, x + 1); our[x] = perm[j]; x++; }
    }
  }
  let b: number = 0;
  for (let j = k - 1; j >= 0; j--) {
    let cnt: number = 0;
    while (our[j] !== p.start + j) {
      const t: number = our[0];
      for (let i = 0; i < j; i++) our[i] = our[i + 1];
      our[j] = t;
      cnt++;
    }
    b = (j + 1) * b + cnt;
  }
  return a * fact(k) + b;
}
function permSet(p: PermCoord, c: Cubie, index: number): void {
  const perm: number[] = p.corners ? c.cp : c.ep;
  const n: number = p.corners ? 8 : 12;
  const k: number = p.end - p.start + 1;
  const our: number[] = OUR_SCR;
  for (let i = 0; i < k; i++) our[i] = p.start + i;
  let b: number = index % fact(k);
  let a: number = (index / fact(k)) | 0;
  for (let j = 1; j < k; j++) {
    let r: number = b % (j + 1);
    b = (b / (j + 1)) | 0;
    while (r > 0) {
      const t: number = our[j];
      for (let i = j; i > 0; i--) our[i] = our[i - 1];
      our[0] = t;
      r--;
    }
  }
  for (let i = 0; i < n; i++) perm[i] = -1;
  let x: number = k - 1;
  if (p.fromEnd) {
    for (let j = 0; j < n; j++) {
      const cc: number = cnk(n - 1 - j, x + 1);
      if (a - cc >= 0) { perm[j] = our[k - 1 - x]; a -= cc; x--; }
    }
  } else {
    for (let j = n - 1; j >= 0; j--) {
      const cc: number = cnk(j, x + 1);
      if (a - cc >= 0) { perm[j] = our[x]; a -= cc; x--; }
    }
  }
}

const COORD_FRtoBR: PermCoord = permCoord(false, 8, 11, true);
const COORD_URFtoDLF: PermCoord = permCoord(true, 0, 5, false);
const COORD_URtoDF: PermCoord = permCoord(false, 0, 5, false);
const COORD_URtoUL: PermCoord = permCoord(false, 0, 2, false);
const COORD_UBtoDF: PermCoord = permCoord(false, 3, 5, false);

function cornerParity(c: Cubie): number {
  let s: number = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (c.cp[j] > c.cp[i]) s++;
  return s % 2;
}

// ---- move tables and pruning tables (built once, at runtime, by BFS) ----
const N_TWIST: number = 2187;
const N_FLIP: number = 2048;
const N_SLICE1: number = 495;
const N_SLICE2: number = 24;

type Tables = {
  twist: Int32Array; flip: Int32Array; fr: Int32Array; urf: Int32Array;
  urtodf: Int32Array; urtoul: Int32Array; ubtodf: Int32Array; merge: Int32Array;
  sliceTwist: Uint8Array; sliceFlip: Uint8Array; sliceUrfParity: Uint8Array; sliceUrtodfParity: Uint8Array;
};
let TABLES: Tables | null = null;

function buildTwistTable(): Int32Array {
  const t: Int32Array = new Int32Array(N_TWIST * 18);
  const c: Cubie = solvedCubie();
  for (let i = 0; i < N_TWIST; i++) {
    setTwist(c, i);
    for (let f = 0; f < 6; f++) {
      for (let p = 0; p < 3; p++) { turnFace(c, f); t[i * 18 + f * 3 + p] = twistOf(c); }
      turnFace(c, f);
    }
  }
  return t;
}
function buildFlipTable(): Int32Array {
  const t: Int32Array = new Int32Array(N_FLIP * 18);
  const c: Cubie = solvedCubie();
  for (let i = 0; i < N_FLIP; i++) {
    setFlip(c, i);
    for (let f = 0; f < 6; f++) {
      for (let p = 0; p < 3; p++) { turnFace(c, f); t[i * 18 + f * 3 + p] = flipOf(c); }
      turnFace(c, f);
    }
  }
  return t;
}
function buildPermTable(p: PermCoord, size: number): Int32Array {
  const t: Int32Array = new Int32Array(size * 18);
  const c: Cubie = solvedCubie();
  for (let i = 0; i < size; i++) {
    permSet(p, c, i);
    for (let f = 0; f < 6; f++) {
      for (let pw = 0; pw < 3; pw++) { turnFace(c, f); t[i * 18 + f * 3 + pw] = permGet(p, c); }
      turnFace(c, f);
    }
  }
  return t;
}

function pruneBfs(size: number, moves: number[], next: (i: number, m: number) => number): Uint8Array {
  const table: Uint8Array = new Uint8Array(size).fill(255);
  const queue: Int32Array = new Int32Array(size);
  table[0] = 0;
  queue[0] = 0;
  let head: number = 0;
  let tail: number = 1;
  while (head < tail) {
    const i: number = queue[head++];
    const d: number = table[i] + 1;
    for (let k = 0; k < moves.length; k++) {
      const j: number = next(i, moves[k]);
      if (table[j] === 255) { table[j] = d; queue[tail++] = j; }
    }
  }
  return table;
}

const MOVES2: number[] = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2: boolean[] = new Array(18).fill(false);
for (let i = 0; i < MOVES2.length; i++) IN_MOVES2[MOVES2[i]] = true;
const ALL_MOVES: number[] = [];
for (let i = 0; i < 18; i++) ALL_MOVES.push(i);

// Allowed next moves after a move of face `last` (6 = start): no same face,
// and opposite faces only in the order U->D, R->L, F->B.
function nextMoves(last: number, phase2: boolean): number[] {
  const src: number[] = phase2 ? MOVES2 : ALL_MOVES;
  const out: number[] = [];
  for (let k = 0; k < src.length; k++) {
    const face: number = (src[k] / 3) | 0;
    if (last === 6 || (face !== last && face !== last - 3)) out.push(src[k]);
  }
  return out;
}
const NEXT1: number[][] = [];
const NEXT2: number[][] = [];
for (let last = 0; last < 7; last++) { NEXT1.push(nextMoves(last, false)); NEXT2.push(nextMoves(last, true)); }

function initTables(): Tables {
  if (TABLES !== null) return TABLES;
  const twist: Int32Array = buildTwistTable();
  const flip: Int32Array = buildFlipTable();
  const fr: Int32Array = buildPermTable(COORD_FRtoBR, COORD_FRtoBR.size);
  const urf: Int32Array = buildPermTable(COORD_URFtoDLF, COORD_URFtoDLF.size);
  // URtoDF is only used inside G1, where the UR..DF edges sit in the U/D
  // layer, so only its first 20160 indices (combination part < 28) occur;
  // the full 665280-index space is never built.
  const urtodf: Int32Array = buildPermTable(COORD_URtoDF, 20160);
  const urtoul: Int32Array = buildPermTable(COORD_URtoUL, COORD_URtoUL.size);
  const ubtodf: Int32Array = buildPermTable(COORD_UBtoDF, COORD_UBtoDF.size);
  const merge: Int32Array = new Int32Array(336 * 336).fill(-1);
  const ca: Cubie = solvedCubie();
  const cb: Cubie = solvedCubie();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      permSet(COORD_URtoUL, ca, x);
      permSet(COORD_UBtoDF, cb, y);
      let bad: boolean = false;
      for (let i = 0; i < 12; i++) {
        if (ca.ep[i] !== -1) {
          if (cb.ep[i] !== -1) { bad = true; break; }
          cb.ep[i] = ca.ep[i];
        }
      }
      if (!bad) merge[x * 336 + y] = permGet(COORD_URtoDF, cb);
    }
  }
  const sliceTwist: Uint8Array = pruneBfs(N_TWIST * N_SLICE1, ALL_MOVES, (i: number, m: number): number => {
    const s: number = i % N_SLICE1;
    const tw: number = (i / N_SLICE1) | 0;
    const ns: number = (fr[(s * 24) * 18 + m] / 24) | 0;
    return twist[tw * 18 + m] * N_SLICE1 + ns;
  });
  const sliceFlip: Uint8Array = pruneBfs(N_FLIP * N_SLICE1, ALL_MOVES, (i: number, m: number): number => {
    const s: number = i % N_SLICE1;
    const fl: number = (i / N_SLICE1) | 0;
    const ns: number = (fr[(s * 24) * 18 + m] / 24) | 0;
    return flip[fl * 18 + m] * N_SLICE1 + ns;
  });
  const parityAfter = (parity: number, m: number): number => parity ^ ((m % 3) === 1 ? 0 : 1);
  const sliceUrfParity: Uint8Array = pruneBfs(20160 * N_SLICE2 * 2, MOVES2, (i: number, m: number): number => {
    const parity: number = i % 2;
    const s2: number = ((i / 2) | 0) % N_SLICE2;
    const u: number = (i / 2 / N_SLICE2) | 0;
    return (urf[u * 18 + m] * N_SLICE2 + fr[s2 * 18 + m]) * 2 + parityAfter(parity, m);
  });
  const sliceUrtodfParity: Uint8Array = pruneBfs(20160 * N_SLICE2 * 2, MOVES2, (i: number, m: number): number => {
    const parity: number = i % 2;
    const s2: number = ((i / 2) | 0) % N_SLICE2;
    const u: number = (i / 2 / N_SLICE2) | 0;
    return (urtodf[u * 18 + m] * N_SLICE2 + fr[s2 * 18 + m]) * 2 + parityAfter(parity, m);
  });
  TABLES = { twist, flip, fr, urf, urtodf, urtoul, ubtodf, merge, sliceTwist, sliceFlip, sliceUrfParity, sliceUrtodfParity };
  return TABLES;
}

// ---- the search: IDA* phase 1 into G1, then IDA* phase 2 inside G1 ----
const MAX_LEN: number = 24;
const MAX_D1: number = 12;

export let lastNodes: number = 0;

// Deterministic phase-1 move orderings: cyclic rotations of the 18-move
// list (face rotations, then power rotations) plus the reversed list.
// Different orderings make the DFS find genuinely different phase-1
// solutions, which is what shortens the total.
function makeOrders(n: number): number[][] {
  const base: number[] = ALL_MOVES.slice();
  const out: number[][] = [base.slice()];
  // Deterministic Fisher-Yates shuffles from a fixed-seed LCG (no clock,
  // no Math.random): each ordering samples phase-1 solutions differently.
  for (let i = 1; i < n; i++) {
    let s: number = (0x12345678 + i * 0x9e3779b9) >>> 0;
    const arr: number[] = base.slice();
    for (let k = arr.length - 1; k > 0; k--) {
      s = ((s * 1664525 + 1013904223) >>> 0);
      const j: number = s % (k + 1);
      const t: number = arr[k]; arr[k] = arr[j]; arr[j] = t;
    }
    out.push(arr);
  }
  return out;
}
function nextFromOrder(order: number[]): number[][] {
  const out: number[][] = [];
  for (let last = 0; last < 7; last++) {
    const arr: number[] = [];
    for (let k = 0; k < order.length; k++) {
      const face: number = (order[k] / 3) | 0;
      if (last === 6 || (face !== last && face !== last - 3)) arr.push(order[k]);
    }
    out.push(arr);
  }
  return out;
}

export function solveBest(facelets: string, nodeBudget: number, maxP1: number, orderCount: number, lenCap: number): string[] {
  const start: Cubie | null = parseFacelets(facelets);
  if (start === null) return [];
  if (isSolved(start)) return [];
  if (!(nodeBudget > 0)) return [];
  const T: Tables = initTables();
  const flip0: number = flipOf(start);
  const twist0: number = twistOf(start);
  const fr0: number = permGet(COORD_FRtoBR, start);
  const slice0: number = (fr0 / 24) | 0;
  const parity0: number = cornerParity(start);
  const urf0: number = permGet(COORD_URFtoDLF, start);
  const urtoul0: number = permGet(COORD_URtoUL, start);
  const ubtodf0: number = permGet(COORD_UBtoDF, start);

  const path: number[] = new Array(64).fill(0);
  let nodes: number = 0;
  let stop: boolean = false;
  let best: number[] | null = null;
  let bestLen: number = lenCap > 0 && lenCap <= MAX_LEN ? lenCap : MAX_LEN + 1;
  let p1Count: number = 0;
  let curNext1: number[][] = NEXT1;

  const dist1 = (flip: number, twist: number, slice: number): number => {
    const a: number = T.sliceFlip[flip * N_SLICE1 + slice];
    const b: number = T.sliceTwist[twist * N_SLICE1 + slice];
    return a > b ? a : b;
  };
  const dist2 = (urtodf: number, urf: number, slice2: number, parity: number): number => {
    const a: number = T.sliceUrtodfParity[(urtodf * N_SLICE2 + slice2) * 2 + parity];
    const b: number = T.sliceUrfParity[(urf * N_SLICE2 + slice2) * 2 + parity];
    return a > b ? a : b;
  };
  const parityAfter = (parity: number, m: number): number => parity ^ ((m % 3) === 1 ? 0 : 1);

  function phase2(depth: number, togo: number, urtodf: number, urf: number, slice2: number, parity: number, last: number): boolean {
    if (++nodes > nodeBudget) { stop = true; return false; }
    if (togo === 0) return dist2(urtodf, urf, slice2, parity) === 0;
    if (dist2(urtodf, urf, slice2, parity) > togo) return false;
    const next: number[] = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m: number = next[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, T.urtodf[urtodf * 18 + m], T.urf[urf * 18 + m], T.fr[slice2 * 18 + m], parityAfter(parity, m), (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1: number): void {
    let urf: number = urf0;
    let fr: number = fr0;
    let parity: number = parity0;
    let urtoul: number = urtoul0;
    let ubtodf: number = ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m: number = path[i];
      urf = T.urf[urf * 18 + m];
      fr = T.fr[fr * 18 + m];
      parity = parityAfter(parity, m);
      urtoul = T.urtoul[urtoul * 18 + m];
      ubtodf = T.ubtodf[ubtodf * 18 + m];
    }
    const urtodf: number = T.merge[urtoul * 336 + ubtodf];
    if (urtodf < 0) return;
    const slice2: number = fr % 24;
    const last: number = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min: number = dist2(urtodf, urf, slice2, parity);
    if (d1 + d2min >= bestLen) return;
    const d2cap: number = bestLen - 1 - d1;
    for (let d2: number = d2min; d2 <= d2cap; d2++) {
      if (phase2(d1, d2, urtodf, urf, slice2, parity, last)) {
        best = path.slice(0, d1 + d2);
        bestLen = d1 + d2;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth: number, togo: number, flip: number, twist: number, slice: number, last: number): boolean {
    if (++nodes > nodeBudget) { stop = true; return true; }
    if (togo === 0) {
      if (dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) {
        startPhase2(depth);
        p1Count++;
        if (p1Count >= maxP1) return true;
      }
      return false;
    }
    if (dist1(flip, twist, slice) > togo) return false;
    const next: number[] = curNext1[last];
    for (let k = 0; k < next.length; k++) {
      const m: number = next[k];
      path[depth] = m;
      if (phase1(depth + 1, togo - 1, T.flip[flip * 18 + m], T.twist[twist * 18 + m], (T.fr[(slice * 24) * 18 + m] / 24) | 0, (m / 3) | 0)) return true;
      if (stop) return true;
    }
    return false;
  }

  const orders: number[][] = makeOrders(orderCount < 1 ? 1 : orderCount);
  for (let oi = 0; oi < orders.length && !stop; oi++) {
    curNext1 = nextFromOrder(orders[oi]);
    for (let d1: number = 0; d1 <= MAX_D1 && !stop; d1++) {
      if (best !== null && d1 >= bestLen) break;
      p1Count = 0;
      phase1(0, d1, flip0, twist0, slice0, 6);
    }
  }
  lastNodes = nodes;
  if (best === null) return [];
  // Verify by replaying the solution on the parsed cube before returning it.
  const check: Cubie = parseFacelets(facelets) as Cubie;
  applyMoves(check, best);
  if (!isSolved(check)) return [];
  return best.map((m: number): string => MOVE_NAMES[m]);
}

export function solve(facelets: string, nodeBudget: number): string[] {
  return solveBest(facelets, nodeBudget, 1, 1, 0);
}

// ---- whole-cube rotations: solve under a different U/D axis ----
// Facelet 3D coordinates (Kociemba layout): for each of the 54 facelets,
// its position (x,y,z) and outward normal, from the standard net.
const FL_COORDS: number[][] = [];
const FL_NORMALS: number[][] = [];
{
  const put = (face: number, r: number, c: number, x: number, y: number, z: number, nx: number, ny: number, nz: number): void => {
    FL_COORDS[face * 9 + r * 3 + c] = [x, y, z];
    FL_NORMALS[face * 9 + r * 3 + c] = [nx, ny, nz];
  };
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    put(0, r, c, c - 1, 1, r - 1, 0, 1, 0);       // U
    put(1, r, c, 1, 1 - r, 1 - c, 1, 0, 0);       // R
    put(2, r, c, c - 1, 1 - r, 1, 0, 0, 1);       // F
    put(3, r, c, c - 1, -1, 1 - r, 0, -1, 0);     // D
    put(4, r, c, -1, 1 - r, c - 1, -1, 0, 0);     // L
    put(5, r, c, 1 - c, 1 - r, -1, 0, 0, -1);     // B
  }
}
type Vec3 = (x: number, y: number, z: number) => number[];
const AXIS_T: Vec3[] = [
  (x, y, z) => [x, y, z],
  (x, y, z) => [y, -x, z],   // old R becomes new U
  (x, y, z) => [x, z, -y],   // old F becomes new U
];
// Rotate a facelet string by transform T (old sticker positions -> new).
export function rotateFacelets(s: string, axis: number): string {
  const T: Vec3 = AXIS_T[axis];
  const out: string[] = new Array(54);
  for (let i = 0; i < 54; i++) {
    const p: number[] = FL_COORDS[i];
    const n: number[] = FL_NORMALS[i];
    // Destination (p,n) is filled by the sticker that T moves there:
    // source position/normal is T^-1(p), T^-1(n). T is a rotation, so
    // T^-1 is the transpose; recover it by inverting via the lookup:
    // find source index whose T-image equals (p,n).
    let src: number = -1;
    for (let j = 0; j < 54; j++) {
      const q: number[] = FL_COORDS[j];
      const m: number[] = FL_NORMALS[j];
      const tq: number[] = T(q[0], q[1], q[2]);
      const tm: number[] = T(m[0], m[1], m[2]);
      if (tq[0] === p[0] && tq[1] === p[1] && tq[2] === p[2] && tm[0] === n[0] && tm[1] === n[1] && tm[2] === n[2]) { src = j; break; }
    }
    out[i] = s[src];
  }
  return out.join("");
}
// For a move on the rotated cube, the face it turns in the original cube.
function oldFaceForNew(axis: number, newFace: number): number {
  const T: Vec3 = AXIS_T[axis];
  const n: number[] = FL_NORMALS[newFace * 9 + 4];
  for (let f = 0; f < 6; f++) {
    const m: number[] = FL_NORMALS[f * 9 + 4];
    const tm: number[] = T(m[0], m[1], m[2]);
    if (tm[0] === n[0] && tm[1] === n[1] && tm[2] === n[2]) return f;
  }
  return newFace;
}
export function mapMovesBack(moves: string[], axis: number): string[] {
  if (axis === 0) return moves;
  return moves.map((mv: string): string => {
    const f: number = FACES.indexOf(mv[0]);
    return FACES[oldFaceForNew(axis, f)] + mv.slice(1);
  });
}
// Solve under each of the first `axes` U/D axes; keep the shortest
// verified total (verified on the original cube after mapping back).
export function solveAxes(facelets: string, nodeBudget: number, maxP1: number, orderCount: number, axes: number): string[] {
  let best: string[] | null = null;
  for (let a = 0; a < axes; a++) {
    const rot: string = rotateFacelets(facelets, a);
    const cap: number = best === null ? 0 : best.length;
    const got: string[] = solveBest(rot, nodeBudget, maxP1, orderCount, cap);
    if (got.length === 0) continue;
    const back: string[] = mapMovesBack(got, a);
    const check: Cubie | null = parseFacelets(facelets);
    if (check === null) continue;
    applyMoves(check, back.map((m: string): number => moveNumber(m)));
    if (!isSolved(check)) continue;
    if (best === null || back.length < best.length) best = back;
  }
  return best === null ? [] : best;
}

// ---- entry point: solve every cube in the input directory ----
// Fixed work budgets only (no clock, no randomness): each cube is solved
// under 3 U/D axes, 6 deterministic phase-1 move orderings, up to 500
// phase-1 solutions per depth, with a shared 2e9 node budget per call.
// Local practice run: ~10 s for 10 cubes (limit is 60 s for the set).
const INPUT_DIR: string = process.env.MAKEFUN_INPUT_DIR ?? "/input";
const OUTPUT_DIR: string = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
const NODE_BUDGET: number = 2000000000;
const MAX_P1: number = 500;
const ORDER_COUNT: number = 6;
const AXES: number = 3;

for (const id of readdirSync(INPUT_DIR).sort()) {
  const facelets: string = readFileSync(join(INPUT_DIR, id, "cube.txt"), "utf8").trim();
  const moves: string[] = solveAxes(facelets, NODE_BUDGET, MAX_P1, ORDER_COUNT, AXES);
  mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
  writeFileSync(join(OUTPUT_DIR, id, "solution.txt"), moves.join(" ") + "\n");
}
