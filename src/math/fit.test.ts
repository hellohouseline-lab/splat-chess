import { describe, expect, it } from "vitest";
import { defaultDepth, fitBoardScale, projectedBoard, SCENE_BOARD_WIDTH } from "./fit";

const laptop = { screenW: 0.32, screenH: 0.174, eye: 0.55, depth: 0.35, tilt: (25 * Math.PI) / 180 };

describe("fitBoardScale", () => {
  it("fills the window without spilling over", () => {
    const bw = fitBoardScale(laptop) * SCENE_BOARD_WIDTH;
    const p = projectedBoard(bw, laptop);
    expect(p.width).toBeLessThanOrEqual(0.86 * laptop.screenW + 1e-6);
    expect(p.height).toBeLessThanOrEqual(0.8 * laptop.screenH + 1e-6);
    // One of the two limits is the one that bites.
    const tight = Math.max(p.width / (0.86 * laptop.screenW), p.height / (0.8 * laptop.screenH));
    expect(tight).toBeCloseTo(1, 3);
  });

  it("puts the whole board behind the glass at the starting depth", () => {
    const bw = fitBoardScale(laptop) * SCENE_BOARD_WIDTH;
    expect(projectedBoard(bw, laptop).nearGap).toBeGreaterThan(0.1);
  });

  it("makes the board bigger when it sits further back, like a real object", () => {
    const near = fitBoardScale({ ...laptop, depth: 0.15 });
    const far = fitBoardScale({ ...laptop, depth: 0.6 });
    expect(far).toBeGreaterThan(near * 1.5);
  });

  it("gives phones a shallower starting depth than laptops", () => {
    expect(defaultDepth(0.075)).toBeLessThan(defaultDepth(0.32));
    expect(defaultDepth(0.32)).toBeCloseTo(0.35);
  });
});
