import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

// Bundle the TypeScript renderer and the demo catalogues in memory so this
// test exercises the exact geometry used by the Web Component.
const { outputFiles } = await build({
  stdin: {
    contents: `
      export * from './demo/setup-data';
      export { computeGraphLayout, countProjects, findProjectRoute } from './src/layout';
      export { buildProjectNetwork, buildSpiderWebNetwork, getInnerStartRadius, sampleRoute, routeRibbon } from './src/theme-geometry';
      export { ASTROLABE_CENTER_Z, SPIDER_SPOKE_ANGLES } from './src/themes';
      export { Vector3, LineCurve3 } from 'three';
    `,
    resolveDir: process.cwd(),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const {
  curricula, exampleData, buildData, parseData, computeGraphLayout, countProjects,
  findProjectRoute, buildProjectNetwork, buildSpiderWebNetwork, getInnerStartRadius, sampleRoute, routeRibbon, ASTROLABE_CENTER_Z, SPIDER_SPOKE_ANGLES,
  Vector3, LineCurve3,
} = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));

const select = ids => new Map(ids.map(id => [id, 'completed']));
const polarRadius = point => Math.hypot(point.x, point.z - ASTROLABE_CENTER_Z);

function verify(data) {
  parseData(JSON.stringify(data));
  const nodes = computeGraphLayout(data);
  const byId = new Map(nodes.map(node => [node.id, node]));
  const root = byId.get('libft') ?? nodes.find(node => Math.hypot(node.computedPosition[0], node.computedPosition[2]) < .1) ?? nodes[0];
  for (const node of nodes) {
    assert(findProjectRoute(root.id, node.id, byId).length, 'Disconnected: ' + node.id);
  }
  const network = buildProjectNetwork(nodes, data.edges);
  const tracks = new Map(network.segments.map(segment => [segment.id, segment]));
  assert.equal(tracks.size, network.segments.length, 'Repeated physical tracks');
  const groups = new Map();
  for (const node of nodes) if (node.cluster) {
    const members = groups.get(node.cluster) ?? [];
    members.push(node); groups.set(node.cluster, members);
  }
  const satellites = [...groups.values()].flatMap(members => members.sort((a, b) => a.id.localeCompare(b.id)).slice(1));
  const anchorOf = node => node.cluster ? groups.get(node.cluster)[0] : node;
  const pointOf = node => new Vector3(...node.computedPosition).setY(-.32);
  for (const segment of network.segments) {
    const a = segment.curve.getPoint(0), b = segment.curve.getPoint(1);
    if (segment.kind === 'spoke') {
      assert(segment.curve instanceof LineCurve3);
      const cross = Math.abs(a.x * (b.z - ASTROLABE_CENTER_Z) - b.x * (a.z - ASTROLABE_CENTER_Z));
      assert(cross < .001, 'Non-radial spoke');
    } else {
      assert(segment.curve.getPoints(12).every(point => Math.abs(polarRadius(point) - polarRadius(a)) < .001), 'Non-circular arc');
    }
    const points = sampleRoute(segment.curve);
    for (const satellite of satellites) {
      assert(points.every(point => point.distanceTo(pointOf(satellite)) >= .84), 'Track through module ' + satellite.id);
    }
    for (const width of [.12, .29]) {
      const geometry = routeRibbon(points, width, true);
      const vertices = geometry.attributes.position, index = geometry.index.array;
      assert(vertices.array.every(Number.isFinite));
      for (let i = 0; i < index.length; i += 3) {
        const a = index[i], b = index[i + 1], c = index[i + 2];
        const normalY = (vertices.getZ(b) - vertices.getZ(a)) * (vertices.getX(c) - vertices.getX(a))
          - (vertices.getX(b) - vertices.getX(a)) * (vertices.getZ(c) - vertices.getZ(a));
        assert(normalY >= -1e-7, 'Folded stroke triangle');
      }
      geometry.dispose();
    }
  }
  // Every selection uses a connected simple path through the same maze.
  for (const node of nodes) {
    const selected = network.select(node.id);
    assert(selected.nodes.has(node.id));
    if (node.cluster) {
      assert(groups.get(node.cluster).every(member => selected.nodes.has(member.id)), 'Module group must light together');
      assert.deepEqual(selected.segments, network.select(anchorOf(node).id).segments);
    }
    const active = [...selected.segments].map(id => tracks.get(id));
    assert(active.every(Boolean), 'Unknown track');
    if (anchorOf(root).id === anchorOf(node).id) { assert.equal(active.length, 0); continue; }
    assert(active.length, 'No route for ' + node.id);
    assert(selected.curve, 'No continuous beam');
    const beamPoints = sampleRoute(selected.curve);
    for (const satellite of satellites) {
      assert(beamPoints.every(point => point.distanceTo(pointOf(satellite)) >= .75), 'Selected beam overlaps module ' + satellite.id);
    }
    for (const width of [.12, .29]) {
      const geometry = routeRibbon(beamPoints, width, true);
      const vertices = geometry.attributes.position, index = geometry.index.array;
      for (let i = 0; i < index.length; i += 3) {
        const a = index[i], b = index[i + 1], c = index[i + 2];
        const normalY = (vertices.getZ(b) - vertices.getZ(a)) * (vertices.getX(c) - vertices.getX(a))
          - (vertices.getX(b) - vertices.getX(a)) * (vertices.getZ(c) - vertices.getZ(a));
        assert(normalY >= -1e-7, 'Folded selected beam: ' + node.id);
      }
      geometry.dispose();
    }
    const degrees = new Map();
    for (const segment of active) for (const id of [segment.from, segment.to]) degrees.set(id, (degrees.get(id) ?? 0) + 1);
    assert([...degrees.values()].every(degree => degree <= 2), 'Selected route has a branch');
    assert.equal([...degrees.values()].filter(degree => degree === 1).length, 2, 'Selected route loops');
    assert.equal(degrees.size, active.length + 1, 'Selected route is not a simple path');
    const starts = active.flatMap(segment => [
      ...(degrees.get(segment.from) === 1 ? [segment.curve.getPoint(0)] : []),
      ...(degrees.get(segment.to) === 1 ? [segment.curve.getPoint(1)] : []),
    ]);
    for (const endpoint of [anchorOf(root), anchorOf(node)]) {
      assert(starts.some(point => point.distanceTo(pointOf(endpoint)) < .08), 'Route misses anchor ' + endpoint.id);
    }
  }
}

test('original portfolio sample', () => {
  verify(exampleData);
  const network = buildProjectNetwork(computeGraphLayout(exampleData), exampleData.edges);
  const webserv = network.select('webserv'), java = network.select('java-modules');
  for (let i = 0; i < 10; i++) assert(webserv.nodes.has('cpp-' + String(i).padStart(2, '0')));
  const common = [...webserv.segments].filter(id => java.segments.has(id));
  assert(common.length > 0, 'Java and Webserv must share the existing progression track');
});
test('old Common Core: original diagonal-route regression', () => {
  verify(buildData(select(['libft', 'ft_printf', 'get-next-line', 'born2beroot', 'push-swap', 'pipex', 'fdf', 'minishell', 'netpractice', 'minirt', 'webserv', 'inception', 'ft_transcendence',
    ...Array.from({ length: 10 }, (_, i) => 'cpp-' + String(i).padStart(2, '0'))]), [], 'old'));
});
test('new Common Core: Python module links and grouped count', () => {
  const data = buildData(select(curricula.new.catalogue.map(node => node.id)), [], 'new');
  assert.equal(countProjects(data.nodes), 21);
  const python = data.nodes.filter(node => node.id.startsWith('python-'));
  assert.deepEqual([...new Set(python.map(node => node.cluster))], ['Python 00–03', 'Python 04–07', 'Python 08–10']);
  assert.deepEqual([0, 4, 8].map(index => python.filter(node => node.cluster === python[index].cluster).length), [4, 4, 3]);
  const network = buildProjectNetwork(computeGraphLayout(data), data.edges);
  const early = network.select('python-03'), middle = network.select('python-04'), late = network.select('python-10');
  assert(!early.nodes.has('python-04'), 'First group should highlight independently');
  assert(!middle.nodes.has('python-08'), 'Second group should highlight independently');
  assert(late.nodes.has('python-08') && late.nodes.has('python-10'), 'Third group highlights together');
  verify(data);
  verify(buildData(select(['python-00', 'python-04', 'python-10', 'a-maze-ing', 'agent-smith', 'ft_transcendence']), [], 'new'));
});

for (const [curriculum, definition] of Object.entries(curricula)) {
  test(curriculum + ' Common Core: all projects and 100 deterministic partial selections', () => {
    verify(buildData(select(definition.catalogue.map(node => node.id)), [], curriculum));
    let seed = 42;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
    for (let i = 0; i < 100; i++) {
      const ids = definition.catalogue.filter(() => random() < .2 + .6 * (i % 4) / 3).map(node => node.id);
      if (ids.length) verify(buildData(select(ids), [], curriculum));
    }
  });
}

test('circular themes: outer-only 12-spoke spider web and polar-orthogonal routing', () => {
  const wrapDelta = (a, b) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
  const circleDatasets = [
    exampleData,
    buildData(select(curricula.old.catalogue.map(node => node.id)), [], 'old'),
    buildData(select(curricula.new.catalogue.map(node => node.id)), [], 'new'),
  ];
  for (const data of circleDatasets) {
    const nodes = computeGraphLayout(data, undefined, 'circle');
    const rings = data.rings;
    const outer = Math.max(4, ...nodes.map(n => n.orbitRadius ?? Math.hypot(n.computedPosition[0], n.computedPosition[2])));
    const rInnerStart = getInnerStartRadius(rings, outer);
    const network = buildSpiderWebNetwork(nodes, data.edges, rings);
    const tracks = new Map(network.segments.map(s => [s.id, s]));
    const radiusAt = point => Math.hypot(point.x, point.z);

    for (const segment of network.segments) {
      const a = segment.curve.getPoint(0), b = segment.curve.getPoint(1);
      // ZERO lines or stubs inside the innermost circle.
      assert(radiusAt(a) >= rInnerStart - .06, `Segment enters inner circle (${radiusAt(a)} < ${rInnerStart})`);
      assert(radiusAt(b) >= rInnerStart - .06, `Segment enters inner circle (${radiusAt(b)} < ${rInnerStart})`);
      if (segment.kind === 'spoke') {
        assert(segment.curve instanceof LineCurve3);
        const angle = Math.atan2(b.z, b.x);
        const minSpokeDiff = Math.min(...SPIDER_SPOKE_ANGLES.map(s => wrapDelta(angle, s)));
        assert(minSpokeDiff < .002, `Spoke not aligned to 12-spoke grid (diff=${minSpokeDiff})`);
        const cross = Math.abs(a.x * b.z - b.x * a.z);
        assert(cross < .001, 'Non-radial spoke in spider web');
      } else {
        assert(segment.curve.getPoints(16).every(p => Math.abs(radiusAt(p) - radiusAt(a)) < .001), 'Non-circular arc in spider web');
      }
    }

    // Center node (Libft) must have ZERO connector lines drawn into it.
    const center = nodes.find(n => (n.orbitRadius ?? Math.hypot(n.computedPosition[0], n.computedPosition[2])) < rInnerStart - .05);
    if (center) {
      const selCenter = network.select(center.id);
      assert.equal(selCenter.segments.size, 0, 'Center node must have zero connected segments');
      assert.equal(selCenter.curve, null, 'Center node must have no inner-circle route curve');
    }

    // Confirm deterministic placement, non-overlapping organic clusters, and broken linear towers.
    const nodes2 = computeGraphLayout(data, undefined, 'circle');
    assert.deepEqual(
      nodes.map(n => n.computedPosition),
      nodes2.map(n => n.computedPosition),
      'Circular seeded layout must be deterministic across reloads',
    );
    const byId = new Map(nodes.map(n => [n.id, n]));
    let maxSameSpokeChain = 0;
    const clusters = new Map();
    for (const node of nodes) {
      if (node.cluster) {
        const arr = clusters.get(node.cluster) ?? [];
        arr.push(node);
        clusters.set(node.cluster, arr);
      }
      const r = node.orbitRadius ?? Math.hypot(node.computedPosition[0], node.computedPosition[2]);
      if (r < rInnerStart - .05) continue;
      const a = Math.atan2(node.computedPosition[2], node.computedPosition[0]);
      // Verify standard non-overflow nodes sit squarely on the 12-spoke contact grid.
      if (!node.cluster || nodes.filter(o => o.cluster === node.cluster).sort((x, y) => x.id.localeCompare(y.id))[0].id === node.id) {
        const ringCount = new Set(nodes.filter(o => o.ringId === node.ringId).map(o => o.cluster ?? o.id)).size;
        if (ringCount <= SPIDER_SPOKE_ANGLES.length) {
          const minSpokeDiff = Math.min(...SPIDER_SPOKE_ANGLES.map(s => wrapDelta(a, s)));
          assert(minSpokeDiff < .005, `Node ${node.id} not seated on a spider-web spoke intersection (diff=${minSpokeDiff})`);
        }
      }
    }
    // Cluster satellites must maintain minimum spacing (organic non-overlapping constellation).
    for (const [name, members] of clusters) {
      for (let i = 0; i < members.length; i++) {
        for (let j = i + 1; j < members.length; j++) {
          const p = members[i].computedPosition, q = members[j].computedPosition;
          const d = Math.hypot(p[0] - q[0], p[2] - q[2]);
          assert(d >= 1.25, `Cluster ${name} overlap: ${members[i].id} ↔ ${members[j].id} = ${d.toFixed(2)}`);
        }
      }
    }
    // Check no spoke forms a vertical/diagonal tower of 3+ connected nodes on consecutive rings.
    for (const edge of data.edges) {
      const u = byId.get(edge.from), v = byId.get(edge.to);
      if (!u || !v) continue;
      const ru = u.orbitRadius ?? 0, rv = v.orbitRadius ?? 0;
      if (ru < rInnerStart - .05 || rv < rInnerStart - .05 || Math.abs(ru - rv) < .1) continue;
      const au = Math.atan2(u.computedPosition[2], u.computedPosition[0]);
      const av = Math.atan2(v.computedPosition[2], v.computedPosition[0]);
      if (wrapDelta(au, av) < .05) maxSameSpokeChain++;
    }
    assert(maxSameSpokeChain <= 2, `Too many cross-ring edges stacked on same spoke (${maxSameSpokeChain})`);

    for (const node of nodes) {
      const sel = network.select(node.id);
      assert(sel.nodes.has(node.id));
      for (const id of sel.segments) assert(tracks.has(id));
      if (sel.curve) {
        const pts = sampleRoute(sel.curve);
        const geom = routeRibbon(pts, .12, true);
        assert(geom.attributes.position.array.every(Number.isFinite));
        geom.dispose();
      }
    }
  }
});
