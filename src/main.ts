import {
  Plugin, PluginSettingTab, Setting, App,
  TFile, debounce, MarkdownView, WorkspaceLeaf,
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

const LAYOUT_WORKER_THRESHOLD = 300;

interface Settings extends BuildOptions {
  idleRotate: boolean;
  followActiveLeaf: boolean;
  themeFollow: boolean;
}
const DEFAULT_SETTINGS: Settings = {
  includeTags: [], maxNotesPerTag: 80, nestTags: true,
  groupByFolder: true, maxNotes: 600, showNoteLinks: true,
  idleRotate: false, followActiveLeaf: true, themeFollow: true,
};

/** 图谱覆盖层：直接嵌入当前 Markdown 标签页的内容区，不是独立标签页。 */
class GraphOverlay {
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
  private container: HTMLElement | null = null;
  private originalContent: HTMLElement | null = null;
  private fadeTimer: number | null = null;

  constructor(private plugin: KGStrataPlugin, private leaf: WorkspaceLeaf) {}

  async show() {
    if (!(this.leaf.view instanceof MarkdownView)) return;
    // 如果已有容器，先移除（复用实例时）
    if (this.container) {
      this.container.remove();
      this.container = null;
    }
    const contentEl = this.leaf.view.contentEl;
    this.disposed = false;
    this.originalContent = contentEl;
    this.container = contentEl.createDiv({ cls: 'kgs-overlay kgs-view' });
    this.container.style.cssText = 'position:absolute;inset:0;z-index:10;background:var(--background-primary);opacity:0;transition:opacity 200ms ease;';
    // 只隐藏真正的编辑器子节点，不隐藏任何已有的覆盖层
    for (const child of Array.from(contentEl.children)) {
      if (child !== this.container && !child.classList.contains('kgs-overlay')) {
        (child as HTMLElement).style.visibility = 'hidden';
      }
    }
    this.root = createRoot(this.container);
    this.renderPanels();
    // 清理可能残留的其他覆盖层（防止累积）
    for (const el of Array.from(contentEl.querySelectorAll('.kgs-overlay'))) {
      if (el !== this.container) el.remove();
    }
    // 下一帧淡入，编辑器在过渡期间始终有内容，不会露出白底。
    this.container.getBoundingClientRect();
    this.container.style.opacity = '1';
    const d = debounce(() => { if (!this.disposed) void this.rebuild(); }, 700, true);
    this.plugin.registerEvent(this.plugin.app.vault.on('modify', d));
    this.plugin.registerEvent(this.plugin.app.vault.on('create', d));
    this.plugin.registerEvent(this.plugin.app.vault.on('delete', d));
    this.plugin.registerEvent(this.plugin.app.vault.on('rename', d));
  }

  hide() {
    if (this.disposed) return;
    this.disposed = true;
    // 先取消未完成的清理，避免重复 hide 导致状态错乱。
    if (this.fadeTimer !== null) window.clearTimeout(this.fadeTimer);
    // 只恢复真正的编辑器子节点，不动其他覆盖层
    if (this.originalContent) {
      for (const child of Array.from(this.originalContent.children)) {
        if (child.classList.contains('kgs-overlay')) continue;
        const el = child as HTMLElement;
        el.style.visibility = '';
        el.style.opacity = '0';
        el.style.transition = 'opacity 200ms ease';
      }
      void this.originalContent.offsetHeight;
      for (const child of Array.from(this.originalContent.children)) {
        if (child.classList.contains('kgs-overlay')) continue;
        (child as HTMLElement).style.opacity = '1';
      }
    }
    if (this.container) this.container.style.opacity = '0';
    this.fadeTimer = window.setTimeout(() => this.cleanup(), 200);
  }

  /** 立即释放资源；卸载或叶子被替换时不能等动画。 */
  dispose() {
    if (this.fadeTimer !== null) window.clearTimeout(this.fadeTimer);
    this.disposed = true;
    this.restoreEditor();
    this.cleanup();
  }

  private restoreEditor() {
    if (!this.originalContent) return;
    for (const child of Array.from(this.originalContent.children)) {
      if (child.classList.contains('kgs-overlay')) continue;
      const el = child as HTMLElement;
      el.style.visibility = '';
      el.style.opacity = '';
      el.style.transition = '';
    }
  }

  private cleanup() {
    this.fadeTimer = null;
    this.strata?.dispose();
    this.strata = null;
    this.pathNotesListeners.clear();
    this.root?.unmount();
    this.root = null;
    this.container?.remove();
    this.container = null;
    this.originalContent = null;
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
    const f = this.plugin.app.vault.getAbstractFileByPath(path);
    if (!(f instanceof TFile)) return;
    const { workspace } = this.plugin.app;
    const existing = workspace.getLeavesOfType('markdown').find((leaf) =>
      leaf.view instanceof MarkdownView && leaf.view.file?.path === path
    );
    if (existing) {
      await workspace.revealLeaf(existing);
      return;
    }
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
      const data = buildFromVault(this.plugin.app, this.plugin.settings);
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
}

export default class KGStrataPlugin extends Plugin {
  settings: Settings = { ...DEFAULT_SETTINGS };
  private overlay: GraphOverlay | null = null;
  private toggling = false;

  async onload() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData() as Partial<Settings> | null);
    this.addRibbonIcon('orbit', '打开 KGStrata 分层图谱', () => { void this.toggleGraph(); });
    this.addCommand({ id: 'open-graph', name: '打开分层 3D 图谱', callback: () => { void this.toggleGraph(); } });
    this.addSettingTab(new KGStrataSettingTab(this.app, this));
    this.registerEvent(this.app.workspace.on('file-open', () => {
      this.overlay?.dispose();
      this.overlay = null;
    }));
  }

  async toggleGraph() {
    if (this.toggling) return;
    this.toggling = true;
    try {
      const { workspace } = this.app;
      if (this.overlay) {
        this.overlay.hide();
        this.overlay = null;
        return;
      }
      const current = workspace.getMostRecentLeaf(workspace.rootSplit);
      const markdownLeaf = current?.view.getViewType() === 'markdown'
        ? current
        : workspace.getLeavesOfType('markdown')[0];
      const leaf = markdownLeaf ?? workspace.getLeaf('tab');
      // 复用已有覆盖层实例，避免快速切换时累积
      if (!this.overlay) {
        this.overlay = new GraphOverlay(this, leaf);
      }
      await this.overlay.show();
      await workspace.revealLeaf(leaf);
    } finally {
      this.toggling = false;
    }
  }

  onunload() {
    this.overlay?.dispose();
    this.overlay = null;
  }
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
    new Setting(containerEl).setName('只包含这些标签').setDesc('逗号分隔，留空为全部。改后点“重建”。').addTextArea((t) =>
      t.setPlaceholder('例如：人物,阵营').setValue(this.plugin.settings.includeTags.join(',')).onChange(async (v) => {
        this.plugin.settings.includeTags = v.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
        await this.save();
      }));
  }
  private async save() { await this.plugin.saveData(this.plugin.settings); }
}
