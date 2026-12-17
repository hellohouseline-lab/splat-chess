import * as THREE from "three";
import type { PackedSplats } from "@sparkjsdev/spark";
import { PIECE_SPLAT_SPACING, SQUARE } from "../config";
import { type Finish, SplatBuilder, seededRandom, shade } from "./builder";

export type PieceType = "p" | "n" | "b" | "r" | "q" | "k";
export type PieceColor = "w" | "b";

/** Height and base radius of each piece, in squares. Used for clicking and shadows. */
export const PIECE_SIZE: Record<PieceType, { height: number; radius: number }> = {
  p: { height: 0.78, radius: 0.3 },
  r: { height: 0.95, radius: 0.32 },
  n: { height: 1.08, radius: 0.33 },
  b: { height: 1.16, radius: 0.31 },
  q: { height: 1.41, radius: 0.36 },
  k: { height: 1.64, radius: 0.38 },
};

const FINISH: Record<PieceColor, Finish> = {
  // boxwood
  w: { base: new THREE.Color(0.93, 0.85, 0.7), gloss: 0.26, rim: new THREE.Color(0.1, 0.09, 0.07) },
  // ebony
  b: { base: new THREE.Color(0.2, 0.15, 0.115), gloss: 0.42, rim: new THREE.Color(0.17, 0.14, 0.12) },
};

type Pt = [number, number]; // [radius, height] in squares

function arc(cy: number, rad: number, fromDeg: number, toDeg: number, steps: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = ((fromDeg + ((toDeg - fromDeg) * i) / steps) * Math.PI) / 180;
    out.push([Math.max(0, rad * Math.cos(a)), cy + rad * Math.sin(a)]);
  }
  return out;
}

// Staunton-style silhouettes, traced bottom to top.
const PROFILES: Record<Exclude<PieceType, "n">, Pt[]> = {
  p: [
    [0.3, 0], [0.3, 0.045], [0.27, 0.075], [0.285, 0.095], [0.25, 0.125], [0.18, 0.16],
    [0.13, 0.23], [0.105, 0.37], [0.18, 0.4], [0.18, 0.44], [0.09, 0.47],
    ...arc(0.615, 0.155, -68, 90, 16),
  ],
  r: [
    [0.32, 0], [0.32, 0.05], [0.29, 0.08], [0.305, 0.105], [0.26, 0.14], [0.2, 0.2],
    [0.185, 0.56], [0.25, 0.6], [0.25, 0.635], [0.215, 0.665], [0.235, 0.7], [0.235, 0.95],
    [0.175, 0.95], [0.175, 0.87], [0, 0.87],
  ],
  b: [
    [0.31, 0], [0.31, 0.05], [0.28, 0.08], [0.295, 0.105], [0.25, 0.14], [0.17, 0.19],
    [0.125, 0.27], [0.1, 0.54], [0.19, 0.575], [0.19, 0.615], [0.1, 0.645], [0.165, 0.675],
    [0.1, 0.705], [0.135, 0.74], [0.165, 0.8], [0.17, 0.86], [0.155, 0.93], [0.11, 1.0],
    [0.06, 1.04], [0.035, 1.06],
    ...arc(1.105, 0.05, -55, 90, 8),
  ],
  q: [
    [0.36, 0], [0.36, 0.055], [0.325, 0.09], [0.34, 0.115], [0.29, 0.155], [0.21, 0.21],
    [0.15, 0.3], [0.115, 0.7], [0.21, 0.735], [0.21, 0.775], [0.12, 0.81], [0.18, 0.845],
    [0.12, 0.88], [0.13, 0.95], [0.17, 1.06], [0.215, 1.16], [0.225, 1.2], [0.19, 1.215],
    [0.15, 1.22], [0.11, 1.255], [0.06, 1.285], [0.035, 1.3],
    ...arc(1.35, 0.06, -55, 90, 8),
  ],
  k: [
    [0.38, 0], [0.38, 0.06], [0.34, 0.095], [0.355, 0.12], [0.3, 0.165], [0.22, 0.22],
    [0.16, 0.32], [0.125, 0.78], [0.225, 0.815], [0.225, 0.855], [0.13, 0.89], [0.195, 0.925],
    [0.13, 0.96], [0.14, 1.03], [0.18, 1.13], [0.225, 1.22], [0.23, 1.26], [0.19, 1.275],
    [0.14, 1.29], [0.11, 1.32], [0.06, 1.34], [0, 1.345],
  ],
};

