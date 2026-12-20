/**
 * Public TypeScript interfaces for the `<project-graph>` Web Component
 * and its `projects.json` data schema.
 */

export type Vec3Tuple = [number, number, number];

export type ProjectStatus = 'completed' | 'in-progress';

export type ProjectCategory = 'core' | 'personal' | (string & {});

export type GraphViewMode = 'graph' | 'list';

/**
 * Concentric orbital ring rendered in the XZ plane for core/progression tiers.
 */
export interface RingDefinition {
  /** Unique ring identifier referenced by `ProjectNode.ringId`. */
  id: string;
  /** Human-readable label (e.g., "Rank 00 · Foundations"). */
  label: string;
  /** World-space radius of the ring in the XZ plane. */
  radius: number;
  /** Optional CSS hex tint for this ring's bronze engraving. */
  color?: string;
}

/**
 * A single project node in the 3D constellation and list view.
 */
export interface ProjectNode {
  /** Unique identifier referenced by `ProjectEdge.from` / `to`. */
  id: string;
  /** Display title of the project. */
  title: string;
  /** Category slug (e.g., "core", "personal", "freelance", "hackathon"). */
  category: ProjectCategory;
  /** Optional ring ID placing this node on a concentric XZ ring. */
  ringId?: string;
  /** Optional manual 3D coordinates `[x, y, z]`; auto-computed when omitted. */
  position?: Vec3Tuple;
  /** Completion status affecting 3D node geometry and badge styling. */
  status: ProjectStatus;
  /** Developer's role on the project (e.g., "Solo Developer", "Frontend Lead"). */
  role: string;
  /** Concise project summary shown in the drawer and list card. */
  description: string;
  /** Technology stack tags used for pills and dropdown filtering. */
  technologies: string[];
  /** Optional repository URL (opens in a new tab). */
  githubUrl?: string;
  /** Optional live deployment URL (button rendered only when provided). */
  liveUrl?: string;
  /** Optional preview image URL displayed in the details drawer. */
  imageUrl?: string;
  /** Marks standout projects with a larger, ornate jewel socket. */
  featured?: boolean;
}

/**
 * Directed or associative connection between two project nodes.
 */
export interface ProjectEdge {
  /** Source project `id`. */
  from: string;
  /** Target project `id`. */
  to: string;
  /** Optional relationship label (e.g., "C -> Graphics", "Shared Stack"). */
  label?: string;
}

/**
 * Root JSON structure loaded via `src` or passed directly to `.data`.
 */
export interface ProjectGraphData {
  rings: RingDefinition[];
  nodes: ProjectNode[];
  edges: ProjectEdge[];
}

/**
 * Node enriched with resolved deterministic 3D coordinates and graph metadata.
 */
export interface ComputedNode extends ProjectNode {
  computedPosition: Vec3Tuple;
  /** Normalized category key for case-insensitive filtering. */
  normalizedCategory: string;
  /** IDs of directly connected neighbor nodes. */
  neighbors: string[];
}

/**
 * Active UI filter criteria shared between the 3D scene and List view.
 */
export interface FilterState {
  query: string;
  category: string; // 'all' or normalized category string
  technology: string; // 'all' or exact technology string
}

/**
 * Visual theme tokens passed into the 3D scene and Shadow DOM CSS variables.
 */
export type GraphThemeName = 'astrolabe' | 'rpg' | 'holy-graph' | 'cyber' | 'minimal';

export interface GraphTheme {
  name: GraphThemeName;
  accentColor: string;
  bgColor: string;
  transparent: boolean;
}

/**
 * Detail payload dispatched on the `project-select` CustomEvent.
 */
export interface ProjectSelectEventDetail {
  project: ProjectNode | null;
}
