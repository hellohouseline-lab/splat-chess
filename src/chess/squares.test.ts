import { describe, expect, it } from "vitest";
import { SQUARE } from "../config";
import { isLightSquare, squareToWorld, worldToSquare } from "./squares";

describe("squares", () => {
  it("puts a1 at White's bottom-left and h8 at the far top-right", () => {
    expect(squareToWorld("a1")).toEqual({ x: -3.5 * SQUARE, z: 3.5 * SQUARE });
    expect(squareToWorld("h8")).toEqual({ x: 3.5 * SQUARE, z: -3.5 * SQUARE });
  });

  it("round-trips every square", () => {
    for (const f of "abcdefgh") {
      for (let r = 1; r <= 8; r++) {
        const sq = `${f}${r}`;
        const p = squareToWorld(sq);
        expect(worldToSquare(p.x, p.z)).toBe(sq);
        // and anywhere inside the square, not just the centre
        expect(worldToSquare(p.x + SQUARE * 0.45, p.z - SQUARE * 0.45)).toBe(sq);
      }
    }
  });

  it("returns null off the board", () => {
    expect(worldToSquare(5 * SQUARE, 0)).toBeNull();
    expect(worldToSquare(0, -4.01 * SQUARE)).toBeNull();
  });

  it("knows a1 is dark and h1 is light", () => {
    expect(isLightSquare("a1")).toBe(false);
    expect(isLightSquare("h1")).toBe(true);
    expect(isLightSquare("d1")).toBe(true);
  });

  it("rejects nonsense", () => {
    expect(() => squareToWorld("z9")).toThrow();
  });
});
