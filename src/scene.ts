import * as THREE from 'three';
import { THEME_PRESETS, themeCategoryColor } from './themes';
import { countProjects } from './layout';
import { drawThemeGuides, flatSocket, buildProjectNetwork, buildSpiderWebNetwork, sampleRoute, routeRibbon, type ProjectRouting } from './theme-geometry';
import { fitViewport, panViewport, zoomViewport, focusViewport, interpolateViewport, insetViewSize, offsetViewport } from './viewport';
import type { Viewport, ViewInsets } from './viewport';
import {
  CSS2DObject,
  CSS2DRenderer,
} from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type {
  ComputedNode,
  GraphThemeName,
  ProjectEdge,
  RingDefinition,
} from './types';

export interface SceneCallbacks {
  onNodeSelect: (node: ComputedNode | null) => void;
  getDetailsInsets: () => ViewInsets;
}

interface NodeVisual {
  data: ComputedNode;
  group: THREE.Group;
  coreMaterial: THREE.MeshBasicMaterial;
  coreColor: THREE.Color;
  socketMaterials: (THREE.MeshBasicMaterial)[];
  haloMaterial: THREE.SpriteMaterial;
  accentRingMaterial: THREE.MeshBasicMaterial;
  targetGlow: number;
  currentGlow: number;
  phase: number;
  labelObject: CSS2DObject;
  labelEl: HTMLButtonElement;
  labelWidth: number;
  labelHeight: number;
  baseColor: THREE.Color;
  baseScale: number;
  targetScale: number;
  targetOpacity: number;
  currentOpacity: number;
}

interface EdgeVisual {
  routeId: string;
  material: THREE.LineBasicMaterial | THREE.MeshBasicMaterial;
  baseOpacity: number;
  targetOpacity: number;
}

interface ActiveRouteVisual {
  curve: THREE.Curve<THREE.Vector3>;
  beam: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  haze: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  shimmer: THREE.Sprite;
  length: number;
}

type TweenKind = 'focus' | 'restore' | 'overview' | 'zoom';

interface CameraTween {
  kind: TweenKind;
  from: Viewport;
  to: Viewport;
  elapsed: number;
  duration: number;
}

interface DragPoint {
  x: number;
  y: number;
}

/**
 * Encapsulates the Three.js WebGL scene, CSS2DRenderer labels, orthographic map navigation,
 * raycasting, scroll-hijack prevention, smooth camera focusing, and GPU disposal.
 */
export class ProjectGraphScene {
  private readonly container: HTMLElement;
  private readonly callbacks: SceneCallbacks;
  private theme: GraphThemeName = 'astrolabe';

  private readonly scene: THREE.Scene;
  private readonly camera: THREE.OrthographicCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly labelRenderer: CSS2DRenderer;

  private readonly graphRoot = new THREE.Group();
  private readonly ringsGroup = new THREE.Group();
  private readonly edgesGroup = new THREE.Group();
  private readonly nodesGroup = new THREE.Group();
  private starField: THREE.Points | null = null;
  private readonly framingPoints: THREE.Vector3[] = [];
  private readonly projection = new THREE.Vector3();
  private counter: CSS2DObject | null = null;
  private readonly clusterLabels: { label: CSS2DObject; members: string[] }[] = [];
  private rootId: string | null = null;
  private routeIds = new Set<string>();
  private routing: ProjectRouting | null = null;
  private activeRoute: ActiveRouteVisual | null = null;
  private activeRouteId: string | null = null;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly pickTargets: THREE.Object3D[] = [];
  private readonly nodeVisuals = new Map<string, NodeVisual>();
  private readonly edgeVisuals: EdgeVisual[] = [];

  private glowTexture: THREE.CanvasTexture | null = null;
  private readonly disposableResources: Array<{ dispose: () => void }> = [];

  private hoveredNodeId: string | null = null;
  private selectedNodeId: string | null = null;

  private viewport: Viewport = { x: 0, y: 0, zoom: 1 };
  private overviewViewport: Viewport = { x: 0, y: 0, zoom: 1 };
  private savedViewport: Viewport | null = null;
  private viewWidth = 1;
  private viewHeight = 1;
  private cameraHeight = 100;
  private minZoom = .05;
  private maxZoom = 100;
  private cameraTween: CameraTween | null = null;

  private rafId: number | null = null;
  private isPaused = false;
  private isDisposed = false;
  private interactiveZoom = false;
  private readonly pointers = new Map<number, DragPoint>();
  private pointerDownPos: DragPoint | null = null;
  private dragged = false;
  private animationTime = 0;
  private clock = new THREE.Clock();
  private reducedMotion = false;

  // Bound event listeners for clean teardown
  private readonly handlePointerMoveBound: (e: PointerEvent) => void;
  private readonly handlePointerDownBound: (e: PointerEvent) => void;
  private readonly handlePointerUpBound: (e: PointerEvent) => void;
  private readonly handlePointerLeaveBound: () => void;
  private readonly handleWheelBound: (e: WheelEvent) => void;
  private readonly handlePointerCancelBound: (e: PointerEvent) => void;

