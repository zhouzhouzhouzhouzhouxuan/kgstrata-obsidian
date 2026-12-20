import {
  ItemView, Plugin, PluginSettingTab, Setting, App,
  TFile, WorkspaceLeaf, debounce, MarkdownView,
} from 'obsidian';
import { createRoot, type Root } from 'react-dom/client';
import { createElement } from 'react';
import type { Strata, StrataLayout, StrataData } from 'kgstrata';
import { buildFromVault, notePathFromId, BuildOptions } from './graph-data';
import { computeLayout, computeLayoutMainThread, makeInjectedProvider } from './layout';
import { obsidianTheme } from './theme';
import { KGStrataPanels } from './panels';
// @ts-ignore worker 源码由构建时内联
import workerText from './worker.txt';
const WORKER_SRC: string | null = (workerText && typeof workerText === 'string') ? workerText : null;

const VIEW_TYPE = 'kgstrata-graph-view';
const LAYOUT_WORKER_THRESHOLD = 300;

interface Settings extends BuildOptions {
  idleRotate: boolean;
  followActiveLeaf: boolean;
  themeFollow: boolean;
  prismFlow: boolean;
}
const DEFAULT_SETTINGS: Settings = {
  includeTags: [], maxNotesPerTag: 80, nestTags: true,
  groupByFolder: true, maxNotes: 600, showNoteLinks: true,
  idleRotate: false, followActiveLeaf: true, themeFollow: true, prismFlow: true,
};

class KGStrataView extends ItemView {
  private root: Root | null = null;
  private strata: Strata | null = null;
  private layout: StrataLayout | null = null;
  private data: StrataData | null = null;
  private layoutProvider = makeInjectedProvider(() => this.layout);
  private linkRevision = 0;
  private pathNotesListeners = new Set<() => void>();
  private rebuilding = false;
  private disposed = false;
  private layoutGeneration = 0;

  constructor(leaf: WorkspaceLeaf, private plugin: KGStrataPlugin) { super(leaf); }
  getViewType() { return VIEW_TYPE; }
  getDisplayText() { return 'KGStrata 分层图谱'; }
  getIcon() { return 'orbit'; }

  async onOpen() {
    this.disposed = false;
    const c = this.contentEl;
    c.empty();
    c.addClass('kgs-view');
    c.toggleClass('kgs-allow-prism-motion', this.plugin.settings.prismFlow);

    this.root = createRoot(c);
    this.renderPanels();

    const d = debounce(() => { if (!this.disposed) void void this.rebuild(); }, 700, true);
    this.registerEvent(this.app.vault.on('modify', d));
    this.registerEvent(this.app.vault.on('create', d));
    this.registerEvent(this.app.vault.on('delete', d));
    this.registerEvent(this.app.vault.on('rename', d));

    this.registerEvent(this.app.workspace.on('active-leaf-change', (leaf) => {
      if (!leaf || !(leaf.view instanceof MarkdownView)) return;
      this.onActiveLeafChange();
    }));

    this.registerEvent(this.app.workspace.on('css-change', () => {
      if (this.strata && this.plugin.settings.themeFollow) this.strata.setTheme(obsidianTheme());
    }));
  }

  /** 切换到 Markdown 笔记时，在图谱中定位该笔记（仅当该笔记在图中）。 */
  onActiveLeafChange() {
    if (!this.plugin.settings.followActiveLeaf || !this.strata || !this.data) return;
    const f = this.app.workspace.getActiveFile();
    if (!f) return;
    const id = 'note:' + f.path;
    if (this.data.nodes.some((n) => n.id === id)) this.strata.select(id);
  }

  private renderPanels() {
    this.root?.render(createElement(KGStrataPanels, {
      data: this.data ?? { version: 2, layers: [{ id: 'tag', name: '标签' }, { id: 'note', name: '文稿' }], nodes: [], relations: [] },
      layoutProvider: this.layoutProvider,
      idleRotate: this.plugin.settings.idleRotate,
      notes: this.linkNodes(),
      getPathNotesRevision: () => this.linkRevision,
      subscribePathNotes: (notify) => {
        this.pathNotesListeners.add(notify);
        return () => this.pathNotesListeners.delete(notify);
      },
      onSelectNode: (id: string) => {
        const path = notePathFromId(id);
        if (path) void this.openNote(path);
      },
      onReady: (s) => {
        this.strata = s;
        void this.rebuild();
      },
    }));
  }

