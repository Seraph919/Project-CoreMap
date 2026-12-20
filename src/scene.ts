import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ASTROLABE_CENTER_Z, THEME_PRESETS, themeCategoryColor } from './themes';
import { drawThemeGuides, flatSocket, edgeCurve } from './theme-geometry';
import { fitViewport, panViewport, zoomViewport, focusViewport, interpolateViewport } from './viewport';
import type { Viewport } from './viewport';
import { BRONZE, TRIM, bronzeMaterial, brushedTexture, forgeWheel, forgeSocketGeometries } from './forge';
import {
  CSS2DObject,
  CSS2DRenderer,
} from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type {
  ComputedNode,
  GraphTheme,
  ProjectEdge,
  RingDefinition,
} from './types';

export interface SceneCallbacks {
  onNodeSelect: (node: ComputedNode | null) => void;
  onInteractiveZoomChange: (enabled: boolean) => void;
}

interface NodeVisual {
  data: ComputedNode;
  group: THREE.Group;
  coreMaterial: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
  socketMaterials: (THREE.MeshStandardMaterial | THREE.MeshBasicMaterial)[];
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
  from: string;
  to: string;
  beamMaterial: THREE.MeshBasicMaterial;
  hazeMaterial: THREE.MeshBasicMaterial;
  beam: THREE.Mesh;
  haze: THREE.Mesh;
  targetBeam: number;
  baseBeam: number;
  shimmer: THREE.Sprite;
  shimmerMaterial: THREE.SpriteMaterial;
  curve: THREE.Curve<THREE.Vector3>;
  length: number;
  phase: number;
  material: THREE.LineBasicMaterial;
  baseOpacity: number;
  targetOpacity: number;
  baseColor: THREE.Color;
  targetColor: THREE.Color;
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
  private theme: GraphTheme;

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
  private readonly ringLabels: CSS2DObject[] = [];
  private readonly rimLight = new THREE.DirectionalLight(0xffffff, 0.9);

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly pickTargets: THREE.Object3D[] = [];
  private readonly nodeVisuals = new Map<string, NodeVisual>();
  private readonly edgeVisuals: EdgeVisual[] = [];

  private glowTexture: THREE.CanvasTexture | null = null;
  private readonly metalTexture = brushedTexture();
  private readonly environment: THREE.WebGLRenderTarget;
  private readonly sharedGeometries: THREE.BufferGeometry[] = [];
  private readonly disposableResources: Array<{ dispose: () => void }> = [];

