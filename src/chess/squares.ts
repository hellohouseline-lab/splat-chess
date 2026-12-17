import { SQUARE } from "../config";

export const FILES = "abcdefgh";

/**
 * The board lies flat on y = 0, centred on the origin. Files a to h run left
 * to right along +x, ranks 1 to 8 run away from White along -z.
 */
export function squareToWorld(square: string): { x: number; z: number } {
  const file = FILES.indexOf(square[0]);
  const rank = Number(square[1]) - 1;
  if (file < 0 || rank < 0 || rank > 7 || square.length !== 2) throw new Error(`Not a square: ${square}`);
  return { x: (file - 3.5) * SQUARE, z: (3.5 - rank) * SQUARE };
}

/** The square under a point on the board, or null if it's off the playing area. */
export function worldToSquare(x: number, z: number): string | null {
  const file = Math.floor(x / SQUARE + 4);
  const rank = Math.floor(4 - z / SQUARE);
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return `${FILES[file]}${rank + 1}`;
}

export function isLightSquare(square: string): boolean {
  const file = FILES.indexOf(square[0]);
  const rank = Number(square[1]) - 1;
  return (file + rank) % 2 === 1;
}
