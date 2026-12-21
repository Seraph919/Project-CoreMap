import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

// The component's setter and fetch logic can be tested without WebGL.
globalThis.HTMLElement = class extends EventTarget {
  attachShadow() { return {}; }
};

const { outputFiles } = await build({
  stdin: {
    contents: `
      export * from './src/data';
      export * from './demo/setup-data';
      export * from './demo/json-io';
      export { ProjectGraphElement } from './src/component';
      export { computeGraphLayout } from './src/layout';
      export { buildProjectNetwork } from './src/theme-geometry';
    `,
    resolveDir: process.cwd(),
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const {
  MAX_JSON_BYTES, validateProjectData, parseProjectJson, serializeProjectJson, readProjectResponse,
  buildData, exampleData, curricula, readProjectFile, downloadProjectJson,
  ProjectGraphElement, computeGraphLayout, buildProjectNetwork,
} = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));

const clone = value => JSON.parse(JSON.stringify(value));
const valid = clone(exampleData);
const project = { id: 'custom-test', title: 'Custom project', category: 'personal', status: 'in-progress', role: 'Backend developer', description: 'A custom project.', technologies: ['Java'], githubUrl: 'https://github.com/example/project', liveUrl: 'https://example.com' };

test('download and file-import round trip: old, new, partial and custom data', async () => {
  const cases = [valid];
  for (const [curriculum, definition] of Object.entries(curricula)) {
    cases.push(buildData(new Map(definition.catalogue.map(node => [node.id, node.status])), [project], curriculum));
    cases.push(buildData(new Map([['libft', 'completed']]), [project], curriculum));
  }
  cases.push(buildData(new Map(), [project]));
  const originalDocument = globalThis.document;
  try {
    for (const data of cases) {
      let clicked = false, removed = false, attached = false;
      const anchor = { click() { clicked = true; }, remove() { removed = true; } };
      globalThis.document = { createElement: tag => { assert.equal(tag, 'a'); return anchor; }, body: { append: element => { assert.equal(element, anchor); attached = true; } } };
      downloadProjectJson(data);
      assert(clicked && removed && attached);
      assert.equal(anchor.download, 'projects.json');
      const blob = await (await fetch(anchor.href)).blob();
      assert.equal(blob.type, 'application/json');
      const file = new File([blob], anchor.download, { type: blob.type });
      const imported = parseProjectJson(await readProjectFile(file));
      assert.deepEqual(imported, validateProjectData(data));
      assert.deepEqual(imported, parseProjectJson(serializeProjectJson(imported)));
      const nodes = computeGraphLayout(imported);
      const network = buildProjectNetwork(nodes, imported.edges);
      assert(nodes.every(node => node.computedPosition.every(Number.isFinite)));
      for (const node of nodes) assert(network.select(node.id).nodes.has(node.id));
    }
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

test('custom and removed edges round-trip cleanly in buildData', () => {
  const sel = new Map([['libft', 'completed'], ['ft_printf', 'completed'], ['push-swap', 'completed'], ['minishell', 'completed']]);
  const withCustom = buildData(sel, [], 'old', [{ from: 'ft_printf', to: 'minishell', label: 'Direct link' }]);
  assert(withCustom.edges.some(e => e.from === 'ft_printf' && e.to === 'minishell' && e.label === 'Direct link'));
  assert.deepEqual(parseProjectJson(serializeProjectJson(withCustom)), validateProjectData(withCustom));

  // Dangling custom edges referencing deselected projects are safely omitted.
  const pruned = buildData(new Map([['libft', 'completed'], ['ft_printf', 'completed']]), [], 'old', [
    { from: 'ft_printf', to: 'minishell', label: 'Should drop' },
  ]);
  assert(!pruned.edges.some(e => e.to === 'minishell'));
  validateProjectData(pruned);
});

test('malformed JSON, invalid schema and unsafe geometry are rejected', async () => {
  const malformed = ['{ broken', '', 'null', '[]', '{}', '{"rings":[],"nodes":[],"edges":[]}', '{"rings":{},"nodes":[],"edges":[]}'];
  for (const text of malformed) assert.throws(() => parseProjectJson(text), Error);
  const mutations = [
    data => { data.nodes[0] = null; },
    data => { data.nodes[0].category = 42; },
    data => { data.nodes[0].status = ['completed']; },
    data => { data.nodes[0].technologies = 'C'; },
    data => { data.nodes[0].technologies = [null]; },
    data => { delete data.nodes[0].description; },
    data => { data.nodes[0].featured = 'true'; },
    data => { data.nodes[0].glyph = {}; },
    data => { data.nodes[0].githubUrl = 'javascript:alert(1)'; },
    data => { data.nodes[0].liveUrl = 'data:text/html,hello'; },
    data => { data.nodes[0].ringId = 'nonexistent'; },
    data => { data.nodes[0].position = [0, 0]; },
    data => { data.nodes[0].position = [0, null, 0]; },
    data => { data.nodes[0].position = [1e100, 0, 0]; },
    data => { data.rings[0].radius = -1; },
    data => { data.rings[0].radius = 1e100; },
    data => { data.rings[1].id = data.rings[0].id; },
    data => { data.nodes[1].id = data.nodes[0].id; },
    data => { data.edges[0].from = 'missing'; },
    data => { data.edges[0].to = data.edges[0].from; },
    data => { data.edges.push(data.edges[0]); },
    data => { data.edges[0].via = ['missing']; },
    data => { data.edges[0].label = 123; },
    data => { data.nodes = Array.from({ length: 101 }, (_, i) => ({ ...data.nodes[0], id: String(i) })); },
  ];
  for (const mutate of mutations) {
    const data = clone(valid); mutate(data);
    assert.throws(() => parseProjectJson(JSON.stringify(data)), Error);
    assert.throws(() => serializeProjectJson(data), Error);
    // A subsequent valid import is unaffected by the failed one.
    assert.deepEqual(parseProjectJson(serializeProjectJson(valid)), validateProjectData(valid));
  }
  const brokenFile = new File(['{"nodes": ['], 'broken.json');
  const brokenText = await readProjectFile(brokenFile);
  assert.throws(() => parseProjectJson(brokenText), /Invalid JSON/);
  assert.throws(() => parseProjectJson(' '.repeat(MAX_JSON_BYTES + 1)), /5 MB/);
  await assert.rejects(readProjectFile({ size: MAX_JSON_BYTES + 1, text: () => { throw new Error('Must not read'); } }), /5 MB/);
  assert.deepEqual(parseProjectJson('\uFEFF' + serializeProjectJson(valid)), validateProjectData(valid));
});

test('remote imports enforce byte limits and invalid exports never start a download', async () => {
  await assert.rejects(readProjectResponse(new Response('x', { headers: { 'content-length': String(MAX_JSON_BYTES + 1) } })), /5 MB/);
  const oversized = new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(MAX_JSON_BYTES + 1)); controller.close(); },
  });
  await assert.rejects(readProjectResponse(new Response(oversized)), /5 MB/);
  assert.throws(() => downloadProjectJson({ nodes: [] }), /rings, nodes and edges/);
  assert.deepEqual(await readProjectResponse(new Response(serializeProjectJson(valid))), validateProjectData(valid));
});

