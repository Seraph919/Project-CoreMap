import * as THREE from 'three';
import { ASTROLABE_CENTER_Z, SPIDER_SPOKE_ANGLES, THEME_PRESETS, type GraphLayout } from './themes';
import type { ComputedNode, GraphThemeName, ProjectEdge, RingDefinition } from './types';

type Resources = Array<{ dispose(): void }>;

/** Perimeter of the innermost non-center ring; spokes and routes start strictly here. */
export function getInnerStartRadius(rings: readonly RingDefinition[], outer: number): number {
  const positive = rings.map(r => r.radius).filter(r => r > .05);
  return positive.length ? Math.min(...positive) : outer;
}

export function drawThemeGuides(
  parent: THREE.Group,
  rings: RingDefinition[],
  outer: number,
  maxZ: number,
  resources: Resources,
  theme: GraphThemeName = 'astrolabe',
): void {
  const preset = THEME_PRESETS[theme];
  if (theme !== 'astrolabe') {
    // Layer 1: Static symmetrical spider-web skeleton starting strictly at r_inner_start.
    const webY = -.38;
    const baseOpacity = theme === 'minimal' ? .42 : theme === 'holy-graph' ? .32 : theme === 'rpg' ? .38 : .30;
    const spokeOpacity = theme === 'minimal' ? .30 : theme === 'holy-graph' ? .22 : theme === 'rpg' ? .26 : .22;
    const material = new THREE.LineBasicMaterial({
      color: preset.guide,
      transparent: true,
      opacity: baseOpacity,
      toneMapped: false,
      depthWrite: false,
    });
    const spokeMat = material.clone();
    spokeMat.opacity = spokeOpacity;
    const fine = material.clone();
    fine.opacity = baseOpacity * .55;
    resources.push(material, spokeMat, fine);

    const point = (r: number, a: number, y = webY) => new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    const addLine = (pts: THREE.Vector3[], mat = material, isSegments = false) => {
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const obj = isSegments ? new THREE.LineSegments(geo, mat) : new THREE.Line(geo, mat);
      obj.renderOrder = 0;
      parent.add(obj);
      resources.push(geo);
    };
    const addCircle = (r: number, mat = material, segs = 128) => {
      addLine(Array.from({ length: segs + 1 }, (_, i) => point(r, (i / segs) * Math.PI * 2)), mat, false);
    };

    const radii = [...new Set([...rings.map(r => r.radius).filter(r => r > .05), outer])].sort((a, b) => a - b);
    const innerStart = getInnerStartRadius(rings, outer);

    for (const r of radii) {
      addCircle(r, material);
      if (preset.guideStyle === 'engraved') {
        addCircle(r + .34, fine);
        const ticks: THREE.Vector3[] = [];
        const tickCount = Math.max(24, Math.round(r * 6));
        for (let i = 0; i < tickCount; i++) {
          const a = (i / tickCount) * Math.PI * 2;
          ticks.push(point(r, a), point(r + .34, a));
        }
        addLine(ticks, fine, true);
      }
    }

    // 12 continuous radial spokes strictly OUTSIDE the innermost circle (r_inner_start -> outer).
    const spokes: THREE.Vector3[] = [];
    const spokeEnd = preset.guideStyle === 'radar' ? outer + .45 : outer;
    if (spokeEnd > innerStart + .05) {
      for (const a of SPIDER_SPOKE_ANGLES) {
        spokes.push(point(innerStart, a), point(spokeEnd, a));
      }
      addLine(spokes, spokeMat, true);
    }

    if (preset.guideStyle === 'radar') {
      addCircle(outer + .55, fine);
      const ticks: THREE.Vector3[] = [];
      for (let i = 0; i < 120; i++) {
        const a = (i / 120) * Math.PI * 2;
        const len = i % 5 === 0 ? .65 : .28;
        ticks.push(point(outer - len, a), point(outer + .22, a));
      }
      addLine(ticks, fine, true);
    }
    return;
  }

    // Astrolabe backdrop: strictly 3–4 ultra-subtle concentric guide arcs centered on origin.
    // Zero off-center or random stray arcs so the branching skill tree commands full contrast.
    const guideY = -.45;
    const ink = new THREE.LineBasicMaterial({ color: '#7d8796', transparent: true, opacity: .11, toneMapped: false, depthWrite: false });
    const ghost = ink.clone(); ghost.opacity = .075;
    const strokes: THREE.Vector3[] = [], faint: THREE.Vector3[] = [];
    const addSegment = (out: THREE.Vector3[], a: THREE.Vector3, b: THREE.Vector3) => {
      if (a.z > maxZ && b.z > maxZ) return;
      if (a.z > maxZ) a.lerp(b, (maxZ - a.z) / (b.z - a.z));
      else if (b.z > maxZ) b.lerp(a, (maxZ - b.z) / (a.z - b.z));
      out.push(a, b);
    };
    const drawArc = (out: THREE.Vector3[], r: number, a: number, b: number) => {
      const steps = Math.max(24, Math.ceil(Math.abs(b - a) * r * 3));
      for (let i = 0; i < steps; i++) {
        const point = (t: number) => {
          const angle = a + (b - a) * t;
          return new THREE.Vector3(Math.cos(angle) * r, guideY, ASTROLABE_CENTER_Z + Math.sin(angle) * r);
        };
        addSegment(out, point(i / steps), point((i + 1) / steps));
      }
    };
    const center = ASTROLABE_CENTER_Z;
    const outerArcR = outer + 1.4;
    // Choose at most 4 evenly spaced concentric atmospheric arcs.
    const spanR = Math.max(4, outerArcR - center);
    const guideRadii = [
      center + spanR * 0.25,
      center + spanR * 0.50,
      center + spanR * 0.75,
      outerArcR,
    ];
    guideRadii.forEach((r, i) => {
      drawArc(i === guideRadii.length - 1 ? strokes : faint, r, -Math.PI * 1.06, .06);
    });
    // Subtle outer degree tick marks strictly on the outermost guide perimeter.
    for (let i = 0; i <= 16; i++) {
      const a = -Math.PI + (i / 16) * Math.PI;
      const len = i % 4 === 0 ? .55 : .24;
      addSegment(
        faint,
        new THREE.Vector3(Math.cos(a) * outerArcR, guideY, center + Math.sin(a) * outerArcR),
        new THREE.Vector3(Math.cos(a) * (outerArcR + len), guideY, center + Math.sin(a) * (outerArcR + len)),
      );
    }
    for (const [points, material] of [[strokes, ink], [faint, ghost]] as const) {
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      const lines = new THREE.LineSegments(geometry, material);
      lines.renderOrder = 0;
      parent.add(lines);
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

export function flatSocket(
  group: THREE.Group,
  node: ComputedNode,
  baseColor: THREE.Color,
  resources: Resources,
  targets: THREE.Object3D[],
  theme: GraphThemeName = 'astrolabe',
) {
  const incomplete = node.status === 'in-progress';
  const style = THEME_PRESETS[theme].nodeStyle;
  const astrolabe = style === 'ivory';
  const cyber = style === 'hex';
  const minimal = style === 'dot';
  const sides = cyber ? 6 : 64;
  const radius = astrolabe ? 1.04 : cyber ? .72 : minimal ? .40 : .68;
  const socketMaterials: THREE.MeshBasicMaterial[] = [];
  const place = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number) => {
    geometry.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    mesh.userData.nodeId = node.id;
    group.add(mesh); targets.push(mesh); resources.push(geometry);
    return mesh;
  };
  const coreColorHex = astrolabe
    ? (incomplete ? '#111821' : '#f7f8f5')
    : (incomplete ? baseColor.clone().multiplyScalar(minimal ? .55 : .24) : baseColor);
  const coreMaterial = new THREE.MeshBasicMaterial({ color: coreColorHex, transparent: true, toneMapped: false });
  resources.push(coreMaterial);
  place(new THREE.CircleGeometry(radius, sides), coreMaterial, .16);
  const rimColor = astrolabe ? (incomplete ? '#65758b' : '#f7f8f5') : style === 'jewel' ? '#c9a46c' : baseColor;
  const rim = new THREE.MeshBasicMaterial({ color: rimColor, transparent: true, toneMapped: false });
  resources.push(rim); socketMaterials.push(rim);
  if (!astrolabe || incomplete) {
    place(new THREE.RingGeometry(radius + (astrolabe ? .06 : .09), radius + .14, sides), rim, .17);
  }
  if (style === 'jewel' || style === 'hex' || style === 'progress') {
    const arc = incomplete ? Math.PI * 1.25 : Math.PI * 2;
    place(new THREE.RingGeometry(radius + .25, radius + .30, sides, 1, 0, arc), rim, .18);
  }
  const accentRingMaterial = new THREE.MeshBasicMaterial({ color: baseColor, opacity: .4, transparent: true, toneMapped: false, depthWrite: false });
  resources.push(accentRingMaterial);
  place(new THREE.RingGeometry(radius + (astrolabe ? .31 : .36), radius + (astrolabe ? .40 : .43), sides), accentRingMaterial, .19);

  if (astrolabe || cyber || node.glyph) {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx && node.glyph) {
      ctx.font = '700 54px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = astrolabe ? (incomplete ? '#8996a9' : '#1b222b') : (minimal ? '#f2f0eb' : '#0a1017');
      ctx.fillText(node.glyph, 64, 66);
    } else if (ctx && astrolabe) {
      drawProjectGlyph(ctx, node, incomplete ? '#8996a9' : '#1b222b');
    } else if (ctx && cyber) {
      const words = node.title.split(/[_\s-]+/).filter(Boolean);
      const initials = (words.length > 1 ? words.map(w => w[0]).join('').slice(0, 3) : node.title.slice(0, 2)).toUpperCase();
      ctx.font = '700 40px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = incomplete ? '#a3d8ee' : '#050c18';
      ctx.fillText(initials, 64, 66);
    }
    const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace;
    const icon = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
    resources.push(map, icon); socketMaterials.push(icon);
    place(new THREE.PlaneGeometry(radius * 1.75, radius * 1.75), icon, .21);
  }
  return { coreMaterial, socketMaterials, accentRingMaterial };
}

