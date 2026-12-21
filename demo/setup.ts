import type { GraphThemeName, ProjectEdge, ProjectGraphData, ProjectNode } from '../src/types';
import type { ProjectGraphElement } from '../src/component';
import { countProjects } from '../src/layout';
import { validateProjectData } from '../src/data';
import { resolveThemeName } from '../src/themes';
import { downloadProjectJson, readProjectFile } from './json-io';
import { buildData, curricula, exampleData, parseData, safeUrl, type Curriculum } from './setup-data';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (id: string) => $<HTMLButtonElement>(id);
let curriculum: Curriculum = 'old';
let selectedTheme: GraphThemeName = 'astrolabe';
const selections = {
  old: new Map<string, ProjectNode['status']>(),
  new: new Map<string, ProjectNode['status']>(),
};
const customEdgesByCurriculum: Record<Curriculum, ProjectEdge[]> = { old: [], new: [] };
const removedEdgesByCurriculum: Record<Curriculum, [string, string][]> = { old: [], new: [] };
const currentSelection = () => selections[curriculum];
const currentCustomEdges = () => customEdgesByCurriculum[curriculum];
const currentRemovedEdges = () => removedEdgesByCurriculum[curriculum];
const pairKey = (a: string, b: string) => a < b ? `${a}\0${b}` : `${b}\0${a}`;
const currentData = () => buildData(currentSelection(), custom, curriculum, currentCustomEdges(), currentRemovedEdges());
const custom: ProjectNode[] = [];
let activeData: ProjectGraphData | null = null;
let source: 'builder' | 'import' | 'start' = 'start';
let editingId: string | null = null;
let graph: ProjectGraphElement | null = null;

function show(view: 'start' | 'builder' | 'import') {
  $('setup').hidden = false;
  $('graph-view').hidden = true;
  for (const id of ['start', 'builder', 'import']) $(id).hidden = id !== view;
  graph?.remove(); graph = null;
  window.scrollTo(0, 0);
  const heading = $(view).querySelector<HTMLElement>('h1');
  if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
}

function showError(id: string, message = '') {
  $(id).textContent = message;
  $(id).hidden = !message;
}

function download(data: ProjectGraphData, errorId: string) {
  try {
    downloadProjectJson(data);
    showError(errorId);
  } catch (error) {
    showError(errorId, error instanceof Error ? error.message : 'Unable to download JSON.');
  }
}

function applySelectedTheme(next: GraphThemeName) {
  selectedTheme = resolveThemeName(next);
  $<HTMLSelectElement>('builder-theme').value = selectedTheme;
  $('graph-view').dataset.theme = selectedTheme;
  document.querySelectorAll<HTMLButtonElement>('[data-theme-option]').forEach(el => {
    el.setAttribute('aria-pressed', String(el.dataset.themeOption === selectedTheme));
  });
  if (graph) graph.setAttribute('theme', selectedTheme);
}

async function preview(data: ProjectGraphData, from: typeof source) {
  try { data = validateProjectData(data); }
  catch (error) {
    showError(from === 'builder' ? 'builder-error' : 'import-error', (error as Error).message);
    return;
  }
  source = from; activeData = data;
  $('setup').hidden = true; $('graph-view').hidden = false;
  applySelectedTheme(selectedTheme);
  showError('graph-error');
  $('graph-mount').replaceChildren();
  window.scrollTo(0, 0);
  try {
    await import('../src/index');
    if ($('graph-view').hidden || activeData !== data) return;
    graph = document.createElement('project-graph');
    graph.setAttribute('theme', selectedTheme);
    graph.addEventListener('project-graph-error', event => {
      showError('graph-error', (event as CustomEvent<{ message: string }>).detail.message);
    });
    graph.data = data;
    $('graph-mount').append(graph);
    button('edit-graph').focus();
  } catch (error) {
    showError('graph-error', 'Unable to render the graph. Check that your browser supports WebGL.');
    console.error(error);
  }
}

