import { AntigravityIndexProgress, AntigravityIndexV1 } from './antigravityIndex';
import type { AntigravityProjectCatalog } from './antigravityProjectMatch';

export type AntigravityIndexErrorCode =
  | 'cancelled'
  | 'disposed'
  | 'worker-failed'
  | 'refresh-failed';

export function safeAntigravityIndexErrorCode(value: unknown): AntigravityIndexErrorCode {
  return value === 'cancelled' || value === 'disposed' || value === 'worker-failed'
    ? value
    : 'refresh-failed';
}

export interface AntigravityWorkerRefreshInput {
  projectCatalog?: AntigravityProjectCatalog;
  roots: string[];
  indexPath: string;
  salt: string;
  profile?: 'background' | 'foreground';
}

export type AntigravityWorkerRequest =
  | ({ type: 'refresh'; requestId: string } & AntigravityWorkerRefreshInput)
  | { type: 'cancel'; requestId: string };

export interface AntigravityWorkerResult {
  index: AntigravityIndexV1;
  indexChanged: boolean;
  bodyReads: number;
  failedFiles: number;
  metadataMs: number;
  parseMs: number;
}

export type AntigravityWorkerMessage =
  | {
      type: 'progress';
      requestId: string;
      progress: AntigravityIndexProgress;
    }
  | { type: 'result'; requestId: string; result: AntigravityWorkerResult }
  | {
      type: 'error';
      requestId: string;
      error: { code: string; message: string };
    };
