import type { DeepPartial, Theme } from 'kgstrata/headless';

function cssVar(name: string): string {
  try {
    return getComputedStyle(document.body).getPropertyValue(name).trim();
  } catch {
    return '';
  }
}

/** 从 Obsidian 当前主题读取配色，映射成 kgstrata 的 Theme 覆盖。 */
export function obsidianTheme(): DeepPartial<Theme> {
  const light = document.body.classList.contains('theme-light');
  const accent = cssVar('--interactive-accent');
  return {
    scheme: light ? 'light' : 'dark',
    background: cssVar('--background-primary') || undefined,
    accent: accent || undefined,
    label: {
      primary: cssVar('--text-normal') || undefined,
      secondary: cssVar('--text-muted') || undefined,
      halo: cssVar('--background-primary') || undefined,
    },
    plate: {
      caption: cssVar('--text-faint') || undefined,
    },
    font: cssVar('--font-interface') || undefined,
    mono: cssVar('--font-monospace') || undefined,
    diffScheme: light ? 'light' : 'dark',
    // 更柔和的明暗过渡
    haloAlpha: [0.22, 0.20, 0.17, 0.14, 0.12, 0.10],
    haloSize: [3.6, 3.5, 3.4, 3.2, 3.0, 2.8],
    magnitude: [1, 0.99, 0.97, 0.94, 0.91, 0.87],
    lineTint: light ? 0.65 : 0.75,
    starWhite: 0.10,
    fog: { near: 20, far: 160 },
    recede: 0.85,
  };
}
