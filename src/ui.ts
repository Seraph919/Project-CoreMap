import { formatCategoryLabel } from './layout';
import { THEME_PRESETS, themeCategoryColor } from './themes';
import type {
  ComputedNode,
  FilterState,
  GraphTheme,
  GraphThemeName,
  GraphViewMode,
  ProjectNode,
} from './types';

export interface UICallbacks {
  onFilterChange: (filter: FilterState) => void;
  onViewChange: (view: GraphViewMode) => void;
  onCloseDrawer: () => void;
  onResetCamera: () => void;
  onZoomCamera: (factor: number) => void;
  onFocusFromList: (nodeId: string) => void;
}

/**
 * Validates external URLs so untrusted JSON cannot inject `javascript:` links.
 */
function sanitizeUrl(url?: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('./')
  ) {
    return trimmed;
  }
  return null;
}

/**
 * Complete Shadow DOM stylesheet for complete CSS isolation from any host portfolio.
 */
export function getComponentStyles(): string {
  return `
    :host {
      --pg-accent: #c9a46c;
      --pg-bg: #08090c;
      --pg-surface: #0e1116;
      --pg-forged: linear-gradient(180deg, #24231f, #111217 48%, #0c0e12);
      --pg-surface-strong: #0e1116;
      --pg-border: #594832;
      --pg-bevel: inset 0 1px 0 #ad8b5e55, inset 0 -1px 0 #000, 0 2px 8px #0008;
      --pg-text: #e8dec9;
      --pg-text-muted: #b0a89b;
      --pg-radius: 2px;
      --pg-serif: Georgia, 'Times New Roman', serif;
      --pg-font: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;

      display: block;
      container-type: inline-size;
      position: relative;
      width: 100%;
      height: 100%;
      min-height: 480px;
      font-family: var(--pg-font);
      color: var(--pg-text);
      background: radial-gradient(ellipse at 50% 47%, color-mix(in srgb, var(--pg-bg) 94%, var(--pg-accent)), var(--pg-bg) 72%);
      overflow: hidden;
      box-sizing: border-box;
      border-radius: inherit;
      -webkit-font-smoothing: antialiased;
    }

    :host([transparent]) {
      background: transparent;
    }

    *, *::before, *::after {
      box-sizing: border-box;
    }

    .pg-shell {
      position: relative;
      width: 100%;
      height: 100%;
      min-height: inherit;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr) auto;
      overflow: hidden;
    }

    /* WebGL + CSS2D viewport */
    .pg-stage {
      position: relative;
      grid-row: 2;
      grid-column: 1;
      min-width: 0;
      min-height: 0;
      overflow: hidden;
      transition: opacity 0.25s ease;
    }

    .pg-stage.is-hidden {
      visibility: hidden;
      opacity: 0;
      pointer-events: none;
    }

    /* Engraved wheel labels */
    .pg-node-label {
      appearance: none;
      font-family: var(--pg-serif);
      padding: 3px 6px;
      border: 1px solid transparent;
      border-radius: 2px;
      background: color-mix(in srgb, var(--pg-bg) 82%, transparent);
      color: #e1d5ba;
      font-size: 11px;
      line-height: 15px;
      font-weight: 600;
      letter-spacing: .045em;
      text-transform: uppercase;
      white-space: nowrap;
      max-width: 180px;
      overflow: hidden;
      text-overflow: ellipsis;
      text-shadow: 0 1px 3px #000;
      user-select: none;
      cursor: pointer;
      pointer-events: auto;
      transition: opacity 0.18s ease, border-color 0.18s ease, background 0.18s ease;
    }

    .pg-node-label.is-featured { color: #f1dbab; border-color: #735638; }
    .pg-node-label.is-progress { border-bottom: 1px dashed var(--pg-node-color); }
    .pg-node-label.is-hovered,
    .pg-node-label.is-selected,
    .pg-node-label:focus-visible {
      border-color: var(--pg-node-color);
      color: #fef3c7;
      background: #15120e;
      box-shadow: inset 0 1px 0 #c9a46c55, 0 2px 8px #000;
    }
    .pg-node-label.is-dimmed { opacity: .20; }
    .pg-node-label.is-occluded { visibility: hidden; opacity: 0; pointer-events: none; }

    .pg-ring-label {
      font-family: var(--pg-serif);
      padding: 2px 5px;
      color: #b5a07c;
      background: color-mix(in srgb, var(--pg-bg) 85%, transparent);
      font-size: 10px;
      font-weight: 500;
      letter-spacing: .065em;
      text-transform: uppercase;
      text-shadow: 0 1px 2px #000;
      white-space: nowrap;
      user-select: none;
    }

    /* Top HUD bar */
    .pg-topbar {
      position: relative;
      grid-row: 1;
      grid-column: 1;
      margin: 12px 12px 0;
      z-index: 20;
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      pointer-events: none;
    }

    .pg-controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      max-width: 100%;
      padding: 5px;
      border-radius: var(--pg-radius);
      background: var(--pg-forged);
      border: 1px solid var(--pg-border);
      box-shadow: var(--pg-bevel);
      pointer-events: auto;
    }

    .pg-search {
      width: 164px;
      min-height: 34px;
      padding: 7px 10px;
      border-radius: 2px;
      border: 1px solid var(--pg-border);
      background: var(--pg-bg);
      color: var(--pg-text);
      font-size: 13px;
      font-family: inherit;
      outline: none;
      transition: border-color 0.18s ease;
    }

    .pg-search::placeholder {
      color: var(--pg-text-muted);
    }

    .pg-search:focus,
    .pg-select:focus {
      border-color: var(--pg-accent);
    }

    .pg-pills {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px;
    }

    .pg-pill {
      appearance: none;
      border: 1px solid #3c3427;
      background: linear-gradient(#1c1d20, #111217);
      color: var(--pg-text-muted);
      font-family: inherit;
      font-size: 12px;
      font-weight: 500;
      padding: 5px 10px;
      border-radius: 2px;
      min-height: 32px;
      cursor: pointer;
      transition: color 0.16s ease, background 0.16s ease, border-color 0.16s ease;
    }

    .pg-pill[data-category]:not([data-category="all"])::before {
      content: '';
      display: inline-block;
      width: 7px;
      height: 7px;
      margin-right: 6px;
      transform: rotate(45deg);
      background: var(--pg-category-color);
      border: 1px solid #e0c9a766;
      box-shadow: 0 0 5px color-mix(in srgb, var(--pg-category-color) 55%, transparent);
    }

    .pg-pill:hover {
      color: var(--pg-text);
      background: #292219;
    }

    .pg-pill.is-active {
      color: var(--pg-text);
      background: linear-gradient(180deg, color-mix(in srgb, var(--pg-accent) 30%, #171310), #211a12);
      border-color: var(--pg-accent);
      box-shadow: inset 0 1px 0 #f2d2a244;
      font-weight: 600;
    }

    .pg-select {
      padding: 6px 10px;
      min-height: 34px;
      max-width: 174px;
      color-scheme: dark;
      border-radius: 2px;
      border: 1px solid var(--pg-border);
      background: var(--pg-bg);
      color: var(--pg-text);
      font-size: 12px;
      font-family: inherit;
      cursor: pointer;
      outline: none;
    }

    .pg-count {
      font-size: 11px;
      color: var(--pg-text-muted);
      padding: 0 4px;
      white-space: nowrap;
    }

    /* Top-right view toggle */
    .pg-view-toggle {
      display: inline-flex;
      padding: 4px;
      border-radius: var(--pg-radius);
      background: var(--pg-forged);
      border: 1px solid var(--pg-border);
      box-shadow: var(--pg-bevel);
      pointer-events: auto;
      gap: 4px;
    }

    .pg-toggle-btn {
      appearance: none;
      border: 1px solid #3c3427;
      background: linear-gradient(#1c1d20, #111217);
      color: var(--pg-text-muted);
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      padding: 8px 14px;
      min-height: 34px;
      border-radius: 2px;
      cursor: pointer;
      transition: all 0.16s ease;
    }

    .pg-toggle-btn:hover {
      color: var(--pg-text);
    }

    .pg-toggle-btn.is-active {
      background: linear-gradient(180deg, color-mix(in srgb, var(--pg-accent) 34%, #171310), #241c13);
      border-color: var(--pg-accent);
      color: #f4dfb5;
    }

    /* Camera navigation stays available without activating wheel capture. */
    .pg-footer-hud {
      position: relative;
      grid-row: 3;
      grid-column: 1;
      margin: 0 12px 12px;
      z-index: 15;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      pointer-events: none;
    }

    .pg-footer-hud[hidden] { display: none; }

    .pg-hint {
      padding: 4px 0;
      color: var(--pg-text-muted);
      font-size: 11px;
      line-height: 1.5;
    }

    .pg-hint.is-zoom-active { color: var(--pg-text); }

    .pg-camera-controls {
      display: flex;
      gap: 3px;
      padding: 4px;
      border: 1px solid var(--pg-border);
      border-radius: var(--pg-radius);
      background: var(--pg-surface);
      pointer-events: auto;
      margin-left: auto;
    }

    .pg-reset-btn, .pg-zoom-btn {
      appearance: none;
      min-height: 34px;
      border: 1px solid transparent;
      border-radius: 2px;
      background: transparent;
      color: var(--pg-text);
      font-family: inherit;
      font-size: 12px;
      font-weight: 550;
      cursor: pointer;
      padding: 5px 10px;
      transition: background 0.15s ease, border-color 0.15s ease;
    }
    .pg-zoom-btn { width: 34px; padding: 0; font-size: 19px; line-height: 1; }
    .pg-reset-btn:hover, .pg-zoom-btn:hover {
      background: color-mix(in srgb, var(--pg-accent) 13%, var(--pg-bg));
      border-color: var(--pg-border);
    }

    button:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible {
      outline: 2px solid var(--pg-accent);
      outline-offset: 2px;
    }

    /* Forged project details */
    .pg-drawer {
      position: relative;
      grid-row: 2;
      grid-column: 1;
      justify-self: end;
      min-height: 0;
      margin: 8px 12px;
      width: min(350px, calc(100% - 24px));
      z-index: 30;
      display: flex;
      flex-direction: column;
      border-radius: 2px;
      background: var(--pg-surface-strong);
      border: 1px solid var(--pg-border);
      box-shadow: 0 0 0 1px #111, 0 0 0 3px #493722, inset 0 0 0 2px #29221d, 0 16px 40px #000b;
      transform: translateX(calc(100% + 28px));
      opacity: 0;
      pointer-events: none;
      transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease;
      overflow: hidden;
    }

    .pg-drawer.is-open {
      transform: translateX(0);
      opacity: 1;
      pointer-events: auto;
    }

    .pg-drawer-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding: 15px 15px 12px;
      background: linear-gradient(180deg, color-mix(in srgb, var(--pg-category-color, var(--pg-accent)) 39%, #29221d), color-mix(in srgb, var(--pg-category-color, var(--pg-accent)) 15%, #0e1116));
      border-top: 1px solid color-mix(in srgb, var(--pg-category-color, var(--pg-accent)) 65%, #bba382);
      border-bottom: 2px solid #8c6b41;
      box-shadow: inset 0 1px 0 #e2c8a344, inset 0 -1px 0 #000a;
    }

    .pg-drawer-title {
      margin: 0;
      font-size: 19px;
      font-weight: 700;
      line-height: 1.25;
      color: #f7e8c8;
      font-family: var(--pg-serif);
      text-transform: uppercase;
      letter-spacing: .05em;
      overflow-wrap: anywhere;
      text-shadow: 0 2px 3px #000;
    }

    .pg-drawer-role {
      margin: 6px 0 0;
      font-size: 12px;
      color: #e0d1bb;
    }

    .pg-close-btn {
      appearance: none;
      width: 30px;
      height: 30px;
      flex-shrink: 0;
      border-radius: 2px;
      border: 1px solid var(--pg-border);
      background: var(--pg-forged);
      box-shadow: var(--pg-bevel);
      color: var(--pg-text);
      font-size: 18px;
      line-height: 1;
      cursor: pointer;
      display: grid;
      place-items: center;
      transition: background 0.15s ease, border-color 0.15s ease;
    }

    .pg-close-btn:hover {
      background: #33271c;
      border-color: var(--pg-accent);
    }

    .pg-drawer-body {
      padding: 16px 18px 20px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .pg-badges {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .pg-badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 9px;
      border-radius: 2px;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.02em;
      border: 1px solid var(--pg-border);
      background: #16171a;
      color: var(--pg-text);
    }

    .pg-badge.is-completed {
      border-color: color-mix(in srgb, var(--pg-accent) 55%, transparent);
      background: color-mix(in srgb, var(--pg-accent) 16%, transparent);
      color: var(--pg-accent);
    }

    .pg-badge.is-in-progress {
      border-color: #8e7650;
      background: #281f14;
      color: #e9c68f;
    }

    .pg-badge.is-featured {
      border-color: #ab8950;
      background: #2c2418;
      color: #f0d196;
    }

    .pg-preview-img {
      width: 100%;
      aspect-ratio: 16 / 9;
      object-fit: cover;
      border-radius: 2px;
      border: 1px solid var(--pg-border);
      background: rgba(2, 6, 12, 0.6);
    }

    .pg-description {
      margin: 0;
      font-size: 13.5px;
      line-height: 1.6;
      color: #d8d0c1;
    }

    .pg-tech-list {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(105px, 1fr));
      gap: 3px 10px;
      padding: 10px 0 4px;
      border-top: 1px solid #54432e;
    }

    .pg-tech-pill {
      display: flex;
      align-items: baseline;
      gap: 6px;
      padding: 4px 0;
      font-size: 12px;
      color: #ddd3c1;
      overflow-wrap: anywhere;
    }
    .pg-tech-pill::before { content: '◆'; color: var(--pg-accent); font-size: 7px; flex-shrink: 0; }

    .pg-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 4px;
    }

    .pg-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 9px 14px;
      border-radius: 2px;
      font-size: 13px;
      font-weight: 600;
      text-decoration: none;
      cursor: pointer;
      transition: transform 0.14s ease, opacity 0.14s ease, border-color 0.14s ease;
    }

    .pg-btn:hover {
      transform: translateY(-1px);
    }

    .pg-btn-primary {
      background: linear-gradient(#bf9a60, #8c6234);
      color: #0c0b09;
      border: 1px solid #d8b681;
      box-shadow: var(--pg-bevel);
    }

    .pg-btn-secondary {
      background: #16171a;
      color: var(--pg-text);
      border: 1px solid var(--pg-border);
    }

    .pg-btn-secondary:hover {
      border-color: var(--pg-accent);
    }

    /* Accessible List View fallback */
    .pg-list-view {
      position: relative;
      grid-row: 2 / 4;
      grid-column: 1;
      z-index: 16;
      padding: 12px 18px 24px;
      min-height: 0;
      overflow-y: auto;
      background: var(--pg-bg);
    }

    :host([transparent]) .pg-list-view {
      background: var(--pg-surface);
    }

    .pg-list-view[hidden] {
      display: none;
    }

    .pg-card-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
      gap: 14px;
      max-width: 1200px;
      margin: 0 auto;
    }

    .pg-card {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 16px;
      border-radius: 2px;
      background: var(--pg-surface-strong);
      border: 1px solid var(--pg-border);
      border-top: 2px solid var(--pg-category-color, var(--pg-border));
      box-shadow: var(--pg-bevel);
      transition: border-color 0.18s ease, transform 0.18s ease;
    }

    .pg-card:hover {
      border-color: color-mix(in srgb, var(--pg-accent) 65%, transparent);
      transform: translateY(-2px);
    }

    .pg-card-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
    }

    .pg-card-title {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      color: #f0dfbd;
      font-family: var(--pg-serif);
      text-transform: uppercase;
      letter-spacing: .035em;
    }

    .pg-card-role {
      font-size: 12px;
      color: var(--pg-text-muted);
      margin: 2px 0 0;
    }

    .pg-card-footer {
      margin-top: auto;
      padding-top: 8px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    .pg-card-link {
      font-size: 12px;
      font-weight: 600;
      color: var(--pg-accent);
      text-decoration: none;
      padding: 5px 10px;
      border-radius: 2px;
      border: 1px solid color-mix(in srgb, var(--pg-accent) 45%, transparent);
      background: color-mix(in srgb, var(--pg-accent) 10%, transparent);
    }

    .pg-card-link:hover {
      background: var(--pg-accent);
      color: #041014;
    }

    .pg-card-3d-btn {
      margin-left: auto;
      appearance: none;
      border: 1px solid var(--pg-border);
      background: transparent;
      color: var(--pg-text-muted);
      font-family: inherit;
      font-size: 11.5px;
      font-weight: 600;
      padding: 5px 9px;
      border-radius: 2px;
      cursor: pointer;
    }

    .pg-card-3d-btn:hover {
      color: var(--pg-text);
      border-color: var(--pg-accent);
    }

    .pg-status-banner {
      position: absolute;
      inset: 0;
      z-index: 25;
      display: grid;
      place-items: center;
      padding: 24px;
      text-align: center;
      color: var(--pg-text-muted);
      font-size: 14px;
      pointer-events: none;
    }

    .pg-status-banner[hidden] {
      display: none;
    }

    .pg-empty-state {
      text-align: center;
      padding: 48px 16px;
      color: var(--pg-text-muted);
      font-size: 14px;
    }

    /* Presets share layout and interaction styles; only visual tokens change. */
    .pg-shell:not([data-theme="rpg"]) {
      --pg-serif: var(--pg-font);
      --pg-forged: var(--pg-surface);
      --pg-bevel: none;
      --pg-radius: 6px;
    }
    .pg-shell:not([data-theme="rpg"]) :is(.pg-pill, .pg-toggle-btn, .pg-btn-secondary, .pg-badge, .pg-close-btn) {
      background: var(--pg-surface);
      color: var(--pg-text-muted);
      border-color: var(--pg-border);
      box-shadow: none;
      border-radius: var(--pg-radius);
    }
    .pg-shell:not([data-theme="rpg"]) :is(.pg-pill.is-active, .pg-toggle-btn.is-active, .pg-badge.is-completed) {
      background: color-mix(in srgb, var(--pg-accent) 14%, var(--pg-surface));
      color: var(--pg-accent);
      border-color: var(--pg-accent);
    }
    .pg-shell:not([data-theme="rpg"]) :is(.pg-pill, .pg-toggle-btn, .pg-close-btn):hover {
      color: var(--pg-text);
      border-color: var(--pg-accent);
    }
    .pg-shell:not([data-theme="rpg"]) :is(.pg-description, .pg-tech-pill, .pg-drawer-title, .pg-card-title, .pg-node-label) {
      color: var(--pg-text);
      text-shadow: none;
    }
    .pg-shell:not([data-theme="rpg"]) :is(.pg-ring-label, .pg-drawer-role) {
      color: var(--pg-text-muted);
      text-shadow: none;
    }
    .pg-shell:not([data-theme="rpg"]) :is(.pg-drawer, .pg-card) {
      border-radius: var(--pg-radius);
      box-shadow: 0 12px 30px #0002;
    }
    .pg-shell:not([data-theme="rpg"]) .pg-drawer-header {
      background: var(--pg-surface);
      border: 0;
      border-bottom: 1px solid var(--pg-border);
      box-shadow: none;
    }
    .pg-shell:not([data-theme="rpg"]) .pg-node-label.is-featured { border-color: var(--pg-border); }
    .pg-shell:not([data-theme="rpg"]) :is(.pg-node-label.is-hovered, .pg-node-label.is-selected, .pg-node-label:focus-visible) {
      background: var(--pg-surface);
      border-color: var(--pg-accent);
      box-shadow: none;
    }
    .pg-shell:not([data-theme="rpg"]) .pg-tech-list { border-color: var(--pg-border); }
    .pg-shell:not([data-theme="rpg"]) .pg-tech-pill::before { content: '·'; font-size: 13px; }
    .pg-shell:not([data-theme="rpg"]) .pg-btn-primary {
      background: var(--pg-accent);
      border: 1px solid var(--pg-accent);
      color: var(--pg-bg);
      box-shadow: none;
    }
    .pg-shell:not([data-theme="rpg"]) .pg-pill::before { transform: none; border-radius: 50%; border: 0; }

    .pg-shell[data-theme="astrolabe"] {
      --pg-radius: 0px;
      font-family: var(--pg-font);
    }
    .pg-shell[data-theme="astrolabe"] :is(.pg-controls, .pg-view-toggle, .pg-camera-controls) {
      background: transparent; border: 0; border-bottom: 1px solid var(--pg-border);
    }
    .pg-shell[data-theme="astrolabe"] .pg-drawer { border: 0; box-shadow: none; background: var(--pg-bg); }
    .pg-shell[data-theme="astrolabe"] .pg-drawer-header { background: transparent; border-bottom-color: var(--pg-accent); }
    .pg-shell[data-theme="astrolabe"] .pg-drawer-title { font-size: 23px; font-weight: 500; letter-spacing: .12em; }
    .pg-shell[data-theme="astrolabe"] .pg-node-label {
      font-size: 10px; font-weight: 500; letter-spacing: .055em;
      text-transform: none; padding: 1px 3px; border: 1px solid transparent;
      background: color-mix(in srgb, var(--pg-bg) 70%, transparent);
      color: #dce1e6; text-shadow: 0 1px 4px #000;
    }
    .pg-shell[data-theme="astrolabe"] .pg-node-label.is-featured { border-color: transparent; }
    .pg-shell[data-theme="astrolabe"] .pg-node-label.is-progress { color: #8692a4; }
    .pg-shell[data-theme="astrolabe"] :is(.pg-node-label.is-selected, .pg-node-label.is-hovered, .pg-node-label:focus-visible) {
      color: #fff; border-bottom-color: var(--pg-accent); background: var(--pg-bg);
    }
    .pg-shell[data-theme="astrolabe"] .pg-ring-label { color: var(--pg-accent); }

    .pg-shell[data-theme="holy-graph"] { --pg-radius: 12px; }
    .pg-shell[data-theme="holy-graph"] :is(.pg-controls, .pg-view-toggle, .pg-camera-controls, .pg-drawer, .pg-card) {
      background: color-mix(in srgb, var(--pg-surface) 84%, transparent);
      backdrop-filter: blur(12px);
      box-shadow: 0 6px 25px #0004;
    }
    .pg-shell[data-theme="holy-graph"] :is(.pg-drawer-title, .pg-card-title, .pg-node-label) { text-transform: none; letter-spacing: 0; }

    .pg-shell[data-theme="cyber"] {
      --pg-radius: 0px;
      font-family: var(--pg-font);
    }
    .pg-shell[data-theme="cyber"] :is(.pg-controls, .pg-view-toggle, .pg-camera-controls, .pg-drawer, .pg-card) {
      border-top: 1px solid var(--pg-accent);
      background: linear-gradient(135deg, #10243b, var(--pg-surface) 45%);
    }
    .pg-shell[data-theme="cyber"] .pg-node-label { letter-spacing: .07em; }
    .pg-shell[data-theme="cyber"] .pg-pill::before { border-radius: 0; clip-path: polygon(25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%); }
    .pg-shell[data-theme="cyber"] .pg-drawer-title { letter-spacing: .08em; font-weight: 500; }

    .pg-shell[data-theme="minimal"] { --pg-radius: 8px; }
    .pg-shell[data-theme="minimal"] .pg-select { color-scheme: light; }
    .pg-shell[data-theme="minimal"] :is(.pg-node-label, .pg-card-title, .pg-drawer-title, .pg-ring-label) { text-transform: none; letter-spacing: 0; }
    .pg-shell[data-theme="minimal"] .pg-node-label { background: color-mix(in srgb, var(--pg-bg) 92%, transparent); font-size: 11px; font-weight: 500; }
    .pg-shell[data-theme="minimal"] .pg-card { border-top: 1px solid var(--pg-border); }
    .pg-shell[data-theme="minimal"] .pg-drawer-header { padding: 20px 16px 14px; }
    .pg-shell[data-theme="minimal"] .pg-pill::before { box-shadow: none; }
    .pg-shell[data-theme="minimal"] .pg-btn-primary { color: white; }
    .pg-shell[data-theme="minimal"] .pg-card-link:hover { color: white; }

    /* Mobile bottom sheet & responsive adjustments */
    @container (max-width: 780px) {
      .pg-controls { flex: 1 1 100%; }
      .pg-view-toggle { margin-left: auto; }
    }

    @container (max-width: 720px) {
      .pg-drawer {
        align-self: end;
        justify-self: stretch;
        width: auto;
        max-height: 62%;
        transform: translateY(calc(100% + 24px));
      }
      .pg-drawer.is-open { transform: translateY(0); }
    }

    @container (max-width: 560px) {
      .pg-topbar {
        margin: 10px 10px 0;
      }

      .pg-controls { gap: 4px; padding: 5px; }
      .pg-search { width: 100%; flex: 1 0 100%; }
      .pg-pills { flex: 1 1 100%; }
      .pg-select { max-width: 65%; }
      .pg-count { margin-left: auto; }
      .pg-node-label { font-size: 11px; padding-inline: 6px; }
      .pg-ring-label { visibility: hidden; }

      .pg-hint { display: none; }
      .pg-card-grid { grid-template-columns: minmax(0, 1fr); }
    }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { transition: none !important; }
    }
  `;
}

