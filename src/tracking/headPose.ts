import { AVERAGE_PUPIL_DISTANCE } from "../config";
import type { Vec3Like } from "../math/offAxis";

export interface ImagePoint {
  /** 0..1 across the webcam image, left to right as the camera sees it */
  x: number;
  /** 0..1 down the webcam image */
  y: number;
}

export interface WebcamModel {
  videoWidth: number;
  videoHeight: number;
  /** Horizontal field of view in degrees. Laptop webcams are usually 55 to 75. */
  hfovDeg: number;
  /** Multiplies the distance estimate. Set by the "I'm 50 cm away" calibration. */
  distanceScale: number;
  /** Set if the camera image is already mirrored (some virtual cameras do this). */
  mirrored: boolean;
}

/**
 * Where your eyes are relative to the webcam, in metres: x to your right as
 * you face the screen, y up, z straight out from the screen towards you.
 *
 * Distance comes from how far apart your pupils look: the closer you are, the
 * further apart they appear. Turning your head makes them look closer
 * together, so `yawRad` (from the face model) corrects for that.
 */
export function eyesToCameraSpace(
  left: ImagePoint,
  right: ImagePoint,
  cam: WebcamModel,
  yawRad = 0,
  pupilDistance = AVERAGE_PUPIL_DISTANCE,
): Vec3Like {
  const w = cam.videoWidth;
  const h = cam.videoHeight;
  const focal = w / 2 / Math.tan(((cam.hfovDeg * Math.PI) / 180) / 2);
  const dxPx = (right.x - left.x) * w;
  const dyPx = (right.y - left.y) * h;
  const apparent = Math.hypot(dxPx, dyPx) / Math.max(Math.cos(yawRad), 0.5);
  const safeApparent = Math.max(apparent, 1);

  // metres per pixel at the depth of your face
  const metresPerPx = pupilDistance / safeApparent;
  const z = focal * metresPerPx * cam.distanceScale;

  const midX = (left.x + right.x) / 2;
  const midY = (left.y + right.y) / 2;
  // The camera faces you, so moving to your right moves you left in its image.
  const sign = cam.mirrored ? 1 : -1;
  const x = sign * (midX - 0.5) * w * metresPerPx;
  const y = -(midY - 0.5) * h * metresPerPx;
  return { x, y, z };
}

/** Head yaw (turning left/right) from MediaPipe's column-major 4x4 face matrix. */
export function yawFromFaceMatrix(data: ArrayLike<number>): number {
  return Math.atan2(data[8], data[10]);
}
