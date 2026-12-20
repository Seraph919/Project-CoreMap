import { MAX_JSON_BYTES, serializeProjectJson } from '../src/data';

/** Read a local file without letting oversized inputs reach the JSON parser. */
export async function readProjectFile(file: Pick<File, 'size' | 'text'>): Promise<string> {
  if (file.size > MAX_JSON_BYTES) throw new Error('Please choose a JSON file no larger than 5 MB.');
  return file.text();
}

/** Use a real Blob download, with cleanup even if the browser rejects the click. */
export function downloadProjectJson(data: unknown): void {
  const blob = new Blob([serializeProjectJson(data)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'projects.json';
  anchor.hidden = true;
  try {
    document.body.append(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