function updateSummary() {
  const { catalogue } = curricula[curriculum];
  const selected = currentSelection();
  const nodes = [...catalogue.filter(node => selected.has(node.id)), ...custom];
  $('total').textContent = String(countProjects(nodes));
  $('core-count').textContent = String(countProjects(nodes.filter(node => node.category === 'core')));
  $('personal-count').textContent = String(countProjects(nodes.filter(node => node.category !== 'core')));
  $('mobile-count').textContent = countProjects(nodes) + ' projects selected';
  button('mobile-generate').disabled = button('generate').disabled = button('export-builder').disabled = nodes.length === 0;
  button('select-all').textContent = selected.size === catalogue.length ? 'Clear all' : 'Select all';
  renderConnections(nodes);
}

function renderConnections(activeNodes: readonly ProjectNode[]) {
  const titleOf = new Map(activeNodes.map(n => [n.id, n.title]));
  const customEdges = currentCustomEdges();
  const removedEdges = currentRemovedEdges();
  button('add-edge').disabled = activeNodes.length < 2;

  const customList = $('custom-edges-list');
  customList.replaceChildren();
  const activeCustom = customEdges.filter(e => titleOf.has(e.from) && titleOf.has(e.to));
  for (const edge of activeCustom) {
    const item = document.createElement('div');
    item.className = 'edge-item';
    const meta = document.createElement('div');
    meta.className = 'edge-meta';
    const route = document.createElement('span');
    route.className = 'edge-route';
    route.textContent = `${titleOf.get(edge.from)} → ${titleOf.get(edge.to)}`;
    meta.append(route);
    if (edge.label) {
      const lbl = document.createElement('span');
      lbl.className = 'edge-label-text';
      lbl.textContent = edge.label;
      meta.append(lbl);
    }
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'text-button';
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', `Remove connection ${titleOf.get(edge.from)} to ${titleOf.get(edge.to)}`);
    remove.onclick = () => {
      const idx = customEdges.indexOf(edge);
      if (idx >= 0) customEdges.splice(idx, 1);
      renderConnections(activeNodes);
    };
    item.append(meta, remove);
    customList.append(item);
  }

  const empty = $('edges-empty');
  if (activeNodes.length < 2) {
    empty.textContent = 'Select two projects to add a link.';
    empty.hidden = false;
  } else if (activeCustom.length === 0) {
    empty.textContent = 'No custom links yet.';
    empty.hidden = false;
  } else {
    empty.hidden = true;
  }

  // Show auto-generated default edges so users can also remove defaults they don't want.
  const customKeys = new Set(activeCustom.map(e => pairKey(e.from, e.to)));
  const built = activeNodes.length >= 2 ? currentData().edges : [];
  const autoEdges = built.filter(e => !customKeys.has(pairKey(e.from, e.to)));
  const details = $('auto-edges-details');
  details.hidden = autoEdges.length === 0;
  $('auto-edges-summary').textContent = `Default connections (${autoEdges.length})`;
  const autoList = $('auto-edges-list');
  autoList.replaceChildren();
  for (const edge of autoEdges) {
    const item = document.createElement('div');
    item.className = 'edge-item';
    const meta = document.createElement('div');
    meta.className = 'edge-meta';
    const route = document.createElement('span');
    route.className = 'edge-route';
    route.textContent = `${titleOf.get(edge.from) ?? edge.from} → ${titleOf.get(edge.to) ?? edge.to}`;
    meta.append(route);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'text-button';
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', `Remove default connection ${route.textContent}`);
    remove.onclick = () => {
      removedEdges.push([edge.from, edge.to]);
      renderConnections(activeNodes);
    };
    item.append(meta, remove);
    autoList.append(item);
  }
  button('restore-edges').hidden = removedEdges.length === 0;
}

