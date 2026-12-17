import { describe, expect, it } from "vitest";
import { eyesToCameraSpace, type WebcamModel } from "./headPose";

const cam: WebcamModel = { videoWidth: 1280, videoHeight: 720, hfovDeg: 60, distanceScale: 1, mirrored: false };
const focal = 640 / Math.tan(Math.PI / 6);

/** Where a pair of eyes at (x, y, z) metres would land in the image. */
function project(x: number, y: number, z: number, ipd = 0.063) {
  const toImg = (px: number, py: number) => ({
    x: 0.5 - (px * focal) / z / 1280,
    y: 0.5 - (py * focal) / z / 720,
  });
  return { left: toImg(x + ipd / 2, y), right: toImg(x - ipd / 2, y) };
}

describe("eyesToCameraSpace", () => {
  it("recovers a centred head at 55 cm", () => {
    const { left, right } = project(0, 0, 0.55);
    const p = eyesToCameraSpace(left, right, cam);
    expect(p.x).toBeCloseTo(0, 4);
    expect(p.y).toBeCloseTo(0, 4);
    expect(p.z).toBeCloseTo(0.55, 3);
  });

  it("recovers a head that has moved right, up and closer", () => {
    const { left, right } = project(0.08, 0.05, 0.4);
    const p = eyesToCameraSpace(left, right, cam);
    expect(p.x).toBeCloseTo(0.08, 3);
    expect(p.y).toBeCloseTo(0.05, 3);
    expect(p.z).toBeCloseTo(0.4, 3);
  });

  it("does not think you moved away when you turn your head", () => {
    const yaw = 0.5;
    const shrunk = project(0, 0, 0.55, 0.063 * Math.cos(yaw));
    const p = eyesToCameraSpace(shrunk.left, shrunk.right, cam, yaw);
    expect(p.z).toBeCloseTo(0.55, 3);
  });

  it("flips sideways movement for an already-mirrored camera", () => {
    const { left, right } = project(0.08, 0, 0.5);
    const p = eyesToCameraSpace(left, right, { ...cam, mirrored: true });
    expect(p.x).toBeCloseTo(-0.08, 3);
  });
});
