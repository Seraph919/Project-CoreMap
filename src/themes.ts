// Shared astrolabe palette and geometry constants.
export const ASTROLABE_CENTER_Z = 5.5;
export const ASTROLABE = {
  guide: '#68758b',
  idleEdge: '#778495',
  activeEdge: '#ffffff',
  coreHalo: '#50b5ff',
  personalHalo: '#e7a567',
  dust: .10,
};

export function categoryColor(category: string): string {
  return category.trim().toLowerCase() === 'core' ? ASTROLABE.coreHalo : ASTROLABE.personalHalo;
}