function renderCatalogue() {
  const { catalogue, rings: catalogueRings } = curricula[curriculum];
  const selected = currentSelection();
  const query = $<HTMLInputElement>('search').value.trim().toLowerCase();
  const container = $('catalogue');
  container.replaceChildren();
  let visible = 0;
  for (const ring of catalogueRings) {
    const items = catalogue.filter(node => node.ringId === ring.id && [node.title, ...node.technologies, node.cluster ?? ''].join(' ').toLowerCase().includes(query));
    if (!items.length) continue;
    visible += items.length;
    const section = document.createElement('section'); section.className = 'rank';
    const head = document.createElement('div'); head.className = 'rank-head';
    const title = document.createElement('h3'); title.textContent = ring.label;
    const toggle = document.createElement('button'); toggle.type = 'button'; toggle.className = 'text-button';
    const refreshToggle = () => { toggle.textContent = items.every(node => selected.has(node.id)) ? 'Clear group' : 'Select group'; };
    refreshToggle();
    toggle.addEventListener('click', () => {
      const clear = items.every(node => selected.has(node.id));
      for (const node of items) clear ? selected.delete(node.id) : selected.set(node.id, selected.get(node.id) ?? node.status);
      renderCatalogue(); updateSummary();
    });
    head.append(title, toggle); section.append(head);
    for (const node of items) {
      const row = document.createElement('div'); row.className = 'project-row';
      const label = document.createElement('label');
      const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.checked = selected.has(node.id);
      const text = document.createElement('span');
      const name = document.createElement('span'); name.className = 'project-title'; name.textContent = node.title;
      const tech = document.createElement('span'); tech.className = 'project-tech'; tech.textContent = node.technologies.join(' · ');
      text.append(name, tech); label.append(checkbox, text);
      const status = document.createElement('select'); status.className = 'status'; status.setAttribute('aria-label', node.title + ' status');
      status.add(new Option('Completed', 'completed')); status.add(new Option('In progress', 'in-progress'));
      status.value = selected.get(node.id) ?? node.status;
      const refreshRow = () => { row.classList.toggle('checked', checkbox.checked); status.hidden = !checkbox.checked; };
      refreshRow();
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) selected.set(node.id, status.value as ProjectNode['status']);
        else selected.delete(node.id);
        refreshRow(); refreshToggle(); updateSummary();
      });
      status.addEventListener('change', () => { if (checkbox.checked) selected.set(node.id, status.value as ProjectNode['status']); });
      row.append(label, status); section.append(row);
    }
    container.append(section);
  }
  $('no-results').hidden = visible > 0;
}

const dialog = $<HTMLDialogElement>('custom-dialog');
const form = $<HTMLFormElement>('custom-form');
function openCustom(node?: ProjectNode) {
  editingId = node?.id ?? null;
  form.reset(); showError('custom-error');
  $('dialog-title').textContent = node ? 'Edit custom project' : 'Add a custom project';
  button('save-custom').textContent = node ? 'Save project' : 'Add project';
  if (node) {
    for (const [key, value] of Object.entries(node)) {
      const field = form.elements.namedItem(key);
      if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement) field.value = Array.isArray(value) ? value.join(', ') : String(value ?? '');
    }
  }
  dialog.showModal();
}
function renderCustom() {
  const list = $('custom-list'); list.replaceChildren();
  for (const node of custom) {
    const item = document.createElement('div'); item.className = 'custom-item';
    const name = document.createElement('strong'); name.textContent = node.title;
    const actions = document.createElement('div'); actions.className = 'custom-item-actions';
    const edit = document.createElement('button'); edit.className = 'text-button'; edit.textContent = 'Edit'; edit.setAttribute('aria-label', 'Edit ' + node.title);
    edit.onclick = () => openCustom(node);
    const remove = document.createElement('button'); remove.className = 'text-button'; remove.textContent = 'Remove'; remove.setAttribute('aria-label', 'Remove ' + node.title);
    remove.onclick = () => { custom.splice(custom.indexOf(node), 1); renderCustom(); updateSummary(); };
    actions.append(edit, remove); item.append(name, actions); list.append(item);
  }
  $('custom-empty').hidden = custom.length > 0;
}
form.addEventListener('submit', event => {
  event.preventDefault();
  const fields = new FormData(form);
  const value = (name: string) => String(fields.get(name) ?? '').trim();
  if (!value('title')) return showError('custom-error', 'Enter a project name.');
  for (const key of ['githubUrl', 'liveUrl']) if (value(key) && !safeUrl(value(key))) return showError('custom-error', 'Use an HTTP or HTTPS link.');
  const slug = value('title').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
  const ids = new Set([...curricula.old.catalogue, ...curricula.new.catalogue, ...custom].map(node => node.id));
  let id = editingId ?? 'custom-' + slug;
  if (!editingId) { let suffix = 2; while (ids.has(id)) id = 'custom-' + slug + '-' + suffix++; }
  const node: ProjectNode = {
    id, title: value('title'), category: value('category'), status: value('status') as ProjectNode['status'],
    role: value('role'), description: value('description'), technologies: value('technologies').split(',').map(tech => tech.trim()).filter(Boolean),
    ...(value('githubUrl') ? { githubUrl: value('githubUrl') } : {}), ...(value('liveUrl') ? { liveUrl: value('liveUrl') } : {}),
  };
  if (editingId) custom[custom.findIndex(project => project.id === editingId)] = node;
  else custom.push(node);
  dialog.close(); renderCustom(); updateSummary();
});
button('add-custom').onclick = () => openCustom();
button('close-dialog').onclick = button('cancel-custom').onclick = () => dialog.close();

