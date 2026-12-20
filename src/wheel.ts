const JEWELS: Record<string, string> = {
  core: '#ef4444',
  personal: '#22c55e',
  hackathon: '#8b5cf6',
};

export function jewelColor(category: string): string {
  const key = category.trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(JEWELS, key)) return JEWELS[key];
  let hash = 0;
  for (const char of key) hash = Math.imul(hash, 31) + char.charCodeAt(0) | 0;
  return 'hsl(' + ((hash >>> 0) % 360) + ', 70%, 59%)';
}
