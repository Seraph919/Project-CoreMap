import { computeGraphLayout, filterValidEdges, resolveGraphRings } from './layout';
import { ProjectGraphScene } from './scene';
import { THEME_PRESETS, resolveThemeName } from './themes';
import type { GraphThemeName, ProjectGraphData, ProjectSelectEventDetail } from './types';
import { ProjectGraphUI } from './ui';
import { readProjectResponse, validateProjectData } from './data';

/** Embeddable, dependency-driven project graph with switchable visual themes. */
export class ProjectGraphElement extends HTMLElement {
  public static get observedAttributes(): string[] { return ['src', 'theme']; }
  private readonly shadow = this.attachShadow({ mode: 'open' });
  private ui: ProjectGraphUI | null = null;
  private scene: ProjectGraphScene | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private intersectionObserver: IntersectionObserver | null = null;
  private fetchController: AbortController | null = null;
  private rawData: ProjectGraphData | null = null;
  private activeTheme: GraphThemeName = 'astrolabe';
  private isMounted = false;
  private lastError: string | null = null;

  public get theme(): GraphThemeName { return this.activeTheme; }
  public set theme(value: GraphThemeName) {
    const next = resolveThemeName(value);
    if (this.getAttribute('theme') !== next) this.setAttribute('theme', next);
    else this.applyTheme(next);
  }

  public get data(): ProjectGraphData | null { return this.rawData; }
  public set data(value: ProjectGraphData | null) {
    if (value === null) {
      this.fetchController?.abort();
      this.rawData = null;
      return;
    }
    try {
      const valid = validateProjectData(value);
      this.fetchController?.abort();
      if (this.isMounted && this.scene) this.hydrateData(valid);
      else {
        this.rawData = valid;
        this.lastError = null;
      }
    } catch (error) {
      this.reportError(error);
    }
  }

  public focusProject(projectId: string): void { this.scene?.focusNode(projectId); }
  public resetView(): void { this.scene?.resetFocus(); }

  private readonly handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      this.scene?.closeFocus();
      this.scene?.setInteractiveZoom(false);
    }
  };
  private readonly handleOutsidePointerDown = (event: PointerEvent) => {
    if (!event.composedPath().includes(this)) {
      this.scene?.closeFocus();
      this.scene?.setInteractiveZoom(false);
    }
  };

  public connectedCallback(): void {
    if (this.isMounted) return;
    this.isMounted = true;
    this.activeTheme = resolveThemeName(this.getAttribute('theme'));
    this.ui = new ProjectGraphUI(this.shadow, () => this.scene?.closeFocus());
    this.ui.setTheme(this.activeTheme);
    try {
      this.scene = new ProjectGraphScene(this.ui.stageEl, {
        onNodeSelect: project => {
          this.ui?.setSelectedProject(project);
          this.dispatchEvent(new CustomEvent<ProjectSelectEventDetail>('project-select', {
            detail: { project }, bubbles: true, composed: true,
          }));
        },
        getDetailsInsets: () => this.ui?.getDetailsInsets() ?? { left: 0, right: 0, bottom: 0 },
      });
      this.scene.setTheme(this.activeTheme);
    } catch (error) {
      console.error('[project-graph]', error);
      this.reportError(new Error('Unable to initialize the graph. WebGL may be unavailable.'));
      return;
    }
    this.resizeObserver = new ResizeObserver(entries => {
      const rect = entries[0]?.contentRect;
      if (rect) this.scene?.resize(rect.width, rect.height);
    });
    this.resizeObserver.observe(this.ui.stageEl);
    this.intersectionObserver = new IntersectionObserver(entries => {
      this.scene?.setPaused(!entries[0]?.isIntersecting);
    }, { threshold: .02 });
    this.intersectionObserver.observe(this);
    window.addEventListener('keydown', this.handleKeyDown);
    document.addEventListener('pointerdown', this.handleOutsidePointerDown);
    if (this.rawData) this.hydrateData(this.rawData);
    else if (this.getAttribute('src')) void this.loadFromSrc(this.getAttribute('src')!);
    else this.ui.setStatus(this.lastError ?? 'Provide project data to display the graph.');
  }

  public attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (oldValue === newValue) return;
    if (name === 'theme') {
      this.applyTheme(resolveThemeName(newValue));
      return;
    }
    if (this.isMounted && name === 'src' && newValue) void this.loadFromSrc(newValue);
  }

  private applyTheme(next: GraphThemeName): void {
    const layoutChanged = THEME_PRESETS[next].layout !== THEME_PRESETS[this.activeTheme].layout;
    this.activeTheme = next;
    this.ui?.setTheme(next);
    this.scene?.setTheme(next);
    if (this.isMounted && this.rawData) {
      if (layoutChanged) this.scene?.resetFocus(true);
      this.hydrateData(this.rawData);
    }
  }

  public disconnectedCallback(): void {
    this.isMounted = false;
    this.fetchController?.abort();
    this.fetchController = null;
    this.resizeObserver?.disconnect();
    this.intersectionObserver?.disconnect();
    window.removeEventListener('keydown', this.handleKeyDown);
    document.removeEventListener('pointerdown', this.handleOutsidePointerDown);
    this.scene?.dispose();
    this.scene = null;
    this.ui?.dispose();
    this.ui = null;
  }

  private async loadFromSrc(url: string): Promise<void> {
    this.fetchController?.abort();
    const controller = new AbortController();
    this.fetchController = controller;
    this.ui?.setStatus('Loading projects…');
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const data = await readProjectResponse(response);
      if (controller.signal.aborted) return;
      this.hydrateData(data);
    } catch (error) {
      if (controller.signal.aborted) return;
      this.reportError(error);
    }
  }

  private reportError(error: unknown): void {
    const message = error instanceof Error ? error.message : 'Invalid project data.';
    this.lastError = message;
    this.ui?.setStatus(message);
    this.dispatchEvent(new CustomEvent('project-graph-error', { detail: { message }, bubbles: true, composed: true }));
  }

  private hydrateData(data: ProjectGraphData): void {
    // Validate and compute before replacing the currently displayed data.
    try {
      const rings = resolveGraphRings(data);
      const layout = THEME_PRESETS[this.activeTheme].layout;
      const nodes = computeGraphLayout(data, rings, layout);
      this.scene?.setGraphData(rings, nodes, filterValidEdges(nodes, data.edges));
      this.rawData = data;
      this.lastError = null;
      this.ui?.setStatus(null);
    } catch (error) {
      console.error('[project-graph]', error);
      // A rendering failure must not poison the last successfully loaded data.
      if (this.rawData && this.rawData !== data) {
        try {
          const rings = resolveGraphRings(this.rawData);
          const layout = THEME_PRESETS[this.activeTheme].layout;
          const nodes = computeGraphLayout(this.rawData, rings, layout);
          this.scene?.setGraphData(rings, nodes, filterValidEdges(nodes, this.rawData.edges));
        } catch { /* The error below remains visible if WebGL itself failed. */ }
      }
      this.reportError(new Error('Unable to render this project graph. Check the project data or browser WebGL support.'));
    }
  }
}
