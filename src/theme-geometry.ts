import * as THREE from 'three';
import { ASTROLABE_CENTER_Z, THEME_PRESETS } from './themes';
import type { GraphThemeName, RingDefinition, ComputedNode } from './types';

type Resources = Array<{ dispose(): void }>;

export function drawThemeGuides(parent: THREE.Group, rings: RingDefinition[], outer: number, name: GraphThemeName, resources: Resources): void {
  const preset = THEME_PRESETS[name];
  const fan = preset.layout === 'fan';
  if (fan) {
    // A faint, irregular celestial engraving rather than a competing wheel grid.
    const ink = new THREE.LineBasicMaterial({ color: preset.guide, transparent: true, opacity: .19, toneMapped: false, depthWrite: false });
    const ghost = ink.clone(); ghost.opacity = .075;
    const strokes: THREE.Vector3[] = [], faint: THREE.Vector3[] = [];
    const drawArc = (out: THREE.Vector3[], cx: number, cz: number, r: number, a: number, b: number) => {
      const steps = Math.max(12, Math.ceil(Math.abs(b - a) * r * 3));
      for (let i = 0; i < steps; i++) {
        for (const t of [i / steps, (i + 1) / steps]) {
          const angle = a + (b - a) * t;
          out.push(new THREE.Vector3(cx + Math.cos(angle) * r, -.23, cz + Math.sin(angle) * r));
        }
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
      strokes.push(new THREE.Vector3(Math.cos(a) * r, -.23, center + Math.sin(a) * r),
        new THREE.Vector3(Math.cos(a) * (r + length), -.23, center + Math.sin(a) * (r + length)));
    }
    for (const [points, material] of [[strokes, ink], [faint, ghost]] as const) {
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      parent.add(new THREE.LineSegments(geometry, material));
      resources.push(geometry, material);
    }
    return;
  }
  const material = new THREE.LineBasicMaterial({ color: preset.guide, transparent: true, opacity: name === 'holy-graph' ? .52 : .44, toneMapped: false });
  const fine = material.clone(); fine.opacity *= .45;
  resources.push(material, fine);
  const line = (points: THREE.Vector3[], mat = material) => {
    const geo = new THREE.BufferGeometry().setFromPoints(points);
    parent.add(new THREE.Line(geo, mat)); resources.push(geo);
  };
  const point = (r: number, a: number) => new THREE.Vector3(Math.cos(a) * r, -.12, Math.sin(a) * r);
  const arc = (r: number, mat = material) => line(Array.from({ length: 129 }, (_, i) => point(r, (fan ? -Math.PI : 0) + i / 128 * (fan ? Math.PI : Math.PI * 2))), mat);
  for (const ring of rings) if (ring.radius > .05) arc(ring.radius);
  arc(outer);
  if (preset.guideStyle === 'astrolabe' || preset.guideStyle === 'radar') {
    arc(outer + .24, fine);
    const ticks = fan ? 60 : 120;
    const major: THREE.Vector3[] = [], minor: THREE.Vector3[] = [];
    for (let i = 0; i <= ticks; i++) {
      const a = (fan ? -Math.PI : 0) + i / ticks * (fan ? Math.PI : Math.PI * 2);
      (i % 5 === 0 ? major : minor).push(point(outer - (i % 5 === 0 ? .58 : .23), a), point(outer + .12, a));
    }
    for (let i = 0; i <= (fan ? 6 : 12); i++) {
      const a = (fan ? -Math.PI : 0) + i / (fan ? 6 : 12) * (fan ? Math.PI : Math.PI * 2);
      minor.push(point(.95, a), point(outer, a));
    }
    for (const [points, mat] of [[major, material], [minor, fine]] as const) {
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      parent.add(new THREE.LineSegments(geometry, mat));
      resources.push(geometry);
    }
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

export function flatSocket(group: THREE.Group, node: ComputedNode, name: GraphThemeName, baseColor: THREE.Color, ornate: boolean, resources: Resources, targets: THREE.Object3D[]) {
  const incomplete = node.status === 'in-progress';
  const style = THEME_PRESETS[name].nodeStyle;
  const astrolabe = style === 'ivory';
  const cyber = style === 'hex';
  const minimal = style === 'dot';
  const sides = cyber ? 6 : 64;
  const radius = astrolabe ? 1.04 : cyber ? .67 : minimal ? .35 : .62;
  const socketMaterials: THREE.MeshBasicMaterial[] = [];
  const place = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number) => {
    geometry.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    mesh.userData.nodeId = node.id;
    group.add(mesh); targets.push(mesh); resources.push(geometry);
    return mesh;
  };
  const coreMaterial = new THREE.MeshBasicMaterial({ color: astrolabe ? incomplete ? '#111821' : '#f7f8f5' : incomplete ? baseColor.clone().multiplyScalar(minimal ? .55 : .23) : baseColor, transparent: true, toneMapped: false });
  resources.push(coreMaterial);
  place(new THREE.CircleGeometry(radius, sides), coreMaterial, .16);
  const rim = new THREE.MeshBasicMaterial({ color: astrolabe ? incomplete ? '#65758b' : '#f7f8f5' : baseColor, transparent: true, toneMapped: false });
  resources.push(rim); socketMaterials.push(rim);
  if (!astrolabe || incomplete) place(new THREE.RingGeometry(radius + (astrolabe ? .06 : .09), radius + .12, sides), rim, .17);
  if ((!astrolabe && ornate) || cyber || style === 'progress') {
    place(new THREE.RingGeometry(radius + .23, radius + .26, sides, 1, 0, incomplete ? Math.PI * 1.2 : Math.PI * 2), rim, .18);
  }
  const accentRingMaterial = new THREE.MeshBasicMaterial({ color: baseColor, opacity: .4, transparent: true, toneMapped: false, depthWrite: false });
  resources.push(accentRingMaterial);
  place(new THREE.RingGeometry(radius + (astrolabe ? .31 : .34), radius + (astrolabe ? .40 : .38), sides), accentRingMaterial, .19);

  if (astrolabe || cyber) {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const words = node.title.split(/[_\s-]+/).filter(Boolean);
      const initials = (words.length > 1 ? words.map(w => w[0]).join('').slice(0, 3) : node.title.slice(0, 2)).toUpperCase();
      ctx.font = '600 44px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = astrolabe && !incomplete ? '#141922' : '#d6e3ec';
      if (astrolabe) drawProjectGlyph(ctx, node, incomplete ? '#8996a9' : '#1b222b');
      else ctx.fillText(initials, 64, 66);
    }
    const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace;
    const icon = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
    resources.push(map, icon); socketMaterials.push(icon);
    place(new THREE.PlaneGeometry(radius * 1.75, radius * 1.75), icon, .21);
  }
  return { coreMaterial, socketMaterials, accentRingMaterial };
}

export function edgeCurve(start: THREE.Vector3, end: THREE.Vector3, name: GraphThemeName): THREE.Curve<THREE.Vector3> {
  const offset = THEME_PRESETS[name].layout === 'fan' ? ASTROLABE_CENTER_Z : 0;
  const a = Math.atan2(start.z - offset, start.x), b = Math.atan2(end.z - offset, end.x);
  const r1 = Math.hypot(start.x, start.z - offset), r2 = Math.hypot(end.x, end.z - offset);
  const delta = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  if (THEME_PRESETS[name].edgeStyle === 'arc' && Math.min(r1, r2) > .1 && Math.abs(delta) > .12) {
    const radius = (r1 + r2) / 2;
    const points = [start, ...Array.from({ length: 17 }, (_, i) => {
      const angle = a + delta * i / 16;
      return new THREE.Vector3(Math.cos(angle) * radius, (start.y + end.y) / 2, offset + Math.sin(angle) * radius);
    }), end];
    const path = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 1; i < points.length; i++) if (points[i].distanceToSquared(points[i-1]) > .000001) path.add(new THREE.LineCurve3(points[i-1], points[i]));
    return path;
  }
  return new THREE.LineCurve3(start, end);
}