/**
 * Manages the Shadow DOM HTML/CSS overlay: filter bar, view toggle,
 * forged project drawer, and accessible card list fallback.
 */
export class ProjectGraphUI {
  public readonly stageEl: HTMLDivElement;

  private readonly shadow: ShadowRoot;
  private readonly callbacks: UICallbacks;

  private readonly searchInput: HTMLInputElement;
  private readonly pillsContainer: HTMLDivElement;
  private readonly techSelect: HTMLSelectElement;
  private readonly countBadge: HTMLSpanElement;
  private readonly graphBtn: HTMLButtonElement;
  private readonly listBtn: HTMLButtonElement;
  private readonly hintEl: HTMLDivElement;
  private readonly resetBtn: HTMLButtonElement;
  private readonly footerEl: HTMLDivElement;
  private readonly drawerEl: HTMLElement;
  private readonly drawerTitle: HTMLHeadingElement;
  private readonly drawerRole: HTMLParagraphElement;
  private readonly drawerBadges: HTMLDivElement;
  private readonly drawerBody: HTMLDivElement;
  private readonly listViewEl: HTMLElement;
  private readonly statusBanner: HTMLDivElement;

  private filter: FilterState = {
    query: '',
    category: 'all',
    technology: 'all',
  };
  private allNodes: ComputedNode[] = [];
  private themeName: GraphThemeName = 'rpg';
  private selectedProject: ProjectNode | null = null;

