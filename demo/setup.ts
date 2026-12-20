import type { ProjectGraphData, ProjectNode } from '../src/types';
import type { ProjectGraphElement } from '../src/component';
import { countProjects } from '../src/layout';
import { validateProjectData } from '../src/data';
import { downloadProjectJson, readProjectFile } from './json-io';
import { buildData, curricula, exampleData, parseData, safeUrl, type Curriculum } from './setup-data';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (id: string) => $<HTMLButtonElement>(id);
let curriculum: Curriculum = 'old';
const selections = {
  old: new Map<string, ProjectNode['status']>(),
  new: new Map<string, ProjectNode['status']>(),
};
const currentSelection = () => selections[curriculum];
const currentData = () => buildData(currentSelection(), custom, curriculum);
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

async function preview(data: ProjectGraphData, from: typeof source) {
  try { data = validateProjectData(data); }
  catch (error) {
    showError(from === 'builder' ? 'builder-error' : 'import-error', (error as Error).message);
    return;
  }
  source = from; activeData = data;
  $('setup').hidden = true; $('graph-view').hidden = false;
  showError('graph-error');
  $('graph-mount').replaceChildren();
  window.scrollTo(0, 0);
  try {
    await import('../src/index');
    if ($('graph-view').hidden || activeData !== data) return;
    graph = document.createElement('project-graph');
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
renderCatalogue(); renderCustom(); updateSummary();
