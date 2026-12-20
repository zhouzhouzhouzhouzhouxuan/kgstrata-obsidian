import type { StrataData, NodeSpec, RelationSpec, LayerSpec, GroupingSpec, GroupSpec } from 'kgstrata';
import type { App, TFile } from 'obsidian';

// 节点 id 前缀，便于反向解析回 vault 对象
export const TAG_PREFIX = 'tag:';
export const NOTE_PREFIX = 'note:';

export interface BuildOptions {
  /** 参与图谱的标签（顶层名或完整路径）。空数组 = 全部。 */
  includeTags: string[];
  /** 每个标签最多连多少篇笔记，超过视为枢纽标签过滤掉。默认 80。 */
  maxNotesPerTag: number;
  /** 嵌套标签是否展开为父子（#人物/蜀汉 → #人物 包含 #人物/蜀汉）。默认 true。 */
  nestTags: boolean;
  /** 文稿层是否按顶层文件夹分组分区上色。默认 true。 */
  groupByFolder: boolean;
  /** 最多渲染的笔记数（按重要性截断），防止超大库爆掉。默认 600。 */
  maxNotes: number;
  /** 是否把笔记之间的双链画成文稿层内的关系。默认 true。 */
  showNoteLinks: boolean;
}

export const DEFAULT_BUILD: BuildOptions = {
  includeTags: [],
  maxNotesPerTag: 80,
  nestTags: true,
  groupByFolder: true,
  maxNotes: 600,
  showNoteLinks: true,
};

