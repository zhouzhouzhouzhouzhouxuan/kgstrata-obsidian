import { mkdirSync, copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const packages = ['kgstrata', 'three', 'react', 'react-dom', 'scheduler', 'd3-force', 'd3-dispatch', 'd3-quadtree', 'd3-timer'];
mkdirSync('licenses', { recursive: true });
const rows = [];
for (const name of packages) {
  const dir = join(root, 'node_modules', name);
  if (!existsSync(dir)) continue;
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const file = ['LICENSE', 'LICENSE.md', 'LICENSE.txt'].find((f) => existsSync(join(dir, f)));
  if (!file) throw new Error(`Missing license file for ${name}`);
  copyFileSync(join(dir, file), join('licenses', `${name}.txt`));
  rows.push(`| ${name} | ${pkg.version} | ${pkg.license} | licenses/${name}.txt |`);
}
writeFileSync('THIRD_PARTY_NOTICES.md', `# 第三方声明\n\n本插件基于 [kgstrata](https://github.com/iiwish/kgstrata)，不是原作者或 Obsidian 官方发布的插件。\n构建产物包含以下运行时依赖；其原始许可证已一并保留。` +
  `\n\n| 包 | 版本 | 许可 | 原文 |\n|---|---:|---|---|\n${rows.join('\n')}\n`);
console.log(`Generated notices for ${rows.length} packages`);