const edgeDialog = $<HTMLDialogElement>('edge-dialog');
const edgeForm = $<HTMLFormElement>('edge-form');
const edgeFrom = $<HTMLSelectElement>('edge-from');
const edgeTo = $<HTMLSelectElement>('edge-to');
const getActiveNodes = () => {
  const { catalogue } = curricula[curriculum];
  const selected = currentSelection();
  return [...catalogue.filter(node => selected.has(node.id)), ...custom];
};
function openEdgeDialog() {
  const nodes = getActiveNodes();
  if (nodes.length < 2) return;
  edgeForm.reset();
  showError('edge-error');
  edgeFrom.replaceChildren();
  edgeTo.replaceChildren();
  for (const node of nodes) {
    edgeFrom.add(new Option(node.title, node.id));
    edgeTo.add(new Option(node.title, node.id));
  }
  // Helpful default: select ft_printf -> minishell when both are present, otherwise first two.
  const has = (id: string) => nodes.some(n => n.id === id);
  if (has('ft_printf') && has('minishell')) {
    edgeFrom.value = 'ft_printf';
    edgeTo.value = 'minishell';
  } else {
    edgeTo.selectedIndex = 1;
  }
  edgeDialog.showModal();
}
edgeForm.addEventListener('submit', event => {
  event.preventDefault();
  const from = edgeFrom.value;
  const to = edgeTo.value;
  const label = $<HTMLInputElement>('edge-label').value.trim();
  if (!from || !to || from === to) return showError('edge-error', 'Select two different projects.');
  const pair = pairKey(from, to);
  const customEdges = currentCustomEdges();
  const removedEdges = currentRemovedEdges();
  const existsCustom = customEdges.some(e => pairKey(e.from, e.to) === pair);
  if (existsCustom) return showError('edge-error', 'That custom connection already exists.');
  const activeEdges = currentData().edges;
  if (activeEdges.some(e => pairKey(e.from, e.to) === pair)) {
    return showError('edge-error', 'Those two projects are already connected.');
  }
  // If user re-adds a previously removed default edge, un-remove it cleanly.
  const remIdx = removedEdges.findIndex(([a, b]) => pairKey(a, b) === pair);
  if (remIdx >= 0) removedEdges.splice(remIdx, 1);
  customEdges.push({ from, to, ...(label ? { label } : {}) });
  edgeDialog.close();
  updateSummary();
});
button('add-edge').onclick = () => openEdgeDialog();
button('close-edge-dialog').onclick = button('cancel-edge').onclick = () => edgeDialog.close();
button('restore-edges').onclick = () => {
  currentRemovedEdges().length = 0;
  updateSummary();
};

button('choose-builder').onclick = () => show('builder');
button('choose-import').onclick = () => show('import');
document.querySelectorAll<HTMLButtonElement>('[data-home]').forEach(el => el.onclick = () => show('start'));
button('view-example').onclick = () => void preview(exampleData, 'start');
$<HTMLInputElement>('search').addEventListener('input', renderCatalogue);
function switchCurriculum(next: Curriculum) {
  if (curriculum === next) return;
  curriculum = next;
  for (const key of ['old', 'new'] as const) button('curriculum-' + key).setAttribute('aria-pressed', String(key === next));
  $('curriculum-description').textContent = next === 'new' ? 'Milestones 0–6' : 'Original curriculum';
  $('count-hint').textContent = next === 'new'
    ? 'Python modules count as one project per group. Connections are generated automatically.'
    : 'C++ modules count as one project per group. Connections are generated automatically.';
  $<HTMLInputElement>('search').value = '';
  renderCatalogue(); updateSummary();
}
button('curriculum-old').onclick = () => switchCurriculum('old');
button('curriculum-new').onclick = () => switchCurriculum('new');