  constructor(shadow: ShadowRoot, callbacks: UICallbacks) {
    this.shadow = shadow;
    this.callbacks = callbacks;

    const style = document.createElement('style');
    style.textContent = getComponentStyles();
    this.shadow.appendChild(style);

    const shell = document.createElement('div');
    shell.className = 'pg-shell';
    shell.innerHTML = `
      <div class="pg-stage" part="stage"></div>

      <header class="pg-topbar" part="topbar">
        <div class="pg-controls" role="search" aria-label="Filter projects">
          <input
            type="search"
            class="pg-search"
            placeholder="Search projects"
            aria-label="Search projects"
          />
          <div class="pg-pills" role="group" aria-label="Category filter"></div>
          <select class="pg-select" aria-label="Filter by technology">
            <option value="all">All technologies</option>
          </select>
          <span class="pg-count" aria-live="polite"></span>
        </div>

        <div class="pg-view-toggle" role="tablist" aria-label="Display mode">
          <button type="button" class="pg-toggle-btn is-active" data-view="graph" role="tab" aria-selected="true">Graph</button>
          <button type="button" class="pg-toggle-btn" data-view="list" role="tab" aria-selected="false">List</button>
        </div>
      </header>

      <div class="pg-footer-hud">
        <div class="pg-hint">Click graph to zoom &middot; Drag to pan</div>
        <div class="pg-camera-controls" role="group" aria-label="Camera controls">
          <button type="button" class="pg-zoom-btn" data-zoom="out" aria-label="Zoom out" title="Zoom out">−</button>
          <button type="button" class="pg-zoom-btn" data-zoom="in" aria-label="Zoom in" title="Zoom in">+</button>
          <button type="button" class="pg-reset-btn">Reset view</button>
        </div>
      </div>

      <aside class="pg-drawer" part="drawer" aria-label="Project details" aria-hidden="true" inert>
        <div class="pg-drawer-header">
          <div>
            <h2 class="pg-drawer-title"></h2>
            <p class="pg-drawer-role"></p>
          </div>
          <button type="button" class="pg-close-btn" aria-label="Close project details">&times;</button>
        </div>
        <div class="pg-drawer-body">
          <div class="pg-badges"></div>
        </div>
      </aside>

      <section class="pg-list-view" part="list-view" aria-label="Project list" hidden></section>
      <div class="pg-status-banner" hidden></div>
    `;
    this.shadow.appendChild(shell);

    this.stageEl = shell.querySelector('.pg-stage')!;
    this.searchInput = shell.querySelector('.pg-search')!;
    this.pillsContainer = shell.querySelector('.pg-pills')!;
    this.techSelect = shell.querySelector('.pg-select')!;
    this.countBadge = shell.querySelector('.pg-count')!;
    this.graphBtn = shell.querySelector('[data-view="graph"]')!;
    this.listBtn = shell.querySelector('[data-view="list"]')!;
    this.hintEl = shell.querySelector('.pg-hint')!;
    this.resetBtn = shell.querySelector('.pg-reset-btn')!;
    this.footerEl = shell.querySelector('.pg-footer-hud')!;
    this.drawerEl = shell.querySelector('.pg-drawer')!;
    this.drawerTitle = shell.querySelector('.pg-drawer-title')!;
    this.drawerRole = shell.querySelector('.pg-drawer-role')!;
    this.drawerBadges = shell.querySelector('.pg-badges')!;
    this.drawerBody = shell.querySelector('.pg-drawer-body')!;
    this.listViewEl = shell.querySelector('.pg-list-view')!;
    this.statusBanner = shell.querySelector('.pg-status-banner')!;

    this.bindEvents();
  }

