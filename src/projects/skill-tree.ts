import { layoutSkillTree, skillNodeSize, type SkillTreeView } from "../../supabase/functions/_shared/mcp/tracks-logic";
import { esc } from "../tracks/kit";
import type { Milestone } from "../tracks/types";

const STATE_LABEL: Record<string, string> = {
  done: "完了",
  current: "進行中",
  open: "解放",
  locked: "未解放",
};

const MIN_SCALE = 0.35;
const MAX_SCALE = 2.6;

type Camera = { x: number; y: number; scale: number; ready: boolean };

const camera: Camera = { x: 0, y: 0, scale: 1, ready: false };
let treeSize = { w: 1, h: 1 };
let dragMoved = false;
let bound = false;
const pointers = new Map<number, { x: number; y: number }>();
let pinchDist = 0;
let panOrigin = { x: 0, y: 0 };
let panMoved = false;

export function renderSkillTree(items: Milestone[], selectedId: string | null): string {
  const compact = typeof window !== "undefined" && window.innerWidth < 520;
  const tree = layoutSkillTree(items, compact);
  treeSize = { w: tree.width, h: tree.height };
  if (tree.nodes.length === 0) {
    camera.ready = false;
    return `<div class="skill-empty"><p class="empty">中間目標を置くと、スキルツリーになります。</p></div>`;
  }
  return `<div class="skill-map">
      <div class="skill-zoom" role="toolbar" aria-label="スキルツリーの表示">
        <button type="button" class="skill-zoom-btn" data-skill-zoom="in" aria-label="拡大">+</button>
        <button type="button" class="skill-zoom-btn" data-skill-zoom="out" aria-label="縮小">−</button>
        <button type="button" class="skill-zoom-btn fit" data-skill-zoom="fit" aria-label="全体を表示">全体</button>
      </div>
      <div class="skill-viewport" tabindex="0" aria-label="スキルツリー。ドラッグで移動、ホイールやピンチで拡大縮小">
        <div class="skill-stage">${svgTree(tree, selectedId, compact)}</div>
      </div>
    </div>
    <p class="hint">ドラッグで移動、ホイールやピンチで拡大縮小できます。</p>
    <ul class="skill-legend">
      <li><span class="skill-dot done"></span>完了</li>
      <li><span class="skill-dot current"></span>進行中</li>
      <li><span class="skill-dot open"></span>解放</li>
      <li><span class="skill-dot locked"></span>未解放</li>
    </ul>`;
}

export function resetSkillCamera(): void {
  camera.ready = false;
}

export function bindSkillTree(): void {
  const viewport = document.querySelector<HTMLElement>(".skill-viewport");
  const stage = document.querySelector<HTMLElement>(".skill-stage");
  if (!viewport || !stage) return;
  if (!camera.ready) defaultCamera(viewport);
  applyCamera(stage);
  if (bound) return;
  bound = true;
  document.addEventListener("click", onZoomClick);
  document.addEventListener("wheel", onWheel, { passive: false });
  document.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerUp);
}

export function skillTreeConsumedClick(): boolean {
  if (!dragMoved) return false;
  dragMoved = false;
  return true;
}

function svgTree(tree: SkillTreeView, selectedId: string | null, compact: boolean): string {
  const size = skillNodeSize(compact);
  const byId = new Map(tree.nodes.map((node) => [node.id, node]));
  const edges = tree.edges
    .map((edge) => {
      const from = byId.get(edge.from);
      const to = byId.get(edge.to);
      if (!from || !to) return "";
      const x1 = from.x + size.w / 2;
      const y1 = from.y + size.h - 1;
      const x2 = to.x + size.w / 2;
      const y2 = to.y + 1;
      const lit = from.state === "done" || to.state === "current" || to.state === "done";
      return `<line class="skill-edge ${edge.kind}${lit ? " lit" : ""}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" />`;
    })
    .join("");
  const nodes = tree.nodes
    .map((node) => {
      const selected = node.id === selectedId ? " selected" : "";
      const cx = size.w / 2;
      return `<g class="skill-node ${node.state}${selected}" transform="translate(${node.x} ${node.y})" data-action="select-node" data-id="${esc(node.id)}" role="button" tabindex="0">
        <polygon class="hex-glow" points="${hexPoints(size.w, size.h)}" />
        <polygon class="hex-face" points="${hexPoints(size.w, size.h)}" />
        <text class="skill-state" x="${cx}" y="${compact ? 28 : 32}" text-anchor="middle">${esc(STATE_LABEL[node.state] ?? node.state)}</text>
        <text class="skill-title" x="${cx}" y="${compact ? 48 : 54}" text-anchor="middle">${esc(clip(node.title, compact ? 7 : 9))}</text>
        <text class="skill-pct" x="${cx}" y="${compact ? 66 : 74}" text-anchor="middle">${node.progress}%</text>
      </g>`;
    })
    .join("");
  return `<svg class="skill-svg" viewBox="0 0 ${tree.width} ${tree.height}" width="${tree.width}" height="${tree.height}" role="img" aria-label="スキルツリー">${edges}${nodes}</svg>`;
}

