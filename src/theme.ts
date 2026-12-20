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
  };
}
