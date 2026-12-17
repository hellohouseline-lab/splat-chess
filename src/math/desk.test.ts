import { describe, expect, it } from "vitest";
import { BOARD_HALF } from "../config";
import { type DeskSetup, layoutBoard, lookingDown, seenAt, seenBox, toScreenFrame, workingLean } from "./desk";

const deg = (d: number) => (d * Math.PI) / 180;

/** A 14 inch laptop on a desk, screen leaning back 25 degrees, eyes 63 cm away. */
const laptop: DeskSetup = {
  screenW: 0.32,
  screenH: 0.18,
  lean: deg(25),
  deskBelow: 0.11,
  seat: { x: 0, y: 0.04, z: 0.63 },
};

describe("layoutBoard", () => {
  const pl = layoutBoard(laptop);
  const box = seenBox(laptop, pl)!;

  it("lays a believable, roughly life-size board on the desk", () => {
    const width = 2 * BOARD_HALF * pl.scale;
    expect(width).toBeGreaterThan(0.25);
    expect(width).toBeLessThan(0.6);
  });

  it("puts the whole board behind the screen", () => {
    const h = BOARD_HALF * pl.scale;
    for (const x of [-h, h]) {
      for (const z of [-h, h]) expect(toScreenFrame({ x, y: 0, z }, pl).z).toBeLessThan(0);
    }
  });

  it("fits the picture from your seat, clear of the controls", () => {
    expect(box.right - box.left).toBeLessThanOrEqual(0.92 * laptop.screenW + 1e-6);
    expect(box.top).toBeLessThanOrEqual(laptop.screenH / 2 - 0.09 * laptop.screenH + 1e-6);
    expect(box.bottom).toBeGreaterThanOrEqual(-laptop.screenH / 2 + 0.12 * laptop.screenH - 1e-6);
  });

  it("is seen at about the angle your screen leans back", () => {
    const down = lookingDown(laptop.seat, pl.lean, 0);
    expect(down).toBeGreaterThan(deg(20));
    expect(down).toBeLessThan(deg(35));
  });

  it("still works for an upright monitor at eye level", () => {
    const monitor: DeskSetup = { screenW: 0.6, screenH: 0.34, lean: 0, deskBelow: 0.3, seat: { x: 0, y: 0, z: 0.7 } };
    expect(workingLean(monitor)).toBeGreaterThanOrEqual(deg(18) - 1e-9);
    const p = layoutBoard(monitor);
    expect(seenBox(monitor, p)).not.toBeNull();
    expect(p.scale).toBeGreaterThan(0.3);
  });
});

describe("seenAt", () => {
  const pl = layoutBoard(laptop);
  const centre = { x: 0, y: 0, z: 0 };
  const seat = laptop.seat;

  it("keeps a point on the glass in the same place wherever your eye is", () => {
    const onGlass = pl.screenCentre;
    const a = seenAt(onGlass, seat, pl)!;
    const b = seenAt(onGlass, { x: 0.15, y: -0.05, z: 0.4 }, pl)!;
    expect(a.x).toBeCloseTo(0);
    expect(b.x).toBeCloseTo(0);
    expect(b.y).toBeCloseTo(0);
  });

  it("slides the board the same way as your head, but by less, like a view through a window", () => {
    const before = seenAt(centre, seat, pl)!;
    const after = seenAt(centre, { ...seat, x: seat.x + 0.1 }, pl)!;
    expect(after.x - before.x).toBeGreaterThan(0.01);
    expect(after.x - before.x).toBeLessThan(0.08);
  });

  it("moves the far side of the board further than the near side", () => {
    const h = BOARD_HALF * pl.scale;
    const lean = { ...seat, x: seat.x + 0.1 };
    const near = seenAt({ x: 0, y: 0, z: h }, lean, pl)!.x - seenAt({ x: 0, y: 0, z: h }, seat, pl)!.x;
    const far = seenAt({ x: 0, y: 0, z: -h }, lean, pl)!.x - seenAt({ x: 0, y: 0, z: -h }, seat, pl)!.x;
    expect(far).toBeGreaterThan(near);
    expect(near).toBeGreaterThan(0);
  });

  it("barely changes when you nod, because your eyes barely move", () => {
    // Nodding drops your eyes about 3 cm; the board should shift by much less than that.
    const before = seenAt(centre, seat, pl)!;
    const after = seenAt(centre, { ...seat, y: seat.y - 0.03 }, pl)!;
    expect(Math.abs(after.y - before.y)).toBeLessThan(0.015);
  });
});
