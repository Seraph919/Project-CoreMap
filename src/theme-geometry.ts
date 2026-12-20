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

export function edgeCurve(start: THREE.Vector3, end: THREE.Vector3): THREE.Curve<THREE.Vector3> {
  const offset = ASTROLABE_CENTER_Z;
  const a = Math.atan2(start.z - offset, start.x), b = Math.atan2(end.z - offset, end.x);
  const r1 = Math.hypot(start.x, start.z - offset), r2 = Math.hypot(end.x, end.z - offset);
  const delta = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  if (Math.min(r1, r2) < .1 || Math.abs(delta) < .001) return new THREE.LineCurve3(start, end);

  // Stay on the outer endpoint's orbit instead of inventing an intermediate
  // circle for every edge. Only change radius at the inner endpoint's spoke.
  const radius = Math.max(r1, r2);
  const y = (start.y + end.y) / 2;
  const direction = Math.sign(delta);
  const polar = (r: number, angle: number) => new THREE.Vector3(Math.cos(angle) * r, y, offset + Math.sin(angle) * r);
  const path = new THREE.CurvePath<THREE.Vector3>();
  const line = (from: THREE.Vector3, to: THREE.Vector3) => {
    // Ignore sub-pixel differences from rounded layout coordinates.
    if (from.distanceToSquared(to) > .005 ** 2) path.add(new THREE.LineCurve3(from, to));
  };
  const rounding = (r: number) => radius - r > .005 ? Math.min(.8, (radius - r) / 2, radius * Math.abs(delta) / 4) : 0;
  const first = rounding(r1), last = rounding(r2);
  const arcStart = a + direction * first / radius;
  const arcEnd = a + delta - direction * last / radius;
  const arc = new OrbitArc(radius, arcStart, arcEnd - arcStart, y);
  if (first > 0) {
    const before = polar(radius - first, a);
    line(start, before);
    path.add(new THREE.QuadraticBezierCurve3(before, polar(radius, a), arc.getPoint(0)));
  } else {
    line(start, arc.getPoint(0));
  }
  path.add(arc);
  if (last > 0) {
    const after = polar(radius - last, b);
    path.add(new THREE.QuadraticBezierCurve3(arc.getPoint(1), polar(radius, b), after));
    line(after, end);
  } else {
    line(arc.getPoint(1), end);
  }
  return path;
}

/** Sample the same centerline for the trace, beam and haze. */
export function sampleRoute(curve: THREE.Curve<THREE.Vector3>): THREE.Vector3[] {
  const parts = curve instanceof THREE.CurvePath ? curve.curves : [curve];
  const points: THREE.Vector3[] = [];
  for (const part of parts) {
    const steps = part instanceof THREE.LineCurve3 ? 1 : Math.max(12, Math.ceil(part.getLength() / .08));
    for (const point of part.getPoints(steps)) {
      if (!points.length || point.distanceToSquared(points[points.length - 1]) > 1e-12) points.push(point);
    }
  }
  return points;
}

/** A connected, planar stroke: adjacent triangles share their corner vertices. */
export function routeRibbon(points: readonly THREE.Vector3[], halfWidth: number): THREE.BufferGeometry {
  const vertices: number[] = [], indices: number[] = [];
  const normal = (a: THREE.Vector3, b: THREE.Vector3) => new THREE.Vector2(a.z - b.z, b.x - a.x).normalize();
  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    const before = normal(points[Math.max(0, i - 1)], points[Math.max(1, i)]);
    const after = normal(points[Math.min(i, points.length - 2)], points[Math.min(i + 1, points.length - 1)]);
    const miter = before.clone().add(after).normalize();
    const width = halfWidth / Math.max(.67, miter.dot(after));
    const x = miter.x * width, z = miter.y * width;
    vertices.push(point.x + x, point.y, point.z + z, point.x - x, point.y, point.z - z);
    if (i > 0) {
      const a = (i - 1) * 2, b = i * 2;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  return geometry;
}

export interface ProjectRouteSegment {
  owners: ProjectEdge[];
  curve: THREE.Curve<THREE.Vector3>;
  compact: boolean;
}

const segmentKey = (a: string, b: string) => JSON.stringify([a, b].sort());

/**
 * Visual waypoints borrow existing connections without becoming dependencies.
 * A physical segment is rendered only once even if several paths use it.
 */
export function buildProjectRoutes(nodes: readonly ComputedNode[], edges: readonly ProjectEdge[]): ProjectRouteSegment[] {
  const byId = new Map(nodes.map(node => [node.id, node]));
  const segments = new Map<string, ProjectRouteSegment>();
  for (const edge of edges) {
    const route = [edge.from, ...(edge.via ?? []), edge.to].filter(id => byId.has(id));
    if (!byId.has(edge.from) || !byId.has(edge.to)) continue;
    for (let i = 1; i < route.length; i++) {
      const from = byId.get(route[i - 1])!, to = byId.get(route[i])!;
      if (from.id === to.id) continue;
      const key = segmentKey(from.id, to.id);
      const existing = segments.get(key);
      if (existing) {
        if (!existing.owners.includes(edge)) existing.owners.push(edge);
        continue;
      }
      // Keep beams and haze safely behind even the smallest scaled socket.
      const start = new THREE.Vector3(...from.computedPosition).setY(-.32);
      const end = new THREE.Vector3(...to.computedPosition).setY(-.32);
      if (start.distanceToSquared(end) < .0001) continue;
      const compact = Boolean(from.cluster || to.cluster);
      const curve = compact ? new THREE.LineCurve3(start, end) : edgeCurve(start, end);
      segments.set(key, { owners: [edge], curve, compact });
    }
  }
  return [...segments.values()];
}
