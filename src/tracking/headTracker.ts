import { FaceLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";
import { type ImagePoint, yawFromFaceMatrix } from "./headPose";

// Google's face model. It's downloaded once by the browser and cached; the
// webcam picture itself never leaves your computer.
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

// Centre of each iris in MediaPipe's 478-point face mesh.
const IRIS_A = 468;
const IRIS_B = 473;

export interface FaceReading {
  left: ImagePoint;
  right: ImagePoint;
  yaw: number;
}

export class HeadTracker {
  readonly video: HTMLVideoElement;
  private landmarker: FaceLandmarker | null = null;
  private stream: MediaStream | null = null;
  private lastVideoTime = -1;
  latest: FaceReading | null = null;
  lastSeenMs = 0;

  constructor(video: HTMLVideoElement) {
    this.video = video;
  }

  get running(): boolean {
    return this.stream !== null;
  }

  async start(): Promise<void> {
    if (this.stream) return;
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
      audio: false,
    });
    this.video.srcObject = this.stream;
    await this.video.play();
    if (!this.landmarker) {
      const files = await FilesetResolver.forVisionTasks(`${import.meta.env.BASE_URL}mediapipe/wasm`);
      this.landmarker = await FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
        runningMode: "VIDEO",
        numFaces: 1,
        outputFacialTransformationMatrixes: true,
      });
    }
  }

  stop(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
    this.latest = null;
    this.lastVideoTime = -1;
  }

  /** Call every frame. Returns true when a fresh face reading came in. */
  poll(nowMs: number): boolean {
    if (!this.landmarker || !this.stream || this.video.readyState < 2) return false;
    if (this.video.currentTime === this.lastVideoTime) return false;
    this.lastVideoTime = this.video.currentTime;
    const result = this.landmarker.detectForVideo(this.video, nowMs);
    const face = result.faceLandmarks[0];
    if (!face || face.length <= IRIS_B) return false;
    const matrix = result.facialTransformationMatrixes?.[0]?.data;
    this.latest = {
      left: { x: face[IRIS_A].x, y: face[IRIS_A].y },
      right: { x: face[IRIS_B].x, y: face[IRIS_B].y },
      yaw: matrix ? yawFromFaceMatrix(matrix) : 0,
    };
    this.lastSeenMs = nowMs;
    return true;
  }
}
