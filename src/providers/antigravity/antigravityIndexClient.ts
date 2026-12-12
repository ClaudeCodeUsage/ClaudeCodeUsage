import * as path from 'node:path';
import { Worker } from 'node:worker_threads';
import { resolveWorkerScript } from '../../workerPath';
import { AntigravityIndexProgress } from './antigravityIndex';
import {
  AntigravityWorkerMessage,
  AntigravityWorkerRefreshInput,
  AntigravityWorkerRequest,
  AntigravityWorkerResult,
} from './antigravityWorkerProtocol';

export interface AntigravityWorkerLike {
  postMessage(request: AntigravityWorkerRequest): void;
  on(event: 'message', listener: (message: AntigravityWorkerMessage) => void): this;
  on(event: 'error', listener: (error: Error) => void): this;
  terminate(): Promise<number> | number;
}

export class AntigravityWorkerError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = 'AntigravityWorkerError';
  }
}

interface ActiveRefresh {
  requestId: string;
  promise: Promise<AntigravityWorkerResult>;
  resolve: (result: AntigravityWorkerResult) => void;
  reject: (error: AntigravityWorkerError) => void;
  progressListeners: Array<(progress: AntigravityIndexProgress) => void>;
  cancelSent: boolean;
  projectCatalogRevision?: string;
  profile: 'background' | 'foreground';
}

export type AntigravityWorkerFactory = () => AntigravityWorkerLike;

let requestSequence = 0;

function defaultWorkerFactory(): AntigravityWorkerLike {
  return new Worker(resolveWorkerScript(__dirname, path.join('providers', 'antigravity', 'antigravityIndexWorker.js')));
}

export class AntigravityIndexClient {
  private worker: AntigravityWorkerLike | null = null;
  private active: ActiveRefresh | null = null;
  private disposed = false;
  private disposal: Promise<void> | null = null;

  constructor(
    private readonly workerFactory: AntigravityWorkerFactory = defaultWorkerFactory,
  ) {}

  refresh(
    input: AntigravityWorkerRefreshInput,
    onProgress?: (progress: AntigravityIndexProgress) => void,
  ): Promise<AntigravityWorkerResult> {
    if (this.disposed) {
      return Promise.reject(
        new AntigravityWorkerError('disposed', 'Antigravity index client is disposed'),
      );
    }
    if (this.active) {
      if (
        input.projectCatalog?.revision !== this.active.projectCatalogRevision ||
        (input.profile === 'foreground' && this.active.profile !== 'foreground')
      ) {
        return this.active.promise.then(() => this.refresh(input, onProgress));
      }
      if (onProgress) {
        this.active.progressListeners.push(onProgress);
      }
      return this.active.promise;
    }

    const worker = this.ensureWorker();
    const requestId = `antigravity-index-${Date.now()}-${++requestSequence}`;
    let resolve!: (result: AntigravityWorkerResult) => void;
    let reject!: (error: AntigravityWorkerError) => void;
    const promise = new Promise<AntigravityWorkerResult>((onResolve, onReject) => {
      resolve = onResolve;
      reject = onReject;
    });
    this.active = {
      requestId,
      promise,
      resolve,
      reject,
      progressListeners: onProgress ? [onProgress] : [],
      cancelSent: false,
      projectCatalogRevision: input.projectCatalog?.revision,
      profile: input.profile ?? 'background',
    };
    worker.postMessage({ type: 'refresh', requestId, ...input });
    return promise;
  }

  cancel(): void {
    if (!this.active || this.active.cancelSent || !this.worker) return;
    this.active.cancelSent = true;
    this.worker.postMessage({ type: 'cancel', requestId: this.active.requestId });
  }

  async whenIdle(): Promise<void> {
    if (this.active) {
      try {
        await this.active.promise;
      } catch {
        // Idle ignores outcome.
      }
    }
  }

  dispose(): Promise<void> {
    if (this.disposal) return this.disposal;
    this.disposed = true;
    const active = this.active;
    if (active) {
      active.reject(
        new AntigravityWorkerError('disposed', 'Antigravity index client is disposed'),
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

  private ensureWorker(): AntigravityWorkerLike {
    if (this.worker) return this.worker;
    const worker = this.workerFactory();
    worker.on('message', (message) => this.handleMessage(message));
    worker.on('error', () => {
      const active = this.active;
      this.active = null;
      this.worker = null;
      if (active) {
        active.reject(
          new AntigravityWorkerError('worker-failed', 'Antigravity index worker failed'),
        );
      }
    });
    this.worker = worker;
    return worker;
  }

  private handleMessage(message: AntigravityWorkerMessage): void {
    const active = this.active;
    if (!active || message.requestId !== active.requestId) return;
    if (message.type === 'progress') {
      for (const listener of active.progressListeners) {
        listener(message.progress);
      }
      return;
    }
    this.active = null;
    if (message.type === 'result') {
      active.resolve(message.result);
    } else {
      active.reject(new AntigravityWorkerError(message.error.code, message.error.message));
    }
  }
}
