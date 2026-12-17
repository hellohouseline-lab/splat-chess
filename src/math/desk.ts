import { BOARD_HALF, BOARD_THICKNESS, SQUARE } from "../config";
import type { Vec3Like } from "./offAxis";

/**
 * The real room, in real metres.
 *
 * The idea: your screen stands on a desk, leaning back a little. A chessboard
 * lies flat on that same desk, behind the screen. The screen is a hole you look
 * through. Nothing about the board ever moves; only your eye does, and the
 * picture is whatever your eye would really see through the hole.
 *
 * Two frames are used:
 *  - the room: x to your right, y straight up, z towards you. The origin is the
 *    middle of the board's top surface.
 *  - the screen's own frame: x right, y up the screen, z straight out of it.
 *    The webcam reports your eye in this frame, because it is fixed to the screen.
 */
export interface DeskSetup {
  /** Size of the picture (the canvas), metres. */
  screenW: number;
  screenH: number;
  /** How far the screen leans back from upright, radians. */
  lean: number;
  /** How far the desk is below the middle of the picture, measured straight down, metres. */
  deskBelow: number;
  /** Where your eyes usually are, in the screen's frame. */
  seat: Vec3Like;
}

/** Where the screen stands in the room, and how big the board really is. */
export interface Placement {
  /** Real metres per scene unit. The scene's board is 0.28 across, so the real one is 0.28 times this. */
  scale: number;
  /** The lean used. Raised a little if you would otherwise be looking almost level across the desk. */
  lean: number;
  /** The middle of the picture, in the room. */
  screenCentre: Vec3Like;
}

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface LayoutOptions {
  /** Share of the picture's width the board may fill. */
  fillW?: number;
  /** Space kept clear at the top and bottom for the controls, as shares of the height. */
  marginTop?: number;
  marginBottom?: number;
  /** Extra size on top of the automatic fit. */
  zoom?: number;
  /** Moves the board down the picture (which is nearer to you on the desk), as a share of the height. */
  nudgeDown?: number;
}

/** The lowest angle you can look down at the board before it turns into a sliver. */
const MIN_LOOKING_DOWN = (18 * Math.PI) / 180;
const TALLEST_PIECE = 1.64 * SQUARE;

/** The screen's three directions in the room, for a given lean. */
export function screenAxes(lean: number): { right: Vec3Like; up: Vec3Like; out: Vec3Like } {
  const s = Math.sin(lean);
  const c = Math.cos(lean);
  return { right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: c, z: -s }, out: { x: 0, y: s, z: c } };
}

/** A point in the room, measured in the screen's frame. */
export function toScreenFrame(p: Vec3Like, pl: Placement): Vec3Like {
  const a = screenAxes(pl.lean);
  const d = { x: p.x - pl.screenCentre.x, y: p.y - pl.screenCentre.y, z: p.z - pl.screenCentre.z };
  const dot = (v: Vec3Like) => d.x * v.x + d.y * v.y + d.z * v.z;
  return { x: dot(a.right), y: dot(a.up), z: dot(a.out) };
}

/**
 * Where on the screen (metres from its middle) a point in the room appears to an eye.
 * This is the whole trick: draw the line from the eye to the point and see where it
 * crosses the glass. Returns null if the point is level with or behind the eye.
 */
export function seenAt(point: Vec3Like, eye: Vec3Like, pl: Placement): { x: number; y: number } | null {
  const p = toScreenFrame(point, pl);
  const gap = eye.z - p.z;
  if (gap <= 0.02) return null;
  const t = eye.z / gap;
  return { x: eye.x + (p.x - eye.x) * t, y: eye.y + (p.y - eye.y) * t };
}

/** How steeply you look down (radians below level) from your seat through a point up the screen. */
export function lookingDown(seat: Vec3Like, lean: number, aimY: number): number {
  const s = Math.sin(lean);
  const c = Math.cos(lean);
  // from the eye to the point on the screen, in (up, towards you)
  const dy = (aimY - seat.y) * c - seat.z * s;
  const dz = -(aimY - seat.y) * s - seat.z * c;
  return Math.atan2(-dy, -dz);
}

/**
 * Stands the screen in the room so that, from your seat, the middle of the board
 * appears at `aimY` up the picture. The board stays flat on the desk; aiming lower
 * simply means it lies nearer to you.
 */