button('select-all').onclick = () => {
  const { catalogue } = curricula[curriculum];
  const selected = currentSelection();
  if (selected.size === catalogue.length) selected.clear();
  else catalogue.forEach(node => selected.set(node.id, selected.get(node.id) ?? node.status));
  renderCatalogue(); updateSummary();
};
button('mobile-generate').onclick = button('generate').onclick = () => void preview(currentData(), 'builder');
button('export-builder').onclick = () => download(currentData(), 'builder-error');

const input = $<HTMLTextAreaElement>('json-input');
const fileInput = $<HTMLInputElement>('json-file');
let importRevision = 0;
async function readFile(file?: File) {
  if (!file) return;
  const revision = ++importRevision;
  $('file-name').textContent = file.name;
  input.value = '';
  showError('import-error');
  button('import-submit').disabled = button('export-import').disabled = true;
  try {
    const text = await readProjectFile(file);
    if (revision !== importRevision) return;
    input.value = text;
    parseData(text);
  } catch (error) {
    if (revision === importRevision) showError('import-error', (error as Error).message);
  } finally {
    if (revision === importRevision) button('import-submit').disabled = button('export-import').disabled = false;
  }
}
fileInput.onchange = () => {
  const file = fileInput.files?.[0];
  fileInput.value = ''; // Permit selecting a corrected version of the same file.
  void readFile(file);
};
const dropzone = $('dropzone');
dropzone.ondragover = event => { event.preventDefault(); dropzone.classList.add('dragging'); };
dropzone.ondragleave = () => dropzone.classList.remove('dragging');
dropzone.ondrop = event => { event.preventDefault(); dropzone.classList.remove('dragging'); void readFile(event.dataTransfer?.files[0]); };
function cancelPendingImport() {
  importRevision++;
  button('import-submit').disabled = button('export-import').disabled = false;
  showError('import-error');
}
input.oninput = cancelPendingImport;
button('load-template').onclick = () => { cancelPendingImport(); input.value = JSON.stringify(exampleData, null, 2); };
function useImport(action: (data: ProjectGraphData) => void) {
  try { const data = parseData(input.value); showError('import-error'); action(data); }
  catch (error) { showError('import-error', (error as Error).message); input.focus(); }
}
button('import-submit').onclick = () => useImport(data => void preview(data, 'import'));
button('export-import').onclick = () => useImport(data => download(data, 'import-error'));
button('edit-graph').onclick = () => show(source);
button('reset-graph').onclick = () => graph?.resetView();
button('export-graph').onclick = () => { if (activeData) download(activeData, 'graph-error'); };
$<HTMLSelectElement>('builder-theme').addEventListener('change', event => {
  applySelectedTheme((event.currentTarget as HTMLSelectElement).value as GraphThemeName);
});
document.querySelectorAll<HTMLButtonElement>('[data-theme-option]').forEach(el => {
  el.addEventListener('click', () => applySelectedTheme(el.dataset.themeOption as GraphThemeName));
});
let copyTimer: number | undefined;
button('copy-embed').onclick = async () => {
  const themeAttr = selectedTheme === 'astrolabe' ? '' : ` theme="${selectedTheme}"`;
  const snippet = `<script type="module" src="https://cdn.jsdelivr.net/npm/project-graph-wc@1.1.0/dist/project-graph.js"></script>\n<project-graph src="./projects.json"${themeAttr} style="height: 680px"></project-graph>`;
  const btn = button('copy-embed');
  try {
    await navigator.clipboard.writeText(snippet);
    btn.textContent = 'Copied!';
  } catch {
    btn.textContent = 'Copy failed';
  }
  window.clearTimeout(copyTimer);
  copyTimer = window.setTimeout(() => { btn.textContent = 'Copy embed'; }, 1800);
};
applySelectedTheme(selectedTheme);
renderCatalogue(); renderCustom(); updateSummary();
