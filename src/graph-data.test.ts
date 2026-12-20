import { describe, it, expect } from 'vitest';
import { buildFromVault, tagChain, notePathFromId, tagFromId, TAG_PREFIX, NOTE_PREFIX } from './graph-data';
import type { App, TFile } from 'obsidian';

// 造一个最小 vault mock：files + 每个文件的标签/双链
function mockApp(files: { path: string; tags: string[] }[], links: Record<string, Record<string, number>> = {}): App {
  const fileObjs = files.map((f) => ({ path: f.path, basename: f.path.split('/').pop()!.replace(/\.md$/, '') })) as unknown as TFile[];
  const cacheByPath = new Map<string, any>();
  for (const f of files) cacheByPath.set(f.path, { tags: f.tags.map((t) => ({ tag: '#' + t })) });
  const resolvedLinks: Record<string, Record<string, number>> = links;
  return {
    vault: {
      getMarkdownFiles: () => fileObjs,
    },
    metadataCache: {
      getFileCache: (f: TFile) => cacheByPath.get(f.path),
      resolvedLinks,
    },
  } as unknown as App;
}

describe('tagChain', () => {
  it('展开嵌套标签祖先链', () => {
    expect(tagChain('人物')).toEqual(['人物']);
    expect(tagChain('人物/蜀汉')).toEqual(['人物', '人物/蜀汉']);
    expect(tagChain('a/b/c')).toEqual(['a', 'a/b', 'a/b/c']);
  });
});

describe('id helpers', () => {
  it('round-trip', () => {
    expect(notePathFromId(NOTE_PREFIX + 'a/b.md')).toBe('a/b.md');
    expect(tagFromId(TAG_PREFIX + '人物/蜀汉')).toBe('人物/蜀汉');
    expect(notePathFromId('tag:x')).toBeNull();
  });
});

