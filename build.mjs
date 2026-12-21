import { build } from 'esbuild';
import { rollup } from 'rollup';
import replace from '@rollup/plugin-replace';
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

// 4) React DOM 的远程资源提升功能不适用于 Obsidian 本地插件。
// 直接删除 createElement("script") 调用点，而不是替换 dispatcher 引用——
// 替换 dispatcher 会破坏 React 19 内部契约（getOwner 等方法缺失）。
const reactBundle = await rollup({
  input: 'node_modules/react-dom/cjs/react-dom-client.production.js',
  external: ['react', 'react-dom', 'scheduler'],
  plugins: [replace({
    preventAssignment: true,
    values: {
      // 把 script 资源创建点替换为返回 null（不创建 DOM 节点）
      'resource = ownerDocument.createElement("script")': 'resource = null',
      'styleProps = hoistableRoot.createElement("script")': 'styleProps = null',
      // 总览仰角从 0.5/0.55 改为接近平视的 0.08 弧度（约 4.6 度）
      'elevation:e.hero.hero>=0?.5:.55': 'elevation:0.08',
    },
  })],
  onwarn(warning, warn) {
    if (warning.code !== 'THIS_IS_UNDEFINED') warn(warning);
  },
});
await reactBundle.write({
  file: 'worker-dist/react-dom-local-ui.cjs',
  format: 'cjs',
  exports: 'auto',
});

// 5) 打包主入口为单文件 CJS（内联 worker 文本）
await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  external: ['obsidian', 'electron'],
  format: 'cjs',
  jsx: 'automatic',
  jsxImportSource: 'react',
  // 强制用 production JSX 运行时，避免 development 版的 getOwner 调用
  define: { 'process.env.NODE_ENV': '"production"' },
  target: 'es2018',
  outfile: 'main.js',
  loader: { '.txt': 'text' },
  plugins: [{
    name: 'react-dom-local-ui',
    setup(builder) {
      builder.onResolve({ filter: /^react-dom\/client$/ }, () => ({
        path: join(process.cwd(), 'worker-dist/react-dom-local-ui.cjs'),
      }));
    },
  }],
});
if (readFileSync('main.js', 'utf8').includes('createElement("script")')) {
  throw new Error('Build must not contain runtime script injection support.');
}

// 6) 样式：插件自有样式 + kgstrata React 面板样式（Obsidian 只加载插件根的 styles.css）
writeFileSync('styles.css',
  readFileSync('src/styles.css', 'utf8') + '\n' +
  readFileSync('node_modules/kgstrata/dist/react/styles.css', 'utf8')
);

console.log('build OK');