const KNIGHT_BASE: Pt[] = [
  [0.33, 0], [0.33, 0.05], [0.3, 0.08], [0.315, 0.105], [0.27, 0.14], [0.24, 0.18], [0.24, 0.21], [0, 0.21],
];

/** Decides per point whether to skip it (null) or darken it (factor). Coordinates in squares. */
type Decorate = (pS: THREE.Vector3, theta: number) => number | null;

const h = PIECE_SPLAT_SPACING;

function occlusion(y: number): number {
  const t = Math.min(1, Math.max(0, y / (0.12 * SQUARE)));
  return 0.55 + 0.45 * t * t * (3 - 2 * t);
}

/** Spins a silhouette around the vertical axis and covers the surface in splats. */
function lathe(b: SplatBuilder, profile: Pt[], finish: Finish, rand: () => number, decorate?: Decorate): void {
  const pts = profile.map(([r, y]) => [r * SQUARE, y * SQUARE] as Pt);
  const segN: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const dr = pts[i + 1][0] - pts[i][0];
    const dy = pts[i + 1][1] - pts[i][1];
    const len = Math.hypot(dr, dy) || 1;
    segN.push([dy / len, -dr / len]);
  }
  const vertN: Pt[] = pts.map((_, i) => {
    const a = segN[Math.max(0, i - 1)];
    const c = segN[Math.min(segN.length - 1, i)];
    const nr = a[0] + c[0];
    const ny = a[1] + c[1];
    const len = Math.hypot(nr, ny) || 1;
    return [nr / len, ny / len];
  });

  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const pS = new THREE.Vector3();
  const col = new THREE.Color();
  let ring = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [r0, y0] = pts[i];
    const [r1, y1] = pts[i + 1];
    const len = Math.hypot(r1 - r0, y1 - y0);
    const steps = Math.max(1, Math.ceil(len / h));
    for (let k = 0; k < steps; k++, ring++) {
      const t = (k + 0.5) / steps;
      const r = r0 + (r1 - r0) * t;
      const y = y0 + (y1 - y0) * t;
      let nr = vertN[i][0] + (vertN[i + 1][0] - vertN[i][0]) * t;
      let ny = vertN[i][1] + (vertN[i + 1][1] - vertN[i][1]) * t;
      const nl = Math.hypot(nr, ny) || 1;
      nr /= nl;
      ny /= nl;
      const count = r < h * 0.35 ? 1 : Math.max(3, Math.round((2 * Math.PI * r) / h));
      const offset = (ring % 2) * 0.5;
      for (let j = 0; j < count; j++) {
        const theta = ((j + offset) / count) * Math.PI * 2;
        const c = Math.cos(theta);
        const s = Math.sin(theta);
        p.set(r * c, y, r * s);
        n.set(nr * c, ny, nr * s);
        if (count === 1) n.set(0, Math.sign(ny) || 1, 0);
        pS.copy(p).divideScalar(SQUARE);
        const dark = decorate ? decorate(pS, theta) : 1;
        if (dark === null) continue;
        shade(finish, n, occlusion(y) * dark, col);
        col.multiplyScalar(1 + (rand() - 0.5) * 0.07);
        b.disc(p, n, h * 0.62, col);
      }
    }
  }
}

interface Blob {
  c: THREE.Vector3; // centre, squares
  r: THREE.Vector3; // radii, squares
  q: THREE.Quaternion;
  paint?: (pS: THREE.Vector3) => number;
}

function blob(c: [number, number, number], r: [number, number, number], rx = 0, rz = 0, paint?: Blob["paint"]): Blob {
  return {
    c: new THREE.Vector3(...c),
    r: new THREE.Vector3(...r),
    q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)),
    paint,
  };
}

function insideBlob(pS: THREE.Vector3, o: Blob): boolean {
  const d = pS.clone().sub(o.c).applyQuaternion(o.q.clone().invert());
  return (d.x / o.r.x) ** 2 + (d.y / o.r.y) ** 2 + (d.z / o.r.z) ** 2 < 0.96;
}

