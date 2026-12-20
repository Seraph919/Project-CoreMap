import type {
  ComputedNode,
  FilterState,
  ProjectEdge,
  ProjectGraphData,
  ProjectNode,
  RingDefinition,
  Vec3Tuple,
} from './types';

/**
 * Deterministic 32-bit FNV-1a hash returning a normalized float in `[0, 1)`.
 * Guarantees identical spatial layouts across page reloads without randomness.
 */
function hashString(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return ((hash >>> 0) % 10000) / 10000;
}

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

/**
 * Checks whether a project node satisfies the active search, category, and tech filters.
 */
export function matchesFilter(node: ComputedNode, filter: FilterState): boolean {
  if (filter.category !== 'all' && node.normalizedCategory !== filter.category) {
    return false;
  }

  if (
    filter.technology !== 'all' &&
    !node.technologies.some(
      (tech) => tech.toLowerCase() === filter.technology.toLowerCase(),
    )
  ) {
    return false;
  }

  const q = filter.query.trim().toLowerCase();
  if (q.length > 0) {
    const haystack = [
      node.title,
      node.description,
      node.role,
      node.category,
      ...node.technologies,
    ]
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(q)) {
      return false;
    }
  }

  return true;
}

interface WorkingNode {
  node: ProjectNode;
  pos: [number, number, number];
  pinned: boolean;
  ring?: RingDefinition;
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
    const count = nodes.length;
    const clearance = nodes.some(node => node.featured) ? 3.5 : 2.7;
    const required = count > 1 ? clearance / (2 * Math.sin(Math.PI / count)) : 0;
    const shifted = ring.radius + expansion;
    const radius = Math.max(shifted, required);
    expansion += radius - shifted;
    return { ...ring, radius };
  });
}

/**
 * Place projects across full concentric circles. Explicit positions are preserved.
 * Ring order encodes progression; angular ordering and phased slot placement keep
 * related projects close while spreading branches evenly across the wheel.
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
  const tau = Math.PI * 2;
  const golden = Math.PI * (3 - Math.sqrt(5));

  const affinity = (node: WorkingNode, fallback: number) => {
    let x = 0, z = 0;
    for (const id of node.neighbors) {
      if (!placed.has(id)) continue;
      const neighbor = byId.get(id)!;
      const radius = Math.hypot(neighbor.pos[0], neighbor.pos[2]);
      if (radius > .05) {
        x += neighbor.pos[0] / radius;
        z += neighbor.pos[2] / radius;
      }
    }
    return Math.hypot(x, z) > .05 ? Math.atan2(z, x) : fallback;
  };
  const angularDistance = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

  const placeRing = (group: WorkingNode[], radius: number, rank: number) => {
    if (!group.length) return;
    if (radius <= .01 && group.length === 1) {
      group[0].pos = [0, 0, 0];
      placed.add(group[0].node.id);
      return;
    }
    radius = Math.max(radius, .001);
    const phase = -Math.PI / 2 + rank * golden;
    const ordered = group.map(node => ({
      node, angle: affinity(node, phase + hashString(node.node.id) * tau),
    })).sort((a, b) => a.angle - b.angle || a.node.node.id.localeCompare(b.node.node.id));
    const step = tau / ordered.length;
    // Search rotations of evenly spaced slots, rewarding real edge affinity,
    // a stagger between consecutive rings, and clearance from pinned/other nodes.
    let bestScore = Infinity;
    let bestAngle = phase;
    const previous = working.filter(node => placed.has(node.node.id));
    for (let k = 0; k < 96; k++) {
      const rotation = phase + k / 96 * tau;
      let score = 0;
      for (let i = 0; i < ordered.length; i++) {
        const entry = ordered[i];
        const angle = rotation + i * step;
        const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
        score += angularDistance(angle, entry.angle) * .85;
        // Prevent single-node progression rings from collapsing onto one spoke.
        score += angularDistance(angle, phase + i * step) * .65;
        for (const other of previous) {
          const dx = x - other.pos[0], dz = z - other.pos[2];
          const distance = Math.hypot(dx, dz);
          const clearance = entry.node.node.featured || other.node.featured ? 3.5 : 2.7;
          score += Math.max(0, clearance - distance) ** 2 * 12;
          // At overview scale labels need extra horizontal room on nearby rows.
          if (Math.abs(dz) < 2.3) score += Math.max(0, 7 - Math.abs(dx)) * .25;
          // Distribute sparse progression rings around the wheel, not along one ray.
          if (Math.hypot(other.pos[0], other.pos[2]) > .05) {
            score += Math.max(0, .55 - angularDistance(angle, Math.atan2(other.pos[2], other.pos[0]))) * .75;
          }
        }
      }
      if (score < bestScore) { bestScore = score; bestAngle = rotation; }
    }
    ordered.forEach(({ node }, index) => {
      const angle = bestAngle + index * step;
      node.pos = [Math.cos(angle) * radius, 0, Math.sin(angle) * radius];
      placed.add(node.node.id);
    });
  };

  sortedRings.forEach((ring, index) => {
    placeRing(working.filter(node => !node.pinned && node.ring?.id === ring.id), ring.radius, index);
  });

  // External projects share full outer rings regardless of their category.
  // Large collections use additional concentric tracks rather than crowding one.
  const outer = working.filter(node => !node.pinned && !node.ring);
  let cursor = 0, tier = 0;
  while (cursor < outer.length) {
    const radius = maxRingRadius + 4.2 + tier * 4.2;
    const capacity = Math.max(1, Math.floor(tau * radius / 5.5));
    const group = outer.slice(cursor, cursor + capacity);
    placeRing(group, radius, sortedRings.length + tier);
    cursor += group.length;
    tier++;
  }

  return working.map(({ node, pos, neighbors, pinned }) => ({
    ...node,
    computedPosition: pinned ? pos : pos.map(value => Number(value.toFixed(3))) as Vec3Tuple,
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
