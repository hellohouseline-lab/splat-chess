import * as THREE from "three";
import type { PackedSplats } from "@sparkjsdev/spark";
import { BOARD_HALF, BOARD_THICKNESS, BORDER, SQUARE } from "../config";
import { FILES } from "../chess/squares";
import { type Finish, SplatBuilder, seededRandom, shade, spotlight } from "./builder";

const UP = new THREE.Vector3(0, 1, 0);

/** Paints the board top (squares, inlay, coordinates) onto a canvas, 3 pixels per millimetre. */
function paintBoardTop(): { ctx: CanvasRenderingContext2D; size: number; pxPerMm: number } {
  const pxPerMm = 3;
  const size = Math.round(BOARD_HALF * 2 * 1000 * pxPerMm);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const rand = seededRandom(7);
  const mm = (v: number) => v * pxPerMm;

  const grain = (x: number, y: number, w: number, hgt: number, horizontal: boolean, tone: string, lines: number) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, hgt);
    ctx.clip();
    for (let i = 0; i < lines; i++) {
      ctx.strokeStyle = tone;
      ctx.globalAlpha = 0.05 + rand() * 0.12;
      ctx.lineWidth = 0.6 + rand() * 1.8;
      ctx.beginPath();
      const offset = rand() * (horizontal ? hgt : w);
      const wave = rand() * 3;
      const freq = 0.01 + rand() * 0.03;
      for (let t = 0; t <= (horizontal ? w : hgt); t += 6) {
        const d = offset + Math.sin(t * freq + i) * wave;
        if (horizontal) ctx.lineTo(x + t, y + d);
        else ctx.lineTo(x + d, y + t);
      }
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  };

  // walnut border
  ctx.fillStyle = "#4b2d1b";
  ctx.fillRect(0, 0, size, size);
  grain(0, 0, size, size, true, "#1e1008", 220);

  // squares
  const origin = mm(BORDER * 1000);
  const sq = mm(SQUARE * 1000);
  for (let file = 0; file < 8; file++) {
    for (let rank = 0; rank < 8; rank++) {
      const light = (file + rank) % 2 === 1;
      const x = origin + file * sq;
      const y = origin + (7 - rank) * sq;
      ctx.fillStyle = light ? "#e3c595" : "#8c5635";
      ctx.fillRect(x, y, sq, sq);
      grain(x, y, sq, sq, (file + rank) % 2 === 0, light ? "#a67a4a" : "#3d1f0f", 26);
    }
  }

  // fine inlay line around the squares
  ctx.strokeStyle = "#caa36c";
  ctx.lineWidth = mm(0.9);
  const inset = mm(3.2);
  ctx.strokeRect(origin - inset, origin - inset, sq * 8 + inset * 2, sq * 8 + inset * 2);
  ctx.strokeStyle = "#2a160b";
  ctx.lineWidth = mm(0.5);
  ctx.strokeRect(origin, origin, sq * 8, sq * 8);

  // coordinates on all four sides, so they read the right way up from either end
  ctx.fillStyle = "#d9b886";
  ctx.font = `600 ${mm(6.2)}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const mid = origin / 2 + mm(0.6);
  for (let i = 0; i < 8; i++) {
    const c = origin + (i + 0.5) * sq;
    ctx.fillText(FILES[i], c, size - mid);
    ctx.fillText(String(8 - i), mid, c);
    ctx.save();
    ctx.translate(c, mid);
    ctx.rotate(Math.PI);
    ctx.fillText(FILES[i], 0, 0);
    ctx.restore();
    ctx.save();
    ctx.translate(size - mid, c);
    ctx.rotate(Math.PI);
    ctx.fillText(String(8 - i), 0, 0);
    ctx.restore();
  }
  return { ctx, size, pxPerMm };
}

const WOOD: Finish = { base: new THREE.Color(0.3, 0.18, 0.11), gloss: 0.12, rim: new THREE.Color(0.02, 0.015, 0.01) };

/** The board itself: top surface from the painted canvas, plus its four sides. */
export function boardSplats(): PackedSplats {
  const b = new SplatBuilder();
  const { ctx, size, pxPerMm } = paintBoardTop();
  const img = ctx.getImageData(0, 0, size, size).data;
  const cells = Math.round(size / pxPerMm);
  const step = (BOARD_HALF * 2) / cells;
  const col = new THREE.Color();
  const p = new THREE.Vector3();
  const rand = seededRandom(11);

  for (let gy = 0; gy < cells; gy++) {
    for (let gx = 0; gx < cells; gx++) {
      let r = 0;
      let g = 0;
      let bl = 0;
      for (let oy = 0; oy < pxPerMm; oy++) {
        for (let ox = 0; ox < pxPerMm; ox++) {
          const i = ((gy * pxPerMm + oy) * size + gx * pxPerMm + ox) * 4;
          r += img[i];
          g += img[i + 1];
          bl += img[i + 2];
        }
      }
      const div = 255 * pxPerMm * pxPerMm;
      const x = -BOARD_HALF + (gx + 0.5) * step;
      const z = -BOARD_HALF + (gy + 0.5) * step;
      const light = spotlight(x, z) * (0.97 + rand() * 0.06);
      col.setRGB((r / div) * light, (g / div) * light, (bl / div) * light);
      b.disc(p.set(x, 0, z), UP, step * 0.62, col);
    }
  }

  // sides
  const sideStep = 0.0012;
  const faces: [THREE.Vector3, (u: number, v: number) => THREE.Vector3][] = [
    [new THREE.Vector3(0, 0, 1), (u, v) => new THREE.Vector3(u, v, BOARD_HALF)],
    [new THREE.Vector3(0, 0, -1), (u, v) => new THREE.Vector3(u, v, -BOARD_HALF)],
    [new THREE.Vector3(1, 0, 0), (u, v) => new THREE.Vector3(BOARD_HALF, v, u)],
    [new THREE.Vector3(-1, 0, 0), (u, v) => new THREE.Vector3(-BOARD_HALF, v, u)],
  ];
  for (const [n, at] of faces) {
    for (let u = -BOARD_HALF; u <= BOARD_HALF; u += sideStep) {
      for (let v = -BOARD_THICKNESS + sideStep / 2; v < 0; v += sideStep) {
        const pt = at(u, v);
        shade(WOOD, n, 0.75 + 0.25 * (1 + v / BOARD_THICKNESS), col);
        const grainTone = 0.85 + 0.15 * Math.sin(u * 900 + Math.sin(u * 140) * 3);
        col.multiplyScalar(grainTone * spotlight(pt.x, pt.z) * 1.1);
        b.disc(pt, n, sideStep * 0.62, col);
      }
    }
  }
  return b.build();
}

/** A dark wooden table that fades into shadow away from the board. */
export function tableSplats(): PackedSplats {
  const b = new SplatBuilder();
  const rand = seededRandom(23);
  const step = 0.005;
  const y = -BOARD_THICKNESS;
  const col = new THREE.Color();
  const p = new THREE.Vector3();
  const edge = BOARD_HALF - 0.002;
  for (let x = -0.6; x <= 0.6; x += step) {
    for (let z = -0.55; z <= 0.42; z += step) {
      if (Math.abs(x) < edge && Math.abs(z) < edge) continue;
      const jx = x + (rand() - 0.5) * step * 0.6;
      const jz = z + (rand() - 0.5) * step * 0.6;
      const grain = 0.78 + 0.22 * Math.sin(jz * 260 + Math.sin(jx * 9) * 4 + Math.sin(jx * 31) * 0.8);
      // the board casts a soft shadow away from the light
      const dx = Math.max(0, Math.abs(jx - 0.008) - BOARD_HALF);
      const dz = Math.max(0, Math.abs(jz + 0.006) - BOARD_HALF);
      const d = Math.hypot(dx, dz);
      const shadow = 0.4 + 0.6 * Math.min(1, d / 0.025);
      const light = spotlight(jx, jz) * shadow * grain * 0.9;
      col.setRGB(0.27 * light, 0.17 * light, 0.11 * light);
      b.disc(p.set(jx, y, jz), UP, step * 0.7, col);
    }
  }
  return b.build();
}

/** Specks of dust hanging in the light. They sit at every depth, which sells the 3D. */
export function dustSplats(): PackedSplats {
  const b = new SplatBuilder();
  const rand = seededRandom(5);
  const col = new THREE.Color();
  const q = new THREE.Quaternion();
  for (let i = 0; i < 260; i++) {
    const x = (rand() - 0.5) * 0.42;
    const z = (rand() - 0.5) * 0.42;
    const y = 0.01 + rand() * 0.2;
    const lit = Math.min(1, spotlight(x, z));
    const s = 0.00025 + rand() * 0.00035;
    col.setRGB(1, 0.9, 0.72);
    b.raw(new THREE.Vector3(x, y, z), new THREE.Vector3(s, s, s), q, col, (0.25 + rand() * 0.5) * lit);
  }
  return b.build();
}