  constructor(
    container: HTMLElement,
    callbacks: SceneCallbacks,
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.scene = new THREE.Scene();
    this.applySceneBackground();

    this.viewWidth = width;
    this.viewHeight = height;
    this.camera = new THREE.OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, .1, 400);
    // Positive world X points right; positive world Z points down. No rotation controls.
    this.camera.up.set(0, 0, -1);
    this.applyViewport(this.viewport);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true, // The host supplies the translucent glass background.
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(width, height, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.applySceneBackground();
    this.renderer.domElement.style.cursor = 'grab';
    this.renderer.domElement.style.touchAction = 'pan-y';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    this.container.appendChild(this.renderer.domElement);

    // CSS2DRenderer inside Shadow DOM for crisp, DPI-independent floating labels
    this.labelRenderer = new CSS2DRenderer();
    this.labelRenderer.setSize(width, height);
    this.labelRenderer.domElement.style.position = 'absolute';
    this.labelRenderer.domElement.style.inset = '0';
    this.labelRenderer.domElement.style.pointerEvents = 'none';
    this.labelRenderer.domElement.style.overflow = 'hidden';
    this.container.appendChild(this.labelRenderer.domElement);

    this.ringsGroup.renderOrder = 0;
    this.edgesGroup.renderOrder = 1;
    this.nodesGroup.renderOrder = 3;
    this.graphRoot.add(this.ringsGroup, this.edgesGroup, this.nodesGroup);
    this.scene.add(this.graphRoot);

    this.glowTexture = this.createGlowTexture();
    this.createAmbientDust();

    this.handlePointerMoveBound = this.handlePointerMove.bind(this);
    this.handlePointerDownBound = this.handlePointerDown.bind(this);
    this.handlePointerUpBound = this.handlePointerUp.bind(this);
    this.handlePointerLeaveBound = this.handlePointerLeave.bind(this);
    this.handleWheelBound = this.handleWheel.bind(this);
    this.handlePointerCancelBound = this.handlePointerCancel.bind(this);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointermove', this.handlePointerMoveBound);
    canvas.addEventListener('pointerdown', this.handlePointerDownBound);
    canvas.addEventListener('pointerup', this.handlePointerUpBound);
    canvas.addEventListener('pointerleave', this.handlePointerLeaveBound);
    canvas.addEventListener('pointercancel', this.handlePointerCancelBound);
    canvas.addEventListener('lostpointercapture', this.handlePointerCancelBound);
    this.container.addEventListener('wheel', this.handleWheelBound, { passive: false });

    this.startLoop();
  }

  public setTheme(theme: GraphThemeName): void {
    this.theme = theme;
    const preset = THEME_PRESETS[theme];
    if (this.starField) {
      const mat = this.starField.material as THREE.PointsMaterial;
      mat.color.set(preset.guide);
      mat.opacity = preset.dust;
      this.starField.visible = preset.dust > 0;
    }
  }

