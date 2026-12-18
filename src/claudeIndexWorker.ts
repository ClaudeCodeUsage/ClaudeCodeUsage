import { randomUUID } from 'node:crypto';
import { parentPort } from 'node:worker_threads';

import {
  appendClaudeIndexDelta,
  claudeFileStorageKey,
  collectClaudeRuntimeHints,
  loadClaudeIndex,
  restoreClaudeIndexFromDisk,
  saveClaudeIndexAtomic,
  serializeClaudeIndexV1,
} from './claudeIndexStorage';
import {
  createClaudeUsageIndex,
  updateClaudeUsageIndex,
} from './claudeIncrementalIndex';
import { scanUsageManifest, UsageFileFingerprint, UsageManifest } from './claudeUsageFiles';
import {
  ClaudeWorkerMessage,
  ClaudeWorkerRequest,
  ClaudeWorkerResult,
} from './claudeWorkerProtocol';
import { setTimezone } from './timeZoneState';
import { setCustomModelPricing, setPricingBackend } from './pricing';

const cancelled = new Set<string>();

function post(message: ClaudeWorkerMessage): void {
  parentPort?.postMessage(message);
}

export async function runClaudeWorkerRefresh(
  request: Extract<ClaudeWorkerRequest, { type: 'refresh' }>,
  runtime: {
    isCancelled(): boolean;
    post(message: ClaudeWorkerMessage): void;
  },
): Promise<void> {
  try {
    if (runtime.isCancelled()) {
      runtime.post({
        type: 'error',
        requestId: request.requestId,
        error: { code: 'cancelled', message: 'Claude indexing was cancelled' },
      });
      return;
    }

    setPricingBackend(request.pricingBackend);
    setCustomModelPricing(request.customModelPricing ?? '');
    setTimezone(request.timeZone);

    const manifest: UsageManifest = request.manifestEntries
      ? {
          entries: new Map<string, UsageFileFingerprint>(request.manifestEntries),
          scannedAtMs: Date.now(),
          scanDurationMs: 0,
        }
      : await scanUsageManifest([request.dataDirectory]);

    if (runtime.isCancelled()) {
      runtime.post({
        type: 'error',
        requestId: request.requestId,
        error: { code: 'cancelled', message: 'Claude indexing was cancelled' },
      });
      return;
    }

    const loaded = request.forceReload ? null : await loadClaudeIndex(request.indexPath);
    let baseIndex = createClaudeUsageIndex();
    let matchedFromDisk = 0;

    if (loaded && loaded.salt === request.salt) {
      const restored = await restoreClaudeIndexFromDisk(loaded, manifest, request.salt, {
        probeMetadata: true,
      });
      baseIndex = restored.index;
      matchedFromDisk = restored.matchedFiles;
    }

    if (runtime.isCancelled()) {
      runtime.post({
        type: 'error',
        requestId: request.requestId,
        error: { code: 'cancelled', message: 'Claude indexing was cancelled' },
      });
      return;
    }

    const updated = await updateClaudeUsageIndex(baseIndex, request.dataDirectory, {
      analyzeContent: request.analyzeContent,
      windowDays: request.windowDays,
      manifest,
      mutateInPlace: true,
      achievementUsageWindow: request.achievementUsageWindow,
      beforeBodyReads: async () => {
        if (runtime.isCancelled()) {
          throw new Error('claude-index-worker:cancelled');
        }
      },
    });

    if (runtime.isCancelled()) {
      runtime.post({
        type: 'error',
        requestId: request.requestId,
        error: { code: 'cancelled', message: 'Claude indexing was cancelled' },
      });
      return;
    }

    const loadedHeaderCompatible = Boolean(
      loaded &&
        loaded.salt === request.salt &&
        loaded.timeZone === updated.index.timeZone &&
        loaded.analyzeContent === updated.index.analyzeContent &&
        loaded.windowDays === updated.index.windowDays,
    );
    const shouldSave =
      updated.diagnostics.filesFailed === 0 &&
      (!loaded ||
        loaded.salt !== request.salt ||
        updated.diagnostics.bodyReads > 0 ||
        updated.diagnostics.changed.delete > 0 ||
        updated.diagnostics.changed.move > 0 ||
        matchedFromDisk !== manifest.entries.size);
    // Reuse the verified disk DTO when nothing changed to avoid full re-serialization.
    const persistedIndex = !shouldSave && loaded && loadedHeaderCompatible
      ? loaded
      : serializeClaudeIndexV1(updated.index, request.salt);
    let savedToDisk = false;
    if (shouldSave) {
      if (loaded && loadedHeaderCompatible && updated.persistedChanges) {
        const manifestKeys = new Set<string>();
        for (const filePath of manifest.entries.keys()) {
          manifestKeys.add(claudeFileStorageKey(filePath, request.salt));
        }
        const removedKeys = Object.keys(loaded.files).filter((key) => !manifestKeys.has(key));
        const deltaStatus = await appendClaudeIndexDelta(
          request.indexPath,
          updated.index,
          request.salt,
          {
            upsertedPaths: updated.persistedChanges.upsertedPaths,
            removedPaths: updated.persistedChanges.removedPaths,
            removedKeys,
          },
        );
        if (deltaStatus === 'appended') {
          if (loaded.baseId) persistedIndex.baseId = loaded.baseId;
          savedToDisk = true;
        }
      }
      if (!savedToDisk) {
        if (!persistedIndex.baseId) persistedIndex.baseId = randomUUID();
        await saveClaudeIndexAtomic(request.indexPath, persistedIndex);
        savedToDisk = true;
      }
    } else if (loadedHeaderCompatible && loaded?.baseId) {
      persistedIndex.baseId = loaded.baseId;
    }

    const result: ClaudeWorkerResult = {
      persistedIndex,
      manifestEntries: [...manifest.entries.entries()],
      manifestScannedAtMs: manifest.scannedAtMs,
      manifestScanDurationMs: manifest.scanDurationMs,
      runtimeHints: collectClaudeRuntimeHints(updated.index.files.values()),
      diagnostics: updated.diagnostics,
      ...(updated.achievementUsageDelta
        ? { achievementUsageDelta: updated.achievementUsageDelta }
        : {}),
      matchedFromDisk,
      savedToDisk,
    };
    runtime.post({ type: 'result', requestId: request.requestId, result });
  } catch (error) {
    const code =
      error instanceof Error && error.message === 'claude-index-worker:cancelled'
        ? 'cancelled'
        : 'refresh-failed';
    runtime.post({
      type: 'error',
      requestId: request.requestId,
      error: {
        code,
        message:
          code === 'cancelled'
            ? 'Claude indexing was cancelled'
            : 'Claude usage refresh could not be completed',
      },
    });
  }
}

if (parentPort) {
  let queue = Promise.resolve();
  parentPort.on('message', (message: ClaudeWorkerRequest) => {
    if (message.type === 'cancel') {
      cancelled.add(message.requestId);
      return;
    }
    if (message.type !== 'refresh') return;
    queue = queue.then(async () => {
      try {
        await runClaudeWorkerRefresh(message, {
          isCancelled: () => cancelled.has(message.requestId),
          post,
        });
      } finally {
        cancelled.delete(message.requestId);
      }
    });
  });
}
