// Real-world sizes, in metres. The whole scene is built at true scale so the
// "window" illusion matches how far your head actually moves.

/** Width of one board square (a 3 cm travel-size board). */
export const SQUARE = 0.03;

/** Width of the wooden border around the 8x8 playing area. */
export const BORDER = 0.02;

/** Thickness of the board. */
export const BOARD_THICKNESS = 0.014;

/** Half the full board width, border included. */
export const BOARD_HALF = SQUARE * 4 + BORDER;

/** Spacing between splats on piece surfaces. Smaller = sharper, but more splats. */
export const PIECE_SPLAT_SPACING = 0.0009;

/** Average distance between a person's pupils. Used to judge how far away you are. */
export const AVERAGE_PUPIL_DISTANCE = 0.063;

/** Where your eyes are assumed to be when nothing is tracking them (window-local, metres). */
export const DEFAULT_EYE = { x: 0, y: 0.04, z: 0.55 };

/** The "reference" screen the scene is framed for (a 14 inch laptop), in metres. */
export const REFERENCE_SCREEN = { width: 0.3, height: 0.196 };
