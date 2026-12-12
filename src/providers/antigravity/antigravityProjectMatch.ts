import * as path from 'node:path';

/** Runtime-only input to the Worker. Roots are local, resolved and longest first. */
export type AntigravityProjectCatalog = {
  revision: string;
  roots: Array<{ path: string; key: string }>;
};

export function isProjectDigest(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

/** Undefined means no evidence. A conflict stays unresolved until the file is reparsed. */
export function mergeProjectKey(
  prior: string | null | undefined,
  next: string | null | undefined,
): string | null | undefined {
  if (next === undefined || prior === next) return prior;
  return prior === undefined ? next : null;
}

/** Match lexically only. Never resolve or open a path supplied by a tool call. */
export function projectKeyForFileCall(
  catalog: AntigravityProjectCatalog,
  call: { name?: unknown; args?: { Path?: unknown } },
): string | undefined {
  if (call.name !== 'read_file' && call.name !== 'write_file' && call.name !== 'edit_file') return;
  let file = call.args?.Path;
  if (typeof file !== 'string' || file.length > 32768) return;
  // Some clients encode the scalar argument as a JSON string inside the JSONL record.
  if (file.startsWith('"')) {
    try { file = JSON.parse(file); } catch { return; }
  }
  if (typeof file !== 'string' || !path.isAbsolute(file) || /[\x00-\x1f\x7f]/.test(file)) return;
  if (/(?:^|[\\/])\.{1,2}(?:[\\/]|$)/.test(file) || /[\\/]$/.test(file)) return;
  const win = process.platform === 'win32';
  if (win && (!/^[a-z]:[\\/]/i.test(file) || file.slice(2).includes(':'))) return;
  if (!win && (file.startsWith('//') || file.includes('\\'))) return;

  const normalized = path.normalize(file);
  const absolute = win ? normalized.toLowerCase() : normalized;
  for (const root of catalog.roots) {
    const directory = win ? root.path.toLowerCase() : root.path;
    if (absolute === directory) return;
    if (absolute.startsWith(directory + path.sep)) {
      return isProjectDigest(root.key) ? root.key : undefined;
    }
  }
}
