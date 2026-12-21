import { ASTROLABE_CENTER_Z, SPIDER_SPOKE_ANGLES, SPIDER_SPOKE_COUNT, type GraphLayout } from './themes';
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
export function computeGraphLayout(
  data: ProjectGraphData,
  resolvedRings = resolveGraphRings(data),
  layout: GraphLayout = 'fan',
): ComputedNode[] {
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

  if (layout === 'circle') {
    const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
    const hashStr = (s: string) => {
      let h = 2166136261 >>> 0;
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
      }
      return h >>> 0;
    };
    const makeRng = (seed: number) => {
      let state = seed >>> 0;
      return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    };

    const spokeAngles = SPIDER_SPOKE_ANGLES;
    const spokeUsage = new Array<number>(SPIDER_SPOKE_COUNT).fill(0);
    const nodeSpoke = new Map<string, number>();

    // Organic constellation scatter around a ring-spoke contact point using seeded polar jitter
    // followed by deterministic minimum-distance repulsion (no rigid 2-column vertical blocks).
    const organicClusterPos = (members: WorkingNode[], anchorAngle: number, radius: number, clusterKey: string): Vec3Tuple[] => {
      const ax = Math.cos(anchorAngle) * radius;
      const az = Math.sin(anchorAngle) * radius;
      if (members.length <= 1) return [[ax, 0, az]];
      const rng = makeRng(hashStr(clusterKey + ':' + Math.round(radius * 10)));
      const sats: { x: number; z: number }[] = [];
      const count = members.length - 1;
      for (let j = 0; j < count; j++) {
        const baseA = (j / count) * Math.PI * 2 + rng() * (Math.PI * 2 / count) * 0.72;
        const jitterR = 1.48 + (j % 2) * 0.62 + rng() * 0.55;
        sats.push({ x: ax + Math.cos(baseA) * jitterR, z: az + Math.sin(baseA) * jitterR });
      }
      // Deterministic repulsion passes keep satellites cleanly separated & clear of the anchor.
      const minSatDist = 1.50;
      const minAnchorDist = 1.56;
      for (let iter = 0; iter < 22; iter++) {
        // Keep satellites away from anchor
        for (const s of sats) {
          const dx = s.x - ax, dz = s.z - az;
          const d = Math.hypot(dx, dz) || 0.001;
          if (d < minAnchorDist) {
            const push = (minAnchorDist - d) * 0.8;
            s.x += (dx / d) * push;
            s.z += (dz / d) * push;
          } else if (d > 3.15) {
            // Gently pull back outliers so the constellation stays tight around its contact point.
            const pull = (d - 3.15) * 0.35;
            s.x -= (dx / d) * pull;
            s.z -= (dz / d) * pull;
          }
        }
        // Keep satellites away from each other
        for (let i = 0; i < sats.length; i++) {
          for (let j = i + 1; j < sats.length; j++) {
            const dx = sats[j].x - sats[i].x, dz = sats[j].z - sats[i].z;
            const d = Math.hypot(dx, dz) || 0.001;
            if (d < minSatDist) {
              const push = (minSatDist - d) * 0.52;
              sats[i].x -= (dx / d) * push;
              sats[i].z -= (dz / d) * push;
              sats[j].x += (dx / d) * push;
              sats[j].z += (dz / d) * push;
            }
          }
        }
      }
      return [[ax, 0, az], ...sats.map(s => [s.x, 0, s.z] as Vec3Tuple)];
    };

    const placeCircleRing = (group: WorkingNode[], radius: number, ringIndex: number) => {
      if (!group.length) return;
      if (radius <= .01 && group.length === 1) {
        group[0].pos = [0, 0, 0];
        group[0].orbitRadius = 0;
        placed.add(group[0].node.id);
        return;
      }
      const r = Math.max(radius, 3.6);
      const slots = new Map<string, WorkingNode[]>();
      for (const node of group) {
        const key = node.node.cluster ? 'cluster:' + node.node.cluster : 'node:' + node.node.id;
        const members = slots.get(key) ?? [];
        members.push(node);
        slots.set(key, members);
      }

      const ringRng = makeRng(hashStr('ring:' + ringIndex + ':' + Math.round(r * 10)));
      const entries = [...slots.entries()].map(([key, members]) => {
        const orderedMembers = members.sort((a, b) => a.node.id.localeCompare(b.node.id));
        const placedNeighbors = [...new Set(orderedMembers.flatMap(node => node.neighbors))]
          .map(id => byId.get(id))
          .filter((other): other is WorkingNode => !!other && placed.has(other.node.id) && Math.hypot(other.pos[0], other.pos[2]) > .05);
        const parentSpokes = new Set(
          placedNeighbors.map(o => nodeSpoke.get(o.node.id)).filter((s): s is number => s !== undefined),
        );
        const desired = placedNeighbors.length
          ? Math.atan2(
              placedNeighbors.reduce((s, o) => s + o.pos[2] / Math.hypot(o.pos[0], o.pos[2]), 0),
              placedNeighbors.reduce((s, o) => s + o.pos[0] / Math.hypot(o.pos[0], o.pos[2]), 0),
            )
          : -Math.PI / 2 + ringRng() * Math.PI * 2;
        return { key, members: orderedMembers, desired, parentSpokes, isCluster: orderedMembers.length > 1 };
      }).sort((a, b) => (b.isCluster ? 1 : 0) - (a.isCluster ? 1 : 0) || a.desired - b.desired || a.key.localeCompare(b.key));

      const usedSpokes = new Set<number>();
      const placedAnglesOnRing: number[] = [];
      const minRingArcDist = Math.min(2.8, (Math.PI * 2 * r) / Math.max(1, entries.length) * 0.72);

      const assignSpoke = (entry: typeof entries[number], entryIdx: number): { angle: number; spokeIdx?: number } => {
        const rng = makeRng(hashStr(entry.key + ':' + ringIndex));
        // If a free exact spider-web contact position (ring × spoke) exists, always snap to it!
        if (usedSpokes.size < SPIDER_SPOKE_COUNT) {
          let bestIdx = -1;
          let bestScore = Infinity;
          for (let k = 0; k < SPIDER_SPOKE_COUNT; k++) {
            if (usedSpokes.has(k)) continue;
            const angle = spokeAngles[k];
            const diff = Math.abs(angleDiff(angle, entry.desired));
            // 1. Strongly penalize stacking directly on a parent/neighbor's spoke (breaks vertical towers!).
            const parentStackPenalty = entry.parentSpokes.has(k) ? 11.5 : 0;
            // 2. Penalize reusing spokes already occupied on other rings so branches fan across all 12 spokes.
            const globalReusePenalty = spokeUsage[k] * 4.2;
            // 3. Strongly repel nodes on the same ring for balanced 360° quadrant distribution.
            let sameRingPenalty = 0;
            for (const otherA of placedAnglesOnRing) {
              const arcDist = Math.abs(angleDiff(angle, otherA));
              const chord = 2 * r * Math.sin(arcDist / 2);
              if (chord < minRingArcDist * 1.45) sameRingPenalty += (minRingArcDist * 1.45 - chord) * 2.4;
              if (arcDist < Math.PI / 6 + 0.05) sameRingPenalty += 3.5;
            }
            // 4. Gently prefer the parent's general quadrant (1–3 spokes away) so routes stay graceful.
            // Penalize 0° alignment slightly and reward ~30°–75° offset!
            const neighborScore = diff < 0.12 ? 1.8 : Math.abs(diff - 0.65) * 0.85;
            // 5. Extra breathing room for multi-module clusters so rosettes never collide with adjacent spokes.
            let clusterBonus = 0;
            if (entry.isCluster) {
              const prevPlaced = working.filter(w => placed.has(w.node.id));
              const ax = Math.cos(angle) * r, az = Math.sin(angle) * r;
              for (const other of prevPlaced) {
                const d = Math.hypot(other.pos[0] - ax, other.pos[2] - az);
                if (d < 4.3) clusterBonus += (4.3 - d) * 3.0;
              }
            }
            const jitter = rng() * 0.45 + (entryIdx === 0 && ringIndex > 0 ? 0 : 0);
            const score = parentStackPenalty + globalReusePenalty + sameRingPenalty + neighborScore + clusterBonus + jitter;
            if (score < bestScore) { bestScore = score; bestIdx = k; }
          }
          if (bestIdx >= 0) {
            usedSpokes.add(bestIdx);
            spokeUsage[bestIdx]++;
            const angle = spokeAngles[bestIdx];
            placedAnglesOnRing.push(angle);
            return { angle, spokeIdx: bestIdx };
          }
        }

        // High-density overflow (>12 items on one ring): deterministic seeded angle maximizing spacing.
        let bestAngle = -Math.PI + rng() * Math.PI * 2;
        let bestClear = -1;
        for (let trial = 0; trial < 48; trial++) {
          const cand = -Math.PI + rng() * Math.PI * 2;
          let minDist = Infinity;
          for (const otherA of placedAnglesOnRing) {
            const d = 2 * r * Math.sin(Math.abs(angleDiff(cand, otherA)) / 2);
            if (d < minDist) minDist = d;
          }
          if (minDist > bestClear) { bestClear = minDist; bestAngle = cand; }
        }
        placedAnglesOnRing.push(bestAngle);
        return { angle: bestAngle };
      };

      entries.forEach((entry, idx) => {
        const { angle, spokeIdx } = assignSpoke(entry, idx);
        const positions = organicClusterPos(entry.members, angle, r, entry.key);
        positions.forEach((pos, j) => {
          entry.members[j].pos = pos;
          entry.members[j].orbitRadius = r;
          if (spokeIdx !== undefined && j === 0) nodeSpoke.set(entry.members[j].node.id, spokeIdx);
          placed.add(entry.members[j].node.id);
        });
      });
    };

    sortedRings.forEach((ring, idx) => {
      placeCircleRing(working.filter(node => !node.pinned && node.ring?.id === ring.id), ring.radius, idx);
    });
    const outer = working.filter(node => !node.pinned && !node.ring);
    if (outer.length) {
      placeCircleRing(outer, maxRingRadius + 4.4, sortedRings.length);
    }
    return working.map(({ node, pos, neighbors, pinned, orbitRadius }) => ({
      ...node,
      computedPosition: pinned ? pos : pos.map(value => Number(value.toFixed(3))) as Vec3Tuple,
      orbitRadius: orbitRadius ?? Math.hypot(pos[0], pos[2]),
      normalizedCategory: node.category.trim().toLowerCase(),
      neighbors,
    }));
  }
  let centerStackCount = 0;
  let lastCenterSide = 1;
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
    const halfSpan = count === 1 ? 0 : count === 2 ? Math.min(.98, .62 + radius * .022) : 1.30;
    const step = count > 1 ? 2 * halfSpan / (count - 1) : 0;
    let single = count === 1 ? Math.max(-1.12, Math.min(1.12, ordered[0].desired)) : 0;
    // Break up tall central vertical stacks (max 2–3 aligned nodes) by branching left/right like a skill tree.
    if (count === 1 && Math.abs(single) < .16) {
      centerStackCount++;
      if (centerStackCount >= 2) {
        const swing = Math.min(.46, .26 + (radius / 40) * .18);
        single = lastCenterSide * swing;
        lastCenterSide = -lastCenterSide;
      }
    }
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
    const candidatesShift = count >= 3 && Math.abs(ordered[Math.floor(count / 2)].desired) < .14 && centerStackCount >= 2
      ? [-7, -6, -5, -4, 4, 5, 6, 7]
      : [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6];
    for (const k of candidatesShift) {
      const offset = k * .04;
      let score = Math.abs(k) * .08;
      const candidates: { node: WorkingNode; pos: Vec3Tuple }[] = [];
      for (let i = 0; i < count; i++) {
        let angle = single - halfSpan + i * step + offset;
        // Gently branch the exact center slot off 12 o'clock after 2 stacked center nodes.
        if (count === 3 && i === 1 && Math.abs(angle) < .10 && centerStackCount >= 2) {
          angle += lastCenterSide * .22;
        }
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
      let angle = single - halfSpan + i * step + shift;
      if (count === 3 && i === 1 && Math.abs(angle) < .10 && centerStackCount >= 2) {
        angle += lastCenterSide * .22;
        lastCenterSide = -lastCenterSide;
      }
      if (Math.abs(angle) < .14 && count >= 3 && i === 1) centerStackCount++;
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
