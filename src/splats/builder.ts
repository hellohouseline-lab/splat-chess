import * as THREE from "three";
import { PackedSplats } from "@sparkjsdev/spark";

const Z_AXIS = new THREE.Vector3(0, 0, 1);

/** A small, repeatable random number generator so the scene looks the same every load. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Collects Gaussian splats, then packs them for Spark. Most of the scene is
 * made of flat discs lying on a surface, which is how real splat scans of
 * solid objects end up looking too.
 */
export class SplatBuilder {
  private data: number[] = [];
  count = 0;

  /** A flat round splat lying on a surface with the given normal. */
  disc(
    p: THREE.Vector3,
    normal: THREE.Vector3,
    radius: number,
    color: THREE.Color,
    opacity = 1,
    thickness = 0.00015,
  ): void {
    const q = new THREE.Quaternion().setFromUnitVectors(Z_AXIS, normal.clone().normalize());
    this.raw(p, new THREE.Vector3(radius, radius, thickness), q, color, opacity);
  }

  /** Any splat: centre, per-axis size (standard deviation), rotation, colour. */
  raw(p: THREE.Vector3, scales: THREE.Vector3, q: THREE.Quaternion, color: THREE.Color, opacity = 1): void {
    this.data.push(
      p.x, p.y, p.z,
      scales.x, scales.y, scales.z,
      q.x, q.y, q.z, q.w,
      clamp01(color.r), clamp01(color.g), clamp01(color.b),
      clamp01(opacity),
    );
    this.count++;
  }

  build(): PackedSplats {
    const data = this.data;
    const n = this.count;
    return new PackedSplats({
      maxSplats: n,
      construct: (splats) => {
        const c = new THREE.Vector3();
        const s = new THREE.Vector3();
        const q = new THREE.Quaternion();
        const col = new THREE.Color();
        for (let i = 0; i < n; i++) {
          const o = i * 14;
          c.set(data[o], data[o + 1], data[o + 2]);
          s.set(data[o + 3], data[o + 4], data[o + 5]);
          q.set(data[o + 6], data[o + 7], data[o + 8], data[o + 9]);
          col.setRGB(data[o + 10], data[o + 11], data[o + 12]);
          splats.pushSplat(c, s, q, data[o + 13], col);
        }
      },
    });
  }
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// ---------------------------------------------------------------------------
// Baked lighting. Splat scans have their lighting "baked in" from when they
// were captured, so the stand-in pieces do the same.

const KEY = new THREE.Vector3(-0.55, 1.0, 0.35).normalize();
const FILL = new THREE.Vector3(0.8, 0.35, 0.55).normalize();
const VIEW = new THREE.Vector3(0, 0.78, 0.62).normalize();
const HALF = KEY.clone().add(VIEW).normalize();

export interface Finish {
  base: THREE.Color;
  /** 0 = matt, 1 = very shiny */
  gloss: number;
  rim: THREE.Color;
}

export function shade(finish: Finish, n: THREE.Vector3, occlusion = 1, out = new THREE.Color()): THREE.Color {
  const diffuse =
    0.26 + // ambient
    0.12 * (n.y * 0.5 + 0.5) + // sky
    0.82 * Math.max(0, n.dot(KEY)) +
    0.22 * Math.max(0, n.dot(FILL));
  const spec = finish.gloss * Math.pow(Math.max(0, n.dot(HALF)), 36);
  const rim = Math.pow(1 - Math.max(0, n.dot(VIEW)), 3);
  out.setRGB(
    (finish.base.r * diffuse) * occlusion + spec + finish.rim.r * rim,
    (finish.base.g * diffuse) * occlusion + spec * 0.96 + finish.rim.g * rim,
    (finish.base.b * diffuse) * occlusion + spec * 0.9 + finish.rim.b * rim,
  );
  return out;
}

/** How much light reaches a point on the table: a soft spotlight on the board. */
export function spotlight(x: number, z: number): number {
  const r2 = x * x + (z + 0.01) * (z + 0.01);
  const pool = Math.exp(-r2 / (2 * 0.17 * 0.17));
  // a little brighter on the side the key light comes from
  const side = 1 + 0.12 * (-x / 0.2) + 0.05 * (-z / 0.2);
  return (0.1 + 1.0 * pool) * side;
}
