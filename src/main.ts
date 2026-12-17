import "./style.css";
import * as THREE from "three";
import { SparkRenderer, SplatMesh } from "@sparkjsdev/spark";
import { DEFAULT_EYE } from "./config";
import { fitBoardScale, usualEyeDistance } from "./math/fit";
import { ViewWindow } from "./scene/viewWindow";
import { boardSplats, dustSplats, tableSplats } from "./splats/board";
import { ChessTable, type GameStatus } from "./game/table";
import type { PieceColor, PieceType } from "./splats/pieces";
import { HeadTracker } from "./tracking/headTracker";
import { eyesToCameraSpace } from "./tracking/headPose";
import { OneEuroFilter } from "./tracking/oneEuro";
import { type Settings, defaultSettings, loadSettings, saveSettings } from "./settings";

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;

// ---------------------------------------------------------------------------
// Scene

const canvas = $<HTMLCanvasElement>("#view");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0x070605);

const scene = new THREE.Scene();
scene.add(new SparkRenderer({ renderer }));
scene.add(new SplatMesh({ packedSplats: tableSplats() }));
scene.add(new SplatMesh({ packedSplats: boardSplats() }));
const dust = new SplatMesh({ packedSplats: dustSplats() });
scene.add(dust);

const view = new ViewWindow();
const table = new ChessTable(view.camera, canvas);
scene.add(table.group);

// ---------------------------------------------------------------------------
// Settings and sizing

let settings: Settings = loadSettings();

function metresPerPx(): number {
  return settings.screenWidthCm / 100 / window.screen.width;
}

function resize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  const mpp = metresPerPx();
  view.widthM = w * mpp;
  view.heightM = h * mpp;
  // Size the board like a real one standing `depth` behind your screen, filling the window.
  const fit = fitBoardScale({
    screenW: view.widthM,
    screenH: view.heightM,
    eye: view.usualEye,
    depth: view.depth,
    tilt: view.tilt,
  });
  view.scale = fit * settings.zoom;
}

function applySettings(): void {
  view.tilt = THREE.MathUtils.degToRad(settings.tiltDeg);
  view.depth = settings.depthCm / 100;
  view.usualEye = usualEyeDistance(settings.screenWidthCm / 100);
  view.drop = settings.dropPct / 100;
  document.body.classList.toggle("show-camera", settings.showCamera);
  resize();
}

/** Where the webcam is relative to the middle of the canvas, metres (x right, y up). */
function webcamOffset(): { x: number; y: number } {
  const mpp = metresPerPx();
  const availLeft = (window.screen as Screen & { availLeft?: number }).availLeft ?? 0;
  const chromeTop = Math.max(0, window.outerHeight - window.innerHeight);
  const cx = window.screenX - availLeft + window.innerWidth / 2;
  const cy = window.screenY + chromeTop + window.innerHeight / 2;
  // Laptop webcams sit in the middle of the top bezel, about 6 mm above the picture.
  const camX = window.screen.width / 2;
  const camY = -0.006 / mpp;
  return { x: (camX - cx) * mpp, y: (cy - camY) * mpp };
}

// ---------------------------------------------------------------------------
// Where your eye is: head tracking, the mouse, or a slow idle sway

type Mode = "sway" | "mouse" | "head";
let mode: Mode = "sway";
const video = $<HTMLVideoElement>("#webcam");
const tracker = new HeadTracker(video);
const filters = { x: new OneEuroFilter(1.0, 8), y: new OneEuroFilter(1.0, 8), z: new OneEuroFilter(0.6, 4) };
const home = new THREE.Vector3(DEFAULT_EYE.x, DEFAULT_EYE.y, DEFAULT_EYE.z);
const mouse = { x: 0, y: 0, down: false };
const goal = new THREE.Vector3();
let lastCameraEye: THREE.Vector3 | null = null;

