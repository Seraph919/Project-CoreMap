import { computeGraphLayout, filterValidEdges, resolveGraphRings } from './layout';
import { ProjectGraphScene } from './scene';
import type { ProjectGraphData, ProjectSelectEventDetail } from './types';
import { ProjectGraphUI } from './ui';

/** Embeddable, dependency-driven Astrolabe project graph. */
export class ProjectGraphElement extends HTMLElement {
  public static get observedAttributes(): string[] { return ['src']; }
  private readonly shadow = this.attachShadow({ mode: 'open' });
  private ui: ProjectGraphUI | null = null;
  private scene: ProjectGraphScene | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private intersectionObserver: IntersectionObserver | null = null;
  private fetchController: AbortController | null = null;
  private rawData: ProjectGraphData | null = null;
  private isMounted = false;

  public get data(): ProjectGraphData | null { return this.rawData; }
  public set data(value: ProjectGraphData | null) {
    this.rawData = value;
    if (this.isMounted && value) {
      this.fetchController?.abort();
      this.hydrateData(value);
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
    this.ui = new ProjectGraphUI(this.shadow, () => this.scene?.closeFocus());
    this.scene = new ProjectGraphScene(this.ui.stageEl, {
      onNodeSelect: project => {
        this.ui?.setSelectedProject(project);
        this.dispatchEvent(new CustomEvent<ProjectSelectEventDetail>('project-select', {
          detail: { project }, bubbles: true, composed: true,
        }));
      },
      getDetailsInsets: () => this.ui?.getDetailsInsets() ?? { left: 0, right: 0, bottom: 0 },
    });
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
    else this.ui.setStatus('Provide project data to display the graph.');
  }

  public attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (this.isMounted && name === 'src' && oldValue !== newValue && newValue) void this.loadFromSrc(newValue);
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
      const data = await response.json() as ProjectGraphData;
      if (controller.signal.aborted) return;
      this.rawData = data;
      this.hydrateData(data);
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error('[project-graph]', error);
      this.ui?.setStatus('Unable to load project data.');
    }
  }

  private hydrateData(data: ProjectGraphData): void {
    if (!data || !Array.isArray(data.nodes)) {
      this.ui?.setStatus('Invalid project data.');
      return;
    }
    this.ui?.setStatus(null);
    const rings = resolveGraphRings(data);
    const nodes = computeGraphLayout(data, rings);
    this.scene?.setGraphData(rings, nodes, filterValidEdges(nodes, data.edges ?? []));
  }
}
