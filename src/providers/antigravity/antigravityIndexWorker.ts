import { parentPort } from 'node:worker_threads';
import { scanAntigravityManifest } from './antigravityDiscovery';
import {
  ANTIGRAVITY_BACKFILL_MAX_BYTES,
  ANTIGRAVITY_BACKFILL_MAX_FILES,
  ANTIGRAVITY_BACKGROUND_MAX_BYTES,
  ANTIGRAVITY_BACKGROUND_MAX_FILES,
  ANTIGRAVITY_FOREGROUND_MAX_BYTES,
  ANTIGRAVITY_FOREGROUND_MAX_FILES,
  AntigravityIndexCancelledError,
  createEmptyAntigravityIndex,
  updateAntigravityIndex,
} from './antigravityIndex';
import { loadAntigravityIndex, saveAntigravityIndexAtomic } from './antigravityIndexStorage';
import {
  AntigravityWorkerMessage,
  AntigravityWorkerRequest,
  AntigravityWorkerResult,
} from './antigravityWorkerProtocol';

const cancelled = new Set<string>();
let activeRequestId: string | null = null;

function post(message: AntigravityWorkerMessage): void {
  parentPort?.postMessage(message);
}

function safeError(
  requestId: string,
  error: unknown,
): Extract<AntigravityWorkerMessage, { type: 'error' }> {
  if (error instanceof AntigravityIndexCancelledError) {
    return {
      type: 'error',
      requestId,
      error: { code: 'cancelled', message: 'Antigravity indexing was cancelled' },
    };
  }
  return {
    type: 'error',
    requestId,
    error: { code: 'refresh-failed', message: 'Antigravity usage refresh could not be completed' },
  };
}

export interface AntigravityWorkerRuntime {
  isCancelled(): boolean;
  post(message: AntigravityWorkerMessage): void;
  now?: () => number;
}

export async function runAntigravityWorkerRefresh(
  request: Extract<AntigravityWorkerRequest, { type: 'refresh' }>,
  runtime: AntigravityWorkerRuntime,
): Promise<void> {
  const now = runtime.now ?? Date.now;
  try {
    const metadataStarted = now();
    const manifest = await scanAntigravityManifest(request.roots, request.salt);
    const metadataMs = Math.max(0, now() - metadataStarted);

    if (runtime.isCancelled()) {
      throw new AntigravityIndexCancelledError();
    }

    const loaded = await loadAntigravityIndex(request.indexPath);
    const previous =
      loaded && loaded.salt === request.salt
        ? loaded
        : createEmptyAntigravityIndex(request.salt);

    const isInitialBackfill =
      manifest.files.length > 0 && Object.keys(previous.files).length === 0;
    const maxBytes = isInitialBackfill
      ? ANTIGRAVITY_BACKFILL_MAX_BYTES
      : request.profile === 'foreground'
        ? ANTIGRAVITY_FOREGROUND_MAX_BYTES
        : ANTIGRAVITY_BACKGROUND_MAX_BYTES;
    const maxFiles = isInitialBackfill
      ? ANTIGRAVITY_BACKFILL_MAX_FILES
      : request.profile === 'foreground'
        ? ANTIGRAVITY_FOREGROUND_MAX_FILES
        : ANTIGRAVITY_BACKGROUND_MAX_FILES;

    const parseStarted = now();
    const updated = await updateAntigravityIndex(previous, manifest, {
      projectCatalog: request.projectCatalog,
      maxBytes,
      maxFiles,
      yieldBetweenBatches: () => new Promise<void>(resolve => setImmediate(resolve)),
      shouldCancel: runtime.isCancelled,
      onProgress: (progress) =>
        runtime.post({ type: 'progress', requestId: request.requestId, progress }),
    });
    const parseMs = Math.max(0, now() - parseStarted);

    if (runtime.isCancelled()) throw new AntigravityIndexCancelledError();
    if (updated.indexChanged || !loaded) {
      await saveAntigravityIndexAtomic(request.indexPath, updated.index);
    }

    const result: AntigravityWorkerResult = {
      index: updated.index,
      indexChanged: updated.indexChanged,
      bodyReads: updated.bodyReads,
      failedFiles: updated.failedFiles,
      metadataMs,
      parseMs,
    };
    runtime.post({ type: 'result', requestId: request.requestId, result });
  } catch (error) {
    runtime.post(safeError(request.requestId, error));
  }
}

if (parentPort) {
  let queue = Promise.resolve();
  parentPort.on('message', (message: AntigravityWorkerRequest) => {
    if (message.type === 'cancel') {
      cancelled.add(message.requestId);
      return;
    }
    if (message.type !== 'refresh') return;
    queue = queue.then(async () => {
      activeRequestId = message.requestId;
      try {
        await runAntigravityWorkerRefresh(message, {
          isCancelled: () => cancelled.has(message.requestId),
          post,
        });
      } finally {
        cancelled.delete(message.requestId);
        if (activeRequestId === message.requestId) {
          activeRequestId = null;
        }
      }
    });
  });
}