  public setTheme(theme: GraphTheme): void {
    const host = this.shadow.host as HTMLElement;
    host.style.setProperty('--pg-accent', theme.accentColor);
    host.style.setProperty('--pg-bg', theme.bgColor);
    this.themeName = theme.name;
    this.stageEl.parentElement!.dataset.theme = theme.name;
    const preset = THEME_PRESETS[theme.name];
    for (const [key, value] of Object.entries({ surface: preset.surface, 'surface-strong': preset.surface, border: preset.border, text: preset.text, 'text-muted': preset.muted, font: preset.font })) {
      host.style.setProperty('--pg-' + key, value);
    }
    if (this.selectedProject) this.setSelectedProject(this.selectedProject);
  }

  public setStatus(message: string | null): void {
    if (!message) {
      this.statusBanner.hidden = true;
      this.statusBanner.textContent = '';
      return;
    }
    this.statusBanner.hidden = false;
    this.statusBanner.textContent = message;
  }

  public setNodes(nodes: ComputedNode[]): void {
    this.allNodes = nodes;
    this.buildCategoryPills(nodes);
    this.buildTechDropdown(nodes);
    this.renderList(nodes);
    this.updateMatchCount(nodes.length, nodes.length);
  }

  public setView(view: GraphViewMode): void {
    const isGraph = view === 'graph';
    this.stageEl.classList.toggle('is-hidden', !isGraph);
    this.listViewEl.hidden = isGraph;
    this.footerEl.hidden = !isGraph;
    this.stageEl.inert = !isGraph;

    this.graphBtn.classList.toggle('is-active', isGraph);
    this.graphBtn.setAttribute('aria-selected', String(isGraph));
    this.listBtn.classList.toggle('is-active', !isGraph);
    this.listBtn.setAttribute('aria-selected', String(!isGraph));

    if (!isGraph) {
      this.setSelectedProject(null);
    }
  }

