import { existsSync } from 'node:fs';
import * as path from 'node:path';

/**
 * Resolve a compiled Worker script path cleanly in both unbundled `tsc` builds
 * (where `__dirname` is the caller's nested directory under `out/`) and bundled
 * `esbuild` production builds (where `__dirname` is `out/`).
 */
export function resolveWorkerScript(callerDir: string, relativeFromOut: string): string {
  const sibling = path.join(callerDir, path.basename(relativeFromOut));
  if (existsSync(sibling)) {
    return sibling;
  }
  const fromOut = path.join(callerDir, relativeFromOut);
  if (existsSync(fromOut)) {
    return fromOut;
  }
  return fromOut;
}
