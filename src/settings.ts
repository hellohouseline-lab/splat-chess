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
  /** Moves the board down the screen, as a percentage of its height (negative moves it up). */
  dropPct: number;
  /** Swaps which way leaning left and right moves the view. */
  flipLeftRight: boolean;
  autoTurn: boolean;
  showCamera: boolean;
}

const KEY = "splat-chess-settings-v1";

export function defaultSettings(): Settings {
  return {
    // A MacBook's screen is about 0.2 mm per CSS pixel; close enough to start.
    screenWidthCm: Math.round(window.screen.width * 0.02 * 10) / 10,
    webcamFov: 62,
    distanceScale: 1,
    zoom: 1,
    tiltDeg: 25,
    depthCm: 20,
    dropPct: 8,
    flipLeftRight: false,
    autoTurn: false,
    showCamera: false,
  };
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...defaultSettings(), ...JSON.parse(raw) };
  } catch {
    // ignore broken saved settings
  }
  return defaultSettings();
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(KEY, JSON.stringify(s));
}