function hexPoints(w: number, h: number): string {
  const inset = Math.round(w * 0.22);
  return `${inset},1 ${w - inset},1 ${w - 1},${h / 2} ${w - inset},${h - 1} ${inset},${h - 1} 1,${h / 2}`;
}

function clip(title: string, max: number): string {
  return title.length > max ? `${title.slice(0, max - 1)}…` : title;
}

function viewportEl(): HTMLElement | null {
  return document.querySelector<HTMLElement>(".skill-viewport");
}

function stageEl(): HTMLElement | null {
  return document.querySelector<HTMLElement>(".skill-stage");
}

function applyCamera(stage = stageEl()): void {
  if (!stage) return;
  stage.style.transform = `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})`;
}

function fitScale(viewport: HTMLElement): number {
  const pad = 12;
  const vw = Math.max(viewport.clientWidth, 1);
  const vh = Math.max(viewport.clientHeight, 1);
  return clamp(Math.min((vw - pad * 2) / treeSize.w, (vh - pad * 2) / treeSize.h, 1), MIN_SCALE, MAX_SCALE);
}

function placeCamera(viewport: HTMLElement, scale: number): void {
  const vw = Math.max(viewport.clientWidth, 1);
  const vh = Math.max(viewport.clientHeight, 1);
  camera.scale = scale;
  camera.x = (vw - treeSize.w * scale) / 2;
  camera.y = Math.max(12, (vh - treeSize.h * scale) / 2);
  camera.ready = true;
}

function fitCamera(viewport: HTMLElement): void {
  placeCamera(viewport, fitScale(viewport));
}

function defaultCamera(viewport: HTMLElement): void {
  const fit = fitScale(viewport);
  const readable = typeof window !== "undefined" && window.innerWidth < 520 ? Math.max(fit, 0.9) : fit;
  placeCamera(viewport, readable);
}

function zoomAt(viewport: HTMLElement, nextScale: number, cx: number, cy: number): void {
  const scale = clamp(nextScale, MIN_SCALE, MAX_SCALE);
  const wx = (cx - camera.x) / camera.scale;
  const wy = (cy - camera.y) / camera.scale;
  camera.scale = scale;
  camera.x = cx - wx * scale;
  camera.y = cy - wy * scale;
  camera.ready = true;
  applyCamera();
  void viewport;
}

function onZoomClick(event: Event): void {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const btn = target.closest("[data-skill-zoom]");
  if (!(btn instanceof HTMLElement)) return;
  const viewport = viewportEl();
  if (!viewport) return;
  event.preventDefault();
  event.stopPropagation();
  const kind = btn.dataset.skillZoom;
  const cx = viewport.clientWidth / 2;
  const cy = viewport.clientHeight / 2;
  if (kind === "in") zoomAt(viewport, camera.scale * 1.2, cx, cy);
  if (kind === "out") zoomAt(viewport, camera.scale / 1.2, cx, cy);
  if (kind === "fit") {
    fitCamera(viewport);
    applyCamera();
  }
}

function onWheel(event: WheelEvent): void {
  const viewport = viewportEl();
  if (!viewport || !(event.target instanceof Node) || !viewport.contains(event.target)) return;
  event.preventDefault();
  const rect = viewport.getBoundingClientRect();
  const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
  zoomAt(viewport, camera.scale * factor, event.clientX - rect.left, event.clientY - rect.top);
}

function onPointerDown(event: PointerEvent): void {
  const viewport = viewportEl();
  if (!viewport || !(event.target instanceof Node) || !viewport.contains(event.target)) return;
  if (event.pointerType === "mouse" && event.button !== 0) return;
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (pointers.size === 1) {
    panOrigin = { x: event.clientX, y: event.clientY };
    panMoved = false;
  }
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchDist = a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    panMoved = true;
  }
  viewport.setPointerCapture?.(event.pointerId);
}

function onPointerMove(event: PointerEvent): void {
  const viewport = viewportEl();
  if (!viewport || !pointers.has(event.pointerId)) return;
  const prev = pointers.get(event.pointerId);
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (pointers.size >= 2) {
    const [a, b] = [...pointers.values()];
    if (!a || !b) return;
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    const rect = viewport.getBoundingClientRect();
    if (pinchDist > 0) zoomAt(viewport, camera.scale * (dist / pinchDist), (a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top);
    pinchDist = dist;
    panMoved = true;
    return;
  }
  if (!prev) return;
  if (Math.hypot(event.clientX - panOrigin.x, event.clientY - panOrigin.y) > 4) panMoved = true;
  if (!panMoved) return;
  camera.x += event.clientX - prev.x;
  camera.y += event.clientY - prev.y;
  camera.ready = true;
  applyCamera();
}

function onPointerUp(event: PointerEvent): void {
  if (!pointers.has(event.pointerId)) return;
  pointers.delete(event.pointerId);
  if (pointers.size < 2) pinchDist = 0;
  if (pointers.size === 0) {
    dragMoved = panMoved;
    panMoved = false;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
