import * as THREE from "three";
import { Chess, type Move, type Square } from "chess.js";
import { SplatMesh } from "@sparkjsdev/spark";
import { BOARD_HALF, SQUARE } from "../config";
import { squareToWorld, worldToSquare } from "../chess/squares";
import { PIECE_SIZE, type PieceColor, type PieceType, pieceSplats } from "../splats/pieces";
import { checkGlowSplats, dotSplats, ringSplats, squareTintSplats } from "../splats/markers";

type Where = { kind: "square"; square: string } | { kind: "tray"; color: PieceColor; index: number };

interface Tween {
  from: THREE.Vector3;
  to: THREE.Vector3;
  start: number;
  duration: number;
  arc: number;
  scaleFrom: number;
  scaleTo: number;
}

interface Piece {
  id: number;
  type: PieceType;
  color: PieceColor;
  mesh: SplatMesh;
  where: Where;
  /** resting position (without the "picked up" lift) */
  pos: THREE.Vector3;
  scale: number;
  lift: number;
  liftTarget: number;
  tween: Tween | null;
  fade: { from: number; to: number; start: number; duration: number; dispose: boolean } | null;
}

export interface GameStatus {
  turn: PieceColor;
  text: string;
  over: boolean;
  check: boolean;
  canUndo: boolean;
  moves: string[];
}

const TRAY_SCALE = 0.78;
const PICKED_UP = 0.007;
const DRAG_HEIGHT = 0.014;

function trayPosition(color: PieceColor, index: number): THREE.Vector3 {
  // Pieces White has taken line up on White's right, Black's haul on the left.
  const side = color === "b" ? 1 : -1;
  const column = Math.floor(index / 8);
  const row = index % 8;
  // Start a little back from the near edge, where more of the table is in view.
  return new THREE.Vector3(side * (BOARD_HALF + 0.019 + column * 0.022), 0, 0.03 - row * 0.022);
}

function wherePosition(w: Where): THREE.Vector3 {
  if (w.kind === "square") {
    const p = squareToWorld(w.square);
    return new THREE.Vector3(p.x, 0, p.z);
  }
  return trayPosition(w.color, w.index);
}

