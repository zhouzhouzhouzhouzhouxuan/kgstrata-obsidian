# KGStrata · Obsidian 分层图谱

## English

KGStrata turns an Obsidian vault into a layered 3D knowledge graph. Tags form the upper layer, notes form the lower layer, and links show how your ideas connect.

### Features

- Nested tags, folder grouping, note links, and a searchable graph.
- Node details and shortest-path walks along real note backlinks.
- Theme-aware panels with an animated prismatic border and a cursor-following highlight.
- Worker-based layout for larger graphs, with a main-thread fallback.

### Installation

1. Download `main.js`, `manifest.json`, and `styles.css` from the latest GitHub release.
2. Create `.obsidian/plugins/kgstrata-graph/` in your vault and copy the three files into it.
3. Restart Obsidian and enable **KGStrata** under **Settings → Community plugins**.
4. Click the orbit ribbon icon or run **Open layered 3D graph** from the command palette.

Desktop only; WebGL is required.

### Usage

Use the layer list and sliders to arrange the graph. Search for a tag or note, click a note node to open it, or choose two notes in the path panel to calculate and replay their shortest backlink path.

### Privacy

The plugin reads local Markdown metadata, tags, and links only. It does not send note content, include telemetry, require an account, or access external APIs.

Inspired by [iiwish/kgstrata](https://github.com/iiwish/kgstrata). This is an unofficial Obsidian integration.

## 中文说明

一个把 Obsidian 笔记库变成**分层 3D 知识图谱**的插件：上层是标签与主题，下层是文稿，标签归属和笔记之间的双链在空间中清晰展开。

灵感来自 **iiwish** 的 [kgstrata](https://github.com/iiwish/kgstrata)。感谢作者开源这个优秀的分层图谱组件，让我们能够把它带进 Obsidian 的笔记工作流。

- **原作者组件仓库**：https://github.com/iiwish/kgstrata
- **组件 B 站介绍视频**：https://www.bilibili.com/video/BV1anyJziEJd/

本仓库是基于该组件制作的非官方 Obsidian 插件，不是原作者或 Obsidian 官方发布。

![KGStrata 分层图谱、搜索和引用链走查](docs/features.png)

## 它能做什么

### 分层看见笔记之间的关系

标签不再只是列表，文稿也不再孤立于文件夹中。插件以两层结构展示笔记库：标签层和文稿层通过垂直映射相连，让“一个主题包含哪些笔记、一篇笔记属于哪些主题”一眼可见。

### 保留 Obsidian 的知识组织方式

- 支持正文中的 `#标签` 和 frontmatter 的 `tags`。
- `#人物/蜀汉` 这样的嵌套标签会形成父子层级，可折叠、展开。
- 笔记之间的 `[[双链]]` 保留在文稿层中。
- 文稿按顶层文件夹分组上色，保留库的结构脉络。

### 用空间探索知识图谱

- 层列表：切换关注的图层、显示或隐藏图层。
- 主次滑杆：在标签与文稿之间调整主次权重。
- 层距滑杆：调整两层之间的空间距离。
- 搜索定位：快速找到某个标签或文稿。
- 节点详情与寻路：查看节点的关联，探索不同节点之间的路径。
- 视角控制：总览、叠看和视角复位。
- 光标棱镜描边：光标经过控制面板时显示局部彩虹渐变边框，离开即消失，不依赖其他插件。

### 沿引用链走查笔记

选择起点和终点，插件会依据真实的笔记双链计算最短路径，并在图谱中逐步回放。适合梳理阅读顺序、故事线索、概念推演和知识之间的联系；走查结果中的节点可直接点击打开对应笔记。

### 融入 Obsidian，而不是另起一个应用

点击文稿节点即可打开原笔记；当前笔记可在图谱中反向定位。图谱的明暗和强调色跟随 Obsidian 主题，面板使用 Obsidian 原生风格的控件。

### 为大库准备

超过 300 个节点时使用 Web Worker 计算布局，减少主线程阻塞；Worker 不可用时自动回退到主线程。超大库支持按重要性限制节点数量，避免一次性渲染过多内容。

## 隐私

插件只读取本地库的 Markdown 元数据、标签和双链，在本地生成图谱。**不发送笔记内容，不包含遥测，不需要账号，不访问外部 API。** 设置只保存在 Obsidian 本地。

## 安装

1. 下载 Release 中的 `main.js`、`manifest.json`、`styles.css`。
2. 在你的库中创建 `.obsidian/plugins/kgstrata-graph/`，放入这三个文件。
3. 完全重启 Obsidian，在「设置 → 第三方插件」启用 **KGStrata 分层图谱**。
4. 点击左侧轨道球图标，或执行「打开分层 3D 图谱」。

当前为桌面版，需要 WebGL，移动端不是支持目标。

## 设置与边界

可调整嵌套标签、文件夹分组、双链显示、标签过滤、最大笔记数、空闲旋转、当前笔记定位和主题跟随。

默认最多渲染 600 篇文稿，设置中可调；未进入图谱的笔记不能用于走查。目前不包含 kgdiff 版本对比、分享链接、官方同步或发布功能，仍处于测试阶段。

## 构建与测试

需要 Node.js 22+。

```bash
npm ci
npm run build
npm test
```

产物：`main.js`、`styles.css`、`manifest.json`。第三方许可文件在 `licenses/`，可用 `node scripts/notices.mjs` 重新生成。

## 致谢与许可

感谢 **iiwish** 开源 kgstrata。组件仓库：[iiwish/kgstrata](https://github.com/iiwish/kgstrata)；[B 站介绍视频](https://www.bilibili.com/video/BV1anyJziEJd/)。

本插件以 MIT 许可发布，见 [LICENSE](LICENSE)。kgstrata 和其他第三方依赖的原始许可保留于 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 和 `licenses/`。

Obsidian 是 Dynalist Inc. 的产品；本仓库与其无官方关联。