window.addEventListener("pointermove", (e) => {
  // Only a real mouse steers the view. A finger on a phone would make the board slide
  // towards every tap, so touch leaves the view where it is.
  if (e.pointerType !== "mouse") return;
  mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouse.y = -((e.clientY / window.innerHeight) * 2 - 1);
});
window.addEventListener("pointerdown", () => (mouse.down = true));
window.addEventListener("pointerup", () => (mouse.down = false));

/**
 * Whether to read the webcam picture as a mirror image. Tested on a MacBook: read the
 * other way, leaning right moved the board the wrong way, so mirrored is the starting
 * point. "Flip left and right" in Settings swaps it for cameras that behave differently.
 */
function cameraLooksMirrored(): boolean {
  return !settings.flipLeftRight;
}

function updateEye(now: number, dt: number): void {
  home.z = view.usualEye;
  // Phones are held closer, so the mouse and idle sway move a little less there.
  const reach = view.usualEye / 0.55;
  const ease = (rate: number) => 1 - Math.exp(-dt * rate);
  if (mode === "head") {
    const fresh = tracker.poll(now);
    if (fresh && tracker.latest) {
      const p = eyesToCameraSpace(tracker.latest.left, tracker.latest.right, {
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
        hfovDeg: settings.webcamFov,
        distanceScale: settings.distanceScale,
        mirrored: cameraLooksMirrored(),
      }, tracker.latest.yaw);
      const off = webcamOffset();
      const t = now / 1000;
      view.eye.set(filters.x.filter(p.x + off.x, t), filters.y.filter(p.y + off.y, t), filters.z.filter(p.z, t));
      lastCameraEye = view.eye.clone();
      setTracking("on");
    } else if (now - tracker.lastSeenMs > 700) {
      view.eye.lerp(home, ease(1.5));
      Object.values(filters).forEach((f) => f.reset());
      lastCameraEye = null;
      setTracking("lost");
    }
    return;
  }
  if (mode === "mouse") {
    if (!mouse.down) goal.set(home.x + mouse.x * 0.16 * reach, home.y + mouse.y * 0.1 * reach, home.z);
    view.eye.lerp(goal, ease(6));
    return;
  }
  const t = now / 1000;
  goal.set(
    home.x + Math.sin(t * 0.45) * 0.13 * reach,
    home.y + Math.sin(t * 0.31) * 0.05 * reach,
    home.z + Math.sin(t * 0.21) * 0.07 * reach,
  );
  view.eye.lerp(goal, ease(3));
}

const trackingEl = $("#tracking");
const touchScreen = window.matchMedia("(pointer: coarse)").matches;
function setTracking(state: "off" | "starting" | "on" | "lost" | "mouse"): void {
  if (trackingEl.dataset.state === state) return;
  trackingEl.dataset.state = state;
  const label = trackingEl.querySelector(".label")!;
  label.textContent = {
    off: "Looking around on its own",
    starting: "Starting the camera…",
    on: "Following your head",
    lost: "Can't see you. Look at the screen",
    mouse: touchScreen ? "Camera off" : "Moving with the mouse",
  }[state];
  $("#btn-head").setAttribute("aria-pressed", String(state === "on" || state === "lost" || state === "starting"));
}

async function startHeadTracking(): Promise<boolean> {
  setTracking("starting");
  try {
    await tracker.start();
    mode = "head";
    tracker.lastSeenMs = performance.now();
    return true;
  } catch (err) {
    tracker.stop();
    const name = (err as Error).name;
    const message =
      name === "NotAllowedError"
        ? "Camera access was blocked. Click the camera icon in the address bar, allow it, then try again."
        : name === "NotFoundError"
          ? "No webcam was found."
          : `The webcam couldn't start (${(err as Error).message}).`;
    useMouse();
    showToast(message, 6000);
    const introError = $("#intro-error");
    introError.textContent = message;
    introError.hidden = false;
    return false;
  }
}

function useMouse(): void {
  if (tracker.running) tracker.stop();
  mode = "mouse";
  setTracking("mouse");
}