  private hoveredNodeId: string | null = null;
  private selectedNodeId: string | null = null;
  private matchingFilterIds: Set<string> | null = null;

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
  private readonly dashOffset = { value: 0 };
  private layoutChanged = false;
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
    theme: GraphTheme,
    callbacks: SceneCallbacks,
  ) {
    this.container = container;
    this.theme = { ...theme };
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
      alpha: true, // Keeps alpha channel available for both initial and runtime `transparent` toggles
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(width, height, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    // Bake a small reflection environment once; the background remains transparent.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environment = pmrem.fromScene(room, 0.06);
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.48;
    room.dispose();
    pmrem.dispose();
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

    // Lighting — lightweight hemisphere + directional + subtle rim (no shadow maps)
    const ambient = new THREE.HemisphereLight(0xffe6c9, 0x24212b, 1.3);
    const keyLight = new THREE.DirectionalLight(0xffe2bc, 2.8);
    keyLight.position.set(-12, 22, 15);
    this.rimLight.color.set(this.theme.accentColor);
    this.rimLight.position.set(15, 8, -18);
    this.scene.add(ambient, keyLight, this.rimLight);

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

  /**
   * Rebuilds all rings, edges, and project nodes from freshly computed layout data.
   */
  public setGraphData(
    rings: RingDefinition[],
    nodes: ComputedNode[],
    edges: ProjectEdge[],
  ): void {
    const previousSelection = this.selectedNodeId;
    const hadGraph = this.framingPoints.length > 0;
    const wasOverview = this.isAtOverview();
    const previousTween = this.cameraTween;
    this.clearGraphEntities();

    this.framingPoints.length = 0;
    const maxRing = Math.max(4, ...rings.map(ring => ring.radius));
    const maxNodeRadius = Math.max(0, ...nodes.map(node => Math.hypot(node.computedPosition[0], node.computedPosition[2])));
    const wheelRadius = Math.max(maxRing + 2.4, maxNodeRadius + 2.3);
    // Auto-generated outer tracks are drawn as bronze rings as well.
    const ringIds = new Set(rings.map(ring => ring.id));
    const outerTracks = [...new Set(nodes.filter(node => (!node.ringId || !ringIds.has(node.ringId)) && !node.position)
      .map(node => Math.round(Math.hypot(node.computedPosition[0], node.computedPosition[2]) * 10) / 10))]
      .filter(radius => radius > maxRing + .5);
    const tracks = [...rings, ...outerTracks.map(radius => ({ id: 'outer-' + radius, label: '', radius }))];
    this.cameraHeight = Math.max(100, ...nodes.map(node => node.computedPosition[1] + 20));
    this.camera.far = Math.max(400, this.cameraHeight - Math.min(0, ...nodes.map(node => node.computedPosition[1])) + 100);
    const preset = THEME_PRESETS[this.theme.name];
    const rpg = preset.guideStyle === 'engraved';
    const fan = preset.layout === 'fan';
    if (rpg) forgeWheel(this.ringsGroup, tracks, wheelRadius, this.metalTexture, this.disposableResources);
    else drawThemeGuides(this.ringsGroup, tracks, wheelRadius, this.theme.name, this.disposableResources);
    // Frame the forged outer rim, including its diamond tips, at every viewport aspect.
    if (fan) {
      // Decorative survey arcs deliberately extend off-screen; fit the actual tree.
      this.framingPoints.push(new THREE.Vector3(0, 0, ASTROLABE_CENTER_Z * .45));
    } else {
      for (let i = 0; i < 64; i++) {
        const angle = i / 64 * Math.PI * 2;
        this.framingPoints.push(new THREE.Vector3(Math.cos(angle) * (wheelRadius + .55), 0, Math.sin(angle) * (wheelRadius + .55)));
      }
    }

    for (const ring of fan ? [] : rings) {
      if (ring.radius <= .05) continue;
      const el = document.createElement('div');
      el.className = 'pg-ring-label';
      el.textContent = ring.label;
      const label = new CSS2DObject(el);
      // The engraving follows a single radial axis for legible ring names.
      const angle = Math.PI * 1.76;
      label.position.set(Math.cos(angle) * ring.radius, .05, Math.sin(angle) * ring.radius);
      this.ringsGroup.add(label);
      this.ringLabels.push(label);
    }
    const shapes = rpg ? forgeSocketGeometries() : null;
    if (shapes) this.sharedGeometries.push(...Object.values(shapes));
    const nodesById = new Map(nodes.map(node => [node.id, node]));

    for (const node of nodes) {
      const [x, y, z] = node.computedPosition;
      this.framingPoints.push(new THREE.Vector3(x, y, z));
      const baseColor = new THREE.Color(this.theme.name === 'astrolabe' ? (node.status === 'completed' ? '#f7f8f5' : '#65758b') : themeCategoryColor(this.theme.name, node.normalizedCategory));
      const central = Math.hypot(x, y, z) < .1;
      const ornate = Boolean(node.featured || central);
      const inProgress = node.status === 'in-progress';
      const group = new THREE.Group();
      group.position.set(x, y, z);

      let coreMaterial: NodeVisual['coreMaterial'];
      let socketMaterials: NodeVisual['socketMaterials'];
      let accentRingMaterial: THREE.MeshBasicMaterial;
      if (!shapes) {
        ({ coreMaterial, socketMaterials, accentRingMaterial } = flatSocket(group, node, this.theme.name, baseColor, ornate, this.disposableResources, this.pickTargets));
      } else {
        const socket = bronzeMaterial(BRONZE, this.metalTexture);
        const trim = bronzeMaterial(TRIM.clone().lerp(baseColor, .16), this.metalTexture);
        socketMaterials = [socket, trim];
        socketMaterials.forEach(material => { material.transparent = true; });
        this.disposableResources.push(...socketMaterials);

        const socketMesh = new THREE.Mesh(shapes.socket, socket);
        socketMesh.userData.nodeId = node.id;
        group.add(socketMesh);
        this.pickTargets.push(socketMesh);

        const bezel = new THREE.Mesh(shapes.bezel, trim);
        bezel.position.y = .15;
        group.add(bezel);
        bezel.userData.nodeId = node.id;
        this.pickTargets.push(bezel);
        const categoryTrim = new THREE.Mesh(
          node.normalizedCategory === 'core' ? shapes.coreTrim
            : node.normalizedCategory === 'hackathon' ? shapes.hackathonTrim : shapes.personalTrim,
          trim,
        );
        categoryTrim.position.y = .105;
        group.add(categoryTrim);
        categoryTrim.userData.nodeId = node.id;
        this.pickTargets.push(categoryTrim);

        coreMaterial = new THREE.MeshStandardMaterial({
          color: baseColor,
          emissive: baseColor,
          emissiveIntensity: inProgress ? .26 : .64,
          roughness: .24,
          metalness: .22,
          flatShading: true,
          transparent: true,
        });
        this.disposableResources.push(coreMaterial);
        const jewel = new THREE.Mesh(shapes.jewel, coreMaterial);
        jewel.userData.nodeId = node.id;
        group.add(jewel);
        this.pickTargets.push(jewel);

        if (ornate) {
          const outer = new THREE.Mesh(shapes.outerRing, trim);
          outer.position.y = -.015;
          const inner = new THREE.Mesh(shapes.innerRing, socket);
          inner.position.y = .065;
          const clasps = new THREE.Mesh(shapes.claspGeo, trim);
          group.add(outer, inner, clasps);
          clasps.userData.nodeId = node.id;
          this.pickTargets.push(outer, inner, clasps);
          outer.userData.nodeId = inner.userData.nodeId = node.id;
        }

        accentRingMaterial = new THREE.MeshBasicMaterial({
          color: baseColor, transparent: true, opacity: inProgress ? .32 : .73,
          depthWrite: false, toneMapped: false,
        });
        const accentRing = new THREE.Mesh(shapes.innerRing, accentRingMaterial);
        accentRing.scale.setScalar(.66);
        accentRing.position.y = .235;
        group.add(accentRing);
        this.disposableResources.push(accentRingMaterial);
      }
      const haloMaterial = new THREE.SpriteMaterial({
        map: this.glowTexture, color: baseColor, transparent: true, opacity: .23,
        depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      });
      const halo = new THREE.Sprite(haloMaterial);
      halo.position.y = fan ? .05 : .43;
      const haloSize = fan ? 3.6 : ornate ? 3.5 : 2.6;
      halo.scale.set(haloSize, haloSize, 1);
      group.add(halo);
      this.disposableResources.push(haloMaterial);

      const labelEl = document.createElement('button');
      labelEl.type = 'button';
      labelEl.className = 'pg-node-label';
      labelEl.setAttribute('aria-label', 'Inspect ' + node.title);
      if (node.featured) labelEl.classList.add('is-featured');
      if (inProgress) labelEl.classList.add('is-progress');
      labelEl.textContent = node.title;
      labelEl.title = node.title;
      labelEl.style.setProperty('--pg-node-color', themeCategoryColor(this.theme.name, node.normalizedCategory));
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
      const baseScale = fan ? (central ? 1.13 : node.featured ? 1.10 : 1) : central ? 1.35 : node.featured ? 1.27 : 1;
      group.scale.setScalar(baseScale);
      this.nodeVisuals.set(node.id, {
        data: node, group, coreMaterial, socketMaterials, haloMaterial, accentRingMaterial,
        labelObject, labelEl, labelWidth: 0, labelHeight: 0, baseColor, baseScale,
        targetScale: baseScale, targetOpacity: 1, currentOpacity: 1,
        targetGlow: .22, currentGlow: .22, phase: this.nodeVisuals.size * 1.37,
      });
    }

    // Thin iron traces sit beneath actual luminous branch geometry.
    for (const edge of edges) {
      const from = nodesById.get(edge.from);
      const to = nodesById.get(edge.to);
      if (!from || !to || from.id === to.id) continue;
      const start = new THREE.Vector3(...from.computedPosition).add(new THREE.Vector3(0, .08, 0));
      const end = new THREE.Vector3(...to.computedPosition).add(new THREE.Vector3(0, .08, 0));
      if (start.distanceToSquared(end) < .0001) continue;
      const curve = edgeCurve(start, end, this.theme.name);
      const segments = fan ? 48 : 4;
      const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(segments));
      const available = fan ? from.status === 'completed' && to.status === 'completed' : from.status === 'completed' || to.status === 'completed';
      const baseColor = new THREE.Color(available ? preset.availableEdge : preset.idleEdge);
      const baseOpacity = fan ? available ? .94 : .48 : available ? .76 : .44;
      const baseBeam = fan ? available ? .91 : .27 : 0;
      const options = { color: baseColor, transparent: true, opacity: baseOpacity, depthWrite: false, toneMapped: false };
      const material = preset.edgeStyle === 'circuit'
        ? new THREE.LineDashedMaterial({ ...options, dashSize: .28, gapSize: .19 })
        : new THREE.LineBasicMaterial(options);
      if (material instanceof THREE.LineDashedMaterial) {
        material.onBeforeCompile = shader => {
          shader.uniforms.pgDashOffset = this.dashOffset;
          shader.fragmentShader = 'uniform float pgDashOffset;\n' + shader.fragmentShader.replace('mod( vLineDistance, totalSize )', 'mod( vLineDistance - pgDashOffset, totalSize )');
        };
      }
      const trace = new THREE.Line(geo, material);
      trace.computeLineDistances();
      this.edgesGroup.add(trace);

      const beamGeo = new THREE.TubeGeometry(curve, segments, fan ? .12 : rpg ? .065 : .035, 5, false);
      const hazeGeo = new THREE.TubeGeometry(curve, segments, fan ? .29 : .19, 5, false);
      const beamMaterial = new THREE.MeshBasicMaterial({ color: baseColor, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
      const hazeMaterial = new THREE.MeshBasicMaterial({ color: baseColor, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
      const beam = new THREE.Mesh(beamGeo, beamMaterial);
      const haze = new THREE.Mesh(hazeGeo, hazeMaterial);
      const shimmerMaterial = new THREE.SpriteMaterial({
        map: this.glowTexture, color: preset.activeEdge, transparent: true, opacity: 0,
        depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      });
      const shimmer = new THREE.Sprite(shimmerMaterial);
      shimmer.scale.set(.85, .85, 1);
      beam.visible = haze.visible = shimmer.visible = false;
      this.edgesGroup.add(beam, haze, shimmer);
      this.disposableResources.push(geo, material, beamGeo, hazeGeo, beamMaterial, hazeMaterial, shimmerMaterial);

      this.edgeVisuals.push({
        from: edge.from, to: edge.to, material, baseOpacity, targetOpacity: baseOpacity,
        baseColor, targetColor: baseColor.clone(), beamMaterial, hazeMaterial, beam, haze, baseBeam, targetBeam: baseBeam,
        shimmer, shimmerMaterial, curve, length: curve.getLength(), phase: this.edgeVisuals.length * .273,
      });
    }

    this.updateOverviewFraming();
    this.hoveredNodeId = null;
    this.cameraTween = null;
    if (previousSelection && this.nodeVisuals.has(previousSelection)) {
      this.selectedNodeId = previousSelection;
      if (this.layoutChanged || previousTween?.kind === 'focus') this.startCameraTween(this.focusTarget(this.nodeVisuals.get(previousSelection)!), .45, 'focus');
      else this.applyViewport(this.viewport);
    } else {
      this.selectedNodeId = null;
      if (previousSelection) {
        this.applyViewport(this.savedViewport ?? this.overviewViewport);
        this.savedViewport = null;
        this.callbacks.onNodeSelect(null);
      } else {
        this.applyViewport(!hadGraph || wasOverview || this.layoutChanged ? this.overviewViewport : this.viewport);
        if (!this.layoutChanged && previousTween) this.startCameraTween(previousTween.kind === 'overview' ? this.overviewViewport : previousTween.to, .3, previousTween.kind);
      }
    }

    this.layoutChanged = false;
    this.refreshVisualStates();
  }

  /**
   * Highlights matching nodes and dims non-matching nodes when search/category/tech filters are active.
   */
  public applyFilter(matchingIds: Set<string>, isFilterActive: boolean): void {
    this.matchingFilterIds = isFilterActive ? matchingIds : null;
    this.refreshVisualStates();
  }

  /**
   * Smoothly focuses the camera on a specific project node by ID,
   * highlighting its connected neighbors and edges while dimming unrelated nodes.
   */
  public focusNode(nodeId: string, emitEvent = true): void {
    const visual = this.nodeVisuals.get(nodeId);
    if (!visual) return;

    // Switching between projects keeps the original exploration viewport.
    if (!this.savedViewport) this.savedViewport = { ...this.viewport };
    this.selectedNodeId = nodeId;
    this.refreshVisualStates();
    this.startCameraTween(this.focusTarget(visual), .65, 'focus');
    if (emitEvent) this.callbacks.onNodeSelect(visual.data);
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

  /** Reset deliberately ignores the saved viewport and fits the entire wheel. */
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

  /** Zoom buttons use the same units as wheel and pinch zoom. */
  public zoomBy(factor: number): void {
    const from = this.cameraTween?.to ?? this.viewport;
    this.startCameraTween({ ...from, zoom: this.clampZoom(from.zoom / factor) }, .22);
  }

  public setInteractiveZoom(enabled: boolean): void {
    if (this.interactiveZoom === enabled) return;
    this.interactiveZoom = enabled;
    this.renderer.domElement.style.touchAction = enabled ? 'none' : 'pan-y';
    this.callbacks.onInteractiveZoomChange(enabled);
  }

  /**
   * Updates WebGL background / alpha and accent color at runtime.
   */
  public setTheme(theme: GraphTheme): void {
    this.layoutChanged = THEME_PRESETS[this.theme.name].layout !== THEME_PRESETS[theme.name].layout;
    this.theme = { ...theme };
    if (this.starField) {
      const dust = this.starField.material as THREE.PointsMaterial;
      dust.color.set(THEME_PRESETS[theme.name].guide);
      dust.opacity = THEME_PRESETS[theme.name].dust;
    }
    this.applySceneBackground();
    this.rimLight.color.set(theme.accentColor);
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

    this.scene.environment = null;
    this.environment.dispose();
    this.metalTexture.dispose();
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
    return focusViewport(
      this.savedViewport ?? this.viewport, visual.group.position,
      { width: this.viewWidth, height: this.viewHeight },
      this.overviewViewport.zoom, this.maxZoom,
    );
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
    const mat = new THREE.PointsMaterial({
      color: THEME_PRESETS[this.theme.name].guide,
      size: 1.2,
      sizeAttenuation: false,
      transparent: true,
      opacity: THEME_PRESETS[this.theme.name].dust,
      depthWrite: false,
    });
    this.starField = new THREE.Points(geo, mat);
    this.scene.add(this.starField);
  }

  private clearGraphEntities(): void {
    this.pickTargets.length = 0;
    this.nodeVisuals.clear();
    this.edgeVisuals.length = 0;
    this.ringLabels.length = 0;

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

    for (const geo of this.sharedGeometries) {
      geo.dispose();
    }
    this.sharedGeometries.length = 0;

    for (const res of this.disposableResources) {
      res.dispose();
    }
    this.disposableResources.length = 0;
  }

  private refreshVisualStates(): void {
    const activeId = this.selectedNodeId ?? this.hoveredNodeId;
    const activeNeighbors = new Set<string>();
    if (activeId) {
      activeNeighbors.add(activeId);
      const visual = this.nodeVisuals.get(activeId);
      if (visual) {
        for (const nb of visual.data.neighbors) {
          activeNeighbors.add(nb);
        }
      }
    }

    // When focused, retain the shortest real connection to the central project.
    const route = new Set<string>();
    const routeEdges = new Set<string>();
    const key = (a: string, b: string) => JSON.stringify([a, b].sort());
    if (this.selectedNodeId) {
      const origin = [...this.nodeVisuals.values()].find(v => Math.hypot(v.group.position.x, v.group.position.z) < .1);
      if (origin) {
        const parents = new Map<string, string | null>([[this.selectedNodeId, null]]);
        const queue = [this.selectedNodeId];
        for (let i = 0; i < queue.length; i++) {
          const id = queue[i];
          if (id === origin.data.id) break;
          for (const neighbor of this.nodeVisuals.get(id)?.data.neighbors ?? []) {
            if (!parents.has(neighbor)) { parents.set(neighbor, id); queue.push(neighbor); }
          }
        }
        if (parents.has(origin.data.id)) {
          let id: string | null = origin.data.id;
          while (id !== null) {
            route.add(id);
            const parent: string | null = parents.get(id) ?? null;
            if (parent !== null) routeEdges.add(key(id, parent));
            id = parent;
          }
        }
      }
    }
    const preset = THEME_PRESETS[this.theme.name];
    const whiteGold = new THREE.Color(preset.activeEdge);
    const amber = new THREE.Color(preset.availableEdge);
    const iron = new THREE.Color(preset.idleEdge);
    const astrolabe = this.theme.name === 'astrolabe';

    for (const [id, visual] of this.nodeVisuals.entries()) {
      const isSelected = id === this.selectedNodeId;
      const isHovered = id === this.hoveredNodeId;
      const matchesActiveFilter =
        !this.matchingFilterIds || this.matchingFilterIds.has(id);
      const isNeighborOfActive = !activeId || activeNeighbors.has(id) || route.has(id);

      const isHighlighted = matchesActiveFilter && isNeighborOfActive;

      visual.targetOpacity = isSelected || isHovered
        ? 1
        : isHighlighted
          ? 0.96
          : astrolabe ? .36 : .16;

      visual.targetScale = isSelected
        ? visual.baseScale * 1.35
        : isHovered
          ? visual.baseScale * 1.24
          : isHighlighted
            ? visual.baseScale
            : visual.baseScale * 0.84;

      visual.targetGlow = isSelected ? 1 : isHovered ? .82 : route.has(id) ? .66
        : isHighlighted ? (astrolabe ? .56 : visual.data.featured ? .30 : .20) : .035;
      visual.labelEl.classList.toggle('is-selected', isSelected);
      visual.labelEl.classList.toggle('is-hovered', isHovered);
      visual.labelEl.classList.toggle('is-dimmed', !isHighlighted);
    }

    for (const edge of this.edgeVisuals) {
      const touchesActive =
        activeId !== null && (edge.from === activeId || edge.to === activeId);
      const bothMatchFilter =
        !this.matchingFilterIds ||
        (this.matchingFilterIds.has(edge.from) &&
          this.matchingFilterIds.has(edge.to));

      const isRoute = routeEdges.has(key(edge.from, edge.to));
      if ((touchesActive || isRoute) && (bothMatchFilter || isRoute)) {
        edge.targetOpacity = 1;
        edge.targetColor.copy(this.selectedNodeId ? whiteGold : amber);
        edge.targetBeam = this.selectedNodeId ? 1 : .55;
      } else if (activeId !== null || !bothMatchFilter) {
        edge.targetOpacity = bothMatchFilter ? .30 : .09;
        edge.targetColor.copy(iron);
        edge.targetBeam = astrolabe ? edge.baseBeam * .22 : 0;
      } else {
        edge.targetOpacity = edge.baseOpacity;
        edge.targetColor.copy(edge.baseColor);
        edge.targetBeam = edge.baseBeam;
      }
    }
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
    const right = this.selectedNodeId && width > 720 ? 370 : 0;
    const bottom = this.selectedNodeId && width <= 720 ? height * .62 + 8 : 0;
    const usableWidth = width - right;
    const usableHeight = height - bottom;
    const collides = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    const fits = (box: Box) => box.x >= 3 && box.y >= 3 && box.x + box.w <= usableWidth - 3 && box.y + box.h <= usableHeight - 3;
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
      const radius = this.viewport.zoom * visual.group.scale.x * (this.theme.name === 'astrolabe' ? 1.44 : visual.data.featured || Math.hypot(visual.group.position.x, visual.group.position.z) < .1 ? 1.23 : .87);
      anchors.set(visual, { x, y, radius });
      if (this.projection.z >= -1 && this.projection.z <= 1) {
        occupied.push({ x: x - radius - 2, y: y - radius - 2, w: 2 * radius + 4, h: 2 * radius + 4 });
      }
    }

    // Try four directions in priority order, with a second staggered row for tight rings.
    for (const visual of labels) {
      const el = visual.labelEl;
      if (!visual.labelWidth && el.offsetWidth) visual.labelWidth = el.offsetWidth;
      if (!visual.labelHeight && el.offsetHeight) visual.labelHeight = el.offsetHeight;
      const w = visual.labelWidth || 100, h = visual.labelHeight || 22;
      const { x, y, radius } = anchors.get(visual)!;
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
      const placement = visible && (active || visual.targetOpacity >= .5) ? candidates.find(candidate => {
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

    for (const label of this.ringLabels) {
      this.projection.setFromMatrixPosition(label.matrixWorld).project(this.camera);
      const w = label.element.offsetWidth, h = label.element.offsetHeight;
      const x = (this.projection.x + 1) * width / 2 - w / 2;
      const y = (1 - this.projection.y) * height / 2 - h / 2;
      const box = { x, y, w, h };
      const hide = this.selectedNodeId !== null || width <= 560 || !fits(box) || occupied.some(other => collides(box, other));
      label.element.style.opacity = hide ? '0' : '1';
      if (!hide) occupied.push(box);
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
      const preset = THEME_PRESETS[this.theme.name];
      this.dashOffset.value = this.reducedMotion ? 0 : this.animationTime * .5;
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

        visual.coreMaterial.opacity = visual.currentOpacity;
        visual.coreMaterial.depthWrite = visual.currentOpacity > .65;
        for (const material of visual.socketMaterials) {
          // The iron wheel remains tangible when unrelated projects are dimmed.
          material.opacity = this.theme.name === 'astrolabe' ? visual.currentOpacity : .30 + .70 * visual.currentOpacity;
          material.depthWrite = this.theme.name === 'astrolabe' && material.map ? false : visual.currentOpacity > .65;
        }

        visual.currentGlow = THREE.MathUtils.lerp(visual.currentGlow, visual.targetGlow, lerpAlpha);
        const selected = visual.data.id === this.selectedNodeId;
        const focused = selected || visual.data.id === this.hoveredNodeId;
        if (visual.coreMaterial instanceof THREE.MeshStandardMaterial) visual.coreMaterial.emissiveIntensity = .22 + visual.currentGlow * 1.8;
        else if (this.theme.name === 'astrolabe' && visual.data.status === 'in-progress') visual.coreMaterial.opacity *= .65;
        const pulse = this.reducedMotion ? 1 : 1 + Math.sin(this.animationTime * 1.7 + visual.phase) * .13;
        visual.haloMaterial.opacity = Math.min(1, visual.currentGlow * preset.glow * pulse * (this.theme.name === 'astrolabe' && visual.data.status === 'in-progress' && !focused ? .22 : 1));
        visual.accentRingMaterial.opacity = this.theme.name === 'astrolabe'
          ? (focused ? Math.min(1, visual.currentGlow * 1.3) : Math.hypot(visual.group.position.x, visual.group.position.z) < .1 ? .65 : 0) * visual.currentOpacity
          : Math.min(1, .30 + visual.currentGlow) * visual.currentOpacity;
        if (focused) {
          visual.accentRingMaterial.color.set(preset.activeEdge);
          visual.haloMaterial.color.copy(visual.baseColor).lerp(visual.accentRingMaterial.color, .48);
        } else {
          visual.accentRingMaterial.color.copy(visual.baseColor);
          visual.haloMaterial.color.copy(visual.baseColor);
        }
      }

      // Smooth edge opacity & color transitions
      for (const edge of this.edgeVisuals) {
        edge.material.opacity = THREE.MathUtils.lerp(
          edge.material.opacity,
          edge.targetOpacity,
          lerpAlpha,
        );
        edge.material.color.lerp(edge.targetColor, lerpAlpha);
        edge.beamMaterial.color.copy(edge.material.color);
        edge.hazeMaterial.color.copy(edge.material.color);
        edge.beamMaterial.opacity = THREE.MathUtils.lerp(edge.beamMaterial.opacity, edge.targetBeam, lerpAlpha);
        edge.hazeMaterial.opacity = edge.beamMaterial.opacity * .18 * preset.glow;
        edge.beam.visible = edge.haze.visible = edge.beamMaterial.opacity > .015;
        edge.shimmer.visible = preset.glow > 0 && !this.reducedMotion && edge.beamMaterial.opacity > .035
          && (this.theme.name !== 'astrolabe' || edge.targetBeam > edge.baseBeam);
        if (edge.shimmer.visible) {
          const length = Math.max(1, edge.length);
          const t = (this.animationTime * 3.4 / length + edge.phase) % 1;
          edge.shimmer.position.copy(edge.curve.getPointAt(t));
          edge.shimmer.position.y += .35;
          edge.shimmerMaterial.opacity = Math.sin(t * Math.PI) * edge.beamMaterial.opacity * .9;
          edge.hazeMaterial.opacity *= .85 + .15 * Math.sin(this.animationTime * 2 + edge.phase);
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
