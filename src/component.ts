import {
  computeGraphLayout,
  filterValidEdges,
  matchesFilter,
  resolveGraphRings,
} from './layout';
import { ProjectGraphScene } from './scene';
import type {
  ComputedNode,
  FilterState,
  GraphTheme,
  GraphViewMode,
  ProjectGraphData,
  ProjectSelectEventDetail,
} from './types';
import { ProjectGraphUI } from './ui';

import { resolveThemeName, THEME_PRESETS } from './themes';

/**
 * Framework-agnostic `<project-graph>` Custom Element powered by Shadow DOM,
 * Three.js, ResizeObserver, and IntersectionObserver.
 */
export class ProjectGraphElement extends HTMLElement {
  public static get observedAttributes(): string[] {
    return ['src', 'theme', 'accent-color', 'bg-color', 'transparent', 'initial-view'];
  }

  private readonly shadow: ShadowRoot;
  private ui: ProjectGraphUI | null = null;
  private scene: ProjectGraphScene | null = null;

  private resizeObserver: ResizeObserver | null = null;
  private intersectionObserver: IntersectionObserver | null = null;
  private fetchController: AbortController | null = null;

  private rawData: ProjectGraphData | null = null;
  private computedNodes: ComputedNode[] = [];
  private activeFilter: FilterState = {
    query: '',
    category: 'all',
    technology: 'all',
  };
  private viewMode: GraphViewMode = 'graph';
  private isVisible = true;
  private isMounted = false;
  private hasSelectedNode = false;

  private readonly handleKeyDownBound: (e: KeyboardEvent) => void;
  private readonly handleDocumentPointerDownBound: (e: PointerEvent) => void;

  constructor() {
    super();
    this.shadow = this.attachShadow({ mode: 'open' });
    this.handleKeyDownBound = this.handleKeyDown.bind(this);
    this.handleDocumentPointerDownBound =
      this.handleDocumentPointerDown.bind(this);
  }

  /**
   * Programmatic data property for passing JSON directly in JS/React/Vue/Astro.
   */
  public get data(): ProjectGraphData | null {
    return this.rawData;
  }

  public set data(value: ProjectGraphData | null) {
    this.rawData = value;
    if (this.isMounted && value) {
      this.fetchController?.abort();
      this.hydrateData(value);
    }
  }

  /**
   * Programmatically switches between `"graph"` and `"list"` views.
   */
  public setView(mode: GraphViewMode): void {
    if (mode === 'list' && this.viewMode === 'graph') {
      this.scene?.closeFocus(true, false);
      this.scene?.setInteractiveZoom(false);
    }
    this.viewMode = mode;
    this.ui?.setView(mode);
    this.syncPauseState();
  }

  /**
   * Programmatically focuses a project node by its `id`.
   */
  public focusProject(projectId: string): void {
    if (this.viewMode !== 'graph') {
      this.setView('graph');
    }
    this.scene?.focusNode(projectId, true);
  }

  /**
   * Resets camera focus and closes the details drawer.
   */
  public resetView(): void {
    this.scene?.resetFocus(true);
    this.ui?.setSelectedProject(null);
  }