  /**
   * Rebuilds all edges and project nodes from freshly computed layout data.
   */
  public setGraphData(
    rings: RingDefinition[],
    nodes: ComputedNode[],
    edges: ProjectEdge[],
  ): void {
    const preset = THEME_PRESETS[this.theme];
    const isFan = preset.layout === 'fan';
    const routing = isFan ? buildProjectNetwork(nodes, edges, 'fan') : buildSpiderWebNetwork(nodes, edges, rings);
    const previousSelection = this.selectedNodeId;
    const hadGraph = this.framingPoints.length > 0;
    const wasOverview = this.isAtOverview();
    const previousTween = this.cameraTween;
    this.clearGraphEntities();

    this.framingPoints.length = 0;
    const maxRing = Math.max(4, ...rings.map(ring => ring.radius));
    const outer = Math.max(maxRing + 2.4, ...nodes.map(node => Math.hypot(node.computedPosition[0], node.computedPosition[2]) + 2.3));
    const maxZ = Math.max(0, ...nodes.map(node => node.computedPosition[2])) + 1.15;
    const ringIds = new Set(rings.map(ring => ring.id));
    const outerTracks = [...new Set(nodes.filter(node => (!node.ringId || !ringIds.has(node.ringId)) && !node.position)
      .map(node => Math.round(Math.hypot(node.computedPosition[0], node.computedPosition[2]) * 10) / 10))]
      .filter(radius => radius > maxRing + .5);
    const tracks = [...rings, ...outerTracks.map(radius => ({ id: 'outer-' + radius, label: '', radius }))];
    drawThemeGuides(this.ringsGroup, tracks, outer, maxZ, this.disposableResources, this.theme);
    if (!isFan) {
      this.framingPoints.push(
        new THREE.Vector3(-outer - 1.5, 0, -outer - 1.5),
        new THREE.Vector3(outer + 1.5, 0, outer + 1.5),
      );
    }
    this.cameraHeight = Math.max(100, ...nodes.map(node => node.computedPosition[1] + 20));
    this.camera.far = Math.max(400, this.cameraHeight - Math.min(0, ...nodes.map(node => node.computedPosition[1])) + 100);
    const root = nodes.find(node => node.id === 'libft') ?? nodes.find(node => Math.hypot(node.computedPosition[0], node.computedPosition[2]) < .1) ?? nodes[0];
    this.rootId = root?.id ?? null;
    if (root && isFan) {
      const el = document.createElement('div');
      el.className = 'pg-counter';
      const count = document.createElement('strong');
      count.textContent = String(countProjects(nodes));
      const label = document.createElement('span');
      label.textContent = 'Projects worked on';
      el.append(count, label);
      this.counter = new CSS2DObject(el);
      this.counter.position.set(...root.computedPosition);
      this.nodesGroup.add(this.counter);
      this.framingPoints.push(new THREE.Vector3(root.computedPosition[0], 0, root.computedPosition[2] + 8.2));
    }

    for (const node of nodes) {
      const [x, y, z] = node.computedPosition;
      this.framingPoints.push(new THREE.Vector3(x, y, z));
      const nodeHex = themeCategoryColor(this.theme, node.normalizedCategory);
      const baseColor = new THREE.Color(nodeHex);
      const central = node.id === this.rootId;
      const inProgress = node.status === 'in-progress';
      const group = new THREE.Group();
      group.position.set(x, y, z);
      const { coreMaterial, socketMaterials, accentRingMaterial } = flatSocket(group, node, baseColor, this.disposableResources, this.pickTargets, this.theme);
      const haloMaterial = new THREE.SpriteMaterial({
        map: this.glowTexture, color: baseColor, transparent: true, opacity: preset.glow * .26,
        depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      });
      const halo = new THREE.Sprite(haloMaterial);
      halo.position.y = .05;
      const haloSize = preset.glow > 0 ? (isFan ? 5.0 : 4.2) : 0.01;
      halo.scale.set(haloSize, haloSize, 1);
      halo.visible = preset.glow > 0;
      group.add(halo);
      this.disposableResources.push(haloMaterial);

      const labelEl = document.createElement('button');
      labelEl.type = 'button';
      labelEl.className = 'pg-node-label';
      labelEl.setAttribute('aria-label', node.title + ' · ' + (node.normalizedCategory === 'core' ? '42' : 'Personal') + (inProgress ? ' · In progress' : ''));
      if (node.featured) labelEl.classList.add('is-featured');
      if (inProgress) labelEl.classList.add('is-progress');
      labelEl.textContent = node.cluster ? node.glyph ?? node.title : node.title;
      labelEl.title = node.title + ' · ' + node.technologies.join(', ');
      labelEl.style.setProperty('--pg-node-color', nodeHex);
      labelEl.addEventListener('click', () => {
        this.setInteractiveZoom(true);
        this.focusNode(node.id);
      });
      labelEl.addEventListener('pointerenter', () => {
        this.hoveredNodeId = node.id;
        this.refreshVisualStates();
      });
      labelEl.addEventListener('pointerleave', () => this.handlePointerLeave());

      const labelObject = new CSS2DObject(labelEl);
      labelObject.position.set(0, .55, 0);
      group.add(labelObject);
      this.nodesGroup.add(group);
      const baseScale = node.cluster ? .60 : central ? 1.13 : node.featured ? 1.10 : 1;
      group.scale.setScalar(baseScale);
      const baseGlow = preset.glow * .24;
      this.nodeVisuals.set(node.id, {
        data: node, group, coreMaterial, coreColor: coreMaterial.color.clone(), socketMaterials, haloMaterial, accentRingMaterial,
        labelObject, labelEl, labelWidth: 0, labelHeight: 0, baseColor, baseScale,
        targetScale: baseScale, targetOpacity: 1, currentOpacity: 1,
        targetGlow: baseGlow, currentGlow: baseGlow, phase: this.nodeVisuals.size * 1.37,
      });
    }

    // Group captions identify the two compact module rosettes without repeating their names.
    const groups = new Map<string, ComputedNode[]>();
    for (const node of nodes) if (node.cluster) {
      const members = groups.get(node.cluster) ?? [];
      members.push(node);
      groups.set(node.cluster, members);
    }
    for (const [name, members] of groups) {
      const el = document.createElement('div');
      el.className = 'pg-cluster';
      el.textContent = name;
      const label = new CSS2DObject(el);
      members.forEach(node => label.position.add(new THREE.Vector3(...node.computedPosition)));
      label.position.divideScalar(members.length);
      this.nodesGroup.add(label);
      this.clusterLabels.push({ label, members: members.map(node => node.id) });
    }

    // Astrolabe: Jedi Fallen Order–style luminous planar tree ribbons + crisp corner/fork junction dots.
    // All other circular themes keep their exact thin spider-web lines untouched.
    this.routing = routing;
    if (isFan) {
      const juncKinds = new Map<string, { point: THREE.Vector3; kinds: Set<string>; deg: number }>();
      const noteEnd = (key: string, pt: THREE.Vector3, kind: string) => {
        const entry = juncKinds.get(key) ?? { point: pt.clone(), kinds: new Set<string>(), deg: 0 };
        entry.kinds.add(kind);
        entry.deg++;
        juncKinds.set(key, entry);
      };
      for (const { id, curve, kind, from, to } of this.routing.segments) {
        const points = sampleRoute(curve).map(p => p.clone().setY(-.30));
        const geo = routeRibbon(points, .068, true);
        const baseOpacity = .62;
        const material = new THREE.MeshBasicMaterial({
          color: '#cbd7e6',
          transparent: true,
          opacity: baseOpacity,
          depthWrite: false,
          toneMapped: false,
        });
        const mesh = new THREE.Mesh(geo, material);
        mesh.renderOrder = 1;
        this.edgesGroup.add(mesh);
        this.disposableResources.push(geo, material);
        this.edgeVisuals.push({ routeId: id, material, baseOpacity, targetOpacity: baseOpacity });
        noteEnd(from, curve.getPoint(0), kind);
        noteEnd(to, curve.getPoint(1), kind);
      }
      // Small crisp solid junction dots at every arc↔spoke corner and T-junction fork.
      const dotMat = new THREE.MeshBasicMaterial({
        color: '#e8eff7',
        transparent: true,
        opacity: .88,
        depthWrite: false,
        toneMapped: false,
      });
      this.disposableResources.push(dotMat);
      for (const entry of juncKinds.values()) {
        const isCorner = entry.kinds.size >= 2;
        const isFork = entry.deg >= 3;
        if (!isCorner && !isFork) continue;
        // Skip points that sit directly under a node center.
        const onNode = nodes.some(n => Math.hypot(n.computedPosition[0] - entry.point.x, n.computedPosition[2] - entry.point.z) < .85);
        if (onNode) continue;
        const r = isFork ? .19 : .14;
        const dotGeo = new THREE.CircleGeometry(r, 16);
        dotGeo.rotateX(-Math.PI / 2);
        const dot = new THREE.Mesh(dotGeo, dotMat);
        dot.position.set(entry.point.x, -.20, entry.point.z);
        dot.renderOrder = 3;
        this.edgesGroup.add(dot);
        this.disposableResources.push(dotGeo);
      }
    } else {
      const isCyber = preset.edgeStyle === 'circuit';
      for (const { id, curve } of this.routing.segments) {
        const points = sampleRoute(curve);
        const geo = new THREE.BufferGeometry().setFromPoints(points);
        const baseOpacity = this.theme === 'minimal' ? .46 : .40;
        const material = isCyber
          ? new THREE.LineDashedMaterial({ color: preset.idleEdge, transparent: true, opacity: baseOpacity, depthWrite: false, toneMapped: false, dashSize: .55, gapSize: .35 })
          : new THREE.LineBasicMaterial({ color: preset.idleEdge, transparent: true, opacity: baseOpacity, depthWrite: false, toneMapped: false });
        const line = new THREE.Line(geo, material);
        line.renderOrder = 1;
        if (isCyber) line.computeLineDistances();
        this.edgesGroup.add(line);
        this.disposableResources.push(geo, material);
        this.edgeVisuals.push({ routeId: id, material, baseOpacity, targetOpacity: baseOpacity });
      }
    }

    this.updateOverviewFraming();
    this.hoveredNodeId = null;
    this.cameraTween = null;
    if (previousSelection && this.nodeVisuals.has(previousSelection)) {
      this.selectedNodeId = previousSelection;
      this.refreshVisualStates();
      this.callbacks.onNodeSelect(this.nodeVisuals.get(previousSelection)!.data);
      if (previousTween?.kind === 'focus') this.startCameraTween(this.focusTarget(this.nodeVisuals.get(previousSelection)!), .45, 'focus');
      else this.applyViewport(this.viewport);
    } else {
      this.selectedNodeId = null;
      if (previousSelection) {
        this.applyViewport(this.savedViewport ?? this.overviewViewport);
        this.savedViewport = null;
        this.callbacks.onNodeSelect(null);
      } else {
        this.applyViewport(!hadGraph || wasOverview ? this.overviewViewport : this.viewport);
        if (previousTween) this.startCameraTween(previousTween.kind === 'overview' ? this.overviewViewport : previousTween.to, .3, previousTween.kind);
      }
    }

    this.refreshVisualStates();
  }

