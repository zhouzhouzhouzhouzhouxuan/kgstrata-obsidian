import { useMemo, useState, useCallback } from 'react';
import {
  StrataCanvas, LayerList, NodeTip, NodeSearch, NodeDetails,
  FollowToggle, HeroMixSlider, SpreadSlider, ViewButtons,
} from 'kgstrata/react';
import type { Strata, StrataData } from 'kgstrata';
import { obsidianTheme } from './theme';
import type { LayoutProvider } from 'kgstrata';
import { pathPlugin } from 'kgstrata/path';
import type { PathApi } from 'kgstrata/path';
import { PathPanel, type NoteLinkNode } from './path-panel';
import { highlightFadePlugin, type HighlightApi } from './highlight';

export interface PanelsProps {
  data: StrataData;
  layoutProvider: LayoutProvider;
  idleRotate: boolean;
  onSelectNode: (id: string) => void;
  notes: NoteLinkNode[];
  subscribePathNotes: (notify: () => void) => () => void;
  getPathNotesRevision: () => number;
  onReady: (strata: Strata, path: PathApi, highlight: HighlightApi) => void;
}

export function KGStrataPanels(props: PanelsProps) {
  const { data, layoutProvider, idleRotate, onReady } = props;
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [searchOpen, setSearchOpen] = useState(true);

  const options = useMemo(() => ({
    hero: 'note',
    locale: 'zh-CN' as const,
    follow: true,
    idleRotate,
    theme: obsidianTheme(),
    nodeStyles: { tag: { shape: 'octa' as const }, note: { shape: 'bead' as const } },
    labels: { mode: 'auto' as const, max: 160 },
    layout: layoutProvider,
  }), [layoutProvider, idleRotate]);

  const plugins = useMemo(() => [pathPlugin(), highlightFadePlugin()], []);

  const handleSelect = useCallback((info: { node: { id: string } | null; source?: string }) => {
    // 只有用户真正点击画布节点才打开笔记；API 触发的 select（如“定位当前笔记”）
    // 如果也走 openNote，会 reveal 回笔记标签页，造成“点图谱却跳回 04”的回环。
    if (info.node && info.source === 'pointer') props.onSelectNode(info.node.id);
  }, [props]);

  return (
    <StrataCanvas
      data={data}
      options={options}
      plugins={plugins}
      style={{ height: '100%', minHeight: 0 }}
      onReady={(s, apis) => { onReady(s, apis[0] as PathApi, apis[1] as HighlightApi); }}
      onSelect={handleSelect}
      onError={(e) => console.warn('kgstrata error', e)}
    >
      {/* 主页面顶部：图层与视角控制；不再把控制面板悬浮在左侧。 */}
      <aside className="kgs-panel kgs-top-controls" style={{ position: 'absolute', left: 12, top: 12, padding: 8 }}>
        <div className="kgs-panel-scroll">
          <LayerList />
          <div className="kgs-control-row">
            <FollowToggle />
            <ViewButtons />
          </div>
          <HeroMixSlider />
          <SpreadSlider />
        </div>
      </aside>

      {/* 右上：搜索 + 详情 + 引用链（同一面板内折叠，避免重叠） */}
      <aside className="kgs-panel kgs-right" style={{ position: 'absolute', right: 10, top: 10, width: 260, maxHeight: 'calc(100% - 20px)', padding: 8 }}>
        <div className="kgs-panel-scroll">
          <button className="kgs-toggle" onClick={() => setSearchOpen((v) => !v)}>
            {searchOpen ? '▾ 搜索 / 定位' : '▸ 搜索 / 定位'}
          </button>
          {searchOpen && <NodeSearch />}

          <div className="kgs-sep" />
          <PathPanel notes={props.notes} subscribePathNotes={props.subscribePathNotes} getPathNotesRevision={props.getPathNotesRevision} onOpenNote={props.onSelectNode} />

          <div className="kgs-sep" />
          <button className="kgs-toggle" onClick={() => setDetailsOpen((v) => !v)}>
            {detailsOpen ? '▾ 节点详情 / 寻路' : '▸ 节点详情 / 寻路'}
          </button>
          {detailsOpen && <NodeDetails />}
        </div>
      </aside>

      <NodeTip />
    </StrataCanvas>
  );
}