  private linkNodes() {
    const data = this.data;
    if (!data) return [];
    return data.nodes.filter((n) => n.layer === 'note').map((n) => ({
      id: n.id,
      label: typeof n.label === 'string' ? n.label : n.id,
      targets: data.relations.filter((r) => r.type === 'link' && r.source === n.id).map((r) => r.target),
    }));
  }

  private async openNote(path: string) {
    const f = this.app.vault.getAbstractFileByPath(path);
    if (!(f instanceof TFile)) return;

    const { workspace } = this.app;
    // 先复用主编辑区已经打开此笔记的标签页，避免每次点击都新建。
    const existing = workspace.getLeavesOfType('markdown').find((leaf) =>
      leaf.view instanceof MarkdownView && leaf.view.file?.path === path
    );
    if (existing) {
      await workspace.revealLeaf(existing);
      return;
    }

    // 否则复用主编辑区当前的 Markdown 标签页；没有笔记页时才新建一个。
    const current = workspace.getMostRecentLeaf(workspace.rootSplit);
    const markdownLeaf = current?.view.getViewType() === 'markdown'
      ? current
      : workspace.getLeavesOfType('markdown')[0];
    const leaf = markdownLeaf ?? workspace.getLeaf('tab');
    await leaf.openFile(f);
    await workspace.revealLeaf(leaf);
  }

  async rebuild() {
    if (!this.strata || this.disposed || this.rebuilding) return;
    this.rebuilding = true;
    try {
      const data = buildFromVault(this.app, this.plugin.settings);
      this.data = data;
      if (data.nodes.length === 0) {
        this.layout = null;
        this.strata.setData(data);
        this.linkRevision++;
        this.pathNotesListeners.forEach((notify) => notify());
        return;
      }
      const useWorker = data.nodes.length >= LAYOUT_WORKER_THRESHOLD && !!WORKER_SRC;
      const generation = ++this.layoutGeneration;
      const { layout } = useWorker
        ? await computeLayout(data, WORKER_SRC, 12000)
        : { layout: computeLayoutMainThread(data) };
      if (generation !== this.layoutGeneration || this.disposed) return;
      this.layout = layout;
      this.linkRevision++;
      this.renderPanels();
      this.strata.setData(data);
      await this.strata.ready();
    } finally {
      this.rebuilding = false;
    }
  }

  async onClose() {
    this.disposed = true;
    this.strata?.dispose();
    this.strata = null;
    this.pathNotesListeners.clear();
    this.root?.unmount();
    this.root = null;
  }
}

export default class KGStrataPlugin extends Plugin {
  settings: Settings = { ...DEFAULT_SETTINGS };

  async onload() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData() as Partial<Settings> | null);
    this.registerView(VIEW_TYPE, (leaf) => new KGStrataView(leaf, this));
    this.addRibbonIcon('orbit', '打开 KGStrata 分层图谱', () => { void this.activateView(); });
    this.addCommand({ id: 'open-graph', name: '打开分层 3D 图谱', callback: () => { void this.activateView(); } });
    this.addSettingTab(new KGStrataSettingTab(this.app, this));
  }

  async activateView() {
    const { workspace } = this.app;
    // 图谱是主工作区：在主编辑区打开独立标签页，而非占用左侧栏。
    // 已有标签页直接切换过去，避免重复创建；右侧控制面板保留在图谱内部。
    let leaf = workspace.getLeavesOfType(VIEW_TYPE)[0];
    // 优先复用当前活动的图谱标签页，而不是拿第一个。
    const activeGraph = workspace.getActiveViewOfType(KGStrataView);
    if (activeGraph) leaf = activeGraph.leaf;
    if (!leaf) {
      // 只有首次创建时才设置视图类型。
      leaf = workspace.getLeaf('tab');
      await leaf.setViewState({ type: VIEW_TYPE, active: true });
    }
    // 已有图谱叶子时，直接 revealLeaf + selectTabIndex，完全不调 setViewState。
    await workspace.revealLeaf(leaf);
    const parent = leaf.parent as unknown as {
      children?: unknown[];
      selectTabIndex?: (index: number) => void;
    };
    if (parent && Array.isArray(parent.children)) {
      const index = parent.children.indexOf(leaf);
      if (index >= 0) parent.selectTabIndex?.(index);
    }
    // 延迟定位：等切换完成后再定位当前笔记，避免切换瞬间触发对旧笔记的高亮。
    window.setTimeout(() => {
      if (!this.settings.followActiveLeaf) return;
      const f = workspace.getActiveFile();
      if (!f) return;
      const view = workspace.getLeavesOfType(VIEW_TYPE)[0]?.view;
      if (view && view instanceof KGStrataView) {
        view.onActiveLeafChange();
      }
    }, 120);
  }

  onunload() {}
}

