// Copies MediaPipe's WebAssembly files into public/ so the face tracker can
// load them from this site instead of a third-party CDN. Runs before dev/build.
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm");
const to = join(root, "public", "mediapipe", "wasm");

if (!existsSync(from)) {
  console.error("MediaPipe isn't installed yet. Run: npm install");
  process.exit(1);
}
mkdirSync(to, { recursive: true });
cpSync(from, to, { recursive: true });
console.log("MediaPipe wasm copied to public/mediapipe/wasm");