  /**
   * Smoothly focuses the camera on a specific project node by ID,
   * highlighting only its route to the root while dimming unrelated nodes.
   */
  public focusNode(nodeId: string, emitEvent = true): void {
    const visual = this.nodeVisuals.get(nodeId);
    if (!visual) return;
    if (this.selectedNodeId === nodeId) { this.closeFocus(emitEvent); return; }

    // Switching between projects keeps the original exploration viewport.
    if (!this.savedViewport) this.savedViewport = { ...this.viewport };
    this.selectedNodeId = nodeId;
    this.refreshVisualStates();
    if (emitEvent) this.callbacks.onNodeSelect(visual.data);
    this.startCameraTween(this.focusTarget(visual), .65, 'focus');
  }

  /** Dismiss inspection and return to the exact viewport captured on selection. */
  public closeFocus(emitEvent = true, animate = true): void {
    if (!this.selectedNodeId) return;
    const target = this.savedViewport ?? this.overviewViewport;
    this.clearSelection(emitEvent);
    if (animate) this.startCameraTween(target, .60, 'restore');
    else {
      this.cameraTween = null;
      this.applyViewport(target);
    }
  }

  /** Reset deliberately ignores the saved viewport and fits the entire astrolabe. */
  public resetFocus(emitEvent = true): void {
    this.clearSelection(emitEvent);
    this.startCameraTween(this.overviewViewport, .65, 'overview');
  }

  private clearSelection(emitEvent: boolean): void {
    const hadSelection = this.selectedNodeId !== null;
    this.selectedNodeId = null;
    this.hoveredNodeId = null;
    this.savedViewport = null;
    this.refreshVisualStates();
    if (emitEvent && hadSelection) this.callbacks.onNodeSelect(null);
  }

  public setInteractiveZoom(enabled: boolean): void {
    if (this.interactiveZoom === enabled) return;
    this.interactiveZoom = enabled;
    this.renderer.domElement.style.touchAction = enabled ? 'none' : 'pan-y';
  }

  /**
   * Resizes the WebGL and CSS2D renderers cleanly (invoked by ResizeObserver).
   */
  public resize(width: number, height: number): void {
    if (this.isDisposed || width <= 0 || height <= 0) return;
    const wasOverview = this.isAtOverview();
    this.viewWidth = width;
    this.viewHeight = height;
    this.camera.left = -width / 2;
    this.camera.right = width / 2;
    this.camera.top = height / 2;
    this.camera.bottom = -height / 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(width, height, false);
    this.labelRenderer.setSize(width, height);
    this.updateOverviewFraming();
    for (const visual of this.nodeVisuals.values()) {
      visual.labelWidth = visual.labelHeight = 0;
    }
    if (wasOverview) {
      this.cameraTween = null;
      this.applyViewport(this.overviewViewport);
    } else if (this.cameraTween?.kind === 'overview') {
      this.startCameraTween(this.overviewViewport, .25, 'overview');
    } else {
      this.applyViewport(this.viewport);
      const selected = this.selectedNodeId && this.nodeVisuals.get(this.selectedNodeId);
      if (selected) this.startCameraTween(this.focusTarget(selected), .25, 'focus');
    }
  }

  /**
   * Pauses or resumes the `requestAnimationFrame` loop (invoked by IntersectionObserver).
   */
  public setPaused(paused: boolean): void {
    if (this.isPaused === paused) return;
    this.isPaused = paused;
    if (paused) {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    } else if (!this.isDisposed) {
      this.clock.getDelta(); // Flush delta so animations don't jump
      this.startLoop();
    }
  }