  public setInteractiveZoomHint(active: boolean): void {
    this.hintEl.classList.toggle('is-zoom-active', active);
    this.hintEl.textContent = active
      ? 'Drag to pan · Scroll to zoom · Esc to release'
      : 'Click graph to zoom · Drag to pan';
  }

  public updateFilteredNodes(filtered: ComputedNode[]): void {
    this.renderList(filtered);
    this.updateMatchCount(filtered.length, this.allNodes.length);
  }

  public setSelectedProject(project: ProjectNode | null): void {
    this.selectedProject = project;
    if (!project) {
      const restoreFocus = this.drawerEl.contains(this.shadow.activeElement);
      this.drawerEl.classList.remove('is-open');
      this.drawerEl.setAttribute('aria-hidden', 'true');
      this.drawerEl.inert = true;
      if (restoreFocus) (this.footerEl.hidden ? this.listBtn : this.resetBtn).focus({ preventScroll: true });
      return;
    }

    const categoryColor = themeCategoryColor(this.themeName, project.category);
    this.drawerEl.style.setProperty('--pg-category-color', categoryColor);
    this.drawerTitle.textContent = project.title;
    this.drawerRole.textContent = project.role;

    // Reset body content cleanly
    this.drawerBody.replaceChildren();

    // Status, Category, and Featured badges
    this.drawerBadges.replaceChildren();
    const statusBadge = document.createElement('span');
    statusBadge.className = `pg-badge ${
      project.status === 'completed' ? 'is-completed' : 'is-in-progress'
    }`;
    statusBadge.textContent =
      project.status === 'completed' ? 'Completed' : 'In Progress';
    this.drawerBadges.appendChild(statusBadge);

    const catBadge = document.createElement('span');
    catBadge.className = 'pg-badge';
    catBadge.textContent = formatCategoryLabel(project.category);
    catBadge.style.borderColor = categoryColor;
    this.drawerBadges.appendChild(catBadge);

    if (project.featured) {
      const featBadge = document.createElement('span');
      featBadge.className = 'pg-badge is-featured';
      featBadge.textContent = 'Featured';
      this.drawerBadges.appendChild(featBadge);
    }
    this.drawerBody.appendChild(this.drawerBadges);

    // Optional preview image
    const safeImg = sanitizeUrl(project.imageUrl);
    if (safeImg) {
      const img = document.createElement('img');
      img.className = 'pg-preview-img';
      img.src = safeImg;
      img.alt = `${project.title} preview`;
      img.loading = 'lazy';
      img.addEventListener('error', () => img.remove());
      this.drawerBody.appendChild(img);
    }

    // Description
    const desc = document.createElement('p');
    desc.className = 'pg-description';
    desc.textContent = project.description;
    this.drawerBody.appendChild(desc);

    // Technology pills
    if (project.technologies.length > 0) {
      const techWrap = document.createElement('div');
      techWrap.className = 'pg-tech-list';
      for (const tech of project.technologies) {
        const pill = document.createElement('span');
        pill.className = 'pg-tech-pill';
        pill.textContent = tech;
        techWrap.appendChild(pill);
      }
      this.drawerBody.appendChild(techWrap);
    }

    // Action buttons (Live Website only if provided + GitHub Repo)
    const actions = document.createElement('div');
    actions.className = 'pg-actions';

    const safeLive = sanitizeUrl(project.liveUrl);
    if (safeLive) {
      const liveLink = document.createElement('a');
      liveLink.className = 'pg-btn pg-btn-primary';
      liveLink.href = safeLive;
      liveLink.target = '_blank';
      liveLink.rel = 'noopener noreferrer';
      liveLink.textContent = 'Live Website ↗';
      actions.appendChild(liveLink);
    }

    const safeGithub = sanitizeUrl(project.githubUrl);
    if (safeGithub) {
      const ghLink = document.createElement('a');
      ghLink.className = 'pg-btn pg-btn-secondary';
      ghLink.href = safeGithub;
      ghLink.target = '_blank';
      ghLink.rel = 'noopener noreferrer';
      ghLink.textContent = 'GitHub Repo ↗';
      actions.appendChild(ghLink);
    }

    if (actions.childElementCount > 0) {
      this.drawerBody.appendChild(actions);
    }

    this.drawerEl.inert = false;
    this.drawerEl.classList.add('is-open');
    this.drawerEl.setAttribute('aria-hidden', 'false');
  }

