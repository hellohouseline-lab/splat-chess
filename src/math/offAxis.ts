export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface Frustum {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * The asymmetric ("off-axis") view frustum for an eye looking through a
 * rectangular window. The window is centred on the origin in the z = 0 plane,
 * the eye sits in front of it at +z. This is what makes the screen behave like
 * a pane of glass: as the eye moves, the window edges stay fixed and only the
 * view through them changes.
 */
export function offAxisFrustum(eye: Vec3Like, halfWidth: number, halfHeight: number, near: number): Frustum {
  const k = near / eye.z;
  return {
    left: (-halfWidth - eye.x) * k,
    right: (halfWidth - eye.x) * k,
    bottom: (-halfHeight - eye.y) * k,
    top: (halfHeight - eye.y) * k,
  };
}

/**
 * Where the view is framed from. With `windowAmount` at 1 the frame follows your eye,
 * so the screen's edges stay fixed like a pane of glass and the board seems to turn as
 * you move. At 0 the frame stays as it was from `home`, so the camera simply slides
 * with your head like a tracking shot: the board glides across the screen the other
 * way, near parts faster than far ones.
 */
export function framingEye(eye: Vec3Like, home: Vec3Like, windowAmount: number): Vec3Like {
  return {
    x: home.x + (eye.x - home.x) * windowAmount,
    y: home.y + (eye.y - home.y) * windowAmount,
    z: home.z + (eye.z - home.z) * windowAmount,
  };
}

/** Keeps the eye in a sensible box in front of the screen so the maths never breaks. */
export function clampEye(eye: Vec3Like): Vec3Like {
  return {
    x: Math.max(-0.6, Math.min(0.6, eye.x)),
    y: Math.max(-0.5, Math.min(0.6, eye.y)),
    z: Math.max(0.18, Math.min(2.0, eye.z)),
  };
}