test('invalid .data and src imports preserve the last valid data and recover', async () => {
  const element = new ProjectGraphElement();
  const errors = [];
  element.addEventListener('project-graph-error', event => errors.push(event.detail.message));
  element.data = valid;
  const previous = element.data;
  element.data = { nodes: [null], rings: [], edges: [] };
  assert.equal(element.data, previous);
  assert(errors.length > 0);

  // Use a mock scene only for the WebGL boundary; the real validation and layout run.
  const statuses = [];
  let renders = 0;
  element.isMounted = true;
  element.ui = { setStatus: status => statuses.push(status) };
  element.scene = { setGraphData: (rings, nodes, edges) => {
    renders++;
    assert(nodes.every(node => node.computedPosition.every(Number.isFinite)));
    buildProjectNetwork(nodes, edges);
  } };
  element.data = valid;
  const loaded = element.data;
  element.data = { ...valid, nodes: null };
  assert.equal(renders, 1);
  assert.equal(element.data, loaded);
  assert(statuses.at(-1));

  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('{"nodes": [', { status: 200 });
    await element.loadFromSrc('broken.json');
    assert.equal(element.data, loaded);
    assert.equal(renders, 1);
    globalThis.fetch = async () => new Response(serializeProjectJson(valid));
    await element.loadFromSrc('projects.json');
    assert.equal(renders, 2);
    assert.equal(statuses.at(-1), null);
    assert.deepEqual(element.data, validateProjectData(valid));
  } finally { globalThis.fetch = originalFetch; }
});