  public dispose(): void {
    this.shadow.replaceChildren();
  }

  // ---------------------------------------------------------------------------
  // Internal builders & event binding
  // ---------------------------------------------------------------------------

  private bindEvents(): void {
    this.searchInput.addEventListener('input', () => {
      this.filter.query = this.searchInput.value;
      this.callbacks.onFilterChange({ ...this.filter });
    });

    this.techSelect.addEventListener('change', () => {
      this.filter.technology = this.techSelect.value;
      this.callbacks.onFilterChange({ ...this.filter });
    });

    this.graphBtn.addEventListener('click', () => {
      this.callbacks.onViewChange('graph');
    });

    this.listBtn.addEventListener('click', () => {
      this.callbacks.onViewChange('list');
    });

    const closeBtn = this.drawerEl.querySelector('.pg-close-btn')!;
    closeBtn.addEventListener('click', () => {
      this.callbacks.onCloseDrawer();
    });

    this.footerEl.querySelector('[data-zoom="in"]')!.addEventListener('click', () => this.callbacks.onZoomCamera(0.8));
    this.footerEl.querySelector('[data-zoom="out"]')!.addEventListener('click', () => this.callbacks.onZoomCamera(1.25));
    this.resetBtn.addEventListener('click', () => {
      this.callbacks.onResetCamera();
    });
  }

