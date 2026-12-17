import { BOARD_HALF, SQUARE } from "../config";

/**
 * Sizing the board as a real object behind a real window.
 *
 * Everything here is in real metres: your screen is the window, your eye sits `eye`
 * in front of it, and the middle of the board sits `depth` behind it. The board is
 * then made just big enough to fill the window, the way a real board would if it
 * stood that far back. Because the whole board really is behind the glass, all of it
 * shifts against the screen's edges as you move, the near edge included.
 */
export interface FitInput {
  /** Visible screen (the canvas) in metres. */
  screenW: number;
  screenH: number;
  /** Usual distance from your eyes to the screen, metres. */
  eye: number;
  /** Middle of the board, metres behind the screen. */
  depth: number;
  /** Angle you look down at the board, radians. */
  tilt: number;
  /** Share of the screen's width and height the board may fill. */
  fillW?: number;
  fillH?: number;
}

/** The tallest piece (the king), in scene units. */
const KING_HEIGHT = 1.64 * SQUARE;
/** The board's full width including its border, in scene units. */
export const SCENE_BOARD_WIDTH = 2 * BOARD_HALF;

/** How big a board `boardWidth` metres wide looks on the screen, in metres. */
export function projectedBoard(boardWidth: number, i: FitInput): { width: number; height: number; nearGap: number } {
  const k = boardWidth / SCENE_BOARD_WIDTH;
  const half = BOARD_HALF * k;
  const king = KING_HEIGHT * k;
  const s = Math.sin(i.tilt);
  const c = Math.cos(i.tilt);
  // `along` is across the glass; `toward` is how much nearer the glass than the
  // board's middle the point is. A point lands on the glass scaled by eye / distance.
  const project = (along: number, toward: number) => (along * i.eye) / (i.eye + i.depth - toward);
  const nearWidth = 2 * project(half, half * c);
  const top = project(king * c + half * s, king * s - half * c);
  const bottom = project(-half * s, half * c);
  return { width: nearWidth, height: top - bottom, nearGap: i.depth - half * c };
}

/**
 * How much bigger than the scene's own units the board must be drawn so that it
 * fills the window at this depth. The scene's board is SCENE_BOARD_WIDTH across,
 * so the real board is SCENE_BOARD_WIDTH times this.
 */
export function fitBoardScale(i: FitInput): number {
  const fillW = i.fillW ?? 0.86;
  const fillH = i.fillH ?? 0.8;
  const fits = (bw: number) => {
    const p = projectedBoard(bw, i);
    // Never let the near edge come right up to your eye.
    return p.width <= fillW * i.screenW && p.height <= fillH * i.screenH && i.eye + p.nearGap > 0.2 * i.eye;
  };
  let lo = 0.001;
  let hi = 20;
  for (let n = 0; n < 60; n++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  return lo / SCENE_BOARD_WIDTH;
}

/** A usual eye distance for a screen this wide: phones are held closer than laptops. */
export function usualEyeDistance(screenWidthM: number): number {
  return screenWidthM < 0.2 ? 0.32 : 0.55;
}

/** A starting depth that gives the same look on any screen: a bit over half your eye distance. */
export function defaultDepth(screenWidthM: number): number {
  return Math.round(usualEyeDistance(screenWidthM) * 0.64 * 100) / 100;
}
