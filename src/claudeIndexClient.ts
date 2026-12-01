import { Worker } from 'node:worker_threads';

import { claudeIndexMatchesManifest, loadClaudeIndex } from './claudeIndexStorage';
import { MultiWindowCoordinator } from './multiWindowCoordinator';
import { CodexIndexLeaseCancelledError } from './providers/codex/codexIndexLease';
import { resolveWorkerScript } from './workerPath';

import {
  ClaudeWorkerMessage,
  ClaudeWorkerRefreshInput,
  ClaudeWorkerRequest,
  ClaudeWorkerResult,
} from './claudeWorkerProtocol';

export interface ClaudeWorkerLike {
  postMessage(request: ClaudeWorkerRequest): void;
  on(event: 'message', listener: (message: ClaudeWorkerMessage) => void): this;
  on(event: 'error', listener: (error: Error) => void): this;
  terminate(): Promise<number> | number;
}

export class ClaudeWorkerError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = 'ClaudeWorkerError';
  }
}

interface ActiveRefresh {
  requestId: string;
  promise: Promise<ClaudeWorkerResult>;
  resolve: (result: ClaudeWorkerResult) => void;
  reject: (error: ClaudeWorkerError) => void;
  cancelSent: boolean;
}

export type ClaudeWorkerFactory = () => ClaudeWorkerLike;

let requestSequence = 0;

function defaultWorkerFactory(): ClaudeWorkerLike {
  return new Worker(resolveWorkerScript(__dirname, 'claudeIndexWorker.js'));
}

export class ClaudeIndexClient {
  private worker: ClaudeWorkerLike | null = null;
  private active: ActiveRefresh | null = null;
  private activeOperation: Promise<ClaudeWorkerResult> | null = null;
  private activeCancelled = false;
  private disposed = false;
  private disposal: Promise<void> | null = null;
  private readonly coordinator = new MultiWindowCoordinator();

  constructor(
    private readonly workerFactory: ClaudeWorkerFactory = defaultWorkerFactory,
  ) {}

  refresh(input: ClaudeWorkerRefreshInput): Promise<ClaudeWorkerResult> {
    if (this.disposed) {
      return Promise.reject(
        new ClaudeWorkerError('disposed', 'Claude index client is disposed'),
      );
    }
    if (this.activeOperation) {
      return this.activeOperation;
    }

    this.activeCancelled = false;
    const shouldCoordinate =
      Boolean(input.indexPath) &&
      !input.forceReload &&
      !input.skipMultiWindowCoordination &&
      !input.achievementUsageWindow;

    const op = (shouldCoordinate
      ? this.refreshCoordinated(input)
      : this.refreshInWorker(input)
    ).finally(() => {
      if (this.activeOperation === op) {
        this.activeOperation = null;
      }
    });
    this.activeOperation = op;
    return op;
  }

  private async refreshCoordinated(input: ClaudeWorkerRefreshInput): Promise<ClaudeWorkerResult> {
    const coordinated = await this.coordinator.coordinateIndexRefresh<ClaudeWorkerResult>({
      indexPath: input.indexPath,
      authoritative: false,
      shouldCancel: () => this.disposed || this.activeCancelled,
      tryAdopt: async () => {
        if (this.disposed || this.activeCancelled) return null;
        const diskIndex = await loadClaudeIndex(input.indexPath);
        if (
          !diskIndex ||
          diskIndex.salt !== input.salt ||
          diskIndex.timeZone !== input.timeZone ||
          diskIndex.analyzeContent !== input.analyzeContent ||
          diskIndex.windowDays !== input.windowDays
        ) {
          return null;
        }
        const fileCount = Object.keys(diskIndex.files).length;
        if (input.manifestEntries &&
            !claudeIndexMatchesManifest(diskIndex, input.manifestEntries.map(([, entry]) => entry))) {
          return null;
        }
        return {
          persistedIndex: diskIndex,
          manifestEntries: input.manifestEntries ?? [],
          manifestScannedAtMs: Date.now(),
          manifestScanDurationMs: 0,
          runtimeHints: { cwdByEncodedDir: [], titlesByPath: [], taskByPath: [] },
          diagnostics: {
            filesDiscovered: fileCount,
            filesChanged: 0,
            filesReused: fileCount,
            filesRemoved: 0,
            filesFailed: 0,
            bytesRead: 0,
            linesParsed: 0,
            bodyReads: 0,
            aggregateMutations: 0,
            readParseMs: 0,
            changed: { append: 0, rebuild: 0, move: 0, delete: 0 },
          },
          matchedFromDisk: fileCount,
          savedToDisk: false,
        };
      },
      runLeader: async () => {
        const result = await this.refreshInWorker(input);
        return {
          result,
          verified: result.diagnostics.filesFailed === 0,
          savedToDisk: result.savedToDisk,
        };
      },
    }).catch((error: unknown) => {
      if (!(error instanceof CodexIndexLeaseCancelledError)) throw error;
      if (this.disposed) throw new ClaudeWorkerError('disposed', 'Claude index client is disposed');
      throw new ClaudeWorkerError('cancelled', 'Claude index refresh cancelled');
    });
    return coordinated.result;
  }

