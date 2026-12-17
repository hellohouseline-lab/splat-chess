import * as THREE from "three";
import { DEFAULT_EYE } from "../config";
import { type Placement, screenAxes } from "../math/desk";
import { clampEye, offAxisFrustum } from "../math/offAxis";

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Your screen as a hole in the air. It stands in the room where `place` puts it
 * (see math/desk.ts), the board lies flat on the desk behind it, and the camera
 * is your real eye. Each frame draws exactly what that eye would see through
 * the hole, so nothing you do steers the picture: moving your head only changes
 * where you are looking from.
 */
export class ViewWindow {
  readonly camera = new THREE.PerspectiveCamera();
  /** Physical size of the canvas on your screen, metres. */
  widthM = 0.3;
  heightM = 0.196;
  /** Real metres per scene unit (the real board is 0.28 m times this). */
  scale = 1;
  /** How far the screen leans back from upright, radians. */
  lean = THREE.MathUtils.degToRad(20);
  /** The middle of the picture in the room, real metres from the middle of the board (y up, z towards you). */
  readonly screenCentre = new THREE.Vector3(0, 0.12, 0.25);
  /** Which side of the board you're on: 0 = White, PI = Black. Animated when the board turns. */
  side = 0;
  private sideTarget = 0;
  /** Your eye, in metres, in the screen's frame: x right, y up the screen, z straight out. */
  readonly eye = new THREE.Vector3(DEFAULT_EYE.x, DEFAULT_EYE.y, DEFAULT_EYE.z);

  private readonly glassPos = new THREE.Vector3();
  private readonly glassQuat = new THREE.Quaternion();
  private readonly turn = new THREE.Quaternion();
  private readonly m = new THREE.Matrix4();

  /** Stands the screen where the layout says. */
  place(pl: Placement): void {
    this.scale = pl.scale;
    this.lean = pl.lean;
    this.screenCentre.set(pl.screenCentre.x, pl.screenCentre.y, pl.screenCentre.z);
  }

  turnTo(side: "w" | "b"): void {
    this.sideTarget = side === "w" ? 0 : Math.PI;
  }

  get facing(): "w" | "b" {
    return this.sideTarget === 0 ? "w" : "b";
  }

  get turning(): boolean {
    return Math.abs(this.side - this.sideTarget) > 0.002;
  }

  update(dt: number): void {
    // ease the board round when it turns
    const k = 1 - Math.exp(-dt * 3.2);
    this.side += (this.sideTarget - this.side) * k;
    if (!this.turning) this.side = this.sideTarget;

    // The scene is drawn in its own units, so everything real is divided by scale.
    const s = 1 / this.scale;

    // Where the screen stands, seen from White's side, then walked round the board
    // to whichever side you are sitting on.
    const a = screenAxes(this.lean);
    this.m.makeBasis(
      new THREE.Vector3(a.right.x, a.right.y, a.right.z),
      new THREE.Vector3(a.up.x, a.up.y, a.up.z),
      new THREE.Vector3(a.out.x, a.out.y, a.out.z),
    );
    this.turn.setFromAxisAngle(UP, this.side);
    this.glassQuat.setFromRotationMatrix(this.m).premultiply(this.turn);
    this.glassPos.copy(this.screenCentre).multiplyScalar(s).applyQuaternion(this.turn);

    // The camera is your eye. Its view is the pyramid from your eye through the four
    // corners of the screen, which is lopsided whenever you are off to one side.
    const eye = clampEye(this.eye);
    const local = new THREE.Vector3(eye.x * s, eye.y * s, eye.z * s);
    const near = 0.01;
    const f = offAxisFrustum(local, (this.widthM / 2) * s, (this.heightM / 2) * s, near);

    this.camera.position.copy(local).applyQuaternion(this.glassQuat).add(this.glassPos);
    this.camera.quaternion.copy(this.glassQuat);
    this.camera.updateMatrixWorld(true);
    this.camera.projectionMatrix.makePerspective(f.left, f.right, f.top, f.bottom, near, 40);
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
  }
}
