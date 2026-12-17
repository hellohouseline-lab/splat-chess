import { defaultDepth } from "./math/fit";

export interface Settings {
  /** Physical width of your whole screen, in centimetres. */
  screenWidthCm: number;
  /** Webcam's horizontal field of view, degrees. */
  webcamFov: number;
  /** Set by "I'm about 50 cm away". Corrects the distance reading. */
  distanceScale: number;
  /** Board size multiplier on top of the automatic fit. */
  zoom: number;
  /** Viewing angle, degrees down from level. */
  tiltDeg: number;
  /** Middle of the board, centimetres behind the glass. */
  depthCm: number;
  /** 0 = the camera tracks with your head, 100 = the screen is a fixed window. */
  windowPct: number;
  /** Moves the board down the screen, as a percentage of its height (negative moves it up). */
  dropPct: number;
  /** Swaps which way leaning left and right moves the view. */
  flipLeftRight: boolean;
  autoTurn: boolean;
  showCamera: boolean;
}

const KEY = "splat-chess-settings-v2";
/** Settings saved before the board was placed at a real depth behind the screen. */
const OLD_KEY = "splat-chess-settings-v1";
/** Old values that mean something different now, so they start fresh. */
const NOT_CARRIED_OVER = ["depthCm", "zoom", "dropPct", "mirrored"];

export function defaultSettings(): Settings {
  // A MacBook's screen is about 0.2 mm per CSS pixel; close enough to start.
  const screenWidthCm = Math.round(window.screen.width * 0.02 * 10) / 10;
  return {
    screenWidthCm,
    webcamFov: 62,
    distanceScale: 1,
    zoom: 1,
    tiltDeg: 25,
    depthCm: Math.round(defaultDepth(screenWidthCm / 100) * 100),
    dropPct: 8,
    windowPct: 0,
    flipLeftRight: false,
    autoTurn: false,
    showCamera: false,
  };
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...defaultSettings(), ...JSON.parse(raw) };
    const old = localStorage.getItem(OLD_KEY);
    if (old) {
      const kept = JSON.parse(old) as Record<string, unknown>;
      for (const key of NOT_CARRIED_OVER) delete kept[key];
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