describe('buildFromVault', () => {
  it('基础：标签层在上，文稿层在下，映射跨层', () => {
    const app = mockApp([
      { path: '人物/关羽.md', tags: ['人物', '蜀汉'] },
      { path: '人物/张飞.md', tags: ['人物', '蜀汉'] },
    ]);
    const d = buildFromVault(app);
    expect(d.version).toBe(2);
    expect(d.layers.map((l) => l.id)).toEqual(['tag', 'note']);
    const tagNodes = d.nodes.filter((n) => n.layer === 'tag').map((n) => n.id);
    const noteNodes = d.nodes.filter((n) => n.layer === 'note').map((n) => n.id);
    expect(tagNodes).toContain('tag:人物');
    expect(tagNodes).toContain('tag:蜀汉');
    expect(noteNodes).toContain('note:人物/关羽.md');
    expect(noteNodes).toContain('note:人物/张飞.md');
    // 映射跨层
    for (const r of d.relations) {
      if (r.type === 'tagged') {
        const srcIsNote = r.source.startsWith(NOTE_PREFIX);
        const dstIsTag = r.target.startsWith(TAG_PREFIX);
        expect(srcIsNote && dstIsTag).toBe(true);
      }
    }
  });

  it('嵌套标签：#人物/蜀汉 生成父子 parent，#人物 也被渲染', () => {
    const app = mockApp([{ path: 'n1.md', tags: ['人物/蜀汉'] }]);
    const d = buildFromVault(app, { nestTags: true });
    const ids = d.nodes.map((n) => n.id);
    expect(ids).toContain('tag:人物');
    expect(ids).toContain('tag:人物/蜀汉');
    const child = d.nodes.find((n) => n.id === 'tag:人物/蜀汉')!;
    expect(child.parent).toBe('tag:人物');
    const parent = d.nodes.find((n) => n.id === 'tag:人物')!;
    expect(parent.parent).toBeUndefined();
  });

  it('嵌套关闭时不设 parent', () => {
    const app = mockApp([{ path: 'n1.md', tags: ['人物/蜀汉'] }]);
    const d = buildFromVault(app, { nestTags: false });
    const child = d.nodes.find((n) => n.id === 'tag:人物/蜀汉')!;
    expect(child.parent).toBeUndefined();
  });

  it('parent 只指向存在的节点', () => {
    const app = mockApp([
      { path: 'n1.md', tags: ['a/b/c'] },
      { path: 'n2.md', tags: ['a/b/d'] },
    ]);
    const d = buildFromVault(app);
    const ids = new Set(d.nodes.map((n) => n.id));
    for (const n of d.nodes) {
      if (n.parent) expect(ids.has(n.parent)).toBe(true);
    }
  });

  it('枢纽标签被过滤', () => {
    // 一个标签挂 5 篇，超过 maxNotesPerTag=3
    const app = mockApp([
      { path: 'n1.md', tags: ['big'] },
      { path: 'n2.md', tags: ['big'] },
      { path: 'n3.md', tags: ['big'] },
      { path: 'n4.md', tags: ['big'] },
      { path: 'n5.md', tags: ['big'] },
    ]);
    const d = buildFromVault(app, { maxNotesPerTag: 3 });
    expect(d.nodes.filter((n) => n.id === 'tag:big').length).toBe(0);
    // 所有映射都不指向 big
    expect(d.relations.some((r) => r.target === 'tag:big')).toBe(false);
  });

  it('文稿层按文件夹分组', () => {
    const app = mockApp([
      { path: '人物/关羽.md', tags: ['x'] },
      { path: '阵营/蜀汉.md', tags: ['x'] },
    ]);
    const d = buildFromVault(app, { groupByFolder: true });
    expect(d.groupings).toBeDefined();
    expect(d.groupings![0].id).toBe('folder');
    expect(d.layers[1].grouping).toBe('folder');
    const note = d.nodes.find((n) => n.id === 'note:人物/关羽.md')!;
    expect(note.groups?.folder).toBe('folder:人物');
  });

  it('双链画成文稿层内关系', () => {
    const app = mockApp(
      [
        { path: 'a.md', tags: ['x'] },
        { path: 'b.md', tags: ['x'] },
      ],
      { 'a.md': { 'b.md': 2 } }
    );
    const d = buildFromVault(app, { showNoteLinks: true });
    const link = d.relations.find((r) => r.type === 'link')!;
    expect(link.source).toBe('note:a.md');
    expect(link.target).toBe('note:b.md');
    expect(link.weight).toBe(2);
  });

  it('maxNotes 截断', () => {
    const app = mockApp(
      Array.from({ length: 10 }, (_, i) => ({ path: `n${i}.md`, tags: ['x'] }))
    );
    const d = buildFromVault(app, { maxNotes: 5 });
    expect(d.nodes.filter((n) => n.layer === 'note').length).toBe(5);
  });

  it('includeTags 过滤', () => {
    const app = mockApp([
      { path: 'a.md', tags: ['keep'] },
      { path: 'b.md', tags: ['drop'] },
    ]);
    const d = buildFromVault(app, { includeTags: ['keep'] });
    expect(d.nodes.map((n) => n.id)).toContain('note:a.md');
    expect(d.nodes.map((n) => n.id)).not.toContain('note:b.md');
    expect(d.nodes.map((n) => n.id)).toContain('tag:keep');
    expect(d.nodes.map((n) => n.id)).not.toContain('tag:drop');
  });

  it('frontmatter tags 也收集', () => {
    const fileObjs = [{ path: 'a.md', basename: 'a' }] as unknown as TFile[];
    const app = {
      vault: { getMarkdownFiles: () => fileObjs },
      metadataCache: {
        getFileCache: () => ({ frontmatter: { tags: ['x', 'y/z'] } }),
        resolvedLinks: {},
      },
    } as unknown as App;
    const d = buildFromVault(app);
    expect(d.nodes.map((n) => n.id)).toContain('tag:x');
    expect(d.nodes.map((n) => n.id)).toContain('tag:y/z');
    expect(d.nodes.map((n) => n.id)).toContain('tag:y'); // 父链
  });

  it('空库返回空数据', () => {
    const app = mockApp([]);
    const d = buildFromVault(app);
    expect(d.nodes).toEqual([]);
    expect(d.relations).toEqual([]);
  });

  it('所有关系的端点都存在', () => {
    const app = mockApp(
      [
        { path: 'a.md', tags: ['人物/蜀汉', 'x'] },
        { path: 'b.md', tags: ['人物/曹魏'] },
        { path: 'c.md', tags: ['y'] },
      ],
      { 'a.md': { 'b.md': 1 } }
    );
    const d = buildFromVault(app);
    const ids = new Set(d.nodes.map((n) => n.id));
    for (const r of d.relations) {
      expect(ids.has(r.source)).toBe(true);
      expect(ids.has(r.target)).toBe(true);
    }
  });
});
