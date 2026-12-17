import { describe, expect, it } from "vitest";
import { OneEuroFilter } from "./oneEuro";

describe("OneEuroFilter", () => {
  it("passes the first sample straight through", () => {
    expect(new OneEuroFilter().filter(0.3, 0)).toBe(0.3);
  });

  it("smooths jitter around a still value", () => {
    const f = new OneEuroFilter(1, 8);
    let out = 0;
    for (let i = 0; i < 120; i++) {
      const noisy = 0.5 + (i % 2 === 0 ? 0.004 : -0.004);
      out = f.filter(noisy, i / 60);
    }
    expect(Math.abs(out - 0.5)).toBeLessThan(0.003);
  });

  it("catches up with a real move", () => {
    const f = new OneEuroFilter(1, 8);
    for (let i = 0; i < 30; i++) f.filter(0, i / 60);
    let out = 0;
    for (let i = 30; i < 60; i++) out = f.filter(0.2, i / 60);
    expect(out).toBeGreaterThan(0.19);
  });
});