/** Covers a set of overlapping ellipsoids in splats, skipping the hidden parts inside each other. */
function blobs(b: SplatBuilder, list: Blob[], yaw: number, floorS: number, finish: Finish, rand: () => number): void {
  const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  const golden = Math.PI * (3 - Math.sqrt(5));
  const col = new THREE.Color();
  for (const bl of list) {
    const ax = bl.r.x * SQUARE;
    const ay = bl.r.y * SQUARE;
    const az = bl.r.z * SQUARE;
    const count = Math.ceil(((4 * Math.PI * Math.max(ax * ay, ay * az, ax * az)) / (h * h)) * 1.05);
    for (let i = 0; i < count; i++) {
      const uy = 1 - (2 * (i + 0.5)) / count;
      const rad = Math.sqrt(1 - uy * uy);
      const phi = i * golden;
      const ux = Math.cos(phi) * rad;
      const uz = Math.sin(phi) * rad;
      const pS = new THREE.Vector3(ux * bl.r.x, uy * bl.r.y, uz * bl.r.z).applyQuaternion(bl.q).add(bl.c);
      if (pS.y < floorS) continue;
      if (list.some((o) => o !== bl && insideBlob(pS, o))) continue;
      const n = new THREE.Vector3(ux / bl.r.x, uy / bl.r.y, uz / bl.r.z).applyQuaternion(bl.q).normalize();
      const dark = bl.paint ? bl.paint(pS) : 1;
      const p = pS.clone().multiplyScalar(SQUARE).applyQuaternion(spin);
      n.applyQuaternion(spin);
      shade(finish, n, occlusion(p.y) * dark, col);
      col.multiplyScalar(1 + (rand() - 0.5) * 0.07);
      b.disc(p, n, h * 0.65, col);
    }
  }
}

function spot(pS: THREE.Vector3, at: [number, number, number], radius: number, depth: number): number {
  const d = Math.hypot(pS.x - at[0], pS.y - at[1], pS.z - at[2]);
  if (d > radius) return 1;
  return 1 - depth * (1 - d / radius);
}

function knight(b: SplatBuilder, color: PieceColor, finish: Finish, rand: () => number): void {
  lathe(b, KNIGHT_BASE, finish, rand);
  const eyes = (pS: THREE.Vector3) =>
    Math.min(spot(pS, [0.11, 0.89, 0.09], 0.04, 0.75), spot(pS, [-0.11, 0.89, 0.09], 0.04, 0.75));
  const nostrils = (pS: THREE.Vector3) =>
    Math.min(spot(pS, [0.035, 0.64, 0.33], 0.025, 0.6), spot(pS, [-0.035, 0.64, 0.33], 0.025, 0.6));
  const mane = (pS: THREE.Vector3) => 0.78 + 0.22 * Math.abs(Math.sin(pS.y * 55));
  const parts = [
    blob([0, 0.36, 0.03], [0.19, 0.18, 0.2]), // chest
    blob([0, 0.57, -0.05], [0.145, 0.25, 0.17], -0.38), // neck
    blob([0, 0.86, 0.03], [0.125, 0.125, 0.15], 0.2, 0, eyes), // head
    blob([0, 0.73, 0.21], [0.095, 0.095, 0.17], 0.65, 0, nostrils), // muzzle
    blob([0, 0.7, -0.17], [0.055, 0.27, 0.09], -0.32, 0, mane), // mane
    blob([0.055, 1.0, -0.03], [0.032, 0.075, 0.04], -0.25, -0.2), // ears
    blob([-0.055, 1.0, -0.03], [0.032, 0.075, 0.04], -0.25, 0.2),
  ];
  // Knights face sideways so you can see their profile: White's look left, Black's look right.
  const yaw = color === "w" ? -Math.PI / 2 - 0.3 : Math.PI / 2 + 0.3;
  blobs(b, parts, yaw, 0.2, finish, rand);
}

function box(b: SplatBuilder, centre: THREE.Vector3, size: THREE.Vector3, finish: Finish, rand: () => number, skip?: (p: THREE.Vector3) => boolean): void {
  const col = new THREE.Color();
  const axes: [THREE.Vector3, number, number, number][] = [
    [new THREE.Vector3(1, 0, 0), 0, 1, 2],
    [new THREE.Vector3(-1, 0, 0), 0, 1, 2],
    [new THREE.Vector3(0, 1, 0), 1, 0, 2],
    [new THREE.Vector3(0, -1, 0), 1, 0, 2],
    [new THREE.Vector3(0, 0, 1), 2, 0, 1],
    [new THREE.Vector3(0, 0, -1), 2, 0, 1],
  ];
  const half = size.clone().multiplyScalar(0.5);
  for (const [n, a, u, v] of axes) {
    const nu = Math.max(1, Math.round(size.getComponent(u) / h));
    const nv = Math.max(1, Math.round(size.getComponent(v) / h));
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const p = centre.clone();
        p.setComponent(a, p.getComponent(a) + n.getComponent(a) * half.getComponent(a));
        p.setComponent(u, p.getComponent(u) - half.getComponent(u) + ((i + 0.5) / nu) * size.getComponent(u));
        p.setComponent(v, p.getComponent(v) - half.getComponent(v) + ((j + 0.5) / nv) * size.getComponent(v));
        if (skip?.(p)) continue;
        shade(finish, n, 1, col);
        col.multiplyScalar(1 + (rand() - 0.5) * 0.07);
        b.disc(p, n, h * 0.62, col);
      }
    }
  }
}

