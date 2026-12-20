import { describe, it, expect } from 'vitest';
import { adjacencyOf, shortestPath } from './paths';

const notes = [
  { id: 'A', label: 'A', targets: ['B'] },
  { id: 'B', label: 'B', targets: ['C'] },
  { id: 'C', label: 'C', targets: ['D'] },
  { id: 'D', label: 'D', targets: [] },
  { id: 'E', label: 'E', targets: [] },
];

describe('引用链最短路径', () => {
  it('计算多跳路径', () => {
    expect(shortestPath(adjacencyOf(notes), 'A', 'D')).toEqual(['A', 'B', 'C', 'D']);
  });
  it('支持从终点逆向回查', () => {
    expect(shortestPath(adjacencyOf(notes), 'D', 'A')).toEqual(['D', 'C', 'B', 'A']);
  });
  it('选择更短的旁路', () => {
    const graph = adjacencyOf([
      { id: 'A', label: '', targets: ['B', 'C'] },
      { id: 'B', label: '', targets: ['D'] },
      { id: 'C', label: '', targets: ['D'] },
      { id: 'D', label: '', targets: [] },
    ]);
    expect(shortestPath(graph, 'A', 'D')?.length).toBe(3);
  });
  it('不可达返回 null', () => {
    expect(shortestPath(adjacencyOf(notes), 'A', 'E')).toBeNull();
  });
  it('同节点只有一步', () => {
    expect(shortestPath(adjacencyOf(notes), 'A', 'A')).toEqual(['A']);
  });
  it('忽略指向未渲染笔记的边', () => {
    expect(shortestPath(adjacencyOf(notes), 'A', 'missing')).toBeNull();
  });
});
