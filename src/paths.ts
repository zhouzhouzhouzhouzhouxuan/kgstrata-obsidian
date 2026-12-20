export interface LinkGraphNode {
  id: string;
  label: string;
  targets: string[];
}

/** 双向邻接：A→B 与 B→A 都可走查；仅在同一层笔记之间。 */
export function adjacencyOf(nodes: LinkGraphNode[]): Map<string, Set<string>> {
  const adj = new Map<string, Set<string>>();
  for (const n of nodes) if (!adj.has(n.id)) adj.set(n.id, new Set());
  for (const n of nodes) {
    const from = adj.get(n.id)!;
    for (const t of n.targets) {
      if (!adj.has(t)) continue;
      from.add(t);
      adj.get(t)!.add(n.id);
    }
  }
  return adj;
}

/** 广度优先最短路径；不可达返回 null。 */
export function shortestPath(adj: Map<string, Set<string>>, start: string, end: string): string[] | null {
  if (!adj.has(start) || !adj.has(end)) return null;
  if (start === end) return [start];
  const queue = [start];
  const prev = new Map<string, string | null>([[start, null]]);
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    for (const next of adj.get(cur) || []) {
      if (prev.has(next)) continue;
      prev.set(next, cur);
      if (next === end) {
        const out = [end];
        let p: string | null = cur;
        while (p !== null) { out.push(p); p = prev.get(p) ?? null; }
        return out.reverse();
      }
      queue.push(next);
    }
  }
  return null;
}
