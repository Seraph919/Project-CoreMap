import example from '../projects.json';
import { newCatalogue, newRings, newEdges } from './new-common-core';
import type { ProjectEdge, ProjectGraphData, ProjectNode, RingDefinition } from '../src/types';

export const exampleData = example as ProjectGraphData;
const core = exampleData.nodes.filter(node => node.category === 'core').map(node =>
  node.id === 'ft_transcendence' ? { ...node, title: 'ft_transcendence', description: 'Full-stack web application with real-time multiplayer or social features.', githubUrl: undefined, liveUrl: undefined } : { ...node });
const alternative = (id: string, title: string, ringId: string, description: string, technologies: string[]): ProjectNode =>
  ({ id, title, ringId, description, technologies, category: 'core', status: 'completed', role: '42 project' });

// The catalogue includes the sample's 42 projects and common alternative branches.
const oldCatalogue: ProjectNode[] = [
  ...core,
  alternative('pipex', 'Pipex', 'rank-2', 'Recreate Unix shell pipelines and redirections.', ['C', 'UNIX processes']),
  alternative('fdf', 'FdF', 'rank-2', 'Render a three-dimensional wireframe from a height map.', ['C', 'MiniLibX']),
  alternative('fractol', 'Fract-ol', 'rank-2', 'Explore fractal geometry through interactive rendering.', ['C', 'MiniLibX']),
  alternative('minirt', 'miniRT', 'rank-4', 'Build a ray tracer with lighting and geometric objects.', ['C', 'Ray tracing']),
];
const oldRings = exampleData.rings.filter(ring => oldCatalogue.some(node => node.ringId === ring.id));
const oldEdges: ProjectEdge[] = [
  ...exampleData.edges,
  { from: 'get-next-line', to: 'pipex' }, { from: 'pipex', to: 'philosophers' },
  { from: 'get-next-line', to: 'fdf' }, { from: 'get-next-line', to: 'fractol' },
  { from: 'fdf', to: 'minirt' }, { from: 'fractol', to: 'minirt' }, { from: 'so-long', to: 'minirt' },
];

export const curricula = {
  old: { catalogue: oldCatalogue, rings: oldRings, edges: oldEdges },
  new: { catalogue: newCatalogue, rings: newRings, edges: newEdges },
};
export type Curriculum = keyof typeof curricula;

export function buildData(
  selected: ReadonlyMap<string, ProjectNode['status']>,
  custom: readonly ProjectNode[],
  curriculum: Curriculum = 'old',
  customEdges: readonly ProjectEdge[] = [],
  removedEdges: readonly [string, string][] = [],
): ProjectGraphData {
  const { catalogue, rings: catalogueRings, edges: templateEdges } = curricula[curriculum];
  const nodes = catalogueRings.flatMap(ring => catalogue.filter(node => node.ringId === ring.id && selected.has(node.id)))
    .map(node => ({ ...node, status: selected.get(node.id)! }));
  nodes.push(...custom.map(node => ({ ...node, ringId: 'custom' })));
  if (!nodes.length) return { nodes: [], rings: [], edges: [] };

  const root = nodes.find(node => node.id === 'libft') ?? nodes[0];
  const originalRootRing = root.ringId;
  // Keep module rosettes intact, including when a selection contains only modules.
  for (const node of nodes) {
    if (node.id === root.id || (root.cluster && node.cluster === root.cluster)) node.ringId = 'origin';
  }
  const tiers: RingDefinition[] = [
    { id: 'origin', label: 'Foundations', radius: 0 },
    ...catalogueRings,
    { id: 'custom', label: 'Custom projects', radius: 30 },
  ];
  const occupied = tiers.filter(tier => nodes.some(node => node.ringId === tier.id));
  const rings = occupied.map((tier, index) => ({ ...tier, radius: index * 4.8 }));
  const ids = new Set(nodes.map(node => node.id));
  const pairId = (a: string, b: string) => a < b ? `${a}\0${b}` : `${b}\0${a}`;
  const removed = new Set(removedEdges.map(([a, b]) => pairId(a, b)));
  const edges: ProjectEdge[] = [];
  const attach = (from: string, to: string, via?: string[], label = 'Portfolio progression', force = false) => {
    if (from === to || !ids.has(from) || !ids.has(to)) return;
    if (!force && removed.has(pairId(from, to))) return;
    if (edges.some(edge => edge.from === from && edge.to === to || edge.from === to && edge.to === from)) return;
    edges.push({ from, to, ...(label ? { label } : {}), ...(via?.length ? { via } : {}) });
  };
  // User-defined custom edges take priority so their labels are preserved.
  for (const edge of customEdges) {
    attach(edge.from, edge.to, undefined, edge.label?.trim() || 'Portfolio progression', true);
  }
  // The sample's external waypoints are hand-tuned to its specific layout.
  // Generated graphs reflow after selection, so only reuse local module traces;
  // the renderer finds the circular route to external projects automatically.
  const byId = new Map(nodes.map(node => [node.id, node]));
  for (const edge of templateEdges) {
    if (ids.has(edge.from) && ids.has(edge.to)) {
      const cluster = byId.get(edge.from)?.cluster;
      attach(edge.from, edge.to, edge.via?.filter(id => cluster && byId.get(id)?.cluster === cluster));
    }
  }
  const connected = new Set([root.id]);
  const expand = () => {
    let changed = true;
    while (changed) {
      changed = false;
      for (const edge of edges) {
        if (connected.has(edge.from) && !connected.has(edge.to)) { connected.add(edge.to); changed = true; }
        if (connected.has(edge.to) && !connected.has(edge.from)) { connected.add(edge.from); changed = true; }
      }
    }
  };
  // Partial selections should still have a route to every selected project.
  // Walk through omitted predecessors before falling back to an earlier visible project.
  const predecessor = (id: string): string | undefined => {
    const queue = [id], seen = new Set(queue);
    for (let i = 0; i < queue.length; i++) {
      for (const edge of templateEdges) if (edge.to === queue[i] && !seen.has(edge.from)) {
        if (connected.has(edge.from)) return edge.from;
        seen.add(edge.from); queue.push(edge.from);
      }
    }
  };
  expand();
  for (const node of nodes) {
    if (connected.has(node.id)) continue;
    const preceding = nodes.slice(0, nodes.indexOf(node)).reverse().find(candidate => connected.has(candidate.id));
    attach(predecessor(node.id) ?? preceding?.id ?? root.id, node.id);
    expand();
  }
  // Preserve the original tier label on a non-Libft origin when available.
  rings[0].label = catalogueRings.find(ring => ring.id === originalRootRing)?.label ?? 'Projects';
  return { rings, nodes, edges };
}

// Keep the demo and embedded component on the same import contract.
export { parseProjectJson as parseData, safeUrl } from '../src/data';
