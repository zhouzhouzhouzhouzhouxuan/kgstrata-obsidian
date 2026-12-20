import type { Strata, StrataLayout, StrataOptions } from 'kgstrata';
import type { StrataData, DeepPartial, Theme } from 'kgstrata';
import { resolve, layoutStrata } from 'kgstrata/headless';

export function computeLayoutMainThread(data: StrataData): StrataLayout {
  const { resolved } = resolve(data);
  const most = Math.max(1, ...resolved.layers.map((l) => l.nodes.length));
  return layoutStrata(resolved, { radius: 26 * Math.max(1, Math.sqrt(most / 110)) });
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
      clearTimeout(timer);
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