function kingCross(b: SplatBuilder, finish: Finish, rand: () => number): void {
  const vC = new THREE.Vector3(0, 1.49, 0).multiplyScalar(SQUARE);
  const vS = new THREE.Vector3(0.075, 0.3, 0.06).multiplyScalar(SQUARE);
  const hC = new THREE.Vector3(0, 1.52, 0).multiplyScalar(SQUARE);
  const hS = new THREE.Vector3(0.25, 0.075, 0.06).multiplyScalar(SQUARE);
  const inside = (p: THREE.Vector3, c: THREE.Vector3, s: THREE.Vector3) =>
    Math.abs(p.x - c.x) < s.x / 2 - 1e-5 && Math.abs(p.y - c.y) < s.y / 2 - 1e-5 && Math.abs(p.z - c.z) < s.z / 2 + 1e-5;
  box(b, vC, vS, finish, rand, (p) => inside(p, hC, hS));
  box(b, hC, hS, finish, rand, (p) => inside(p, vC, vS));
}

/** A soft shadow on the board under the piece, falling away from the light. */
function contactShadow(b: SplatBuilder, type: PieceType): void {
  const { height, radius } = PIECE_SIZE[type];
  const dark = new THREE.Color(0.03, 0.02, 0.015);
  const up = new THREE.Vector3(0, 1, 0);
  b.disc(new THREE.Vector3(0, 0.0012, 0), up, radius * SQUARE * 0.75, dark, 0.5);
  const dir = new THREE.Vector3(0.55, 0, -0.35).normalize();
  const flat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), up);
  const yaw = new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(-dir.z, dir.x));
  const q = yaw.multiply(flat);
  const centre = dir.clone().multiplyScalar(height * SQUARE * 0.35).setY(0.0011);
  const long = radius * SQUARE * 0.7 + height * SQUARE * 0.28;
  b.raw(centre, new THREE.Vector3(long, radius * SQUARE * 0.6, 0.00015), q, dark, 0.3);
}

const cache = new Map<string, PackedSplats>();

/** Splats for one kind of piece. Built once and shared by every copy on the board. */
export function pieceSplats(type: PieceType, color: PieceColor): PackedSplats {
  const key = type + color;
  const hit = cache.get(key);
  if (hit) return hit;

  const b = new SplatBuilder();
  const rand = seededRandom(key.charCodeAt(0) * 31 + key.charCodeAt(1));
  const finish = FINISH[color];
  contactShadow(b, type);

  if (type === "n") {
    knight(b, color, finish, rand);
  } else {
    let decorate: Decorate | undefined;
    if (type === "r") {
      // six battlements around the top
      decorate = (pS, theta) => {
        if (pS.y < 0.855) return 1;
        const f = ((theta / (Math.PI * 2)) * 6 + 0.25) % 1;
        return f < 0.32 ? null : 1;
      };
    } else if (type === "b") {
      // the diagonal cut in the bishop's mitre
      decorate = (pS, theta) => {
        if (pS.y < 0.8 || pS.y > 1.0) return 1;
        const target = Math.PI / 2 + 0.6 + (pS.y - 0.9) * 3;
        const d = Math.atan2(Math.sin(theta - target), Math.cos(theta - target));
        return Math.abs(d) < 0.13 ? 0.22 : 1;
      };
    } else if (type === "q") {
      // the points of the queen's crown
      decorate = (pS, theta) => {
        const r = Math.hypot(pS.x, pS.z);
        if (pS.y < 1.13 || r < 0.14) return 1;
        const allowed = 0.095 * Math.pow(0.5 + 0.5 * Math.cos(theta * 8), 0.7);
        return pS.y - 1.13 > allowed ? null : 1;
      };
    }
    lathe(b, PROFILES[type], finish, rand, decorate);
    if (type === "k") kingCross(b, finish, rand);
  }

  const packed = b.build();
  cache.set(key, packed);
  return packed;
}
