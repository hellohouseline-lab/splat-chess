import { describe, expect, it } from "vitest";
import { clampEye, framingEye, offAxisFrustum } from "./offAxis";

describe("offAxisFrustum", () => {
  it("is symmetric when the eye is centred", () => {
    const f = offAxisFrustum({ x: 0, y: 0, z: 0.5 }, 0.15, 0.1, 0.05);
    expect(f.left).toBeCloseTo(-0.015);
    expect(f.right).toBeCloseTo(0.015);
    expect(f.bottom).toBeCloseTo(-0.01);
    expect(f.top).toBeCloseTo(0.01);
  });

  it("shifts the opposite way when the eye moves right", () => {
    const f = offAxisFrustum({ x: 0.1, y: 0, z: 0.5 }, 0.15, 0.1, 0.05);
    // More of the scene to the left becomes visible, like leaning at a window.
    expect(Math.abs(f.left)).toBeGreaterThan(Math.abs(f.right));
    expect(f.left).toBeCloseTo(-0.025);
    expect(f.right).toBeCloseTo(0.005);
  });

  it("keeps the window edges where they are on the glass", () => {
    // A ray from the eye through the frustum's left edge at the near plane
    // must hit the window's left edge at z = 0.
    const eye = { x: 0.07, y: -0.03, z: 0.6 };
    const near = 0.05;
    const f = offAxisFrustum(eye, 0.15, 0.1, near);
    const t = eye.z / near;
    expect(eye.x + f.left * t).toBeCloseTo(-0.15);
    expect(eye.x + f.right * t).toBeCloseTo(0.15);
    expect(eye.y + f.bottom * t).toBeCloseTo(-0.1);
    expect(eye.y + f.top * t).toBeCloseTo(0.1);
  });
});

describe("clampEye", () => {
  it("never lets the eye touch or pass the glass", () => {
    expect(clampEye({ x: 0, y: 0, z: -1 }).z).toBeGreaterThan(0.1);
    expect(clampEye({ x: 5, y: -5, z: 0.5 })).toEqual({ x: 0.6, y: -0.5, z: 0.5 });
  });
});

describe("framingEye", () => {
  const home = { x: 0, y: 0.04, z: 0.55 };
  const eye = { x: 0.1, y: 0.0, z: 0.45 };

  it("frames from home when tracking, so the frame moves with you", () => {
    expect(framingEye(eye, home, 0)).toEqual(home);
  });

  it("frames from your eye when acting as a window", () => {
    expect(framingEye(eye, home, 1)).toEqual(eye);
  });

  it("blends between the two", () => {
    const f = framingEye(eye, home, 0.25);
    expect(f.x).toBeCloseTo(0.025);
    expect(f.z).toBeCloseTo(0.525);
  });
});
