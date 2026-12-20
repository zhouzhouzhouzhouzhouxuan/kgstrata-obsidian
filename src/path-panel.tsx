import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { usePlugin, useStrata } from 'kgstrata/react';
import type { PathApi } from 'kgstrata/path';
import type { StrataData } from 'kgstrata';
import { adjacencyOf, shortestPath } from './paths';

export interface NoteLinkNode { id: string; label: string; targets: string[]; }

export interface PathPanelProps {
  notes: NoteLinkNode[];
  getPathNotesRevision: () => number;
  subscribePathNotes: (notify: () => void) => () => void;
  onOpenNote: (id: string) => void;
}

/** 引用链走查：选任意起止笔记，按 Obsidian 双链计算最短路径并回放。 */
export function PathPanel({ notes, subscribePathNotes, getPathNotesRevision, onOpenNote }: PathPanelProps) {
  const path = usePlugin<PathApi>('path');
  const strata = useStrata();
  const revision = useSyncExternalStore(subscribePathNotes, getPathNotesRevision, getPathNotesRevision);
  const notesRef = useRef(notes);
  notesRef.current = notes;
  const [open, setOpen] = useState(true);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [message, setMessage] = useState('选择两篇笔记，沿双链寻找最短路径。');
  const [current, setCurrent] = useState<string[]>([]);

  const sorted = useMemo(() => [...notesRef.current].sort((a, b) => a.label.localeCompare(b.label, 'zh-CN')), [revision]);
  const adj = useMemo(() => adjacencyOf(notesRef.current), [revision]);

  useEffect(() => {
    if (!path) return;
    const off = path.on('step', ({ ids, reached }) => {
      setMessage(reached >= ids.length ? `走查完成：共 ${ids.length} 个节点。` : `正在走查：${reached}/${ids.length}`);
    });
    return off;
  }, [path]);

  const play = () => {
    if (!path) { setMessage('引用链插件未就绪，请稍后重试。'); return; }
    const route = shortestPath(adj, start, end);
    if (!route) { setMessage('这两篇笔记之间没有可达的双链路径。'); setCurrent([]); return; }
    setCurrent(route);
    setMessage(`找到 ${route.length} 个节点、${Math.max(0, route.length - 1)} 跳，开始走查。`);
    path.play(route);
    path.shot({ duration: 1.2 });
  };

  const clear = () => {
    path?.clear();
    setCurrent([]);
    setMessage('选择两篇笔记，沿双链寻找最短路径。');
  };

  return (
    <section className="kgs-path">
      <button className="kgs-toggle" onClick={() => setOpen((v) => !v)}>
        {open ? '▾ 引用链走查' : '▸ 引用链走查'}
      </button>
      {open && <>
        <label className="kgs-path-label">起点
          <select value={start} onChange={(e) => setStart(e.target.value)}>
            <option value="">请选择笔记</option>
            {sorted.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
          </select>
        </label>
        <label className="kgs-path-label">终点
          <select value={end} onChange={(e) => setEnd(e.target.value)}>
            <option value="">请选择笔记</option>
            {sorted.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
          </select>
        </label>
        <div className="kgs-path-actions">
          <button disabled={!start || !end} onClick={play}>计算并走查</button>
          <button onClick={clear}>清除</button>
        </div>
        <p className="kgs-path-message" aria-live="polite">{message}</p>
        {current.length > 0 && <ol className="kgs-path-list">
          {current.map((id, i) => <li key={id}>
            <button onClick={() => { strata?.select(id); onOpenNote(id); }}>
              {i + 1}. {notesRef.current.find((n) => n.id === id)?.label ?? id}
            </button>
          </li>)}
        </ol>}
      </>}
    </section>
  );
}
