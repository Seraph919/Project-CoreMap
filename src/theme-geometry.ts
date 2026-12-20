import * as THREE from 'three';
import { ASTROLABE_CENTER_Z, ASTROLABE } from './themes';
import type { ComputedNode, ProjectEdge, RingDefinition } from './types';

type Resources = Array<{ dispose(): void }>;

export function drawThemeGuides(parent: THREE.Group, rings: RingDefinition[], outer: number, maxZ: number, resources: Resources): void {
    // A faint, irregular celestial engraving rather than a competing wheel grid.
    const ink = new THREE.LineBasicMaterial({ color: ASTROLABE.guide, transparent: true, opacity: .19, toneMapped: false, depthWrite: false });
    const ghost = ink.clone(); ghost.opacity = .075;
    const strokes: THREE.Vector3[] = [], faint: THREE.Vector3[] = [];
    // Clip the decorative engraving at the lower edge of the occupied graph.
    const addSegment = (out: THREE.Vector3[], a: THREE.Vector3, b: THREE.Vector3) => {
      if (a.z > maxZ && b.z > maxZ) return;
      if (a.z > maxZ) a.lerp(b, (maxZ - a.z) / (b.z - a.z));
      else if (b.z > maxZ) b.lerp(a, (maxZ - b.z) / (a.z - b.z));
      out.push(a, b);
    };
    const drawArc = (out: THREE.Vector3[], cx: number, cz: number, r: number, a: number, b: number) => {
      const steps = Math.max(12, Math.ceil(Math.abs(b - a) * r * 3));
      for (let i = 0; i < steps; i++) {
        const point = (t: number) => {
          const angle = a + (b - a) * t;
          return new THREE.Vector3(cx + Math.cos(angle) * r, -.23, cz + Math.sin(angle) * r);
        };
        addSegment(out, point(i / steps), point((i + 1) / steps));
      }
    };
    const center = ASTROLABE_CENTER_Z;
    drawArc(strokes, 0, center, center, -Math.PI * 1.08, .08);
    drawArc(faint, 0, center, center + .42, -Math.PI, 0);
    for (const ring of rings) if (ring.radius > .05) {
      drawArc(faint, 0, center, ring.radius + center, -Math.PI * 1.04, .04);
    }
    drawArc(strokes, 0, center, outer + 2, -Math.PI * 1.13, .13);
    // Off-axis partial orbits and instrument survey marks stay behind the tree.
    for (let i = 0; i < 7; i++) {
      const a = i * 2.399963;
      const cx = Math.cos(a) * outer * .43, cz = center + Math.sin(a) * outer * .44;
      drawArc(i % 3 === 0 ? strokes : faint, cx, cz, outer * (.48 + (i % 4) * .24), a, a + Math.PI * 1.35);
    }
    for (let i = 0; i < 17; i++) {
      const a = -Math.PI + i / 16 * Math.PI;
      const r = center + 1.1;
      const length = i % 4 === 0 ? .75 : .25;
      addSegment(strokes, new THREE.Vector3(Math.cos(a) * r, -.23, center + Math.sin(a) * r),
        new THREE.Vector3(Math.cos(a) * (r + length), -.23, center + Math.sin(a) * (r + length)));
    }
    for (const [points, material] of [[strokes, ink], [faint, ghost]] as const) {
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      parent.add(new THREE.LineSegments(geometry, material));
      resources.push(geometry, material);
    }
}