  public connectedCallback(): void {
    if (this.isMounted) return;
    this.isMounted = true;

    const theme = this.readTheme();
    this.viewMode =
      this.getAttribute('initial-view') === 'list' ? 'list' : 'graph';

    this.ui = new ProjectGraphUI(this.shadow, {
      onFilterChange: (filter) => this.handleFilterChange(filter),
      onViewChange: (view) => this.setView(view),
      onCloseDrawer: () => this.scene?.closeFocus(true),
      onResetCamera: () => this.resetView(),
      onZoomCamera: (factor) => this.scene?.zoomBy(factor),
      onFocusFromList: (nodeId) => this.focusProject(nodeId),
    });
    this.ui.setTheme(theme);
    this.ui.setView(this.viewMode);

    this.scene = new ProjectGraphScene(this.ui.stageEl, theme, {
      onNodeSelect: (node) => {
        this.hasSelectedNode = node !== null;
        this.ui?.setSelectedProject(node);
        this.dispatchEvent(
          new CustomEvent<ProjectSelectEventDetail>('project-select', {
            detail: { project: node },
            bubbles: true,
            composed: true,
          }),
        );
      },
      onInteractiveZoomChange: (enabled) => {
        this.ui?.setInteractiveZoomHint(enabled);
      },
    });

    // Fit any parent container cleanly via ResizeObserver
    this.resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      this.scene?.resize(width, height);
    });
    this.resizeObserver.observe(this.ui.stageEl);

    // Pause WebGL rendering automatically when scrolled off-screen
    this.intersectionObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        this.isVisible = entry ? entry.isIntersecting : true;
        this.syncPauseState();
      },
      { threshold: 0.02 },
    );
    this.intersectionObserver.observe(this);

    window.addEventListener('keydown', this.handleKeyDownBound);
    document.addEventListener(
      'pointerdown',
      this.handleDocumentPointerDownBound,
    );

    if (this.rawData) {
      this.hydrateData(this.rawData);
    } else {
      const src = this.getAttribute('src');
      if (src) {
        void this.loadFromSrc(src);
      } else {
        this.ui.setStatus('Provide a src attribute or set .data to render projects.');
      }
    }

    this.syncPauseState();
  }

  public attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    if (!this.isMounted || oldValue === newValue) return;

    if (name === 'src' && newValue) {
      void this.loadFromSrc(newValue);
    } else if (
      name === 'theme' ||
      name === 'accent-color' ||
      name === 'bg-color' ||
      name === 'transparent'
    ) {
      const theme = this.readTheme();
      this.ui?.setTheme(theme);
      this.scene?.setTheme(theme);
      if (this.rawData && name === 'theme') this.hydrateData(this.rawData);
    } else if (name === 'initial-view') {
      this.setView(newValue === 'list' ? 'list' : 'graph');
    }
  }

  public disconnectedCallback(): void {
    if (!this.isMounted) return;
    this.isMounted = false;
    this.hasSelectedNode = false;

    this.fetchController?.abort();
    this.fetchController = null;

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    this.intersectionObserver?.disconnect();
    this.intersectionObserver = null;

    window.removeEventListener('keydown', this.handleKeyDownBound);
    document.removeEventListener(
      'pointerdown',
      this.handleDocumentPointerDownBound,
    );

    this.scene?.dispose();
    this.scene = null;

    this.ui?.dispose();
    this.ui = null;
  }

  // ---------------------------------------------------------------------------
  // Internal lifecycle & state helpers
  // ---------------------------------------------------------------------------

  private readTheme(): GraphTheme {
    const name = resolveThemeName(this.getAttribute('theme'));
    const preset = THEME_PRESETS[name];
    return {
      name,
      accentColor: this.getAttribute('accent-color')?.trim() || preset.accent,
      bgColor: this.getAttribute('bg-color')?.trim() || preset.background,
      transparent: this.hasAttribute('transparent'),
    };
  }

  private syncPauseState(): void {
    const shouldPause = !this.isVisible || this.viewMode !== 'graph';
    this.scene?.setPaused(shouldPause);
  }

  private async loadFromSrc(url: string): Promise<void> {
    this.fetchController?.abort();
    this.fetchController = new AbortController();
    this.ui?.setStatus('Loading project constellation...');

    try {
      const response = await fetch(url, {
        signal: this.fetchController.signal,
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} while loading ${url}`);
      }
      const json = (await response.json()) as ProjectGraphData;
      this.rawData = json;
      this.hydrateData(json);
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      console.error('[project-graph] Failed to load data:', err);
      this.ui?.setStatus(
        'Unable to load project data. Check the `src` URL or JSON format.',
      );
    }
  }

  private hydrateData(data: ProjectGraphData): void {
    if (!data || !Array.isArray(data.nodes)) {
      this.ui?.setStatus('Invalid project data: expected a `nodes` array.');
      return;
    }

    this.ui?.setStatus(null);
    const layout = THEME_PRESETS[this.readTheme().name].layout;
    const layoutRings = resolveGraphRings(data, layout);
    this.computedNodes = computeGraphLayout(data, layoutRings, layout);
    const validEdges = filterValidEdges(this.computedNodes, data.edges ?? []);

    this.scene?.setGraphData(layoutRings, this.computedNodes, validEdges);
    this.ui?.setNodes(this.computedNodes);
    this.handleFilterChange(this.activeFilter);
  }

  private handleFilterChange(filter: FilterState): void {
    this.activeFilter = filter;
    const isFilterActive =
      filter.query.trim().length > 0 ||
      filter.category !== 'all' ||
      filter.technology !== 'all';

    const matched = this.computedNodes.filter((node) =>
      matchesFilter(node, filter),
    );
    const matchedIds = new Set(matched.map((n) => n.id));

    this.scene?.applyFilter(matchedIds, isFilterActive);
    this.ui?.updateFilteredNodes(matched);
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    if (this.hasSelectedNode) this.scene?.closeFocus(true);
    this.scene?.setInteractiveZoom(false);
  }

  private handleDocumentPointerDown(event: PointerEvent): void {
    // Release scroll-zoom when clicking anywhere outside `<project-graph>`
    const path = event.composedPath();
    if (!path.includes(this)) {
      this.scene?.setInteractiveZoom(false);
    }
  }
}