export function placeBoard(setup: DeskSetup, scale: number, aimY: number, lean: number): Placement | null {
  const s = Math.sin(lean);
  const c = Math.cos(lean);
  // Height of the middle of the picture above the board's top surface.
  const height = Math.max(0.005, setup.deskBelow - BOARD_THICKNESS * scale);
  // Your eye, measured from the middle of the picture, in (up, towards you).
  const eyeUp = setup.seat.y * c + setup.seat.z * s;
  const eyeBack = -setup.seat.y * s + setup.seat.z * c;
  const dy = (aimY - setup.seat.y) * c - setup.seat.z * s;
  const dz = -(aimY - setup.seat.y) * s - setup.seat.z * c;
  // The line of sight has to head down and away to land on the desk.
  if (dz >= 0 || Math.atan2(-dy, -dz) < (3 * Math.PI) / 180) return null;
  const t = (height + eyeUp) / -dy;
  const landsAt = eyeBack + t * dz;
  return { scale, lean, screenCentre: { x: 0, y: height, z: -landsAt } };
}

/** The outline of the board and its tallest pieces, in the room. */
function outline(scale: number): Vec3Like[] {
  const h = BOARD_HALF * scale;
  const file = 3.5 * SQUARE * scale;
  const tall = TALLEST_PIECE * scale;
  const pts: Vec3Like[] = [];
  for (const x of [-1, 1]) {
    pts.push({ x: x * h, y: 0, z: h }, { x: x * h, y: 0, z: -h });
    pts.push({ x: x * h, y: -BOARD_THICKNESS * scale, z: h });
    pts.push({ x: x * file, y: tall, z: -file }, { x: x * file, y: tall, z: file });
  }
  pts.push({ x: 0, y: tall, z: -file });
  return pts;
}

/** The part of the picture the board covers when seen from your seat. */
export function seenBox(setup: DeskSetup, pl: Placement): Box | null {
  const eye = { x: 0, y: setup.seat.y, z: setup.seat.z };
  const box = { left: Infinity, right: -Infinity, top: -Infinity, bottom: Infinity };
  for (const p of outline(pl.scale)) {
    const at = seenAt(p, eye, pl);
    if (!at) return null;
    box.left = Math.min(box.left, at.x);
    box.right = Math.max(box.right, at.x);
    box.top = Math.max(box.top, at.y);
    box.bottom = Math.min(box.bottom, at.y);
  }
  return box;
}

/** The lean to use: your real one, unless that would have you looking almost level across the desk. */
export function workingLean(setup: DeskSetup): number {
  return setup.lean + Math.max(0, MIN_LOOKING_DOWN - lookingDown(setup.seat, setup.lean, 0));
}

/**
 * Chooses the biggest board that fits the picture from your seat, lying on the desk
 * behind the screen, and centres it between the controls.
 */
export function layoutBoard(setup: DeskSetup, options: LayoutOptions = {}): Placement {
  const { fillW = 0.92, marginTop = 0.09, marginBottom = 0.12, zoom = 1, nudgeDown = 0 } = options;
  const H = setup.screenH;
  const lean = workingLean(setup);
  const topLimit = H / 2 - marginTop * H;
  const bottomLimit = -H / 2 + marginBottom * H;

  // For one board size, find where to aim so it sits midway between the limits.
  const centred = (scale: number): { pl: Placement; box: Box; aimY: number } | null => {
    let lo = -H / 2;
    let hi = H / 2;
    let best: { pl: Placement; box: Box; aimY: number } | null = null;
    for (let n = 0; n < 40; n++) {
      const aimY = (lo + hi) / 2;
      const pl = placeBoard(setup, scale, aimY, lean);
      const box = pl && seenBox(setup, pl);
      if (!pl || !box) {
        hi = aimY; // aimed too high: the line of sight is too flat to land on the desk
        continue;
      }
      best = { pl, box, aimY };
      if (topLimit - box.top < box.bottom - bottomLimit) hi = aimY;
      else lo = aimY;
    }
    return best;
  };

  const fits = (scale: number): boolean => {
    const r = centred(scale);
    if (!r) return false;
    const width = 2 * Math.max(-r.box.left, r.box.right);
    return width <= fillW * setup.screenW && r.box.top - r.box.bottom <= topLimit - bottomLimit;
  };

  let lo = 0.02;
  let hi = 20;
  for (let n = 0; n < 50; n++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }

  const auto = centred(lo);
  if (!auto) {
    // Should not happen for any sensible desk; fall back to something visible.
    return { scale: 1, lean, screenCentre: { x: 0, y: 0.12, z: 0.25 } };
  }
  const adjusted = placeBoard(setup, lo * zoom, auto.aimY - nudgeDown * H, lean);
  return adjusted ?? auto.pl;
}