  private buildCategoryPills(nodes: ComputedNode[]): void {
    const categories = new Map<string, string>();
    categories.set('all', 'All');
    for (const node of nodes) {
      if (!categories.has(node.normalizedCategory)) {
        categories.set(
          node.normalizedCategory,
          formatCategoryLabel(node.category),
        );
      }
    }

    this.pillsContainer.replaceChildren();
    for (const [slug, label] of categories.entries()) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pg-pill';
      if (this.filter.category === slug) {
        btn.classList.add('is-active');
      }
      btn.dataset.category = slug;
      if (slug !== 'all') btn.style.setProperty('--pg-category-color', themeCategoryColor(this.themeName, slug));
      btn.setAttribute('aria-pressed', String(this.filter.category === slug));
      btn.textContent = label;
      btn.addEventListener('click', () => {
        this.filter.category = slug;
        for (const sibling of this.pillsContainer.querySelectorAll('.pg-pill')) {
          const active = (sibling as HTMLElement).dataset.category === slug;
          sibling.classList.toggle('is-active', active);
          sibling.setAttribute('aria-pressed', String(active));
        }
        this.callbacks.onFilterChange({ ...this.filter });
      });
      this.pillsContainer.appendChild(btn);
    }
  }

  private buildTechDropdown(nodes: ComputedNode[]): void {
    const techSet = new Set<string>();
    for (const node of nodes) {
      for (const tech of node.technologies) {
        techSet.add(tech);
      }
    }
    const sortedTech = Array.from(techSet).sort((a, b) => a.localeCompare(b));

    this.techSelect.replaceChildren();
    const allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = 'All technologies';
    this.techSelect.appendChild(allOpt);

    for (const tech of sortedTech) {
      const opt = document.createElement('option');
      opt.value = tech;
      opt.textContent = tech;
      this.techSelect.appendChild(opt);
    }
    this.techSelect.value = this.filter.technology;
  }

  private updateMatchCount(matched: number, total: number): void {
    const isFiltered =
      this.filter.query.trim().length > 0 ||
      this.filter.category !== 'all' ||
      this.filter.technology !== 'all';

    this.countBadge.textContent = isFiltered
      ? `${matched} / ${total}`
      : `${total} projects`;
  }

  private renderList(nodes: ComputedNode[]): void {
    this.listViewEl.replaceChildren();

    if (nodes.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'pg-empty-state';
      empty.textContent = 'No projects match the current filters.';
      this.listViewEl.appendChild(empty);
      return;
    }

    const grid = document.createElement('div');
    grid.className = 'pg-card-grid';

    for (const node of nodes) {
      const card = document.createElement('article');
      card.className = 'pg-card';
      card.style.setProperty('--pg-category-color', themeCategoryColor(this.themeName, node.category));

      const head = document.createElement('div');
      head.className = 'pg-card-head';

      const titleWrap = document.createElement('div');
      const title = document.createElement('h3');
      title.className = 'pg-card-title';
      title.textContent = node.title;
      const role = document.createElement('p');
      role.className = 'pg-card-role';
      role.textContent = node.role;
      titleWrap.append(title, role);

      const status = document.createElement('span');
      status.className = `pg-badge ${
        node.status === 'completed' ? 'is-completed' : 'is-in-progress'
      }`;
      status.textContent =
        node.status === 'completed' ? 'Completed' : 'In Progress';

      head.append(titleWrap, status);

      const desc = document.createElement('p');
      desc.className = 'pg-description';
      desc.textContent = node.description;

      const techList = document.createElement('div');
      techList.className = 'pg-tech-list';
      for (const tech of node.technologies) {
        const pill = document.createElement('span');
        pill.className = 'pg-tech-pill';
        pill.textContent = tech;
        techList.appendChild(pill);
      }

      const footer = document.createElement('div');
      footer.className = 'pg-card-footer';

      const safeLive = sanitizeUrl(node.liveUrl);
      if (safeLive) {
        const liveA = document.createElement('a');
        liveA.className = 'pg-card-link';
        liveA.href = safeLive;
        liveA.target = '_blank';
        liveA.rel = 'noopener noreferrer';
        liveA.textContent = 'Live ↗';
        footer.appendChild(liveA);
      }

      const safeGh = sanitizeUrl(node.githubUrl);
      if (safeGh) {
        const ghA = document.createElement('a');
        ghA.className = 'pg-card-link';
        ghA.href = safeGh;
        ghA.target = '_blank';
        ghA.rel = 'noopener noreferrer';
        ghA.textContent = 'GitHub ↗';
        footer.appendChild(ghA);
      }

      const view3dBtn = document.createElement('button');
      view3dBtn.type = 'button';
      view3dBtn.className = 'pg-card-3d-btn';
      view3dBtn.textContent = 'Inspect in 3D';
      view3dBtn.addEventListener('click', () => {
        this.callbacks.onFocusFromList(node.id);
      });
      footer.appendChild(view3dBtn);

      card.append(head, desc, techList, footer);
      grid.appendChild(card);
    }

    this.listViewEl.appendChild(grid);
  }
}
