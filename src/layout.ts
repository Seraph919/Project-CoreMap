import { ASTROLABE_CENTER_Z } from './themes';
import type {
  ComputedNode,
  ProjectEdge,
  ProjectGraphData,
  ProjectNode,
  RingDefinition,
  Vec3Tuple,
} from './types';

/**
 * Converts a category slug (e.g. `"core"`, `"personal"`, `"freelance"`)
 * into a human-friendly pill label.
 */
export function formatCategoryLabel(category: string): string {
  const normalized = category.trim().toLowerCase();
  if (normalized === 'core') return '42 Core';
  if (normalized === 'personal') return 'Personal';
  return category
    .trim()
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/** A compact group represents one project for the portfolio counter. */
export function countProjects(nodes: readonly ProjectNode[]): number {
  return new Set(nodes.map(node => node.cluster ? 'cluster:' + node.cluster : 'node:' + node.id)).size;
}

interface WorkingNode {
  node: ProjectNode;
  pos: [number, number, number];
  pinned: boolean;
  ring?: RingDefinition;
  orbitRadius?: number;
  neighbors: string[];
}

/**
 * Keep configured radii for normal graphs; expand only overcrowded automatic
 * rings and move subsequent rings by the same extra clearance.
 */
export function resolveGraphRings(data: ProjectGraphData): RingDefinition[] {
  const sorted = [...(data.rings ?? [])].sort((a, b) => a.radius - b.radius);
  let expansion = 0;
  return sorted.map(ring => {
    const nodes = data.nodes.filter(node => node.ringId === ring.id && !node.position);
    const count = new Set(nodes.map(node => node.cluster ? 'cluster:' + node.cluster : 'node:' + node.id)).size;
    const clearance = nodes.some(node => node.featured) ? 3.5 : 2.7;
    const required = count > 1 ? clearance / (2 * Math.sin(1.28 / (count - 1))) : 0;
    const shifted = ring.radius + expansion;
    const radius = Math.max(shifted, required);
    expansion += radius - shifted;
    return { ...ring, radius };
  });
}

/**
 * Place projects along the astrolabe fan. Explicit positions are preserved.
 * Ring order encodes progression; angular ordering and phased slot placement keep
 * related projects close while spreading branches evenly across the fan.
 */
export function computeGraphLayout(data: ProjectGraphData, resolvedRings = resolveGraphRings(data)): ComputedNode[] {
  const sortedRings = [...resolvedRings].sort((a, b) => a.radius - b.radius);
  const ringsById = new Map(sortedRings.map(ring => [ring.id, ring]));
  const maxRingRadius = Math.max(8, ...sortedRings.map(ring => ring.radius));
  const adjacency = new Map(data.nodes.map(node => [node.id, new Set<string>()]));
  for (const edge of data.edges ?? []) {
    if (adjacency.has(edge.from) && adjacency.has(edge.to)) {
      adjacency.get(edge.from)!.add(edge.to);
      adjacency.get(edge.to)!.add(edge.from);
    }
  }

  const working = data.nodes.map<WorkingNode>(node => {
    const pinned = Array.isArray(node.position) && node.position.length === 3;
    return {
      node,
      pos: pinned ? [...node.position!] : [0, 0, 0],
      pinned,
      ring: node.ringId ? ringsById.get(node.ringId) : undefined,
      neighbors: [...(adjacency.get(node.id) ?? [])],
    };
  });
  const byId = new Map(working.map(node => [node.node.id, node]));
  const placed = new Set(working.filter(node => node.pinned).map(node => node.node.id));
  const placeRing = (group: WorkingNode[], radius: number) => {
    if (!group.length) return;
    if (radius <= .01 && group.length === 1) {
      group[0].pos = [0, 0, 0];
      group[0].orbitRadius = ASTROLABE_CENTER_Z;
      placed.add(group[0].node.id);
      return;
    }
    radius = Math.max(radius, .001);
    const arcRadius = radius + ASTROLABE_CENTER_Z;
    // A cluster occupies a single fan slot, with its modules arranged in a compact rosette.
    const slots = new Map<string, WorkingNode[]>();
    for (const node of group) {
      const key = node.node.cluster ? 'cluster:' + node.node.cluster : 'node:' + node.node.id;
      const members = slots.get(key) ?? [];
      members.push(node);
      slots.set(key, members);
    }
    const count = slots.size;
    const angleOf = (other: WorkingNode) => Math.atan2(other.pos[0], ASTROLABE_CENTER_Z - other.pos[2]);
    const ordered = [...slots.entries()].map(([key, members]) => {
      const neighbors = [...new Set(members.flatMap(node => node.neighbors))]
        .map(id => byId.get(id)).filter((other): other is WorkingNode =>
          !!other && placed.has(other.node.id) && Math.hypot(other.pos[0], other.pos[2]) > .05);
      const desired = neighbors.length
        ? neighbors.reduce((sum, other) => sum + angleOf(other), 0) / neighbors.length
        : 0;
      return { key, members: members.sort((a, b) => a.node.id.localeCompare(b.node.id)), desired };
    }).sort((a, b) => a.desired - b.desired || a.key.localeCompare(b.key));
    const halfSpan = count === 1 ? 0 : count === 2 ? Math.min(.98, .57 + radius * .023) : 1.30;
    const step = count > 1 ? 2 * halfSpan / (count - 1) : 0;
    const single = count === 1 ? Math.max(-1.12, Math.min(1.12, ordered[0].desired)) : 0;
    const previous = working.filter(node => placed.has(node.node.id));
    const memberPositions = (members: WorkingNode[], angle: number): Vec3Tuple[] => {
      const x = Math.sin(angle) * arcRadius;
      const z = ASTROLABE_CENTER_Z - Math.cos(angle) * arcRadius;
      // The first module is the sole junction on the progression ring.
      // Satellites sit in the four spaces between its arc and radial spoke.
      return members.map((_, i) => {
        if (i === 0) return [x, 0, z];
        const quadrant = (i - 1) % 4;
        const band = Math.floor((i - 1) / 4);
        const radial = Math.max(.8, arcRadius + (quadrant < 2 ? -1 : 1) * (1.45 + 1.65 * Math.floor(band / 2)));
        const tangent = (quadrant % 2 ? 1 : -1) * (1.4 + 1.65 * (band % 2));
        const local = angle + tangent / radial;
        return [Math.sin(local) * radial, 0, ASTROLABE_CENTER_Z - Math.cos(local) * radial];
      });
    };
    let best = Infinity, shift = 0;
    for (let k = -6; k <= 6; k++) {
      const offset = k * .035;
      let score = Math.abs(k) * .09;
      const candidates: { node: WorkingNode; pos: Vec3Tuple }[] = [];
      for (let i = 0; i < count; i++) {
        const angle = single - halfSpan + i * step + offset;
        const slot = ordered[i];
        score += Math.abs(angle - slot.desired) * .7;
        const positions = memberPositions(slot.members, angle);
        slot.members.forEach((node, j) => {
          const pos = positions[j];
          for (const other of [...previous.map(node => ({ node, pos: node.pos })), ...candidates]) {
            const dx = pos[0] - other.pos[0], dz = pos[2] - other.pos[2];
            const clearance = node.node.cluster || other.node.node.cluster ? 2.5 : 3.2;
            score += Math.max(0, clearance - Math.hypot(dx, dz)) ** 2 * 10;
          }
        });
        slot.members.forEach((node, j) => candidates.push({ node, pos: positions[j] }));
      }
      if (score < best) { best = score; shift = offset; }
    }
    ordered.forEach(({ members }, i) => {
      const angle = single - halfSpan + i * step + shift;
      memberPositions(members, angle).forEach((pos, j) => {
        members[j].pos = pos;
        members[j].orbitRadius = arcRadius;
        placed.add(members[j].node.id);
      });
    });

  };

  sortedRings.forEach(ring => {
    placeRing(working.filter(node => !node.pinned && node.ring?.id === ring.id), ring.radius);
  });

  // External projects share outer arcs regardless of their category.
  // Large collections use additional concentric tracks rather than crowding one.
  const outer = working.filter(node => !node.pinned && !node.ring);
  let cursor = 0, tier = 0;
  while (cursor < outer.length) {
    const radius = maxRingRadius + 4.2 + tier * 4.2;
    const capacity = Math.max(1, Math.floor(2.56 * radius / 5.5));
    const group = outer.slice(cursor, cursor + capacity);
    placeRing(group, radius);
    cursor += group.length;
    tier++;
  }

  return working.map(({ node, pos, neighbors, pinned, orbitRadius }) => ({
    ...node,
    computedPosition: pinned ? pos : pos.map(value => Number(value.toFixed(3))) as Vec3Tuple,
    orbitRadius: orbitRadius ?? Math.hypot(pos[0], pos[2] - ASTROLABE_CENTER_Z),
    normalizedCategory: node.category.trim().toLowerCase(),
    neighbors,
  }));
}

/**
 * Helper to validate edges against the node set, filtering out dangling links.
 */
export function filterValidEdges(
  nodes: ComputedNode[],
  edges: ProjectEdge[],
): ProjectEdge[] {
  const validIds = new Set(nodes.map((n) => n.id));
  return edges.filter((e) => validIds.has(e.from) && validIds.has(e.to));
}

/** Return one shortest connection from the origin to the selected project. */
export function findProjectRoute(rootId: string, selectedId: string, nodes: ReadonlyMap<string, ComputedNode>): string[] {
  if (!nodes.has(rootId) || !nodes.has(selectedId)) return [];
  const parents = new Map<string, string | null>([[rootId, null]]);
  const queue = [rootId];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    if (id === selectedId) break;
    for (const neighbor of nodes.get(id)?.neighbors ?? []) {
      if (!parents.has(neighbor)) { parents.set(neighbor, id); queue.push(neighbor); }
    }
  }
  if (!parents.has(selectedId)) return [];
  const path: string[] = [];
  for (let id: string | null = selectedId; id !== null; id = parents.get(id) ?? null) path.push(id);
  return path.reverse();
}