  private refreshInWorker(input: ClaudeWorkerRefreshInput): Promise<ClaudeWorkerResult> {
    if (this.disposed) {
      return Promise.reject(
        new ClaudeWorkerError('disposed', 'Claude index client is disposed'),
      );
    }
    if (this.activeCancelled) {
      return Promise.reject(
        new ClaudeWorkerError('cancelled', 'Claude index refresh cancelled'),
      );
    }
    if (this.active) {
      return this.active.promise;
    }

    const worker = this.ensureWorker();
    const requestId = `claude-index-${Date.now()}-${++requestSequence}`;
    let resolve!: (result: ClaudeWorkerResult) => void;
    let reject!: (error: ClaudeWorkerError) => void;
    const promise = new Promise<ClaudeWorkerResult>((onResolve, onReject) => {
      resolve = onResolve;
      reject = onReject;
    });
    this.active = {
      requestId,
      promise,
      resolve,
      reject,
      cancelSent: false,
    };
    worker.postMessage({ type: 'refresh', requestId, ...input });
    return promise;
  }

  cancel(): void {
    this.activeCancelled = true;
    if (!this.active || this.active.cancelSent || !this.worker) return;
    this.active.cancelSent = true;
    this.worker.postMessage({ type: 'cancel', requestId: this.active.requestId });
  }

  async whenIdle(): Promise<void> {
    const pending = this.activeOperation ?? this.active?.promise;
    if (pending) {
      try {
        await pending;
      } catch {
        // Idle ignores failure/cancellation.
      }
    }
  }

  dispose(): Promise<void> {
    if (this.disposal) return this.disposal;
    this.disposed = true;
    const active = this.active;
    if (active) {
      active.reject(
        new ClaudeWorkerError('disposed', 'Claude index client is disposed'),
      );
      this.active = null;
    }
    const worker = this.worker;
    this.worker = null;
    this.disposal = worker
      ? Promise.resolve(worker.terminate()).then(() => undefined)
      : Promise.resolve();
    return this.disposal;
  }

  private ensureWorker(): ClaudeWorkerLike {
    if (this.worker) return this.worker;
    const worker = this.workerFactory();
    worker.on('message', (message) => this.handleMessage(message));
    worker.on('error', () => {
      const active = this.active;
      this.active = null;
      this.worker = null;
      if (active) {
        active.reject(
          new ClaudeWorkerError('worker-failed', 'Claude index worker failed'),
        );
      }
    });
    this.worker = worker;
    return worker;
  }

  private handleMessage(message: ClaudeWorkerMessage): void {
    const active = this.active;
    if (!active || message.requestId !== active.requestId) return;
    this.active = null;
    if (message.type === 'result') {
      active.resolve(message.result);
    } else {
      active.reject(new ClaudeWorkerError(message.error.code, message.error.message));
    }
  }
}