// ---------------------------------------------------------------------------
// HUD

const statusEl = $("#status");
const movesEl = $("#moves");
const undoBtn = $<HTMLButtonElement>("#btn-undo");

table.onChange = (s: GameStatus) => {
  statusEl.textContent = s.text;
  statusEl.dataset.tone = s.over ? "over" : s.check ? "check" : "";
  undoBtn.disabled = !s.canUndo;
  const pairs: string[] = [];
  for (let i = 0; i < s.moves.length; i += 2) {
    pairs.push(`<li><b>${i / 2 + 1}.</b>${s.moves[i]}${s.moves[i + 1] ? ` ${s.moves[i + 1]}` : ""}</li>`);
  }
  movesEl.innerHTML = pairs.slice(-10).join("");
};
table.onChange(table.status());

table.onMoveMade = () => {
  if (settings.autoTurn) view.turnTo(table.chess.turn() as PieceColor);
};

const promoEl = $("#promotion");
table.choosePromotion = (color: PieceColor) =>
  new Promise<PieceType | null>((resolve) => {
    const glyphs: Record<string, string> = color === "w"
      ? { q: "♕", r: "♖", b: "♗", n: "♘" }
      : { q: "♛", r: "♜", b: "♝", n: "♞" };
    promoEl.querySelectorAll<HTMLButtonElement>("[data-piece]").forEach((btn) => {
      btn.querySelector(".glyph")!.textContent = glyphs[btn.dataset.piece!];
      btn.onclick = () => done(btn.dataset.piece as PieceType);
    });
    $("#promotion-cancel").onclick = () => done(null);
    promoEl.hidden = false;
    function done(choice: PieceType | null) {
      promoEl.hidden = true;
      resolve(choice);
    }
  });

let toastTimer = 0;
function showToast(text: string, ms = 2600): void {
  const el = $("#toast");
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (el.hidden = true), ms);
}

let newGameArmedUntil = 0;
function newGame(): void {
  const s = table.status();
  if (s.moves.length > 0 && !s.over && performance.now() > newGameArmedUntil) {
    newGameArmedUntil = performance.now() + 3000;
    showToast("Press New game again to start over");
    return;
  }
  newGameArmedUntil = 0;
  table.newGame();
  view.turnTo("w");
}

function turnBoard(): void {
  view.turnTo(view.facing === "w" ? "b" : "w");
}

async function toggleHead(): Promise<void> {
  if (mode === "head") {
    useMouse();
    showToast(touchScreen ? "Head tracking off" : "Head tracking off. The mouse moves the view now.");
  } else if (await startHeadTracking()) {
    showToast("Head tracking on. Lean around!");
  }
}

const settingsEl = $("#settings");
function toggleSettings(force?: boolean): void {
  settingsEl.hidden = force === undefined ? !settingsEl.hidden : !force;
}

undoBtn.onclick = () => table.undo();
$("#btn-new").onclick = newGame;
$("#btn-turn").onclick = turnBoard;
$("#btn-head").onclick = () => void toggleHead();
$("#btn-settings").onclick = () => toggleSettings();
$("#settings-close").onclick = () => toggleSettings(false);

$("#start-webcam").onclick = async () => {
  if (await startHeadTracking()) $("#intro").hidden = true;
};
$("#start-mouse").onclick = () => {
  useMouse();
  $("#intro").hidden = true;
};

window.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if ((e.target as HTMLElement).closest("input, textarea, select")) return;
  const key = e.key.toLowerCase();
  if (key === "escape") {
    if (!settingsEl.hidden) toggleSettings(false);
    else table.deselect();
    return;
  }
  if (!$("#intro").hidden) {
    if (key === "f") toggleFullscreen();
    return;
  }
  if (key === "u") table.undo();
  else if (key === "n") newGame();
  else if (key === "b") turnBoard();
  else if (key === "h") void toggleHead();
  else if (key === "s") toggleSettings();
  else if (key === "f") toggleFullscreen();
  else if (key === "c") {
    settings.showCamera = !settings.showCamera;
    saveSettings(settings);
    syncForm();
    applySettings();
  }
});