/** Project-specific line icons, built from original geometric strokes. */
function drawProjectGlyph(ctx: CanvasRenderingContext2D, node: ComputedNode, ink: string): void {
  const terms = [node.title, ...node.technologies].join(' ').toLowerCase();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const path = (...points: [number, number][]) => {
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.stroke();
  };
  const circle = (x: number, y: number, r: number) => {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  };
  const rect = (x: number, y: number, w: number, h: number) => ctx.strokeRect(x, y, w, h);
  if (/raycast|webgl|graphics|three\.js|linear algebra/.test(terms)) {
    path([64, 27], [97, 45], [97, 83], [64, 102], [31, 83], [31, 45], [64, 27], [64, 65], [97, 45]);
    path([31, 45], [64, 65], [64, 102]);
  } else if (/network|socket|irc|chat/.test(terms)) {
    for (const [x, y] of [[64, 32], [35, 85], [93, 85]]) { circle(x, y, 10); path([64, 64], [x, y]); }
    circle(64, 64, 7);
  } else if (/shell|posix|unix|wasm|webassembly/.test(terms)) {
    rect(25, 34, 78, 59);
    path([25, 47], [103, 47]); path([39, 58], [52, 70], [39, 82]); path([63, 81], [88, 81]);
  } else if (/algorithm|data structure|sort/.test(terms)) {
    path([34, 84], [34, 56]); path([49, 84], [49, 43]); path([64, 84], [64, 66]); path([79, 84], [79, 32]); path([94, 84], [94, 50]);
    path([25, 94], [103, 94]);
  } else if (/memory|file|descriptor|buffer/.test(terms)) {
    path([35, 26], [77, 26], [94, 43], [94, 101], [35, 101], [35, 26]);
    path([77, 26], [77, 43], [94, 43]);
    path([48, 60], [80, 60]); path([48, 73], [80, 73]); path([48, 86], [68, 86]);
  } else {
    path([49, 42], [29, 64], [49, 86]);
    path([79, 42], [99, 64], [79, 86]);
    path([72, 34], [56, 94]);
  }
}

export function flatSocket(group: THREE.Group, node: ComputedNode, baseColor: THREE.Color, resources: Resources, targets: THREE.Object3D[]) {
  const incomplete = node.status === 'in-progress';
  const sides = 64;
  const radius = 1.04;
  const socketMaterials: THREE.MeshBasicMaterial[] = [];
  const place = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number) => {
    geometry.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    mesh.userData.nodeId = node.id;
    group.add(mesh); targets.push(mesh); resources.push(geometry);
    return mesh;
  };
  const coreMaterial = new THREE.MeshBasicMaterial({ color: incomplete ? '#111821' : '#f7f8f5', transparent: true, toneMapped: false });
  resources.push(coreMaterial);
  place(new THREE.CircleGeometry(radius, sides), coreMaterial, .16);
  const rim = new THREE.MeshBasicMaterial({ color: incomplete ? '#65758b' : '#f7f8f5', transparent: true, toneMapped: false });
  resources.push(rim); socketMaterials.push(rim);
  if (incomplete) place(new THREE.RingGeometry(radius + .06, radius + .12, sides), rim, .17);
  const accentRingMaterial = new THREE.MeshBasicMaterial({ color: baseColor, opacity: .4, transparent: true, toneMapped: false, depthWrite: false });
  resources.push(accentRingMaterial);
  place(new THREE.RingGeometry(radius + .31, radius + .40, sides), accentRingMaterial, .19);

  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx && node.glyph) {
    ctx.font = '700 54px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = incomplete ? '#8996a9' : '#1b222b';
    ctx.fillText(node.glyph, 64, 66);
  } else if (ctx) drawProjectGlyph(ctx, node, incomplete ? '#8996a9' : '#1b222b');
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace;
  const icon = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
  resources.push(map, icon); socketMaterials.push(icon);
  place(new THREE.PlaneGeometry(radius * 1.75, radius * 1.75), icon, .21);
  return { coreMaterial, socketMaterials, accentRingMaterial };
}

/** A true circular orbit in the XZ plane, independent of render sampling. */
class OrbitArc extends THREE.Curve<THREE.Vector3> {
  constructor(private radius: number, private angle: number, private sweep: number, private y: number) {
    super();
  }

  getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    const angle = this.angle + this.sweep * t;
    return target.set(Math.cos(angle) * this.radius, this.y, ASTROLABE_CENTER_Z + Math.sin(angle) * this.radius);
  }

  getLength(): number { return Math.abs(this.sweep) * this.radius; }
  getPointAt(t: number, target?: THREE.Vector3): THREE.Vector3 { return this.getPoint(t, target); }
}

