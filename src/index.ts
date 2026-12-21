import { ProjectGraphElement } from './component';

export { ProjectGraphElement };
export { computeGraphLayout, formatCategoryLabel } from './layout';
export { validateProjectData, parseProjectJson, serializeProjectJson } from './data';
export { THEME_LIST, THEME_PRESETS, resolveThemeName } from './themes';
export type {
  ComputedNode,
  GraphThemeName,
  ProjectCategory,
  ProjectEdge,
  ProjectGraphData,
  ProjectNode,
  ProjectSelectEventDetail,
  ProjectStatus,
  RingDefinition,
  Vec3Tuple,
} from './types';

const TAG_NAME = 'project-graph';

/**
 * Registers the `<project-graph>` custom element if not already defined.
 * Safe to call in SSR environments (no-op when `customElements` is absent).
 */
export function registerProjectGraph(tagName: string = TAG_NAME): void {
  if (typeof window !== 'undefined' && 'customElements' in window) {
    if (!window.customElements.get(tagName)) {
      window.customElements.define(tagName, ProjectGraphElement);
    }
  }
}

// Auto-register on module import for zero-config script/CDN usage.
registerProjectGraph();

declare global {
  interface HTMLElementTagNameMap {
    'project-graph': ProjectGraphElement;
  }
}
