import type { ProjectGraphData, ProjectNode, ProjectEdge, RingDefinition, Vec3Tuple } from './types';

// Bound the amount of synchronous layout and geometry work an import can cause.
export const MAX_JSON_BYTES = 5 * 1024 * 1024;
const MAX_NODES = 100;
const MAX_RINGS = 24;
const MAX_EDGES = 500;
const MAX_COORDINATE = 250;
const MAX_CLUSTER = 16;

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
function fail(message: string): never { throw new Error(message); }
function string(value: unknown, label: string, max: number, required = false): string {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
    fail(label + ' must be ' + (required ? 'a non-empty ' : 'a ') + 'string of at most ' + max + ' characters.');
  }
  return value;
}

export function safeUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 4096) return false;
  try { return ['https:', 'http:'].includes(new URL(value).protocol); } catch { return false; }
}

/** Validate unknown input and copy only fields supported by the public schema. */
export function validateProjectData(input: unknown): ProjectGraphData {
  if (!isObject(input) || !Array.isArray(input.rings) || !Array.isArray(input.nodes) || !Array.isArray(input.edges)) {
    fail('The JSON must contain rings, nodes and edges arrays.');
  }
  if (!input.nodes.length) fail('Add at least one project node.');
  if (input.nodes.length > MAX_NODES || input.rings.length > MAX_RINGS || input.edges.length > MAX_EDGES) {
    fail('Graph limit: ' + MAX_NODES + ' nodes, ' + MAX_RINGS + ' rings and ' + MAX_EDGES + ' edges.');
  }

  const ringIds = new Set<string>(), ids = new Set<string>();
  const rings: RingDefinition[] = Array.from(input.rings, (ring, index) => {
    if (!isObject(ring)) fail('Ring ' + (index + 1) + ' must be an object.');
    const id = string(ring.id, 'Ring ID', 128, true);
    if (ringIds.has(id)) fail('Duplicate ring ID: ' + id);
    if (typeof ring.radius !== 'number' || !Number.isFinite(ring.radius) || ring.radius < 0 || ring.radius > MAX_COORDINATE) {
      fail('Ring ' + id + ' must have a finite radius between 0 and ' + MAX_COORDINATE + '.');
    }
    ringIds.add(id);
    return { id, label: string(ring.label, 'Ring label', 200, true), radius: ring.radius,
      ...(ring.color !== undefined ? { color: string(ring.color, 'Ring color', 64) } : {}) };
  });
  const clusters = new Map<string, { count: number; ringId?: string }>();
  let manualPositions = 0;
  const nodes: ProjectNode[] = Array.from(input.nodes, (node, index) => {
    if (!isObject(node)) fail('Project ' + (index + 1) + ' must be an object.');
    const id = string(node.id, 'Project ID', 128, true);
    if (ids.has(id)) fail('Duplicate project ID: ' + id);
    const title = string(node.title, 'Project title', 200, true);
    if (node.status !== 'completed' && node.status !== 'in-progress') fail('Invalid status for ' + title + '. Use completed or in-progress.');
    if (!Array.isArray(node.technologies) || node.technologies.length > 50) fail('Technologies for ' + title + ' must be an array of up to 50 strings.');
    const technologies = Array.from(node.technologies, tech => string(tech, 'Technology', 120));
    const result: ProjectNode = {
      id, title, status: node.status, technologies,
      category: string(node.category, 'Category for ' + title, 80, true),
      description: string(node.description, 'Description for ' + title, 12000),
      role: string(node.role, 'Role for ' + title, 256),
    };
    if (node.ringId !== undefined) {
      if (typeof node.ringId !== 'string' || !ringIds.has(node.ringId)) fail('Unknown ring for ' + title + '.');
      result.ringId = node.ringId;
    }
    if (node.position !== undefined) {
      if (!Array.isArray(node.position) || node.position.length !== 3 || !Array.from(node.position).every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= MAX_COORDINATE)) {
        fail('Invalid position for ' + title + '. Use three finite coordinates between -' + MAX_COORDINATE + ' and ' + MAX_COORDINATE + '.');
      }
      result.position = [...node.position] as Vec3Tuple;
      manualPositions++;
    }
    if (node.cluster !== undefined) {
      const cluster = string(node.cluster, 'Cluster for ' + title, 128, true);
      const existing = clusters.get(cluster);
      if (existing && existing.ringId !== result.ringId) fail('Cluster ' + cluster + ' must use the same ring for all modules.');
      const count = (existing?.count ?? 0) + 1;
      if (count > MAX_CLUSTER) fail('Cluster ' + cluster + ' has more than ' + MAX_CLUSTER + ' modules.');
      clusters.set(cluster, { count, ringId: result.ringId });
      result.cluster = cluster;
    }
    if (node.glyph !== undefined) result.glyph = string(node.glyph, 'Glyph for ' + title, 16);
    if (node.featured !== undefined) {
      if (typeof node.featured !== 'boolean') fail('Featured for ' + title + ' must be true or false.');
      result.featured = node.featured;
    }
    for (const key of ['githubUrl', 'liveUrl', 'imageUrl'] as const) if (node[key] !== undefined) {
      if (!safeUrl(node[key])) fail('Use an HTTP or HTTPS URL for ' + title + '.');
      result[key] = node[key];
    }
    ids.add(id);
    return result;
  });
  // Each manually positioned node may introduce its own polar routing track.
  if ((rings.length + manualPositions + 2) * (nodes.length + 12) > 3000) {
    fail('This graph has too many independent routing tracks. Use fewer manual positions or rings.');
  }

  const pairs = new Set<string>();
  const edges: ProjectEdge[] = Array.from(input.edges, (edge, index) => {
    if (!isObject(edge) || typeof edge.from !== 'string' || typeof edge.to !== 'string' || !ids.has(edge.from) || !ids.has(edge.to) || edge.from === edge.to) {
      fail('Edge ' + (index + 1) + ' must connect two existing, different project IDs.');
    }
    const pair = JSON.stringify([edge.from, edge.to].sort());
    if (pairs.has(pair)) fail('Duplicate edge: ' + edge.from + ' → ' + edge.to);
    pairs.add(pair);
    const result: ProjectEdge = { from: edge.from, to: edge.to };
    if (edge.via !== undefined) {
      if (!Array.isArray(edge.via) || edge.via.length > MAX_NODES || !Array.from(edge.via).every(id => typeof id === 'string' && ids.has(id))) {
        fail('An edge references an unknown or invalid visual waypoint.');
      }
      result.via = [...edge.via];
    }
    if (edge.label !== undefined) result.label = string(edge.label, 'Edge label', 256);
    return result;
  });
  return { rings, nodes, edges };
}

export function parseProjectJson(text: string): ProjectGraphData {
  if (typeof text !== 'string') fail('Provide JSON text.');
  if (text.length > MAX_JSON_BYTES || new TextEncoder().encode(text).length > MAX_JSON_BYTES) fail('JSON must be no larger than 5 MB.');
  let input: unknown;
  try { input = JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch { fail('Invalid JSON. Check the syntax and try again.'); }
  return validateProjectData(input);
}

export function serializeProjectJson(data: unknown): string {
  const text = JSON.stringify(validateProjectData(data), null, 2) + '\n';
  if (new TextEncoder().encode(text).length > MAX_JSON_BYTES) fail('JSON must be no larger than 5 MB.');
  return text;
}

/** Enforce the same size limit for remote src imports, including chunked responses. */
export async function readProjectResponse(response: Response): Promise<ProjectGraphData> {
  if (Number(response.headers.get('content-length')) > MAX_JSON_BYTES) fail('JSON must be no larger than 5 MB.');
  if (!response.body) return parseProjectJson(await response.text());
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0, text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_JSON_BYTES) {
        await reader.cancel();
        fail('JSON must be no larger than 5 MB.');
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return parseProjectJson(text);
  } finally { reader.releaseLock(); }
}
