import { Worker } from 'node:worker_threads';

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
  private disposed = false;
  private disposal: Promise<void> | null = null;

  constructor(
    private readonly workerFactory: ClaudeWorkerFactory = defaultWorkerFactory,
  ) {}

  refresh(input: ClaudeWorkerRefreshInput): Promise<ClaudeWorkerResult> {
    if (this.disposed) {
      return Promise.reject(
        new ClaudeWorkerError('disposed', 'Claude index client is disposed'),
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
    if (!this.active || this.active.cancelSent || !this.worker) return;
    this.active.cancelSent = true;
    this.worker.postMessage({ type: 'cancel', requestId: this.active.requestId });
  }

  async whenIdle(): Promise<void> {
    if (this.active) {
      try {
        await this.active.promise;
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