/** A true circular orbit in the XZ plane, independent of render sampling. */
class OrbitArc extends THREE.Curve<THREE.Vector3> {
  constructor(
    private radius: number,
    private angle: number,
    private sweep: number,
    private y: number,
    private centerZ = ASTROLABE_CENTER_Z,
  ) {
    super();
  }

  getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    const angle = this.angle + this.sweep * t;
    return target.set(Math.cos(angle) * this.radius, this.y, this.centerZ + Math.sin(angle) * this.radius);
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
const polar = (radius: number, angle: number, centerZ = ASTROLABE_CENTER_Z) => new THREE.Vector3(
  Math.cos(angle) * radius, -.32, centerZ + Math.sin(angle) * radius,
);
const angleOf = (point: THREE.Vector3, centerZ = ASTROLABE_CENTER_Z) => Math.atan2(point.x, centerZ - point.z) - Math.PI / 2;
const round = (value: number) => Math.round(value * 10000) / 10000;
const wrapDelta = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Build the polar maze once, then reuse its atomic arcs and spokes for every
 * project. No route creates its own geometry or duplicates a shared interval. */
export function buildProjectNetwork(
  nodes: readonly ComputedNode[],
  edges: readonly ProjectEdge[],
  layout: GraphLayout = 'fan',
): ProjectRouting {
  const isCircle = layout === 'circle';
  const centerZ = isCircle ? 0 : ASTROLABE_CENTER_Z;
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
    const angle = isCircle ? Math.atan2(anchor.z, anchor.x) : angleOf(anchor, centerZ);
    anchors.set(key, {
      radius: round(Math.max(.001, members[0].orbitRadius ?? Math.hypot(anchor.x, anchor.z - centerZ))),
      angle: round(angle),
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
  if (isCircle) {
    // Full 2π radial lanes so circular graphs always align along ring arcs and radial spokes.
    if (angles.length >= 2 && (Math.PI * 2 - (angles[angles.length - 1] - angles[0])) < .002) {
      const first = angles[0];
      const last = angles[angles.length - 1];
      for (const anchor of anchors.values()) if (anchor.angle === last) anchor.angle = first;
      angles.pop();
    }
    for (let i = 0; i < 12; i++) {
      const lane = round(-Math.PI + (i / 12) * Math.PI * 2);
      if (!angles.some(a => Math.abs(wrapDelta(a, lane)) < .02)) angles.push(lane);
    }
  } else {
    // Existing node bearings plus a small set of standard radial lanes give the
    // router somewhere to turn without drawing diagonals through a module pod.
    const minAngle = Math.max(-Math.PI, angles[0] - .24);
    const maxAngle = Math.min(0, angles[angles.length - 1] + .24);
    for (let angle = -Math.PI / 2 - 1.4; angle <= -Math.PI / 2 + 1.4 + .001; angle += .28) {
      if (angle >= minAngle && angle <= maxAngle && !angles.some(a => Math.abs(a - angle) < .015)) angles.push(round(angle));
    }
  }
  angles.sort((a, b) => a - b);
  const junctions = new Map<string, Junction>();
  const keyAt = (radius: number, angle: number) => radius + ':' + angle;
  const grid = radii.map(radius => angles.map(angle => {
    const id = keyAt(radius, angle);
    const junction: Junction = { id, radius, angle, point: polar(radius, angle, centerZ), tracks: [] };
    junctions.set(id, junction);
    return junction;
  }));
  const tracks = new Map<string, Track>();
  const add = (from: Junction, to: Junction, kind: Track['kind']) => {
    const sweep = isCircle ? wrapDelta(from.angle, to.angle) : to.angle - from.angle;
    const curve = kind === 'arc'
      ? new OrbitArc(from.radius, from.angle, sweep, -.32, centerZ)
      : new THREE.LineCurve3(from.point, to.point);
    const length = curve.getLength();
    if (length < .00001) return;
    // Keep the entire route outside the little module sockets, not just
    // outside their centers. Block occupied cells before searching the maze.
    const blocked = satellites.some(point => {
      if (kind === 'arc') {
        const satAngle = isCircle ? Math.atan2(point.z, point.x) : angleOf(point, centerZ);
        if (isCircle) {
          const offset = wrapDelta(from.angle, satAngle);
          const clamped = sweep >= 0 ? Math.max(0, Math.min(sweep, offset)) : Math.max(sweep, Math.min(0, offset));
          return polar(from.radius, from.angle + clamped, centerZ).distanceTo(point) < .86;
        }
        const bearing = Math.max(from.angle, Math.min(to.angle, satAngle));
        return polar(from.radius, bearing, centerZ).distanceTo(point) < .86;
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
    else if (isCircle && angles.length > 2) add(grid[r][a], grid[r][0], 'arc');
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
        const angleStep = isCircle ? Math.abs(wrapDelta(junction.angle, target.angle)) : Math.abs(target.angle - junction.angle);
        const arcPenalty = track.kind === 'arc' ? Math.abs(preferred - junction.radius) * .75 * angleStep : 0;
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
    const runs: { from: Junction; to: Junction; kind: Track['kind']; sweep: number }[] = [];
    for (let i = 1; i < path.length; i++) {
      const from = junctions.get(path[i - 1])!, to = junctions.get(path[i])!;
      const kind = tracks.get(pairKey(from.id, to.id))!.kind;
      const stepSweep = kind === 'arc'
        ? (isCircle ? wrapDelta(from.angle, to.angle) : to.angle - from.angle)
        : 0;
      const previous = runs[runs.length - 1];
      if (previous?.kind === kind && (kind === 'spoke' || previous.sweep * stepSweep >= 0)) {
        previous.to = to;
        previous.sweep += stepSweep;
      } else {
        runs.push({ from, to, kind, sweep: stepSweep });
      }
    }
    const curves = runs.map(run => run.kind === 'arc'
      ? new OrbitArc(run.from.radius, run.from.angle, run.sweep, -.32, centerZ)
      : new THREE.LineCurve3(run.from.point, run.to.point));
    const lengths = curves.map(curve => Math.max(1e-6, curve.getLength()));
    const trims = lengths.slice(1).map((length, i) => Math.min(.48, lengths[i] * .35, length * .35));
    const result = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 0; i < runs.length; i++) {
      const run = runs[i], length = lengths[i];
      const start = (trims[i - 1] ?? 0) / length;
      const end = 1 - (trims[i] ?? 0) / length;
      const curve = run.kind === 'arc'
        ? new OrbitArc(run.from.radius, run.from.angle + run.sweep * start, run.sweep * (end - start), -.32, centerZ)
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

/** Layer 3: Polar-orthogonal routing strictly along the static 12-spoke spider web
 * at or above `r_inner_start`. Zero spokes or connector lines enter the inner circle. */
export function buildSpiderWebNetwork(
  nodes: readonly ComputedNode[],
  edges: readonly ProjectEdge[],
  rings: readonly RingDefinition[],
): ProjectRouting {
  const outer = Math.max(4, ...nodes.map(n => n.orbitRadius ?? Math.hypot(n.computedPosition[0], n.computedPosition[2])));
  const rInnerStart = getInnerStartRadius(rings, outer);
  const routeY = -.30;

  const groups = new Map<string, ComputedNode[]>();
  const nodeGroups = new Map<string, string>();
  for (const node of nodes) {
    const key = groupKey(node);
    const members = groups.get(key) ?? [];
    members.push(node);
    groups.set(key, members);
    nodeGroups.set(node.id, key);
  }

  const anchors = new Map<string, { r: number; theta: number; eligible: boolean }>();
  for (const [key, members] of groups) {
    members.sort((a, b) => a.id.localeCompare(b.id));
    const p = members[0].computedPosition;
    const r = round(members[0].orbitRadius ?? Math.hypot(p[0], p[2]));
    const theta = Math.atan2(p[2], p[0]);
    anchors.set(key, { r, theta, eligible: r >= rInnerStart - .05 });
  }

  const bestSpokeFor = (t1: number, t2: number): number => {
    let best = SPIDER_SPOKE_ANGLES[0];
    let bestCost = Infinity;
    for (const s of SPIDER_SPOKE_ANGLES) {
      const cost = Math.abs(wrapDelta(t1, s)) + Math.abs(wrapDelta(s, t2));
      if (cost < bestCost - 1e-6) { bestCost = cost; best = s; }
    }
    return best;
  };

  const polarPt = (r: number, theta: number) => new THREE.Vector3(Math.cos(theta) * r, routeY, Math.sin(theta) * r);

  // Build atomic segments along exact rings & pre-existing spokes.
  const segments: ProjectRouteSegment[] = [];
  const segById = new Map<string, ProjectRouteSegment>();
  const addSeg = (curve: THREE.Curve<THREE.Vector3>, kind: 'arc' | 'spoke', from: string, to: string, sig: string): string | null => {
    if (curve.getLength() < .01) return null;
    if (!segById.has(sig)) {
      const seg: ProjectRouteSegment = { id: sig, curve, kind, from, to };
      segById.set(sig, seg);
      segments.push(seg);
    }
    return sig;
  };

  type EdgeRoute = { from: string; to: string; segIds: string[]; curves: THREE.Curve<THREE.Vector3>[] };
  const edgeRoutes = new Map<string, EdgeRoute>();
  const adj = new Map<string, { next: string; edgeKey: string }[]>();
  const seenPairs = new Set<string>();

  for (const edge of edges) {
    const fg = nodeGroups.get(edge.from), tg = nodeGroups.get(edge.to);
    if (!fg || !tg || fg === tg) continue;
    const pair = pairKey(fg, tg);
    if (seenPairs.has(pair)) continue;
    seenPairs.add(pair);

    const a = anchors.get(fg)!, b = anchors.get(tg)!;
    // Strictly exclude any edge touching the innermost circle / center dot.
    if (!a.eligible || !b.eligible) continue;

    const segIds: string[] = [];
    const curves: THREE.Curve<THREE.Vector3>[] = [];
    const pushArc = (r: number, t1: number, t2: number) => {
      const sweep = wrapDelta(t1, t2);
      if (Math.abs(sweep) < .002) return;
      const curve = new OrbitArc(r, t1, sweep, routeY, 0);
      const a0 = round(t1), a1 = round(t2);
      const sig = `arc:${r}:${a0 < a1 ? a0 + '>' + a1 : a1 + '>' + a0}`;
      const id = addSeg(curve, 'arc', `${r}:${a0}`, `${r}:${a1}`, sig);
      if (id) { segIds.push(id); curves.push(curve); }
    };
    const pushSpoke = (spoke: number, r1: number, r2: number) => {
      if (Math.abs(r1 - r2) < .01) return;
      const curve = new THREE.LineCurve3(polarPt(r1, spoke), polarPt(r2, spoke));
      const ra = round(Math.min(r1, r2)), rb = round(Math.max(r1, r2));
      const sa = round(spoke);
      const sig = `spoke:${sa}:${ra}-${rb}`;
      const id = addSeg(curve, 'spoke', `${r1}:${sa}`, `${r2}:${sa}`, sig);
      if (id) { segIds.push(id); curves.push(curve); }
    };

    if (Math.abs(a.r - b.r) < .01) {
      // Same ring: follow the shorter circular arc along r1 from θ1 to θ2.
      pushArc(a.r, a.theta, b.theta);
    } else {
      // Different rings: arc r1 -> optimal spoke -> radial r1->r2 -> arc r2 -> θ2.
      const spoke = bestSpokeFor(a.theta, b.theta);
      pushArc(a.r, a.theta, spoke);
      pushSpoke(spoke, a.r, b.r);
      pushArc(b.r, spoke, b.theta);
    }

    if (segIds.length) {
      edgeRoutes.set(pair, { from: fg, to: tg, segIds, curves });
      (adj.get(fg) ?? (adj.set(fg, []), adj.get(fg)!)).push({ next: tg, edgeKey: pair });
      (adj.get(tg) ?? (adj.set(tg, []), adj.get(tg)!)).push({ next: fg, edgeKey: pair });
    }
  }

  // BFS backward along qualifying outer-ring edges toward the innermost eligible ring anchor.
  const select = (selectedId: string) => {
    const target = nodeGroups.get(selectedId);
    const litNodes = new Set<string>();
    const litSegs = new Set<string>();
    if (!target) return { segments: litSegs, nodes: litNodes, curve: null };
    for (const m of groups.get(target) ?? []) litNodes.add(m.id);
    if (!anchors.get(target)?.eligible) return { segments: litSegs, nodes: litNodes, curve: null };

    // Highlight shortest dependency chain reaching the innermost eligible ring (r_inner_start),
    // or all directly attached qualifying edges if already on r_inner_start.
    const parents = new Map<string, { prev: string; edgeKey: string } | null>([[target, null]]);
    const queue = [target];
    let origin = target;
    let bestR = anchors.get(target)!.r;
    for (let i = 0; i < queue.length; i++) {
      const cur = queue[i];
      const cr = anchors.get(cur)!.r;
      if (cr < bestR - .01) { bestR = cr; origin = cur; }
      for (const { next, edgeKey } of adj.get(cur) ?? []) {
        if (!parents.has(next) && anchors.get(next)!.r <= cr + .05) {
          parents.set(next, { prev: cur, edgeKey });
          queue.push(next);
        }
      }
    }

    const chainEdges: string[] = [];
    let cur = origin;
    while (cur !== target) {
      const step = parents.get(cur);
      if (!step) break;
      chainEdges.push(step.edgeKey);
      for (const m of groups.get(cur) ?? []) litNodes.add(m.id);
      cur = step.prev;
    }

    // Build a single continuous CurvePath from origin -> target for the glowing beam.
    const path = new THREE.CurvePath<THREE.Vector3>();
    let prevGroup = origin;
    for (const edgeKey of chainEdges) {
      const er = edgeRoutes.get(edgeKey);
      if (!er) continue;
      for (const id of er.segIds) litSegs.add(id);
      const forward = er.from === prevGroup;
      const ordered = forward ? er.curves : [...er.curves].reverse();
      for (const c of ordered) {
        if (forward) {
          path.add(c);
        } else if (c instanceof OrbitArc) {
          const endAngle = c.getPoint(1);
          const startAngle = c.getPoint(0);
          const r = Math.hypot(startAngle.x, startAngle.z);
          const t0 = Math.atan2(endAngle.z, endAngle.x);
          const t1 = Math.atan2(startAngle.z, startAngle.x);
          path.add(new OrbitArc(r, t0, wrapDelta(t0, t1), routeY, 0));
        } else {
          path.add(new THREE.LineCurve3(c.getPoint(1), c.getPoint(0)));
        }
      }
      prevGroup = er.from === prevGroup ? er.to : er.from;
    }

    // If on the innermost eligible ring with no inner parent, still highlight directly connected edges.
    if (!chainEdges.length) {
      const direct = adj.get(target) ?? [];
      for (const { next, edgeKey } of direct) {
        const er = edgeRoutes.get(edgeKey);
        if (!er) continue;
        for (const id of er.segIds) litSegs.add(id);
        for (const m of groups.get(next) ?? []) litNodes.add(m.id);
      }
    }

    return { segments: litSegs, nodes: litNodes, curve: path.curves.length ? path : null };
  };

  return { segments, select };
}