class KGStrataSettingTab extends PluginSettingTab {
  constructor(app: App, private plugin: KGStrataPlugin) { super(app, plugin); }
  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    new Setting(containerEl).setName('图谱设置').setHeading();
    new Setting(containerEl).setName('嵌套标签层级').setDesc('#人物/蜀汉 展开为 #人物 包含 #人物/蜀汉。').addToggle((t) =>
      t.setValue(this.plugin.settings.nestTags).onChange(async (v) => { this.plugin.settings.nestTags = v; await this.save(); }));
    new Setting(containerEl).setName('按文件夹分组').setDesc('文稿层按顶层文件夹分区上色。').addToggle((t) =>
      t.setValue(this.plugin.settings.groupByFolder).onChange(async (v) => { this.plugin.settings.groupByFolder = v; await this.save(); }));
    new Setting(containerEl).setName('显示笔记双链').setDesc('文稿层内画出 [[链接]] 关系。').addToggle((t) =>
      t.setValue(this.plugin.settings.showNoteLinks).onChange(async (v) => { this.plugin.settings.showNoteLinks = v; await this.save(); }));
    new Setting(containerEl).setName('每标签最多笔记数').setDesc('超过的标签视为枢纽，被过滤。').addText((t) =>
      t.setValue(String(this.plugin.settings.maxNotesPerTag)).onChange(async (v) => { this.plugin.settings.maxNotesPerTag = Math.max(1, parseInt(v) || 80); await this.save(); }));
    new Setting(containerEl).setName('最大笔记数').setDesc('超过按重要性截断，防止大库卡顿。').addText((t) =>
      t.setValue(String(this.plugin.settings.maxNotes)).onChange(async (v) => { this.plugin.settings.maxNotes = Math.max(50, parseInt(v) || 600); await this.save(); }));
    new Setting(containerEl).setName('空闲环绕旋转').setDesc('总览 6 秒无输入后缓慢环绕（系统减动效下自动关闭）。').addToggle((t) =>
      t.setValue(this.plugin.settings.idleRotate).onChange(async (v) => { this.plugin.settings.idleRotate = v; await this.save(); }));
    new Setting(containerEl).setName('定位当前笔记').setDesc('打开某笔记时在图谱中选中它。').addToggle((t) =>
      t.setValue(this.plugin.settings.followActiveLeaf).onChange(async (v) => { this.plugin.settings.followActiveLeaf = v; await this.save(); }));
    new Setting(containerEl).setName('跟随 Obsidian 主题').setDesc('图谱配色跟随当前主题的 accent 与明暗。').addToggle((t) =>
      t.setValue(this.plugin.settings.themeFollow).onChange(async (v) => { this.plugin.settings.themeFollow = v; await this.save(); }));
    new Setting(containerEl).setName('流光边框').setDesc('控制面板的彩虹边框持续流动；关闭后保持静态（系统减动效时同样生效）。').addToggle((t) =>
      t.setValue(this.plugin.settings.prismFlow).onChange(async (v) => {
        this.plugin.settings.prismFlow = v;
        await this.save();
        this.app.workspace.getLeavesOfType(VIEW_TYPE).forEach((l) => {
          if (l.view instanceof KGStrataView) l.view.contentEl.toggleClass('kgs-allow-prism-motion', v);
        });
      }));
    new Setting(containerEl).setName('只包含这些标签').setDesc('逗号分隔，留空为全部。改后点“重建”。').addTextArea((t) =>
      t.setPlaceholder('例如：人物,阵营').setValue(this.plugin.settings.includeTags.join(',')).onChange(async (v) => {
        this.plugin.settings.includeTags = v.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
        await this.save();
      }));
  }
  private async save() { await this.plugin.saveData(this.plugin.settings); }
}
