import type { StrataContext, StrataPlugin, StrataOverlay } from 'kgstrata';

// 选中后光环保持时间，以及随后的柔和淡出时间（秒）。
const HOLD = 2.5;
const FADE = 1.2;

export interface HighlightApi {
  /** 主动清除当前高亮。 */
  clear(): void;
}

declare global {
  interface Window {
    __kgsHl?: { id: string | null; k: number; elapsed: number; frames: number };
  }
}

/**
 * “选中保持 + 柔和淡出”光环。
 * 监听 select 记录选中节点与时刻；overlay 在 HOLD 秒内满亮，之后 FADE 秒线性淡出。
 * 淡出期间 needsFrame 持续返回 true，由引擎自身的帧循环驱动，无需外部定时器。
 * 用墙钟 Date.now() 计时。
 * 不改动引擎选中逻辑，也不影响其他节点和布局。
 */
export function highlightFadePlugin(): StrataPlugin<HighlightApi> {
  return {
    name: 'obsidian-highlight-fade',
    install(ctx: StrataContext): HighlightApi {
      let selectedId: string | null = null;
      let since = -Infinity;
      let frames = 0;

      const clock = () => Date.now() / 1000;

      const offSelect = ctx.on('select', (info) => {
        const id = info.node?.id ?? null;
        if (id) {
          selectedId = id;
          since = clock();
          frames = 0;
          ctx.invalidate?.();
        }
      });

      const overlay: StrataOverlay = {
        needsFrame() {
          return selectedId !== null && clock() - since < HOLD + FADE;
        },
        paint(looks) {
          if (!selectedId) return;
          const elapsed = clock() - since;
          if (elapsed >= HOLD + FADE) { selectedId = null; return; }
          const index = ctx.indexOf(selectedId);
          if (index < 0 || index >= looks.nodes.length) return;
          frames++;
          const k = ctx.reducedMotion
            ? (elapsed < HOLD ? 1 : 0)
            : elapsed <= HOLD
              ? 1
              : 1 - (elapsed - HOLD) / FADE;
          if (k <= 0) { selectedId = null; return; }
          window.__kgsHl = { id: selectedId, k, elapsed, frames };
          const node = looks.nodes[index];
          const theme = ctx.theme;
          if (node.ring) node.ring = { ...node.ring, alpha: Math.max(node.ring.alpha, k) };
          else node.ring = { color: theme.highlight, alpha: k };
          if (node.halo) node.halo = { ...node.halo, alpha: Math.max(node.halo.alpha, k * 0.9), size: node.halo.size * (1 + 0.6 * k) };
          else node.halo = { color: theme.accent, alpha: k * 0.9, size: 1.6 };
          node.intensity = Math.max(node.intensity, 1 + 0.8 * k);
          if (node.label) node.label = { ...node.label, alpha: Math.max(node.label.alpha, k), full: true };
        },
      };

      const remove = ctx.overlay(overlay);

      ctx.onDispose(() => { offSelect(); remove(); });

      return {
        clear() {
          selectedId = null;
          window.__kgsHl = undefined;
          ctx.invalidate?.();
        },
      };
    },
  };
}
