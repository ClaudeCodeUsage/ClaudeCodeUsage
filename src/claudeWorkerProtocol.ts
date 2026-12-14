import { ClaudePersistedIndexV1 } from './claudeIndexStorage';
import { ClaudeUsageIndexDiagnostics, ClaudeAchievementUsageDelta, type ClaudeUsageFileContribution } from './claudeIncrementalIndex';
import { UsageFileFingerprint } from './claudeUsageFiles';

export interface ClaudeWorkerRuntimeHints {
  cwdByEncodedDir: Array<[string, string]>;
  observedCwdByPath?: Map<string, NonNullable<ClaudeUsageFileContribution['observedCwdChanges']>>;
  titlesByPath: Array<[
    string,
    { aiTitle?: { text: string; endOffset: number }; customTitle?: { text: string; endOffset: number } },
  ]>;
  taskByPath: Array<[string, string]>;
}

export interface ClaudeWorkerRefreshInput {
  dataDirectory: string;
  indexPath: string;
  salt: string;
  analyzeContent: boolean;
  windowDays: number;
  timeZone: string;
  pricingBackend: 'anthropic' | 'aws-bedrock-in-region';
  customModelPricing?: string;
  forceReload?: boolean;
  manifestEntries?: Array<[string, UsageFileFingerprint]>;
  achievementUsageWindow?: { after: number; through: number };
}

export type ClaudeWorkerRequest =
  | ({ type: 'refresh'; requestId: string } & ClaudeWorkerRefreshInput)
  | { type: 'cancel'; requestId: string };

export interface ClaudeWorkerResult {
  persistedIndex: ClaudePersistedIndexV1;
  manifestEntries: Array<[string, UsageFileFingerprint]>;
  manifestScannedAtMs: number;
  manifestScanDurationMs: number;
  runtimeHints: ClaudeWorkerRuntimeHints;
  diagnostics: ClaudeUsageIndexDiagnostics;
  achievementUsageDelta?: ClaudeAchievementUsageDelta;
  matchedFromDisk: number;
  savedToDisk: boolean;
}

export type ClaudeWorkerMessage =
  | { type: 'result'; requestId: string; result: ClaudeWorkerResult }
  | { type: 'error'; requestId: string; error: { code: string; message: string } };
