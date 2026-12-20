import type { GraphThemeName } from './types';
import { jewelColor } from './wheel';

export type GraphLayout = 'circle' | 'fan';

// The fan is centered below the first project, giving the progression a curved inner spine.
export const ASTROLABE_CENTER_Z = 5.5;

interface ThemePreset {
  nodeStyle: 'ivory' | 'jewel' | 'progress' | 'hex' | 'dot';
  guideStyle: 'astrolabe' | 'engraved' | 'rings' | 'radar';
  edgeStyle: 'arc' | 'straight' | 'circuit';
  font: string;
  layout: GraphLayout;
  background: string;
  accent: string;
  guide: string;
  idleEdge: string;
  availableEdge: string;
  activeEdge: string;
  dust: number;
  glow: number;
  surface: string;
  border: string;
  text: string;
  muted: string;
}

export const THEME_PRESETS: Record<GraphThemeName, ThemePreset> = {
  astrolabe: { nodeStyle: 'ivory', guideStyle: 'astrolabe', edgeStyle: 'arc', font: 'Century Gothic, Avenir Next, ui-sans-serif, system-ui, sans-serif', layout: 'fan', background: '#0b0d12', accent: '#b8937e', guide: '#68758b', idleEdge: '#596575', availableEdge: '#e4eaf1', activeEdge: '#ffffff', dust: .10, glow: .86, surface: '#11151c', border: '#464653', text: '#e8ecf1', muted: '#a2a9b4' },
  rpg: { nodeStyle: 'jewel', guideStyle: 'engraved', edgeStyle: 'straight', font: 'ui-sans-serif, system-ui, sans-serif', layout: 'circle', background: '#08090c', accent: '#c9a46c', guide: '#76583b', idleEdge: '#525057', availableEdge: '#d97706', activeEdge: '#fef3c7', dust: .22, glow: .92, surface: '#0e1116', border: '#594832', text: '#e8dec9', muted: '#b0a89b' },
  'holy-graph': { nodeStyle: 'progress', guideStyle: 'rings', edgeStyle: 'straight', font: 'ui-sans-serif, system-ui, sans-serif', layout: 'circle', background: '#0a0f14', accent: '#00babc', guide: '#00babc', idleEdge: '#294b54', availableEdge: '#008b91', activeEdge: '#a4ffff', dust: .12, glow: .78, surface: '#111d25', border: '#28474e', text: '#e1f2f4', muted: '#90aeb5' },
  cyber: { nodeStyle: 'hex', guideStyle: 'radar', edgeStyle: 'circuit', font: 'ui-monospace, Cascadia Code, Consolas, monospace', layout: 'circle', background: '#050914', accent: '#37e5ff', guide: '#194c75', idleEdge: '#243955', availableEdge: '#258ab8', activeEdge: '#63eeff', dust: .17, glow: .85, surface: '#091426', border: '#245675', text: '#d9f6ff', muted: '#92a7c4' },
  minimal: { nodeStyle: 'dot', guideStyle: 'rings', edgeStyle: 'straight', font: 'ui-sans-serif, system-ui, sans-serif', layout: 'circle', background: '#f2f0eb', accent: '#925d42', guide: '#b9b5ad', idleEdge: '#b5b0a8', availableEdge: '#77736c', activeEdge: '#925d42', dust: 0, glow: 0, surface: '#fffdf9', border: '#d8d4cc', text: '#252723', muted: '#666762' },
};

export function resolveThemeName(value?: string | null): GraphThemeName {
  return value && Object.prototype.hasOwnProperty.call(THEME_PRESETS, value) ? value as GraphThemeName : 'rpg';
}

export function themeCategoryColor(name: GraphThemeName, category: string): string {
  const key = category.trim().toLowerCase();
  switch (name) {
    case 'rpg': return jewelColor(key);
    case 'astrolabe': return key === 'core' ? '#e8ecf1' : '#b87c4c';
    case 'holy-graph': return key === 'core' ? '#00babc' : key === 'personal' ? '#79d6d4' : '#8cbdf9';
    case 'cyber': return key === 'core' ? '#37e5ff' : key === 'personal' ? '#eb69f4' : '#a18cff';
    case 'minimal': return key === 'core' ? '#343630' : key === 'personal' ? '#925d42' : '#737d76';
  }
}