  /**
   * Releases all WebGL geometries, materials, textures, controls, and DOM listeners.
   */
  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointermove', this.handlePointerMoveBound);
    canvas.removeEventListener('pointerdown', this.handlePointerDownBound);
    canvas.removeEventListener('pointerup', this.handlePointerUpBound);
    canvas.removeEventListener('pointerleave', this.handlePointerLeaveBound);
    canvas.removeEventListener('pointercancel', this.handlePointerCancelBound);
    canvas.removeEventListener('lostpointercapture', this.handlePointerCancelBound);
    this.container.removeEventListener('wheel', this.handleWheelBound);
    this.pointers.clear();

    this.clearGraphEntities();

    if (this.starField) {
      this.starField.geometry.dispose();
      (this.starField.material as THREE.Material).dispose();
      this.scene.remove(this.starField);
      this.starField = null;
    }

    if (this.glowTexture) {
      this.glowTexture.dispose();
      this.glowTexture = null;
    }

    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    this.labelRenderer.domElement.remove();
  }

  // ---------------------------------------------------------------------------
  // Internal helpers
  // ---------------------------------------------------------------------------

  private updateOverviewFraming(): void {
    this.overviewViewport = fitViewport(this.framingPoints, { width: this.viewWidth, height: this.viewHeight });
    this.minZoom = this.overviewViewport.zoom * .35;
    this.maxZoom = Math.max(100, this.overviewViewport.zoom * 8);
  }

  private isAtOverview(): boolean {
    const view = this.viewport;
    const overview = this.overviewViewport;
    return !this.selectedNodeId && !this.cameraTween && Math.abs(view.x - overview.x) < .0001
      && Math.abs(view.y - overview.y) < .0001 && Math.abs(view.zoom - overview.zoom) < .0001;
  }

  private applyViewport(view: Viewport): void {
    this.viewport = { ...view };
    this.camera.position.set(view.x, this.cameraHeight, view.y);
    this.camera.lookAt(view.x, 0, view.y);
    this.camera.zoom = view.zoom;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);
  }

  private clampZoom(zoom: number): number {
    return THREE.MathUtils.clamp(zoom, this.minZoom, this.maxZoom);
  }

  private focusTarget(visual: NodeVisual): Viewport {
    const insets = this.callbacks.getDetailsInsets();
    const size = insetViewSize({ width: this.viewWidth, height: this.viewHeight }, insets);
    const points = [...this.routeIds].map(id => this.nodeVisuals.get(id)!.group.position);
    if (this.activeRoute) points.push(...this.activeRoute.curve.getPoints(24));
    if (points.length > 1) {
      const view = fitViewport(points, size);
      return offsetViewport({ ...view, zoom: Math.min(view.zoom, this.overviewViewport.zoom * 1.75, this.maxZoom) }, insets);
    }
    return offsetViewport(focusViewport(this.savedViewport ?? this.viewport, visual.group.position, size, this.overviewViewport.zoom, this.maxZoom), insets);
  }

  private applySceneBackground(): void {
    // The Shadow DOM supplies the stage color so transparent embeds remain truly clear.
    this.scene.background = null;
    this.renderer?.setClearColor(0x000000, 0);
  }

  private createGlowTexture(): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(
        size / 2,
        size / 2,
        0,
        size / 2,
        size / 2,
        size / 2,
      );
      grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
      grad.addColorStop(0.28, 'rgba(255, 255, 255, 0.55)');
      grad.addColorStop(0.65, 'rgba(255, 255, 255, 0.12)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    return texture;
  }

  private createAmbientDust(): void {
    const count = 110;
    const positions = new Float32Array(count * 3);
    // Deterministic seeded spiral dust
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const angle = i * 2.3999632;
      const radius = 14 + Math.sqrt(t) * 42;
      const y = (Math.sin(i * 12.9898) * 0.5) * 26;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = Math.sin(angle) * radius;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const preset = THEME_PRESETS[this.theme];
    const mat = new THREE.PointsMaterial({
      color: preset.guide,
      size: 1.2,
      sizeAttenuation: false,
      transparent: true,
      opacity: preset.dust,
      depthWrite: false,
    });
    this.starField = new THREE.Points(geo, mat);
    this.starField.visible = preset.dust > 0;
    this.scene.add(this.starField);
  }

  private clearGraphEntities(): void {
    this.clearActiveRoute();
    this.routing = null;
    this.pickTargets.length = 0;
    this.nodeVisuals.clear();
    this.edgeVisuals.length = 0;
    this.counter = null;
    this.clusterLabels.length = 0;
    this.rootId = null;

    while (this.ringsGroup.children.length > 0) {
      this.ringsGroup.remove(this.ringsGroup.children[0]);
    }
    while (this.edgesGroup.children.length > 0) {
      this.edgesGroup.remove(this.edgesGroup.children[0]);
    }
    while (this.nodesGroup.children.length > 0) {
      this.nodesGroup.remove(this.nodesGroup.children[0]);
    }

    // Clear orphaned CSS2D elements
    this.labelRenderer.domElement.replaceChildren();

    for (const res of this.disposableResources) {
      res.dispose();
    }
    this.disposableResources.length = 0;
  }

  private refreshVisualStates(): void {
    const preset = THEME_PRESETS[this.theme];
    const activeId = this.selectedNodeId ?? this.hoveredNodeId;
    const selection = activeId && this.rootId ? this.routing?.select(activeId) : undefined;
    this.routeIds = selection?.nodes ?? new Set();
    if (activeId) this.routeIds.add(activeId);
    const routeEdges = selection?.segments ?? new Set<string>();
    for (const [id, visual] of this.nodeVisuals) {
      const selected = id === this.selectedNodeId;
      const hovered = id === this.hoveredNodeId;
      const onRoute = this.routeIds.has(id);
      const relevant = !activeId || onRoute;
      visual.targetOpacity = selected || hovered ? 1 : relevant ? .98 : .48;
      visual.targetScale = visual.baseScale * (selected ? 1.20 : hovered ? 1.12 : 1);
      visual.targetGlow = preset.glow * (selected ? 1 : hovered ? .88 : onRoute ? .85 : relevant ? .72 : .33);
      visual.labelEl.classList.toggle('is-selected', selected);
      visual.labelEl.classList.toggle('is-hovered', hovered);
      visual.labelEl.classList.toggle('is-dimmed', !relevant);
      visual.labelEl.setAttribute('aria-pressed', String(selected));
    }
    for (const edge of this.edgeVisuals) {
      const active = routeEdges.has(edge.routeId);
      // The selected beam itself is drawn once, not atop each track.
      edge.targetOpacity = active ? (selection?.curve ? 0 : .95) : activeId ? .13 : edge.baseOpacity;
      if (active && selection?.curve) edge.material.opacity = 0;
    }
    if (this.activeRouteId !== activeId) {
      this.clearActiveRoute();
      this.activeRouteId = activeId;
      if (selection?.curve) {
        const curve = selection.curve;
        const points = sampleRoute(curve).map(p => p.clone().setY(-.24));
        const hazePoints = points.map(p => p.clone().setY(-.26));
        const beam = new THREE.Mesh(routeRibbon(points, this.theme === 'minimal' ? .09 : .12, true), new THREE.MeshBasicMaterial({
          color: preset.activeEdge, transparent: true, opacity: 0, depthWrite: false, toneMapped: false,
        }));
        beam.renderOrder = 2;
        const haze = new THREE.Mesh(routeRibbon(hazePoints, .29, true), new THREE.MeshBasicMaterial({
          color: preset.activeEdge, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
        }));
        haze.renderOrder = 2;
        const shimmer = new THREE.Sprite(new THREE.SpriteMaterial({
          map: this.glowTexture, color: preset.activeEdge, transparent: true, opacity: 0,
          depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
        }));
        shimmer.scale.set(.85, .85, 1);
        shimmer.renderOrder = 2;
        shimmer.visible = false;
        if (this.theme !== 'minimal') this.edgesGroup.add(haze, beam, shimmer);
        else this.edgesGroup.add(beam);
        this.activeRoute = { curve, beam, haze, shimmer, length: curve.getLength() };
      }
    }
  }

  private clearActiveRoute(): void {
    if (this.activeRoute) {
      const { beam, haze, shimmer } = this.activeRoute;
      this.edgesGroup.remove(beam, haze, shimmer);
      beam.geometry.dispose(); beam.material.dispose();
      haze.geometry.dispose(); haze.material.dispose();
      shimmer.material.dispose();
    }
    this.activeRoute = null;
    this.activeRouteId = null;
  }

  private startCameraTween(to: Viewport, duration: number, kind: TweenKind = 'zoom'): void {
    if (this.reducedMotion) {
      this.applyViewport(to);
      this.cameraTween = null;
    } else {
      this.cameraTween = { kind, from: { ...this.viewport }, to: { ...to }, elapsed: 0, duration };
    }
  }

  private updatePointerFromEvent(event: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private pickNodeId(): string | null {
    this.scene.updateMatrixWorld(true);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickTargets, false);
    if (hits.length === 0) return null;
    const nodeId = hits[0].object.userData.nodeId;
    return typeof nodeId === 'string' ? nodeId : null;
  }

  private handlePointerMove(event: PointerEvent): void {
    const previous = this.pointers.get(event.pointerId);
    if (previous) {
      const current = { x: event.clientX, y: event.clientY };
      const before = [...this.pointers.values()];
      this.pointers.set(event.pointerId, current);
      if (this.pointers.size >= 2) {
        this.dragged = true;
        if (!this.interactiveZoom) return;
        const after = [...this.pointers.values()];
        const oldDistance = Math.hypot(before[0].x - before[1].x, before[0].y - before[1].y);
        const newDistance = Math.hypot(after[0].x - after[1].x, after[0].y - after[1].y);
        const oldX = (before[0].x + before[1].x) / 2, oldY = (before[0].y + before[1].y) / 2;
        const newX = (after[0].x + after[1].x) / 2, newY = (after[0].y + after[1].y) / 2;
        const rect = this.renderer.domElement.getBoundingClientRect();
        const panned = panViewport(this.viewport, newX - oldX, newY - oldY);
        this.cameraTween = null;
        this.applyViewport(zoomViewport(panned, this.clampZoom(panned.zoom * newDistance / Math.max(oldDistance, 1)),
          newX - rect.left - rect.width / 2, newY - rect.top - rect.height / 2));
        return;
      }
      let origin = previous;
      if (!this.dragged && this.pointerDownPos && Math.hypot(current.x - this.pointerDownPos.x, current.y - this.pointerDownPos.y) > 5) {
        origin = this.pointerDownPos;
        this.dragged = true;
      }
      if (this.dragged && (event.pointerType !== 'touch' || this.interactiveZoom)) {
        this.cameraTween = null;
        this.handlePointerLeave();
        this.renderer.domElement.style.cursor = 'grabbing';
        this.applyViewport(panViewport(this.viewport, current.x - origin.x, current.y - origin.y));
      }
      return;
    }

    if (event.buttons !== 0 || event.pointerType === 'touch') return;
    this.updatePointerFromEvent(event);
    const hitId = this.pickNodeId();
    if (hitId !== this.hoveredNodeId) {
      this.hoveredNodeId = hitId;
      this.renderer.domElement.style.cursor = hitId ? 'pointer' : 'grab';
      this.refreshVisualStates();
    }
  }

  private handlePointerDown(event: PointerEvent): void {
    if (event.pointerType !== 'touch' && event.button !== 0) return;
    const point = { x: event.clientX, y: event.clientY };
    if (!this.pointers.size) {
      this.pointerDownPos = point;
      this.dragged = false;
    } else {
      this.dragged = true;
    }
    this.pointers.set(event.pointerId, point);
    this.renderer.domElement.setPointerCapture(event.pointerId);
  }

  private handlePointerUp(event: PointerEvent): void {
    if (!this.pointers.delete(event.pointerId)) return;
    if (this.pointers.size) return;
    const moved = this.pointerDownPos && Math.hypot(event.clientX - this.pointerDownPos.x, event.clientY - this.pointerDownPos.y) > 5;
    this.pointerDownPos = null;
    this.renderer.domElement.style.cursor = 'grab';
    if (this.dragged || moved || !event.isPrimary || event.button !== 0) return;
    this.setInteractiveZoom(true);
    this.updatePointerFromEvent(event);
    const hitId = this.pickNodeId();
    if (hitId) this.focusNode(hitId, true);
    else this.closeFocus(true);
  }

  private handlePointerCancel(event: PointerEvent): void {
    if (!this.pointers.delete(event.pointerId)) return;
    this.dragged = true;
    if (!this.pointers.size) {
      this.pointerDownPos = null;
      this.renderer.domElement.style.cursor = 'grab';
    }
  }

  private handlePointerLeave(): void {
    if (this.hoveredNodeId !== null) {
      this.hoveredNodeId = null;
      this.renderer.domElement.style.cursor = 'grab';
      this.refreshVisualStates();
    }
  }

  private handleWheel(event: WheelEvent): void {
    if (!this.interactiveZoom && !event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const rect = this.renderer.domElement.getBoundingClientRect();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1);
    this.cameraTween = null;
    this.applyViewport(zoomViewport(this.viewport, this.clampZoom(this.viewport.zoom * Math.exp(-delta * .0018)),
      event.clientX - rect.left - rect.width / 2,
      event.clientY - rect.top - rect.height / 2));
  }

  private resolveLabelCollisions(): void {
    type Box = { x: number; y: number; w: number; h: number };
    const { width, height } = this.labelRenderer.getSize();
    const insets = this.callbacks.getDetailsInsets();
    const usableWidth = width - insets.right;
    const usableHeight = height - insets.bottom;
    const collides = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    const fits = (box: Box) => box.x >= insets.left + 3 && box.y >= 3 && box.x + box.w <= usableWidth - 3 && box.y + box.h <= usableHeight - 3;
    const labels = [...this.nodeVisuals.values()].sort((a, b) => {
      const priority = (v: NodeVisual) => v.data.id === this.selectedNodeId ? 5
        : v.labelEl.matches(':focus-visible') ? 4 : v.data.id === this.hoveredNodeId ? 3
        : v.targetOpacity > .5 ? v.data.featured ? 2 : 1 : 0;
      return priority(b) - priority(a);
    });

    // Reserve each visible socket first so labels never cover a jewel.
    const occupied: Box[] = [];
    const anchors = new Map<NodeVisual, { x: number; y: number; radius: number }>();
    for (const visual of labels) {
      this.projection.setFromMatrixPosition(visual.labelObject.matrixWorld).project(this.camera);
      const x = (this.projection.x + 1) * width / 2;
      const y = (1 - this.projection.y) * height / 2;
      const radius = this.viewport.zoom * visual.group.scale.x * 1.44;
      anchors.set(visual, { x, y, radius });
      if (this.projection.z >= -1 && this.projection.z <= 1) {
        occupied.push({ x: x - radius - 2, y: y - radius - 2, w: 2 * radius + 4, h: 2 * radius + 4 });
      }
    }

    if (this.counter && this.rootId) {
      const root = this.nodeVisuals.get(this.rootId);
      const anchor = root && anchors.get(root);
      if (anchor) {
        const el = this.counter.element;
        const w = el.offsetWidth, h = el.offsetHeight;
        const box = { x: anchor.x - w / 2, y: anchor.y + anchor.radius + 28, w, h };
        el.style.visibility = fits(box) ? 'visible' : 'hidden';
        if (fits(box)) {
          el.style.transform = `translate(${box.x}px,${box.y}px)`;
          occupied.push(box);
        }
      }
    }

    for (const { label, members } of this.clusterLabels) {
      const positions = members.map(id => anchors.get(this.nodeVisuals.get(id)!)).filter(Boolean);
      const el = label.element;
      const w = el.offsetWidth, h = el.offsetHeight;
      const x = positions.reduce((sum, pos) => sum + pos!.x, 0) / positions.length;
      const y = Math.max(...positions.map(pos => pos!.y + pos!.radius)) + 7;
      const box = { x: x - w / 2, y, w, h };
      const visible = fits(box) && !occupied.some(other => collides(box, other));
      el.style.visibility = visible ? 'visible' : 'hidden';
      if (visible) {
        el.style.transform = `translate(${box.x}px,${box.y}px)`;
        occupied.push(box);
      }
    }

    // Try four directions in priority order, with a second staggered row for tight rings.
    for (const visual of labels) {
      const el = visual.labelEl;
      if (!visual.labelWidth && el.offsetWidth) visual.labelWidth = el.offsetWidth;
      if (!visual.labelHeight && el.offsetHeight) visual.labelHeight = el.offsetHeight;
      const w = visual.labelWidth || 100, h = visual.labelHeight || 22;
      const { x, y, radius } = anchors.get(visual)!;
      if (visual.data.cluster) {
        const visible = x - radius >= insets.left && x + radius <= usableWidth && y - radius >= 0 && y + radius <= usableHeight;
        el.classList.toggle('is-occluded', !visible);
        el.classList.add('is-compact');
        el.tabIndex = visible ? 0 : -1;
        if (visible) {
          const hitSize = Math.max(12, radius * 1.5);
          el.style.width = el.style.height = hitSize + 'px';
          el.style.transform = `translate(${x - hitSize / 2}px,${y - hitSize / 2}px)`;
        }
        continue;
      }
      const gap = radius + 6;
      const candidates: Box[] = [
        { x: x - w / 2, y: y - gap - h, w, h },
        { x: x - w / 2, y: y + gap, w, h },
        { x: x + gap, y: y - h / 2, w, h },
        { x: x - gap - w, y: y - h / 2, w, h },
        { x: x + gap * .75, y: y - gap - h, w, h },
        { x: x - gap * .75 - w, y: y - gap - h, w, h },
      ];
      const active = visual.data.id === this.selectedNodeId || visual.data.id === this.hoveredNodeId || el.matches(':focus-visible');
      const visible = x >= -radius && x <= usableWidth + radius && y >= -radius && y <= usableHeight + radius;
      const placement = visible && (active || visual.targetOpacity >= .45) ? candidates.find(candidate => {
        if (!fits(candidate)) return false;
        const padded = { x: candidate.x - 3, y: candidate.y - 2, w: w + 6, h: h + 4 };
        return !occupied.some(box => collides(box, padded));
      }) : undefined;
      el.classList.toggle('is-occluded', !placement);
      el.tabIndex = placement ? 0 : -1;
      if (placement) {
        // CSS2DRenderer has already positioned this frame; update the actual screen
        // transform now so the alternate placement has no one-frame collision.
        el.style.transform = `translate(${placement.x}px,${placement.y}px)`;
        occupied.push({ x: placement.x - 3, y: placement.y - 2, w: w + 6, h: h + 4 });
      }
    }

  }

  private startLoop(): void {
    if (this.rafId !== null || this.isDisposed || this.isPaused) return;
    const tick = () => {
      if (this.isDisposed || this.isPaused) {
        this.rafId = null;
        return;
      }

      const dt = Math.min(this.clock.getDelta(), 0.05);

      this.animationTime += dt;
      if (this.cameraTween) {
        const tween = this.cameraTween;
        tween.elapsed += dt;
        const progress = Math.min(tween.elapsed / tween.duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        // Assign the exact saved state at completion (no floating-point drift).
        this.applyViewport(progress === 1 ? tween.to : interpolateViewport(tween.from, tween.to, eased));
        if (progress === 1) this.cameraTween = null;
      }

      // Smoothly interpolate node scales, opacities, and subtle ambient motion
      const lerpAlpha = this.reducedMotion ? 1 : 1 - Math.exp(-dt * 12);
      for (const visual of this.nodeVisuals.values()) {
        const curScale = visual.group.scale.x;
        const nextScale = THREE.MathUtils.lerp(
          curScale,
          visual.targetScale,
          lerpAlpha,
        );
        visual.group.scale.setScalar(nextScale);

        visual.currentOpacity = THREE.MathUtils.lerp(
          visual.currentOpacity,
          visual.targetOpacity,
          lerpAlpha,
        );

        const dim = visual.currentOpacity * visual.currentOpacity;
        visual.coreMaterial.color.copy(visual.coreColor).multiplyScalar(dim);
        visual.coreMaterial.opacity = 1;
        visual.coreMaterial.depthWrite = true;
        for (const material of visual.socketMaterials) {
          // Keep project glyphs and sockets at the same opacity.
          material.opacity = visual.currentOpacity;
          material.depthWrite = !material.map && visual.currentOpacity > .65;
        }

        visual.currentGlow = THREE.MathUtils.lerp(visual.currentGlow, visual.targetGlow, lerpAlpha);
        const selected = visual.data.id === this.selectedNodeId;
        const focused = selected || visual.data.id === this.hoveredNodeId;
        if (visual.data.status === 'in-progress') visual.coreMaterial.color.multiplyScalar(.65);
        const pulse = this.reducedMotion ? 1 : 1 + Math.sin(this.animationTime * 1.7 + visual.phase) * .09;
        const preset = THEME_PRESETS[this.theme];
        visual.haloMaterial.opacity = preset.glow > 0 ? Math.min(1, visual.currentGlow * pulse) : 0;
        visual.accentRingMaterial.opacity = focused ? Math.min(1, Math.max(.65, visual.currentGlow * 1.3)) : visual.data.id === this.rootId ? .62 : 0;
        visual.accentRingMaterial.color.set(focused ? preset.activeEdge : visual.baseColor);
        visual.haloMaterial.color.copy(visual.baseColor);

      }

      // The maze traces are static; only the single selected path glows.
      for (const edge of this.edgeVisuals) {
        edge.material.opacity = THREE.MathUtils.lerp(edge.material.opacity, edge.targetOpacity, lerpAlpha);
      }
      if (this.activeRoute) {
        const { curve, beam, haze, shimmer, length } = this.activeRoute;
        beam.material.opacity = THREE.MathUtils.lerp(beam.material.opacity, 1, lerpAlpha);
        haze.material.opacity = beam.material.opacity * .20;
        shimmer.visible = !this.reducedMotion && beam.material.opacity > .035;
        if (shimmer.visible) {
          const t = (this.animationTime * 3.4 / Math.max(1, length)) % 1;
          shimmer.position.copy(curve.getPoint(t));
          shimmer.position.y += .14;
          shimmer.material.opacity = Math.sin(t * Math.PI) * beam.material.opacity * .9;
        }
      }

      if (this.starField && !this.reducedMotion) {
        this.starField.rotation.y += dt * 0.012;
      }

      this.renderer.render(this.scene, this.camera);
      this.labelRenderer.render(this.scene, this.camera);
      this.resolveLabelCollisions();

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }
}
