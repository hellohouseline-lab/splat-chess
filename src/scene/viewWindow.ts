import * as THREE from "three";
import { DEFAULT_EYE } from "../config";
import { clampEye, framingEye, offAxisFrustum } from "../math/offAxis";

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Treats the screen as a pane of glass hanging above the board. Your real eye
 * position (from the webcam) is placed in front of that glass, and the camera
 * renders exactly what you'd see through it from there.
 */
export class ViewWindow {
  readonly camera = new THREE.PerspectiveCamera();
  /** Physical size of the canvas on your screen, metres. */
  widthM = 0.3;
  heightM = 0.196;
  /** Real size of the scene compared with its own units (the real board is 0.28 m times this). */
  scale = 1;
  /** Usual distance from your eyes to the screen, metres. */
  usualEye = 0.55;
  /** Angle you look down at the board, radians. */
  tilt = THREE.MathUtils.degToRad(25);
  /** How far behind the glass the middle of the board really sits, metres. */
  depth = 0.2;
  /** How far down the screen to move the board, as a share of the screen's height (0.1 = 10%). */
  drop = 0;
  /** Which side of the board you're on: 0 = White, PI = Black. Animated when the board turns. */
  side = 0;
  private sideTarget = 0;
  readonly target = new THREE.Vector3(0, 0.008, -0.006);
  /** Your eye, in metres, relative to the centre of the canvas (x right, y up, z towards you). */
  readonly eye = new THREE.Vector3(DEFAULT_EYE.x, DEFAULT_EYE.y, DEFAULT_EYE.z);
  /** Where your eye usually is. The picture is framed from here. */
  readonly home = new THREE.Vector3(DEFAULT_EYE.x, DEFAULT_EYE.y, DEFAULT_EYE.z);
  /** 0 = the camera tracks with your head; 1 = the screen is a fixed window. */
  windowAmount = 0;

  private readonly glassPos = new THREE.Vector3();
  private readonly glassQuat = new THREE.Quaternion();
  private readonly m = new THREE.Matrix4();
  private readonly up = new THREE.Vector3();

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

    // Everything is worked out in the scene's own units: real metres divided by scale.
    const d = this.depth / this.scale;
    this.glassPos.set(
      Math.sin(this.side) * Math.cos(this.tilt) * d,
      Math.sin(this.tilt) * d,
      Math.cos(this.side) * Math.cos(this.tilt) * d,
    ).add(this.target);
    this.m.lookAt(this.glassPos, this.target, UP);
    this.glassQuat.setFromRotationMatrix(this.m);

    // To move the board down the screen, slide the glass up within its own plane. The
    // board sits behind the glass, so it moves a little less than the glass does; the
    // last factor makes up for that at a normal sitting distance.
    if (this.drop !== 0) {
      const usual = this.usualEye / this.scale;
      const slide = this.drop * (this.heightM / this.scale) * ((usual + d) / usual);
      this.glassPos.addScaledVector(this.up.set(0, 1, 0).applyQuaternion(this.glassQuat), slide);
    }

    // Scaling the eye and the glass down is the same as scaling the scene up.
    const eye = clampEye(this.eye);
    const s = 1 / this.scale;
    const local = new THREE.Vector3(eye.x * s, eye.y * s, eye.z * s);
    const near = 0.01;
    // The camera sits at your eye; the frame is set from `framingEye` (see there).
    const framed = framingEye(eye, clampEye(this.home), this.windowAmount);
    const f = offAxisFrustum(
      { x: framed.x * s, y: framed.y * s, z: framed.z * s },
      (this.widthM / 2) * s,
      (this.heightM / 2) * s,
      near,
    );

    this.camera.position.copy(local).applyQuaternion(this.glassQuat).add(this.glassPos);
    this.camera.quaternion.copy(this.glassQuat);
    this.camera.updateMatrixWorld(true);
    this.camera.projectionMatrix.makePerspective(f.left, f.right, f.top, f.bottom, near, 20);
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
  }
}