/** 收集一篇笔记的全部标签（正文 #tag 与 frontmatter tags），小写、去 #、去重。 */
function collectTags(app: App, f: TFile): string[] {
  const c = app.metadataCache.getFileCache(f);
  if (!c) return [];
  const set = new Set<string>();
  if (Array.isArray(c.tags)) {
    for (const t of c.tags) {
      const norm = String(t.tag || '').replace(/^#/, '').trim().toLowerCase();
      if (norm) set.add(norm);
    }
  }
  const fm: unknown = c.frontmatter?.tags;
  const fmList: string[] = Array.isArray(fm)
    ? fm.map(String)
    : typeof fm === 'string'
      ? fm.split(/[,\s]+/)
      : [];
  for (const t of fmList) {
    const norm = String(t || '').replace(/^#/, '').trim().toLowerCase();
    if (norm) set.add(norm);
  }
  return Array.from(set);
}

/** 标签祖先链：`人物/蜀汉` → ['人物','人物/蜀汉']。 */
export function tagChain(tag: string): string[] {
  const parts = tag.split('/');
  const chain: string[] = [];
  for (let i = 1; i <= parts.length; i++) chain.push(parts.slice(0, i).join('/'));
  return chain;
}

/**
 * 把 vault 适配成 kgstrata 分层数据。
 *  标签层(上)：嵌套标签用 parent 表达父子包含；折叠后子标签关系自动汇总到父。
 *  文稿层(下)：按顶层文件夹 grouping 分区上色。
 *  跨层：note --tagged--> tag（映射）；note --link--> note（文稿层内双链）。
 *
 * 设计：只保留“有效”的标签与笔记——
 *  - 每篇笔记挑一个最具体的、未被过滤的标签作为映射锚点（避免一笔记连一堆祖先）。
 *  - 祖先标签补全 parent 链，保证折叠后结构正确。
 *  - 枢纽标签（>maxNotesPerTag）丢弃；超大库按重要性截断到 maxNotes。
 */
export function buildFromVault(app: App, opts: Partial<BuildOptions> = {}): StrataData {
  const o: BuildOptions = { ...DEFAULT_BUILD, ...opts };
  const include = new Set(o.includeTags.map((t) => t.toLowerCase()));
  const notes = app.vault.getMarkdownFiles();

  // 1) tag（链上每一级）-> 直接命中该级标签的笔记集合
  const tagToNotes = new Map<string, Set<string>>();
  const noteToOwnTags = new Map<string, string[]>(); // 笔记 -> 其完整叶子标签

  for (const f of notes) {
    const own = collectTags(app, f);
    const matched: string[] = [];
    for (const leaf of own) {
      const chain = tagChain(leaf);
      if (include.size > 0) {
        const top = chain[0];
        if (!include.has(top) && !include.has(leaf)) continue;
      }
      matched.push(leaf);
      for (const node of chain) {
        let s = tagToNotes.get(node);
        if (!s) { s = new Set(); tagToNotes.set(node, s); }
        s.add(f.path);
      }
    }
    if (matched.length) noteToOwnTags.set(f.path, matched);
  }

  // 2) 过滤枢纽标签（按其包含的笔记数）
  const keptTag = (t: string): boolean => {
    const s = tagToNotes.get(t);
    return !!s && s.size >= 1 && s.size <= o.maxNotesPerTag;
  };

  // 3) 每篇笔记挑映射标签：它每个叶子标签各自取最深的、被保留的那个节点（一篇笔记可映射多个标签）
  const noteToAnchors = new Map<string, string[]>(); // 笔记 -> 锚点标签集合
  for (const [p, ownTags] of noteToOwnTags) {
    const anchors = new Set<string>();
    for (const leaf of ownTags) {
      const chain = tagChain(leaf);
      for (let i = chain.length - 1; i >= 0; i--) {
        const node = chain[i];
        if (keptTag(node)) { anchors.add(node); break; }
      }
    }
    if (anchors.size) noteToAnchors.set(p, Array.from(anchors));
  }

  // 4) 笔记重要性排序（标签数 + 双链度），截断 maxNotes
  const resolved = app.metadataCache.resolvedLinks || {};
  const degree = new Map<string, number>();
  if (o.showNoteLinks) {
    for (const src of Object.keys(resolved)) {
      if (!noteToAnchors.has(src)) continue;
      const targets = resolved[src] || {};
      for (const dst of Object.keys(targets)) {
        if (!noteToAnchors.has(dst)) continue;
        const w = Number(targets[dst]) || 1;
        degree.set(src, (degree.get(src) || 0) + w);
        degree.set(dst, (degree.get(dst) || 0) + w);
      }
    }
  }
  const score = (p: string) => (degree.get(p) || 0) + 1;
  let notePaths = Array.from(noteToAnchors.keys());
  notePaths.sort((a, b) => score(b) - score(a));
  if (notePaths.length > o.maxNotes) notePaths = notePaths.slice(0, o.maxNotes);
  const finalNotes = new Set(notePaths);

  // 5) 实际被 finalNotes 使用的锚点标签，及其祖先链（用于 parent 补全）
  const usedAnchor = new Set<string>();
  for (const p of finalNotes) for (const a of noteToAnchors.get(p)!) usedAnchor.add(a);
  const renderTags = new Set<string>();
  for (const anc of usedAnchor) for (const node of tagChain(anc)) renderTags.add(node);

  // 每个被渲染标签关联的（finalNotes 中的）笔记数，用于重要性
  const tagNoteCount = new Map<string, number>();
  for (const p of finalNotes) {
    for (const anc of noteToAnchors.get(p)!) {
      for (const node of tagChain(anc)) {
        tagNoteCount.set(node, (tagNoteCount.get(node) || 0) + 1);
      }
    }
  }

  // 6) 层级
  const layers: LayerSpec[] = [
    { id: 'tag', name: { en: 'Tags', 'zh-CN': '标签' } },
    { id: 'note', name: { en: 'Notes', 'zh-CN': '文稿' } },
  ];

  // 7) 标签节点（嵌套用 parent；parent 必须在 renderTags 中）
  const nodes: NodeSpec[] = [];
  const maxCount = Math.max(1, ...renderTagsArr(tagNoteCount, renderTags));
  for (const t of renderTags) {
    const chain = tagChain(t);
    const parentTag = o.nestTags && chain.length > 1 ? chain[chain.length - 2] : null;
    const safeParent = parentTag && renderTags.has(parentTag) ? TAG_PREFIX + parentTag : undefined;
    const count = tagNoteCount.get(t) || 0;
    const shortLabel = o.nestTags && t.includes('/') ? t.slice(t.lastIndexOf('/') + 1) : t;
    nodes.push({
      id: TAG_PREFIX + t,
      layer: 'tag',
      label: '#' + shortLabel,
      type: 'tag',
      parent: safeParent,
      importance: Math.min(1, 0.25 + 0.75 * (count / maxCount)),
      attrs: { tag: t, count },
    });
  }

  // 8) 文稿层分组（按顶层文件夹）
  let groupings: GroupingSpec[] | undefined;
  const folderToGroup = new Map<string, string>();
  if (o.groupByFolder) {
    const seen = new Map<string, number>();
    for (const p of finalNotes) {
      const top = p.includes('/') ? p.split('/')[0] : '/';
      seen.set(top, (seen.get(top) || 0) + 1);
    }
    const folders = Array.from(seen.keys()).sort((a, b) => seen.get(b)! - seen.get(a)!);
    const groups: GroupSpec[] = folders.map((fd) => {
      const gid = 'folder:' + fd;
      folderToGroup.set(fd, gid);
      return { id: gid, name: { en: fd, 'zh-CN': fd } };
    });
    groupings = [{ id: 'folder', name: { en: 'Folder', 'zh-CN': '文件夹' }, groups }];
    layers[1].grouping = 'folder';
  }

  // 9) 文稿节点
  for (const p of finalNotes) {
    const parts = p.split('/');
    const top = parts.length > 1 ? parts[0] : '/';
    const gid = folderToGroup.get(top);
    nodes.push({
      id: NOTE_PREFIX + p,
      layer: 'note',
      label: (parts[parts.length - 1] || p).replace(/\.md$/, ''),
      type: 'note',
      groups: gid ? { folder: gid } : undefined,
      attrs: { path: p },
    });
  }

  // 10) 关系
  const relations: RelationSpec[] = [];
  for (const p of finalNotes) {
    for (const anc of noteToAnchors.get(p)!) {
      relations.push({
        source: NOTE_PREFIX + p,
        target: TAG_PREFIX + anc,
        type: 'tagged',
        weight: 1,
        primary: true,
      });
    }
  }
  if (o.showNoteLinks) {
    for (const src of Object.keys(resolved)) {
      if (!finalNotes.has(src)) continue;
      const targets = resolved[src] || {};
      for (const dst of Object.keys(targets)) {
        if (!finalNotes.has(dst)) continue;
        relations.push({
          source: NOTE_PREFIX + src,
          target: NOTE_PREFIX + dst,
          type: 'link',
          weight: Number(targets[dst]) || 1,
        });
      }
    }
  }

  return { version: 2, layers, nodes, relations, groupings };
}

function renderTagsArr(counts: Map<string, number>, tags: Set<string>): number[] {
  const out: number[] = [];
  for (const t of tags) out.push(counts.get(t) || 0);
  return out;
}

export function notePathFromId(id: string): string | null {
  return id.startsWith(NOTE_PREFIX) ? id.slice(NOTE_PREFIX.length) : null;
}
export function tagFromId(id: string): string | null {
  return id.startsWith(TAG_PREFIX) ? id.slice(TAG_PREFIX.length) : null;
}
