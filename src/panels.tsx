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

export interface PanelsProps {
  data: StrataData;
  layoutProvider: LayoutProvider;
  idleRotate: boolean;
  onSelectNode: (id: string) => void;
  notes: NoteLinkNode[];
  subscribePathNotes: (notify: () => void) => () => void;
  getPathNotesRevision: () => number;
  onReady: (strata: Strata, path: PathApi) => void;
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

  const plugins = useMemo(() => [pathPlugin()], []);

  const handleSelect = useCallback((info: { node: { id: string } | null }) => {
    if (info.node) props.onSelectNode(info.node.id);
  }, [props]);

  return (
    <StrataCanvas
      data={data}
      options={options}
      plugins={plugins}
      style={{ height: '100%', minHeight: 0 }}
      onReady={(s, apis) => { onReady(s, apis[0]); }}
      onSelect={handleSelect}
      onError={(e) => console.warn('kgstrata error', e)}
    >
      {/* 左上：层列表 + hero 控件 */}
      <aside className="kgs-panel kgs-left" style={{ position: 'absolute', left: 10, top: 10, width: 168, padding: 8 }}>
        <LayerList />
        <div className="kgs-sep" />
        <FollowToggle />
        <HeroMixSlider />
        <SpreadSlider />
        <ViewButtons />
      </aside>

      {/* 右上：搜索 + 详情 + 引用链（同一面板内折叠，避免重叠） */}
      <aside className="kgs-panel kgs-right" style={{ position: 'absolute', right: 10, top: 10, width: 260, maxHeight: 'calc(100% - 20px)', overflow: 'auto', padding: 8 }}>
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
      </aside>

      <NodeTip />
    </StrataCanvas>
  );
}