/** Sample the same centerline for the trace, beam and haze. */
export function sampleRoute(curve: THREE.Curve<THREE.Vector3>): THREE.Vector3[] {
  // Sample by distance across the entire route. Sampling tiny elbows
  // independently creates nearly coincident vertices beside long arc steps.
  const steps = curve instanceof THREE.LineCurve3 ? 1 : Math.max(2, Math.ceil(curve.getLength() / .075));
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= steps; i++) {
    const point = curve.getPoint(i / steps);
    if (!points.length || point.distanceToSquared(points[points.length - 1]) > 1e-12) points.push(point);
  }
  return points;
}

/** A connected, planar stroke: adjacent triangles share their corner vertices. */
export function routeRibbon(points: readonly THREE.Vector3[], halfWidth: number, roundEnds = false): THREE.BufferGeometry {
  const vertices: number[] = [], indices: number[] = [];
  const normal = (a: THREE.Vector3, b: THREE.Vector3) => new THREE.Vector2(a.z - b.z, b.x - a.x).normalize();
  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    const before = normal(points[Math.max(0, i - 1)], points[Math.max(1, i)]);
    const after = normal(points[Math.min(i, points.length - 2)], points[Math.min(i + 1, points.length - 1)]);
    const miter = before.clone().add(after).normalize();
    const width = halfWidth / Math.max(.67, miter.dot(after));
    // When a rounded elbow is tighter than the glow width, its inner
    // offset must not fold back through the center of curvature.
    const turn = before.x * after.y - before.y * after.x;
    let left = width, right = width;
    if (i > 0 && i < points.length - 1 && Math.abs(turn) > 1e-5) {
      const chord = points[i - 1].distanceTo(points[i + 1]);
      const curvatureLimit = .85 * chord / (2 * Math.abs(turn));
      const previousLimit = .45 * point.distanceTo(points[i - 1]) / Math.max(1e-6, Math.abs(miter.x * before.y - miter.y * before.x));
      const nextLimit = .45 * point.distanceTo(points[i + 1]) / Math.max(1e-6, Math.abs(miter.x * after.y - miter.y * after.x));
      const innerLimit = Math.min(curvatureLimit, previousLimit, nextLimit);
      if (turn > 0) left = Math.min(left, innerLimit);
      else right = Math.min(right, innerLimit);
    }
    vertices.push(
      point.x + miter.x * left, point.y, point.z + miter.y * left,
      point.x - miter.x * right, point.y, point.z - miter.y * right,
    );
    if (i > 0) {
      const a = (i - 1) * 2, b = i * 2;
      const normalY = (v1: number, v2: number, v3: number) =>
        (vertices[v2 * 3 + 2] - vertices[v1 * 3 + 2]) * (vertices[v3 * 3] - vertices[v1 * 3])
        - (vertices[v2 * 3] - vertices[v1 * 3]) * (vertices[v3 * 3 + 2] - vertices[v1 * 3 + 2]);
      if (normalY(a, b, a + 1) >= 0 && normalY(a + 1, b, b + 1) >= 0) {
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      } else {
        indices.push(a, b, b + 1, a, b + 1, a + 1);
      }
    }
  }
  if (roundEnds && points.length > 1) {
    for (const [point, inside] of [[points[0], points[1]], [points[points.length - 1], points[points.length - 2]]]) {
      const angle = Math.atan2(point.z - inside.z, point.x - inside.x);
      const center = vertices.length / 3;
      vertices.push(point.x, point.y, point.z);
      for (let i = 0; i <= 12; i++) {
        const bearing = angle + Math.PI / 2 - i * Math.PI / 12;
        vertices.push(point.x + Math.cos(bearing) * halfWidth, point.y, point.z + Math.sin(bearing) * halfWidth);
        if (i > 0) indices.push(center, center + i, center + i + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  return geometry;
}

export interface ProjectRouteSegment {
  id: string;
  curve: THREE.Curve<THREE.Vector3>;
  kind: 'arc' | 'spoke';
  from: string;
  to: string;
}

export interface ProjectRouting {
  segments: ProjectRouteSegment[];
  select(selectedId: string): { segments: Set<string>; nodes: Set<string>; curve: THREE.Curve<THREE.Vector3> | null };
}

type Track = ProjectRouteSegment & { length: number; blocked: boolean };
type Junction = { id: string; radius: number; angle: number; point: THREE.Vector3; tracks: Track[] };

const pairKey = (a: string, b: string) => JSON.stringify([a, b].sort());
const groupKey = (node: ComputedNode) => node.cluster ? 'cluster:' + JSON.stringify([node.ringId, node.cluster]) : 'node:' + node.id;
const polar = (radius: number, angle: number) => new THREE.Vector3(
  Math.cos(angle) * radius, -.32, ASTROLABE_CENTER_Z + Math.sin(angle) * radius,
);
const angleOf = (point: THREE.Vector3) => Math.atan2(point.x, ASTROLABE_CENTER_Z - point.z) - Math.PI / 2;
const round = (value: number) => Math.round(value * 10000) / 10000;

/** Build the polar maze once, then reuse its atomic arcs and spokes for every
 * project. No route creates its own geometry or duplicates a shared interval. */
export function buildProjectNetwork(nodes: readonly ComputedNode[], edges: readonly ProjectEdge[]): ProjectRouting {
  const groups = new Map<string, ComputedNode[]>();
  const nodeGroups = new Map<string, string>();
  for (const node of nodes) {
    const key = groupKey(node);
    const members = groups.get(key) ?? [];
    members.push(node);
    groups.set(key, members);
    nodeGroups.set(node.id, key);
  }
  const anchors = new Map<string, { radius: number; angle: number }>();
  const satellites: THREE.Vector3[] = [];
  for (const [key, members] of groups) {
    members.sort((a, b) => a.id.localeCompare(b.id));
    const anchor = new THREE.Vector3(...members[0].computedPosition);
    anchors.set(key, {
      radius: round(Math.max(.001, members[0].orbitRadius ?? Math.hypot(anchor.x, anchor.z - ASTROLABE_CENTER_Z))),
      angle: round(angleOf(anchor)),
    });
    for (const member of members.slice(1)) satellites.push(new THREE.Vector3(...member.computedPosition).setY(-.32));
  }
  if (!anchors.size) return { segments: [], select: () => ({ segments: new Set(), nodes: new Set(), curve: null }) };

  const radii = [...new Set([...anchors.values()].map(anchor => anchor.radius))].sort((a, b) => a - b);
  const angles: number[] = [];
  for (const anchor of [...anchors.values()].sort((a, b) => a.angle - b.angle)) {
    const previous = angles[angles.length - 1];
    if (previous !== undefined && anchor.angle - previous < .002) anchor.angle = previous;
    else angles.push(anchor.angle);
  }
  // Existing node bearings plus a small set of standard radial lanes give the
  // router somewhere to turn without drawing diagonals through a module pod.
  const minAngle = Math.max(-Math.PI, angles[0] - .24);
  const maxAngle = Math.min(0, angles[angles.length - 1] + .24);
  for (let angle = -Math.PI / 2 - 1.4; angle <= -Math.PI / 2 + 1.4 + .001; angle += .28) {
    if (angle >= minAngle && angle <= maxAngle && !angles.some(a => Math.abs(a - angle) < .015)) angles.push(round(angle));
  }
  angles.sort((a, b) => a - b);
  const junctions = new Map<string, Junction>();
  const keyAt = (radius: number, angle: number) => radius + ':' + angle;
  const grid = radii.map(radius => angles.map(angle => {
    const id = keyAt(radius, angle);
    const junction: Junction = { id, radius, angle, point: polar(radius, angle), tracks: [] };
    junctions.set(id, junction);
    return junction;
  }));
  const tracks = new Map<string, Track>();
  const add = (from: Junction, to: Junction, kind: Track['kind']) => {
    const curve = kind === 'arc'
      ? new OrbitArc(from.radius, from.angle, to.angle - from.angle, -.32)
      : new THREE.LineCurve3(from.point, to.point);
    const length = curve.getLength();
    if (length < .00001) return;
    // Keep the entire route outside the little module sockets, not just
    // outside their centers. Block occupied cells before searching the maze.
    const blocked = satellites.some(point => {
      if (kind === 'arc') {
        const bearing = Math.max(from.angle, Math.min(to.angle, angleOf(point)));
        return polar(from.radius, bearing).distanceTo(point) < .86;
      }
      const direction = to.point.clone().sub(from.point);
      const t = THREE.MathUtils.clamp(point.clone().sub(from.point).dot(direction) / direction.lengthSq(), 0, 1);
      return from.point.clone().addScaledVector(direction, t).distanceTo(point) < .86;
    });
    const id = pairKey(from.id, to.id);
    const track: Track = { id, from: from.id, to: to.id, kind, curve, length, blocked };
    tracks.set(id, track);
    from.tracks.push(track);
    to.tracks.push(track);
  };
  for (let r = 0; r < grid.length; r++) for (let a = 0; a < angles.length; a++) {
    if (a + 1 < angles.length) add(grid[r][a], grid[r][a + 1], 'arc');
    if (r + 1 < grid.length) add(grid[r][a], grid[r + 1][a], 'spoke');
  }
  const anchorJunction = new Map([...anchors].map(([key, value]) => [key, keyAt(value.radius, value.angle)]));
  const used = new Set<string>();
  const logicalLinks = new Set<string>();
  const adjacency = new Map([...groups.keys()].map(key => [key, [] as string[]]));

  function route(start: string, finish: string, forbidden: ReadonlySet<string> = new Set(), entry?: Track['kind']): string[] {
    if (start === finish) return [start];
    const preferred = Math.max(junctions.get(start)!.radius, junctions.get(finish)!.radius);
    const inner = Math.min(junctions.get(start)!.radius, junctions.get(finish)!.radius);
    // The state includes the previous track kind so a route favors few turns.
    type State = { at: string; kind: Track['kind'] | 'start'; cost: number; previous?: State };
    const initial: State = { at: start, kind: 'start', cost: 0 };
    const queue = [initial];
    const best = new Map<string, number>();
    best.set(start + ':start', 0);
    while (queue.length) {
      queue.sort((a, b) => b.cost - a.cost);
      const state = queue.pop()!;
      if (state.cost > (best.get(state.at + ':' + state.kind) ?? Infinity)) continue;
      if (state.at === finish) {
        if (entry && state.kind !== entry) continue;
        const path: string[] = [];
        for (let cursor: State | undefined = state; cursor; cursor = cursor.previous) path.push(cursor.at);
        return path.reverse();
      }
      const junction = junctions.get(state.at)!;
      for (const track of junction.tracks) {
        const next = track.from === state.at ? track.to : track.from;
        if (track.blocked || forbidden.has(next)) continue;
        const target = junctions.get(next)!;
        const detour = Math.max(0, inner - target.radius, target.radius - preferred);
        const arcPenalty = track.kind === 'arc' ? Math.abs(preferred - junction.radius) * .75 * Math.abs(target.angle - junction.angle) : 0;
        const turn = state.kind !== 'start' && state.kind !== track.kind ? 2 : 0;
        const cost = state.cost + track.length * (used.has(track.id) ? .64 : 1) + arcPenalty + turn + detour * .5;
        const key = next + ':' + track.kind;
        if (cost >= (best.get(key) ?? Infinity)) continue;
        best.set(key, cost);
        queue.push({ at: next, kind: track.kind, cost, previous: state });
      }
    }
    return [];
  }

  // Logical edges remain meaningful; legacy per-edge visual waypoints are
  // superseded by the shared corridors. Internal module links need no stroke.
  for (const edge of edges) {
    const from = nodeGroups.get(edge.from), to = nodeGroups.get(edge.to);
    if (!from || !to || from === to) continue;
    const key = pairKey(from, to);
    if (logicalLinks.has(key)) continue;
    logicalLinks.add(key);
    adjacency.get(from)!.push(to);
    adjacency.get(to)!.push(from);
  }

  const rootNode = nodes.find(node => node.id === 'libft')
    ?? nodes.find(node => Math.hypot(node.computedPosition[0], node.computedPosition[2]) < .1)
    ?? nodes[0];
  const root = nodeGroups.get(rootNode.id)!;
  const paths = new Map<string, string[]>([[root, [anchorJunction.get(root)!]]]);
  const logicalPaths = new Map<string, string[]>([[root, [root]]]);
  const queue = [root];
  // Every branch extends its parent's established route. Earlier junctions
  // are excluded when possible, so a later project cannot backtrack over a
  // previous group and create an awkward U-turn.
  for (let i = 0; i < queue.length; i++) {
    const parent = queue[i];
    const prefix = paths.get(parent)!;
    for (const next of adjacency.get(parent) ?? []) {
      if (paths.has(next)) continue;
      const start = anchorJunction.get(parent)!, finish = anchorJunction.get(next)!;
      const forbidden = new Set(prefix.slice(0, -1));
      const entry = groups.get(next)![0].cluster && junctions.get(start)!.radius !== junctions.get(finish)!.radius ? 'spoke' : undefined;
      let extension = forbidden.has(finish) ? [] : route(start, finish, forbidden, entry);
      if (!extension.length && !forbidden.has(finish)) extension = route(start, finish, forbidden);
      if (!extension.length) extension = route(start, finish);
      if (!extension.length) continue;
      const path = [...prefix];
      for (const junction of extension.slice(1)) {
        const index = path.indexOf(junction);
        if (index >= 0) path.splice(index + 1);
        else path.push(junction);
      }
      for (let j = 1; j < path.length; j++) used.add(pairKey(path[j - 1], path[j]));
      paths.set(next, path);
      logicalPaths.set(next, [...logicalPaths.get(parent)!, next]);
      queue.push(next);
    }
  }

  // Coalesce consecutive tracks before adding a small fillet at each actual
  // junction. A single continuous stroke eliminates stacked caps and bloom.
  const selectedCurve = (path: string[]): THREE.Curve<THREE.Vector3> | null => {
    if (path.length < 2) return null;
    const runs: { from: Junction; to: Junction; kind: Track['kind'] }[] = [];
    for (let i = 1; i < path.length; i++) {
      const from = junctions.get(path[i - 1])!, to = junctions.get(path[i])!;
      const kind = tracks.get(pairKey(from.id, to.id))!.kind;
      const previous = runs[runs.length - 1];
      if (previous?.kind === kind) previous.to = to;
      else runs.push({ from, to, kind });
    }
    const curves = runs.map(run => run.kind === 'arc'
      ? new OrbitArc(run.from.radius, run.from.angle, run.to.angle - run.from.angle, -.32)
      : new THREE.LineCurve3(run.from.point, run.to.point));
    const lengths = curves.map(curve => curve.getLength());
    const trims = lengths.slice(1).map((length, i) => Math.min(.48, lengths[i] * .35, length * .35));
    const result = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 0; i < runs.length; i++) {
      const run = runs[i], length = lengths[i];
      const start = (trims[i - 1] ?? 0) / length;
      const end = 1 - (trims[i] ?? 0) / length;
      const curve = run.kind === 'arc'
        ? new OrbitArc(run.from.radius, run.from.angle + (run.to.angle - run.from.angle) * start, (run.to.angle - run.from.angle) * (end - start), -.32)
        : new THREE.LineCurve3(curves[i].getPoint(start), curves[i].getPoint(end));
      result.add(curve);
      if (i < trims.length) {
        result.add(new THREE.QuadraticBezierCurve3(curve.getPoint(1), run.to.point, curves[i + 1].getPoint(trims[i] / lengths[i + 1])));
      }
    }
    return result;
  };

  const select = (selectedId: string) => {
    const litNodes = new Set<string>(), litTracks = new Set<string>();
    const target = nodeGroups.get(selectedId);
    if (!target) return { segments: litTracks, nodes: litNodes, curve: null };
    const path = paths.get(target) ?? [];
    const logical = logicalPaths.get(target) ?? [];
    const visited = new Set(path);
    for (let i = 1; i < path.length; i++) litTracks.add(pairKey(path[i - 1], path[i]));
    for (const key of new Set([
      ...logical.filter(key => visited.has(anchorJunction.get(key)!)),
      ...[...groups].filter(([key, members]) => members[0].cluster && visited.has(anchorJunction.get(key)!)).map(([key]) => key),
      target,
    ])) {
      for (const member of groups.get(key) ?? []) litNodes.add(member.id);
    }
    return { segments: litTracks, nodes: litNodes, curve: selectedCurve(path) };
  };
  return { segments: [...used].map(id => tracks.get(id)!), select };
}
