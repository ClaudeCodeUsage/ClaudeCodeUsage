import { Worker } from 'node:worker_threads';

import { adoptClaudeIndex, collectClaudeRuntimeHints } from './claudeIndexStorage';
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
  on(event: 'exit', listener: (code: number) => void): this;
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

const DEFAULT_WORKER_IDLE_TIMEOUT_MS = 15_000;

export interface ClaudeIndexClientOptions {
  idleTimeoutMs?: number;
}

export class ClaudeIndexClient {
  private worker: ClaudeWorkerLike | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private active: ActiveRefresh | null = null;
  private activeOperation: Promise<ClaudeWorkerResult> | null = null;
  private activeCancelled = false;
  private disposed = false;
  private disposal: Promise<void> | null = null;
  private readonly coordinator = new MultiWindowCoordinator();
  private readonly idleTimeoutMs: number;

  constructor(
    private readonly workerFactory: ClaudeWorkerFactory = defaultWorkerFactory,
    options: ClaudeIndexClientOptions = {},
  ) {
    const timeout = options.idleTimeoutMs ?? DEFAULT_WORKER_IDLE_TIMEOUT_MS;
    this.idleTimeoutMs = Number.isFinite(timeout) && timeout > 0 ? Math.floor(timeout) : 0;
  }

  refresh(input: ClaudeWorkerRefreshInput): Promise<ClaudeWorkerResult> {
    const shouldCoordinate = input.indexPath && !input.forceReload && !input.achievementUsageWindow;
    return this.startRefresh(() => shouldCoordinate ? this.refreshCoordinated(input) : this.refreshInWorker(input));
  }

  /** The extension host already owns the shared index lease for this refresh. */
  refreshUnderLease(input: ClaudeWorkerRefreshInput): Promise<ClaudeWorkerResult> {
    return this.startRefresh(() => this.refreshInWorker(input));
  }

  private startRefresh(run: () => Promise<ClaudeWorkerResult>): Promise<ClaudeWorkerResult> {
    if (this.disposed) {
      return Promise.reject(new ClaudeWorkerError('disposed', 'Claude index client is disposed'));
    }
    if (this.activeOperation) return this.activeOperation;
    this.activeCancelled = false;
    const op = run().finally(() => {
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
        const manifest = input.manifestEntries && {
          entries: new Map(input.manifestEntries), scannedAtMs: Date.now(), scanDurationMs: 0,
        };
        const adopted = await adoptClaudeIndex(input, manifest);
        if (!adopted) return null;
        return {
          persistedIndex: adopted.persistedIndex,
          manifestEntries: [...adopted.manifest.entries],
          manifestScannedAtMs: adopted.manifest.scannedAtMs,
          manifestScanDurationMs: adopted.manifest.scanDurationMs,
          runtimeHints: collectClaudeRuntimeHints(adopted.index.files.values()),
          diagnostics: adopted.diagnostics,
          matchedFromDisk: adopted.matchedFiles,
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

    this.clearIdleTimer();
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
    try {
      worker.postMessage({ type: 'refresh', requestId, ...input });
    } catch {
      this.handleWorkerFailure(worker);
    }
    return promise;
  }

  cancel(): void {
    this.activeCancelled = true;
    if (!this.active || this.active.cancelSent || !this.worker) return;
    this.active.cancelSent = true;
    try {
      this.worker.postMessage({ type: 'cancel', requestId: this.active.requestId });
    } catch {
      this.handleWorkerFailure(this.worker);
    }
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
    this.clearIdleTimer();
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

  private clearIdleTimer(): void {
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private scheduleIdleTermination(): void {
    this.clearIdleTimer();
    if (this.disposed || this.active || !this.worker || this.idleTimeoutMs <= 0) return;
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      if (this.disposed || this.active || !this.worker) return;
      const worker = this.worker;
      this.worker = null;
      void Promise.resolve(worker.terminate()).catch(() => undefined);
    }, this.idleTimeoutMs);
    this.idleTimer.unref();
  }

  private ensureWorker(): ClaudeWorkerLike {
    if (this.worker) return this.worker;
    const worker = this.workerFactory();
    worker.on('message', (message) => this.handleMessage(message));
    worker.on('error', () => this.handleWorkerFailure(worker));
    worker.on('exit', () => this.handleWorkerFailure(worker));
    this.worker = worker;
    return worker;
  }

  private handleWorkerFailure(worker: ClaudeWorkerLike): void {
    if (this.worker !== worker) return;
    this.clearIdleTimer();
    const active = this.active;
    this.active = null;
    this.worker = null;
    if (active) {
      active.reject(
        new ClaudeWorkerError('worker-failed', 'Claude index worker failed'),
      );
    }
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
    this.scheduleIdleTermination();
  }
}
