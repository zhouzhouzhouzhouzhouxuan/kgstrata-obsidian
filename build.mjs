import { build } from 'esbuild';
import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// 构建不依赖调用时的 cwd。
process.chdir(dirname(fileURLToPath(import.meta.url)));
const tsc = spawnSync(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['tsc', '--noEmit'],
  { stdio: 'inherit', shell: process.platform === 'win32' }
);
if (tsc.status !== 0) process.exit(tsc.status ?? 1);

mkdirSync('worker-dist', { recursive: true });

// 2) 打包 worker（classic IIFE，内含 headless，不含 three.js）
await build({
  entryPoints: ['src/worker.ts'],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2018',
  outfile: 'worker-dist/worker.js',
  external: ['obsidian'],
});

// 3) worker 拷成 .txt，主 bundle 用 loader:text 内联为字符串
copyFileSync('worker-dist/worker.js', 'src/worker.txt');

// 4) 打包主入口为单文件 CJS（内联 worker 文本）
await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  external: ['obsidian', 'electron'],
  format: 'cjs',
  jsx: 'automatic',
  target: 'es2018',
  outfile: 'main.js',
  loader: { '.txt': 'text' },
});

// 5) 样式：插件自有样式 + kgstrata React 面板样式（Obsidian 只加载插件根的 styles.css）
writeFileSync('styles.css',
  readFileSync('src/styles.css', 'utf8') + '\n' +
  readFileSync('node_modules/kgstrata/dist/react/styles.css', 'utf8')
);

console.log('build OK');
