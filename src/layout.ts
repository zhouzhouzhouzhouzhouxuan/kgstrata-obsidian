import type { StrataData, StrataLayout } from 'kgstrata';
import { resolve, layoutStrata } from 'kgstrata/headless';

export function computeLayoutMainThread(data: StrataData): StrataLayout {
  const { resolved } = resolve(data);
  const most = Math.max(1, ...resolved.layers.map((l) => l.nodes.length));
  const layout = layoutStrata(resolved, { radius: 26 * Math.max(1, Math.sqrt(most / 110)) });
  return enrichLayout(layout, data);
}

/**
 * 让节点排布更有层次感：
 * - 按连接数（degree）把节点分为核心/重要/普通三档
 * - 核心节点更靠近圆心，普通节点更分散到外围
 * - 同组节点保持扇区归属，但组内按重要性径向分层
 */
function enrichLayout(layout: StrataLayout, data: StrataData): StrataLayout {
  const degree = new Map<string, number>();
  for (const r of data.relations) {
    degree.set(r.source, (degree.get(r.source) ?? 0) + 1);
    degree.set(r.target, (degree.get(r.target) ?? 0) + 1);
  }
  const nodes = [...layout.nodes.values()];
  if (nodes.length === 0) return layout;
  const maxDeg = Math.max(1, ...nodes.map((n) => degree.get(n.id) ?? 0));
  for (const n of nodes) {
    const deg = degree.get(n.id) ?? 0;
    const importance = deg / maxDeg; // 0..1
    const dist = Math.hypot(n.x, n.z);
    if (dist < 1e-6) continue;
    // 重要性高的节点向内收，低的向外扩；保持角度不变
    const targetDist = dist * (1.25 - 0.5 * importance);
    const scale = targetDist / dist;
    layout.nodes.set(n.id, { ...n, x: n.x * scale, z: n.z * scale });
  }
  return layout;
}

export async function computeLayout(data: StrataData, workerSrc: string | null, timeoutMs = 8000) {
  const t0 = performance.now();
  if (workerSrc) {
    try {
      const layout = await runOnceWorker(data, workerSrc, timeoutMs);
      if (layout) return { layout, viaWorker: true, ms: Math.round(performance.now() - t0) };
    } catch { /* fall through */ }
  }
  const layout = computeLayoutMainThread(data);
  return { layout, viaWorker: false, ms: Math.round(performance.now() - t0) };
}

function runOnceWorker(data: StrataData, src: string, timeoutMs: number): Promise<StrataLayout | null> {
  return new Promise((res) => {
    let url: string | null = null;
    let worker: Worker | null = null;
    let settled = false;
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    const finish = (v: StrataLayout | null) => {
      if (settled) return; settled = true;
      window.clearTimeout(timer);
      try { worker?.terminate(); } catch { /* ignore */ }
      if (url) { try { URL.revokeObjectURL(url); } catch { /* ignore */ } }
      res(v);
    };
    try {
      const blob = new Blob([src], { type: 'text/javascript' });
      url = URL.createObjectURL(blob);
      worker = new Worker(url);
      worker.onmessage = (e: MessageEvent<{ ok: boolean; layout?: StrataLayout }>) => {
        finish(e.data?.ok && e.data.layout ? e.data.layout : null);
      };
      worker.onerror = () => finish(null);
      worker.postMessage({ data });
    } catch { finish(null); }
  });
}

/**
 * 预计算布局的 LayoutProvider：setData 时引擎同步调 provider，第一次返回预计算布局，
 * 之后返回 null 让引擎自算（例如展开子节点重排时）。
 */
export function makeInjectedProvider(getLayout: () => StrataLayout | null) {
  let consumed = false;
  return () => {
    if (consumed) return null;
    consumed = true;
    return getLayout();
  };
}
