import type { GraphThemeName } from './types';

export type GraphLayout = 'circle' | 'fan';

// The fan is centered below the first project, giving the progression a curved inner spine.
export const ASTROLABE_CENTER_Z = 5.5;
// Static spider-web spoke geometry for circular themes (12 spokes = 30° intervals).
export const SPIDER_SPOKE_COUNT = 12;
export const SPIDER_SUBDIVISION_COUNT = 24;
export const SPIDER_SPOKE_ANGLES: readonly number[] = Array.from(
  { length: SPIDER_SPOKE_COUNT },
  (_, i) => -Math.PI + (i / SPIDER_SPOKE_COUNT) * Math.PI * 2,
);
export const ASTROLABE = {
  guide: '#68758b',
  idleEdge: '#778495',
  activeEdge: '#ffffff',
  coreHalo: '#50b5ff',
  personalHalo: '#e7a567',
  dust: .10,
};

export interface ThemePreset {
  id: GraphThemeName;
  label: string;
  nodeStyle: 'ivory' | 'jewel' | 'progress' | 'hex' | 'dot';
  guideStyle: 'astrolabe' | 'engraved' | 'rings' | 'radar';
  edgeStyle: 'arc' | 'straight' | 'circuit';
  font: string;
  layout: GraphLayout;
  background: string;
  stageBackground: string;
  accent: string;
  guide: string;
  idleEdge: string;
  activeEdge: string;
  dust: number;
  glow: number;
  surface: string;
  border: string;
  text: string;
  muted: string;
  light: boolean;
}

export const THEME_PRESETS: Record<GraphThemeName, ThemePreset> = {
  astrolabe: {
    id: 'astrolabe',
    label: 'Astrolabe',
    nodeStyle: 'ivory',
    guideStyle: 'astrolabe',
    edgeStyle: 'arc',
    font: '"Avenir Next", "Century Gothic", system-ui, sans-serif',
    layout: 'fan',
    background: '#0b0d12',
    stageBackground: 'radial-gradient(ellipse at 50% 65%, #10172186, #040609d9 85%)',
    accent: '#50b5ff',
    guide: ASTROLABE.guide,
    idleEdge: ASTROLABE.idleEdge,
    activeEdge: ASTROLABE.activeEdge,
    dust: ASTROLABE.dust,
    glow: .86,
    surface: 'linear-gradient(135deg, #101722ed, #080d14c9)',
    border: '#64758b',
    text: '#e8ecf1',
    muted: '#aeb8c5',
    light: false,
  },
  'holy-graph': {
    id: 'holy-graph',
    label: 'Holy Graph',
    nodeStyle: 'progress',
    guideStyle: 'rings',
    edgeStyle: 'straight',
    font: 'ui-sans-serif, system-ui, sans-serif',
    layout: 'circle',
    background: '#0a0f14',
    stageBackground: 'radial-gradient(ellipse at 50% 50%, #102029, #0a0f14 68%, #060a0e 100%)',
    accent: '#00babc',
    guide: '#00babc',
    idleEdge: '#294b54',
    activeEdge: '#a4ffff',
    dust: .12,
    glow: .78,
    surface: 'linear-gradient(135deg, #111d25f0, #0b141bd9)',
    border: '#28474e',
    text: '#e1f2f4',
    muted: '#90aeb5',
    light: false,
  },
  rpg: {
    id: 'rpg',
    label: 'RPG Skill Wheel',
    nodeStyle: 'jewel',
    guideStyle: 'engraved',
    edgeStyle: 'straight',
    font: 'ui-sans-serif, system-ui, sans-serif',
    layout: 'circle',
    background: '#08090c',
    stageBackground: 'radial-gradient(ellipse at 50% 50%, #16120d, #08090c 70%)',
    accent: '#c9a46c',
    guide: '#8f6b46',
    idleEdge: '#6b5a47',
    activeEdge: '#fef3c7',
    dust: .20,
    glow: .92,
    surface: 'linear-gradient(135deg, #15120ef2, #0c0d11e0)',
    border: '#6b5336',
    text: '#e8dec9',
    muted: '#b0a89b',
    light: false,
  },
  cyber: {
    id: 'cyber',
    label: 'Cyber',
    nodeStyle: 'hex',
    guideStyle: 'radar',
    edgeStyle: 'circuit',
    font: 'ui-monospace, Cascadia Code, Consolas, monospace',
    layout: 'circle',
    background: '#050914',
    stageBackground: 'radial-gradient(ellipse at 50% 50%, #09172a, #050914 70%)',
    accent: '#37e5ff',
    guide: '#1d5b8c',
    idleEdge: '#274c70',
    activeEdge: '#63eeff',
    dust: .17,
    glow: .85,
    surface: 'linear-gradient(135deg, #091426f2, #050c19e0)',
    border: '#245675',
    text: '#d9f6ff',
    muted: '#92a7c4',
    light: false,
  },
  minimal: {
    id: 'minimal',
    label: 'Minimal',
    nodeStyle: 'dot',
    guideStyle: 'rings',
    edgeStyle: 'straight',
    font: 'ui-sans-serif, system-ui, sans-serif',
    layout: 'circle',
    background: '#f2f0eb',
    stageBackground: 'radial-gradient(ellipse at 50% 50%, #faf8f3, #f2f0eb 68%, #e8e4dc 100%)',
    accent: '#925d42',
    guide: '#b9b5ad',
    idleEdge: '#b5b0a8',
    activeEdge: '#925d42',
    dust: 0,
    glow: 0,
    surface: 'linear-gradient(135deg, #fffdf9f5, #f5f2ece8)',
    border: '#c7c1b6',
    text: '#252723',
    muted: '#666762',
    light: true,
  },
};

export const THEME_LIST: readonly ThemePreset[] = [
  THEME_PRESETS.astrolabe,
  THEME_PRESETS['holy-graph'],
  THEME_PRESETS.rpg,
  THEME_PRESETS.cyber,
  THEME_PRESETS.minimal,
];

export function resolveThemeName(value?: string | null): GraphThemeName {
  if (!value) return 'astrolabe';
  const key = value.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(THEME_PRESETS, key) ? key as GraphThemeName : 'astrolabe';
}

export function categoryColor(category: string): string {
  return category.trim().toLowerCase() === 'core' ? ASTROLABE.coreHalo : ASTROLABE.personalHalo;
}

export function themeCategoryColor(name: GraphThemeName, category: string): string {
  const key = category.trim().toLowerCase();
  switch (name) {
    case 'astrolabe':
      return categoryColor(key);
    case 'holy-graph':
      return key === 'core' ? '#00babc' : key === 'personal' ? '#79d6d4' : '#8cbdf9';
    case 'rpg':
      return key === 'core' ? '#ef5f44' : key === 'personal' ? '#22c55e' : '#a78bfa';
    case 'cyber':
      return key === 'core' ? '#37e5ff' : key === 'personal' ? '#eb69f4' : '#a18cff';
    case 'minimal':
      return key === 'core' ? '#343630' : key === 'personal' ? '#925d42' : '#737d76';
  }
}