function toggleFullscreen(): void {
  // iPhones don't let web pages go full screen, so this quietly does nothing there.
  if (document.fullscreenElement) void document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

// ---------------------------------------------------------------------------
// Settings panel

const format: Partial<Record<keyof Settings, (v: number) => string>> = {
  screenWidthCm: (v) => `${v.toFixed(1)} cm`,
  webcamFov: (v) => `${v}°`,
  zoom: (v) => `${v.toFixed(2)}×`,
  tiltDeg: (v) => `${v}°`,
  depthCm: (v) => `${v} cm`,
  dropPct: (v) => (v === 0 ? "centred" : `${Math.abs(v)}% ${v > 0 ? "lower" : "higher"}`),
};

function syncForm(): void {
  settingsEl.querySelectorAll<HTMLInputElement>("input[name]").forEach((input) => {
    const key = input.name as keyof Settings;
    const value = settings[key];
    if (input.type === "checkbox") input.checked = Boolean(value);
    else input.value = String(value);
    const out = settingsEl.querySelector(`output[data-for="${key}"]`);
    if (out && typeof value === "number") out.textContent = format[key]?.(value) ?? String(value);
  });
}

settingsEl.addEventListener("input", (e) => {
  const input = e.target as HTMLInputElement;
  if (!input.name) return;
  const key = input.name as keyof Settings;
  (settings as unknown as Record<string, number | boolean>)[key] =
    input.type === "checkbox" ? input.checked : Number(input.value);
  saveSettings(settings);
  syncForm();
  applySettings();
});

$("#settings-reset").onclick = () => {
  settings = defaultSettings();
  saveSettings(settings);
  syncForm();
  applySettings();
  showToast("Settings reset");
};

$("#calibrate").onclick = () => {
  if (mode !== "head" || !tracker.latest) {
    showToast("Turn on head tracking first, and look at the screen");
    return;
  }
  const raw = eyesToCameraSpace(tracker.latest.left, tracker.latest.right, {
    videoWidth: video.videoWidth,
    videoHeight: video.videoHeight,
    hfovDeg: settings.webcamFov,
    distanceScale: 1,
    mirrored: cameraLooksMirrored(),
  }, tracker.latest.yaw);
  settings.distanceScale = 0.5 / raw.z;
  saveSettings(settings);
  showToast("Got it. Distances are now set from 50 cm");
};

const readout = $("#readout");
function updateReadout(): void {
  if (settingsEl.hidden) return;
  if (!lastCameraEye) {
    readout.textContent = mode === "head" ? "Your eyes: looking for you…" : "Your eyes: not tracked";
    return;
  }
  const e = lastCameraEye;
  const lr = `${Math.abs(e.x * 100).toFixed(0)} cm ${e.x >= 0 ? "right" : "left"}`;
  const ud = `${Math.abs(e.y * 100).toFixed(0)} cm ${e.y >= 0 ? "up" : "down"}`;
  readout.textContent = `Your eyes: ${lr}, ${ud}, ${(e.z * 100).toFixed(0)} cm away`;
}

// ---------------------------------------------------------------------------
// Go

syncForm();
applySettings();
window.addEventListener("resize", resize);
document.addEventListener("fullscreenchange", resize);
setTracking("off");

let last = performance.now();
let frame = 0;
renderer.setAnimationLoop((now: number) => {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  updateEye(now, dt);
  view.update(dt);
  table.update(dt);
  dust.rotation.y += dt * 0.015;
  dust.position.y = Math.sin(now / 3000) * 0.002;
  renderer.render(scene, view.camera);
  if (++frame % 10 === 0) updateReadout();
});

// Handy for poking at things from the browser console.
Object.assign(window, { splatChess: { view, table, settings: () => settings } });
