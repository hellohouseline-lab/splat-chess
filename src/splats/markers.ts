import * as THREE from "three";
import type { PackedSplats } from "@sparkjsdev/spark";
import { SQUARE } from "../config";
import { SplatBuilder } from "./builder";

const UP = new THREE.Vector3(0, 1, 0);
const LIFT = 0.0016; // markers float just above the board so they always draw on top of it

/** A soft glowing dot: "you can move here". */
export function dotSplats(): PackedSplats {
  const b = new SplatBuilder();
  b.disc(new THREE.Vector3(0, LIFT, 0), UP, SQUARE * 0.16, new THREE.Color(1, 0.78, 0.32), 0.45);
  b.disc(new THREE.Vector3(0, LIFT + 0.0002, 0), UP, SQUARE * 0.085, new THREE.Color(1, 0.88, 0.55), 0.85);
  b.disc(new THREE.Vector3(0, LIFT + 0.0004, 0), UP, SQUARE * 0.04, new THREE.Color(1, 0.97, 0.85), 1);
  return b.build();
}

/** A ring around a piece: "you can take this". */
export function ringSplats(): PackedSplats {
  const b = new SplatBuilder();
  const n = 48;
  const col = new THREE.Color(1, 0.75, 0.3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = SQUARE * 0.43;
    b.disc(new THREE.Vector3(Math.cos(a) * r, LIFT, Math.sin(a) * r), UP, SQUARE * 0.03, col, 0.85);
  }
  return b.build();
}

/** A see-through wash of colour over one square. */
export function squareTintSplats(color: THREE.Color, opacity: number): PackedSplats {
  const b = new SplatBuilder();
  const n = 10;
  const step = SQUARE / n;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const x = -SQUARE / 2 + (i + 0.5) * step;
      const z = -SQUARE / 2 + (j + 0.5) * step;
      b.disc(new THREE.Vector3(x, LIFT * 0.6, z), UP, step * 0.62, color, opacity);
    }
  }
  return b.build();
}

/** A red glow under a king in check. */
export function checkGlowSplats(): PackedSplats {
  const b = new SplatBuilder();
  const col = new THREE.Color(1, 0.16, 0.08);
  // A wide glow plus a ring, so it shows around the king's base rather than hiding under it.
  b.disc(new THREE.Vector3(0, LIFT, 0), UP, SQUARE * 0.36, col, 0.5);
  const n = 56;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = SQUARE * 0.45;
    b.disc(new THREE.Vector3(Math.cos(a) * r, LIFT + 0.0002, Math.sin(a) * r), UP, SQUARE * 0.04, new THREE.Color(1, 0.3, 0.18), 0.9);
  }
  return b.build();
}
