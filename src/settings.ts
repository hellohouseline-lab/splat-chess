export interface Settings {
  /** Physical width of your whole screen, in centimetres. */
  screenWidthCm: number;
  /** Webcam's horizontal field of view, degrees. */
  webcamFov: number;
  /** Set by "I'm about 50 cm away". Corrects the distance reading. */
  distanceScale: number;
  /** How far your screen leans back from upright, degrees. */
  tiltDeg: number;
  /** From the desk up to the bottom edge of your screen, centimetres. */
  deskGapCm: number;
  /** Where your eyes usually are: centimetres above the middle of the picture... */
  seatUpCm: number;
  /** ...and centimetres out from the screen. The board is laid out to suit this seat. */
  seatAwayCm: number;
  /** True once you have pressed "This is where I sit". Until then the seat is measured each visit. */
  seatChosen: boolean;
  /** Board size multiplier on top of the automatic fit. */
  zoom: number;
  /** Moves the board down the screen, as a percentage of its height (negative moves it up). */
  dropPct: number;
  /** Swaps left and right, for webcams that send a mirror image. */
  flipLeftRight: boolean;
  autoTurn: boolean;
  showCamera: boolean;
}

const KEY = "splat-chess-settings-v3";
/** Settings saved by earlier versions, newest first. */
const OLDER_KEYS = ["splat-chess-settings-v2", "splat-chess-settings-v1"];
/** The old values that still mean the same thing. Everything else starts fresh. */
const CARRIED_OVER = ["screenWidthCm", "webcamFov", "distanceScale", "tiltDeg", "autoTurn", "showCamera"];

export function defaultSettings(): Settings {
  // A MacBook's screen is about 0.2 mm per CSS pixel; close enough to start.
  const screenWidthCm = Math.round(window.screen.width * 0.02 * 10) / 10;
  // A phone is held in the hand, closer and tipped further back than a laptop on a desk.
  const phone = screenWidthCm < 20;
  return {
    screenWidthCm,
    webcamFov: 62,
    distanceScale: 1,
    tiltDeg: phone ? 30 : 20,
    deskGapCm: phone ? 4 : 3,
    seatUpCm: phone ? 0 : 4,
    seatAwayCm: phone ? 32 : 55,
    seatChosen: false,
    zoom: 1,
    dropPct: 0,
    flipLeftRight: false,
    autoTurn: false,
    showCamera: false,
  };
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...defaultSettings(), ...JSON.parse(raw) };
    for (const key of OLDER_KEYS) {
      const old = localStorage.getItem(key);
      if (!old) continue;
      const saved = JSON.parse(old) as Record<string, unknown>;
      const kept: Record<string, unknown> = {};
      for (const name of CARRIED_OVER) if (name in saved) kept[name] = saved[name];
      return { ...defaultSettings(), ...kept };
    }
  } catch {
    // ignore broken saved settings
  }
  return defaultSettings();
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(KEY, JSON.stringify(s));
}
