// 布局 worker：把 kgstrata 的 headless 布局计算挪到离主线程，避免大库 setData 卡顿。
// 用 classic worker（非 module），运行期由 Blob 生成，绕开 file:// 下 ESM worker 限制。
import { resolve, layoutStrata } from 'kgstrata/headless';
import type { StrataData, StrataLayout } from 'kgstrata';

interface Req { data: StrataData; }
interface Resp { ok: boolean; layout?: StrataLayout; error?: string; }

const ctx = self as unknown as {
  onmessage: (e: MessageEvent<Req>) => void;
  postMessage: (m: Resp) => void;
};

ctx.onmessage = (e) => {
  try {
    const { resolved } = resolve(e.data.data);
    const most = Math.max(1, ...resolved.layers.map((l) => l.nodes.length));
    // 半径公式与 kgstrata 引擎默认一致：26 * max(1, sqrt(最大层节点数 / 110))
    const layout = layoutStrata(resolved, { radius: 26 * Math.max(1, Math.sqrt(most / 110)) });
    ctx.postMessage({ ok: true, layout });
  } catch (err) {
    ctx.postMessage({ ok: false, error: String(err && (err as Error).message || err) });
  }
};
