import { layoutSkillTree, skillNodeSize, type SkillTreeView } from "../../supabase/functions/_shared/mcp/tracks-logic";
import { esc } from "../tracks/kit";
import type { Milestone } from "../tracks/types";

const STATE_LABEL: Record<string, string> = {
  done: "完了",
  current: "進行中",
  open: "解放",
  locked: "未解放",
};

export function renderSkillTree(items: Milestone[], selectedId: string | null): string {
  const compact = typeof window !== "undefined" && window.innerWidth < 520;
  const tree = layoutSkillTree(items, compact);
  if (tree.nodes.length === 0) {
    return `<div class="skill-empty"><p class="empty">中間目標を置くと、スキルツリーになります。</p></div>`;
  }
  return `<p class="hint skill-scroll-hint">枝が多いときは、枠の中を横に動かせます。</p>
    <div class="skill-scroll">${svgTree(tree, selectedId, compact)}</div>
    <ul class="skill-legend">
      <li><span class="skill-dot done"></span>完了</li>
      <li><span class="skill-dot current"></span>進行中</li>
      <li><span class="skill-dot open"></span>解放</li>
      <li><span class="skill-dot locked"></span>未解放</li>
    </ul>`;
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
      const y1 = from.y + size.h;
      const x2 = to.x + size.w / 2;
      const y2 = to.y;
      const mid = (y1 + y2) / 2;
      const lit = from.state === "done" || to.state === "current" || to.state === "done";
      return `<path class="skill-edge ${edge.kind}${lit ? " lit" : ""}" d="M ${x1} ${y1} C ${x1} ${mid}, ${x2} ${mid}, ${x2} ${y2}" />`;
    })
    .join("");
  const nodes = tree.nodes
    .map((node) => {
      const selected = node.id === selectedId ? " selected" : "";
      return `<g class="skill-node ${node.state}${selected}" transform="translate(${node.x} ${node.y})" data-action="select-node" data-id="${esc(node.id)}" role="button" tabindex="0">
        <rect width="${size.w}" height="${size.h}" rx="2" />
        <text class="skill-state" x="10" y="18">${esc(STATE_LABEL[node.state] ?? node.state)}</text>
        <text class="skill-title" x="10" y="40">${esc(clip(node.title, compact ? 8 : 10))}</text>
        <text class="skill-pct" x="10" y="${compact ? 58 : 62}">${node.progress}%</text>
      </g>`;
    })
    .join("");
  return `<svg class="skill-svg" viewBox="0 0 ${tree.width} ${tree.height}" width="${tree.width}" height="${tree.height}" role="img" aria-label="スキルツリー">${edges}${nodes}</svg>`;
}

function clip(title: string, max: number): string {
  return title.length > max ? `${title.slice(0, max - 1)}…` : title;
}
