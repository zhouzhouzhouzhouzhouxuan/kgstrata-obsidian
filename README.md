# KGStrata for Obsidian

把 Obsidian 的标签、嵌套标签和笔记双链渲染成分层 3D 知识图谱。

基于 [iiwish/kgstrata](https://github.com/iiwish/kgstrata) 的**非官方** Obsidian 集成，与 kgstrata 作者及 Obsidian 官方没有隶属或背书关系。本插件是面向笔记库的数据适配和交互集成，不是 kgstrata 原项目的官方发布。

## 功能

- 标签层在上、文稿层在下，标签归属使用垂直映射。
- 嵌套标签折叠/展开，文稿按顶层文件夹分组。
- 层搜索、主次切换、层距、节点详情和寻路。
- 引用链走查：按真实 `[[双链]]` 求最短路径并回放。
- 点击文稿节点打开笔记，当前笔记在图中定位。
- 大库 Worker 布局，主线程兜底；明暗主题跟随。
- 本地运行，无遥测，不上传笔记。

## 安装

### 手动安装

1. 下载 Release 中的 `main.js`、`manifest.json`、`styles.css`。
2. 在你的库中创建 `.obsidian/plugins/kgstrata-graph/`，放入这三个文件。
3. 完全重启 Obsidian，在「设置 → 第三方插件」刷新并启用 **KGStrata 分层图谱**。
4. 点击左侧轨道球图标，或执行「打开分层 3D 图谱」。

当前为桌面版，移动端不是支持目标。首次启用前需要重启或刷新插件清单，单纯复制目录后点启用可能不会立即发现新插件。

## 使用

笔记中使用 `#标签`、`#父标签/子标签` 和 `[[笔记双链]]` 后，插件会在编辑变更后自动重建。

右侧「引用链走查」选择起点和终点，点击「计算并走查」。结果节点可点击打开对应笔记；不可达时会显示明确提示。

## 隐私

插件只读取本地库的 Markdown 元数据、标签和双链，用于在本地生成图谱。**不发送笔记内容，不包含遥测，不需要账号，不访问外部 API。** 设置仅保存在 Obsidian 的本地插件数据中。

## 限制

- 默认最多渲染 600 篇文稿，设置中可调；未进入图谱的笔记不能用于走查。
- 需要 WebGL；不支持时显示降级提示。
- 当前不含 kgdiff 版本对比、分享链接、官方同步或发布功能。
- 仍处于测试阶段，API 和配置可能变化。

## 构建与测试

需要 Node.js 22+。

```bash
npm ci
npm run build
npm test
```

产物：`main.js`、`styles.css`、`manifest.json`。第三方许可文件在 `licenses/`，可用 `node scripts/notices.mjs` 重新生成。

## 许可

本插件以 MIT 许可发布，见 [LICENSE](LICENSE)。kgstrata 和其他第三方依赖的原始许可保留于 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 和 `licenses/`。

Obsidian 是 Dynalist Inc. 的产品；本仓库与其无官方关联。
