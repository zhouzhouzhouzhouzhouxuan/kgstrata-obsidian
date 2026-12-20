// Node 侧验证 worker 与主线程布局计算都能产出合法 StrataLayout。
import { readFileSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { resolve, layoutStrata } from 'kgstrata/headless';
import { buildFromVault } from './src/graph-data.ts';

function mockApp(files, links = {}) {
  const fileObjs = files.map((f) => ({ path: f.path, basename: f.path.split('/').pop().replace(/\.md$/, '') }));
  const cacheByPath = new Map();
  for (const f of files) cacheByPath.set(f.path, { tags: f.tags.map((t) => ({ tag: '#' + t })) });
  return {
    vault: { getMarkdownFiles: () => fileObjs },
    metadataCache: { getFileCache: (f) => cacheByPath.get(f.path), resolvedLinks: links },
  };
}

const files = [
  { path: '人物/关羽.md', tags: ['人物/蜀汉', '武将'] },
  { path: '人物/张飞.md', tags: ['人物/蜀汉', '武将'] },
  { path: '人物/曹操.md', tags: ['人物/曹魏'] },
  { path: '阵营/蜀汉.md', tags: ['阵营'] },
];
const app = mockApp(files, { '人物/关羽.md': { '人物/张飞.md': 1 } });
const data = buildFromVault(app);
console.log('节点:', data.nodes.length, '关系:', data.relations.length, '分组:', data.groupings?.length || 0);

// 主线程布局
const t0 = performance.now();
const { resolved } = resolve(data);
const most = Math.max(1, ...resolved.layers.map((l) => l.nodes.length));
const layout = layoutStrata(resolved, { radius: 26 * Math.max(1, Math.sqrt(most / 110)) });
console.log('主线程布局 OK: nodes=', layout.nodes.size, 'radii=', layout.radii, 'ms=', Math.round(performance.now() - t0));

// worker 布局（用打包好的 worker-dist/worker.js，经 eval 转 module worker）
const workerSrc = readFileSync('worker-dist/worker.js', 'utf8');
const wrapped = `
const { parentPort } = require('worker_threads');
const self = { onmessage: null, postMessage: (m) => parentPort.postMessage(m) };
${workerSrc}
parentPort.on('message', (msg) => self.onmessage({ data: msg }));
`;
const w = new Worker(wrapped, { eval: true });
const result = await new Promise((res) => {
  const to = setTimeout(() => res({ error: 'timeout' }), 15000);
  w.on('message', (m) => { clearTimeout(to); res(m); });
  w.on('error', (e) => { clearTimeout(to); res({ error: String(e) }); });
  w.postMessage({ data });
});
w.terminate();
if (result.ok) {
  console.log('WORKER 布局 OK: nodes=', result.layout.nodes.size, 'radii=', result.layout.radii);
  console.log('主线程与 worker 节点数一致:', result.layout.nodes.size === layout.nodes.size);
} else {
  console.log('WORKER 布局失败:', result.error);
}