function sameWhere(a: Where, b: Where): boolean {
  if (a.kind === "square" && b.kind === "square") return a.square === b.square;
  if (a.kind === "tray" && b.kind === "tray") return a.color === b.color && a.index === b.index;
  return false;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * The chess game and everything you can see on the board: pieces, highlights
 * and animation. chess.js keeps the rules; this keeps the splats in step.
 */
export class ChessTable {
  readonly chess = new Chess();
  readonly group = new THREE.Group();
  private pieces: Piece[] = [];
  private nextId = 1;
  private time = 0;

  private selected: string | null = null;
  private legal = new Map<string, Move[]>();
  private dots: SplatMesh[] = [];
  private rings: SplatMesh[] = [];
  private selectTint: SplatMesh;
  private hoverTint: SplatMesh;
  private lastTints: SplatMesh[];
  private checkGlow: SplatMesh;

  private drag: { piece: Piece; startX: number; startY: number; active: boolean; wasSelected: boolean } | null = null;
  private readonly raycaster = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  /** Asks the player which piece a pawn becomes. Set by the UI. */
  choosePromotion: (color: PieceColor) => Promise<PieceType | null> = async () => "q";
  onChange: (status: GameStatus) => void = () => {};
  onMoveMade: (move: Move) => void = () => {};
  locked = false;

  constructor(private readonly camera: THREE.Camera, private readonly canvas: HTMLCanvasElement) {
    const dot = dotSplats();
    const ring = ringSplats();
    for (let i = 0; i < 28; i++) this.dots.push(this.marker(dot));
    for (let i = 0; i < 10; i++) this.rings.push(this.marker(ring));
    this.selectTint = this.marker(squareTintSplats(new THREE.Color(1, 0.86, 0.35), 0.42));
    this.hoverTint = this.marker(squareTintSplats(new THREE.Color(1, 0.97, 0.88), 0.16));
    const lastPacked = squareTintSplats(new THREE.Color(1, 0.8, 0.3), 0.26);
    this.lastTints = [this.marker(lastPacked), this.marker(lastPacked)];
    this.checkGlow = this.marker(checkGlowSplats());
    this.sync(null, true);
    this.bindInput();
  }

  private marker(packedSplats: ReturnType<typeof dotSplats>): SplatMesh {
    const m = new SplatMesh({ packedSplats });
    m.visible = false;
    this.group.add(m);
    return m;
  }

  // ---------------------------------------------------------------- state

  status(): GameStatus {
    const c = this.chess;
    const turn = c.turn() as PieceColor;
    const name = turn === "w" ? "White" : "Black";
    const other = turn === "w" ? "Black" : "White";
    let text = `${name} to move`;
    if (c.isCheckmate()) text = `Checkmate. ${other} wins`;
    else if (c.isStalemate()) text = "Stalemate. It's a draw";
    else if (c.isThreefoldRepetition()) text = "Draw: the same position three times";
    else if (c.isInsufficientMaterial()) text = "Draw: not enough pieces left to checkmate";
    else if (c.isDrawByFiftyMoves()) text = "Draw: 50 moves without a capture or pawn move";
    else if (c.isCheck()) text = `${name} is in check`;
    return {
      turn,
      text,
      over: c.isGameOver(),
      check: c.isCheck(),
      canUndo: c.history().length > 0,
      moves: c.history(),
    };
  }

  newGame(): void {
    this.chess.reset();
    this.deselect();
    this.sync(null);
  }

  undo(): void {
    if (this.locked || !this.chess.undo()) return;
    this.deselect();
    this.sync(null);
  }

  // ---------------------------------------------------------------- syncing

  /**
   * Makes the pieces on screen match the game. Pieces already in the right
   * place stay put; the rest glide to wherever they now belong (including the
   * capture trays), so moves, captures, castling, undo and "new game" all
   * animate the same way.
   */
  private sync(lastMove: Move | null, instant = false): void {
    const targets: { type: PieceType; color: PieceColor; where: Where }[] = [];
    for (const row of this.chess.board()) {
      for (const cell of row) {
        if (cell) targets.push({ type: cell.type, color: cell.color, where: { kind: "square", square: cell.square } });
      }
    }
    const trayCount: Record<PieceColor, number> = { w: 0, b: 0 };
    for (const m of this.chess.history({ verbose: true })) {
      if (!m.captured) continue;
      const color: PieceColor = m.color === "w" ? "b" : "w";
      targets.push({ type: m.captured, color, where: { kind: "tray", color, index: trayCount[color]++ } });
    }

    const free = new Set(this.pieces.filter((p) => !p.fade?.dispose));
    const unmatched: typeof targets = [];
    for (const t of targets) {
      const hit = [...free].find((p) => p.type === t.type && p.color === t.color && sameWhere(p.where, t.where));
      if (hit) free.delete(hit);
      else unmatched.push(t);
    }

    // Deal with the promoting pawn first so it can't be "reused" elsewhere.
    let promotedDelay = 0;
    if (lastMove?.promotion) {
      const pawn = [...free].find(
        (p) => p.type === "p" && p.where.kind === "square" && p.where.square === lastMove.from,
      );
      if (pawn) {
        free.delete(pawn);
        this.moveTo(pawn, { kind: "square", square: lastMove.to }, false);
        this.fadeOut(pawn, 0.25);
        promotedDelay = 0.25;
      }
    }

    for (const t of unmatched) {
      const goal = wherePosition(t.where);
      let best: Piece | null = null;
      let bestD = Infinity;
      for (const p of free) {
        if (p.type !== t.type || p.color !== t.color) continue;
        const d = p.pos.distanceTo(goal);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      if (best) {
        free.delete(best);
        this.moveTo(best, t.where, instant);
      } else {
        this.spawn(t.type, t.color, t.where, instant ? 0 : 0.35, promotedDelay);
      }
    }
    for (const p of free) this.fadeOut(p, 0);

    this.updateMarkers(lastMove ?? this.lastMove());
    this.onChange(this.status());
  }

  private lastMove(): Move | null {
    const h = this.chess.history({ verbose: true });
    return h.length ? h[h.length - 1] : null;
  }

  private spawn(type: PieceType, color: PieceColor, where: Where, fadeIn: number, delay = 0): Piece {
    const mesh = new SplatMesh({ packedSplats: pieceSplats(type, color) });
    const scale = where.kind === "tray" ? TRAY_SCALE : 1;
    const piece: Piece = {
      id: this.nextId++,
      type,
      color,
      mesh,
      where,
      pos: wherePosition(where),
      scale,
      lift: 0,
      liftTarget: 0,
      tween: null,
      fade: fadeIn > 0 ? { from: 0, to: 1, start: this.time + delay, duration: fadeIn, dispose: false } : null,
    };
    mesh.opacity = fadeIn > 0 ? 0 : 1;
    this.group.add(mesh);
    this.pieces.push(piece);
    this.place(piece);
    return piece;
  }

  private moveTo(p: Piece, where: Where, instant: boolean): void {
    const from = p.mesh.position.clone();
    const to = wherePosition(where);
    p.where = where;
    p.liftTarget = 0;
    const scaleTo = where.kind === "tray" ? TRAY_SCALE : 1;
    if (instant) {
      p.pos.copy(to);
      p.scale = scaleTo;
      p.tween = null;
      p.lift = 0;
      return;
    }
    const dist = from.distanceTo(to);
    const hop = p.type === "n" ? 0.022 : 0.006;
    p.tween = {
      from,
      to,
      start: this.time,
      duration: 0.28 + Math.min(0.45, dist * 2.2),
      arc: hop + dist * 0.12 + (where.kind === "tray" ? 0.02 : 0),
      scaleFrom: p.scale,
      scaleTo,
    };
    p.lift = 0;
    p.pos.copy(to);
  }

  private fadeOut(p: Piece, delay: number): void {
    p.fade = { from: p.mesh.opacity, to: 0, start: this.time + delay, duration: 0.3, dispose: true };
  }

  private place(p: Piece): void {
    p.mesh.position.set(p.pos.x, p.pos.y + p.lift, p.pos.z);
    p.mesh.scale.setScalar(p.scale);
  }

  // ---------------------------------------------------------------- per frame

  update(dt: number): void {
    this.time += dt;
    const k = 1 - Math.exp(-dt * 14);
    for (const p of [...this.pieces]) {
      if (this.drag?.active && this.drag.piece === p) continue;
      p.lift += (p.liftTarget - p.lift) * k;
      if (p.tween) {
        const tw = p.tween;
        const t = Math.min(1, (this.time - tw.start) / tw.duration);
        const e = ease(t);
        p.mesh.position.lerpVectors(tw.from, tw.to, e);
        p.mesh.position.y += Math.sin(Math.PI * e) * tw.arc;
        p.scale = tw.scaleFrom + (tw.scaleTo - tw.scaleFrom) * e;
        p.mesh.scale.setScalar(p.scale);
        if (t >= 1) {
          p.tween = null;
          this.place(p);
        }
      } else {
        this.place(p);
      }
      if (p.fade && this.time >= p.fade.start) {
        const t = Math.min(1, (this.time - p.fade.start) / p.fade.duration);
        p.mesh.opacity = p.fade.from + (p.fade.to - p.fade.from) * t;
        if (t >= 1) {
          if (p.fade.dispose) {
            this.group.remove(p.mesh);
            this.pieces = this.pieces.filter((x) => x !== p);
          }
          p.fade = null;
        }
      }
    }
    // gentle pulse on the "you can move here" dots
    const pulse = 0.85 + 0.15 * Math.sin(this.time * 4);
    for (const d of this.dots) if (d.visible) d.scale.setScalar(pulse);
    if (this.checkGlow.visible) this.checkGlow.opacity = 0.75 + 0.25 * Math.sin(this.time * 5);
  }

  // ---------------------------------------------------------------- selecting and moving

  private pieceOn(square: string): Piece | undefined {
    return this.pieces.find((p) => !p.fade?.dispose && p.where.kind === "square" && p.where.square === square);
  }

  private select(square: string): void {
    this.deselect();
    const moves = this.chess.moves({ square: square as Square, verbose: true });
    if (!moves.length) {
      // still lift it a little so it feels responsive, but show no targets
    }
    this.selected = square;
    for (const m of moves) {
      const list = this.legal.get(m.to) ?? [];
      list.push(m);
      this.legal.set(m.to, list);
    }
    const piece = this.pieceOn(square);
    if (piece) piece.liftTarget = PICKED_UP;
    this.updateMarkers(this.lastMove());
  }

  deselect(): void {
    if (this.selected) {
      const piece = this.pieceOn(this.selected);
      if (piece) piece.liftTarget = 0;
    }
    this.selected = null;
    this.legal.clear();
    this.updateMarkers(this.lastMove());
  }

  private async tryMove(from: string, to: string): Promise<boolean> {
    const options = this.legal.get(to);
    if (!options?.length) return false;
    let promotion: PieceType | undefined;
    if (options.some((m) => m.promotion)) {
      this.locked = true;
      const choice = await this.choosePromotion(this.chess.turn() as PieceColor);
      this.locked = false;
      if (!choice) return false;
      promotion = choice;
    }
    const move = this.chess.move({ from, to, promotion });
    this.selected = null;
    this.legal.clear();
    this.sync(move);
    this.onMoveMade(move);
    return true;
  }

  private updateMarkers(last: Move | null): void {
    const put = (m: SplatMesh, square: string) => {
      const p = squareToWorld(square);
      m.position.set(p.x, 0, p.z);
      m.visible = true;
    };
    for (const d of this.dots) d.visible = false;
    for (const r of this.rings) r.visible = false;
    this.selectTint.visible = false;
    this.lastTints.forEach((t) => (t.visible = false));
    this.checkGlow.visible = false;

    if (last) {
      put(this.lastTints[0], last.from);
      put(this.lastTints[1], last.to);
    }
    if (this.selected) {
      put(this.selectTint, this.selected);
      let di = 0;
      let ri = 0;
      for (const [to, moves] of this.legal) {
        const capture = moves.some((m) => m.captured);
        if (capture && ri < this.rings.length) put(this.rings[ri++], to);
        else if (di < this.dots.length) put(this.dots[di++], to);
      }
    }
    if (this.chess.isCheck()) {
      const turn = this.chess.turn();
      for (const row of this.chess.board()) {
        for (const c of row) if (c && c.type === "k" && c.color === turn) put(this.checkGlow, c.square);
      }
    }
  }

  // ---------------------------------------------------------------- pointer input

  private ray(e: PointerEvent): THREE.Ray {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    return this.raycaster.ray;
  }

  /** Which square the pointer is over, preferring a piece if you're pointing at its body. */
  private pick(e: PointerEvent): { square: string | null; piece: Piece | null; boardPoint: THREE.Vector3 | null } {
    const ray = this.ray(e);
    const boardPoint = ray.intersectPlane(this.plane, new THREE.Vector3());
    // Walk along the ray from just above the tallest piece down to the board and note
    // every piece whose silhouette it passes through, nearest first. Pieces are treated
    // as a wide base with a narrower body, which matches what you see far better than a
    // box does.
    const onBoard = this.pieces.filter((p) => p.where.kind === "square" && !p.fade?.dispose);
    const hits: Piece[] = [];
    const top = 1.75 * SQUARE + PICKED_UP;
    const dy = ray.direction.y;
    if (dy < -1e-4) {
      const tStart = Math.max(0, (ray.origin.y - top) / -dy);
      const tEnd = ray.origin.y / -dy;
      const pt = new THREE.Vector3();
      for (let t = tStart; t <= tEnd; t += 0.0008) {
        ray.at(t, pt);
        for (const p of onBoard) {
          if (hits.includes(p)) continue;
          const { height, radius } = PIECE_SIZE[p.type];
          const y = pt.y - p.lift;
          if (y < 0 || y > height * SQUARE) continue;
          const r = radius * SQUARE * (y < height * SQUARE * 0.22 ? 1 : 0.68);
          if ((pt.x - p.pos.x) ** 2 + (pt.z - p.pos.z) ** 2 < r * r) hits.push(p);
        }
      }
    }
    const boardSquare = boardPoint ? worldToSquare(boardPoint.x, boardPoint.z) : null;
    // When a tap or click passes through more than one piece (easy on a small phone
    // screen), choose the one that makes sense: a capture first, then one of your
    // own pieces that can move, then the square under the pointer if it's a legal move.
    const sq = (p: Piece) => (p.where as { square: string }).square;
    const turn = this.chess.turn();
    const chosen =
      hits.find((p) => this.selected !== null && this.legal.has(sq(p))) ??
      hits.find((p) => p.color === turn && this.chess.moves({ square: sq(p) as Square }).length > 0) ??
      (boardSquare && this.selected !== null && this.legal.has(boardSquare) ? null : hits[0]);
    if (chosen) return { square: sq(chosen), piece: chosen, boardPoint };
    return { square: boardSquare, piece: boardSquare ? this.pieceOn(boardSquare) ?? null : null, boardPoint };
  }

  private bindInput(): void {
    const c = this.canvas;
    c.addEventListener("pointerdown", (e) => {
      if (this.locked || e.button !== 0) return;
      const { square, piece } = this.pick(e);
      if (!square) {
        this.deselect();
        return;
      }
      if (this.selected && this.legal.has(square) && square !== this.selected) {
        void this.tryMove(this.selected, square);
        return;
      }
      const turn = this.chess.turn();
      if (piece && piece.color === turn && !this.chess.isGameOver()) {
        const wasSelected = this.selected === square;
        if (!wasSelected) this.select(square);
        this.drag = { piece, startX: e.clientX, startY: e.clientY, active: false, wasSelected };
        c.setPointerCapture(e.pointerId);
      } else {
        this.deselect();
      }
    });

    c.addEventListener("pointermove", (e) => {
      if (this.drag) {
        const d = this.drag;
        if (!d.active && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 6) d.active = true;
        if (d.active) {
          const ray = this.ray(e);
          const lifted = new THREE.Plane(new THREE.Vector3(0, 1, 0), -DRAG_HEIGHT);
          const pt = ray.intersectPlane(lifted, new THREE.Vector3());
          if (pt) d.piece.mesh.position.set(pt.x, DRAG_HEIGHT, pt.z);
          const sq = pt ? worldToSquare(pt.x, pt.z) : null;
          this.showHover(sq && this.legal.has(sq) ? sq : null);
        }
        return;
      }
      const { square, piece } = this.pick(e);
      const turn = this.chess.turn();
      const actionable =
        !this.locked &&
        square !== null &&
        ((piece && piece.color === turn) || (this.selected !== null && this.legal.has(square)));
      c.style.cursor = actionable ? "pointer" : "default";
      this.showHover(actionable ? square : null);
    });

    const finish = (e: PointerEvent) => {
      const d = this.drag;
      if (!d) return;
      this.drag = null;
      this.showHover(null);
      if (d.active) {
        const ray = this.ray(e);
        const lifted = new THREE.Plane(new THREE.Vector3(0, 1, 0), -DRAG_HEIGHT);
        const pt = ray.intersectPlane(lifted, new THREE.Vector3());
        const sq = pt ? worldToSquare(pt.x, pt.z) : null;
        const from = this.selected;
        if (from && sq && this.legal.has(sq)) {
          void this.tryMove(from, sq).then((ok) => {
            if (!ok) this.dropBack(d.piece);
          });
        } else {
          this.dropBack(d.piece);
        }
      } else if (d.wasSelected) {
        this.deselect();
      }
    };
    c.addEventListener("pointerup", finish);
    c.addEventListener("pointercancel", finish);
  }

  private dropBack(p: Piece): void {
    p.tween = {
      from: p.mesh.position.clone(),
      to: p.pos.clone(),
      start: this.time,
      duration: 0.25,
      arc: 0,
      scaleFrom: p.scale,
      scaleTo: p.scale,
    };
    p.lift = 0;
  }

  private showHover(square: string | null): void {
    if (!square || square === this.selected) {
      this.hoverTint.visible = false;
      return;
    }
    const p = squareToWorld(square);
    this.hoverTint.position.set(p.x, 0, p.z);
    this.hoverTint.visible = true;
  }
}
