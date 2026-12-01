import type { GlobalTimeRange } from '../../globalTimeRange';
import type { WorkspaceTab } from '../../dashboardNavigation';

export interface VsCodeWebviewApi {
  getState(): Record<string, unknown> | undefined;
  setState(state: unknown): void;
  postMessage(message: unknown): void;
}

export interface DashboardBootstrapData {
  documentId: string;
  locale: string;
  tz: string;
  currencyDisplay: {
    code: string;
    label: string;
    unitsPerUsd: number;
    converted: boolean;
    referenceDate: string;
    decimalPlaces: number;
  };
  adviceCopy: Record<string, string>;
  sessionUxCopy: Record<string, string>;
  sessionDrawerCopy: Record<string, string>;
  dashboardFeedbackCopy: Record<string, string>;
  shareCardDefaults: Record<string, boolean>;
  achievementDismissLabel: string;
  achievementCopy: Record<string, unknown>;
  achievementAppearanceCopy: Record<string, string>;
  achievementNoticesEnabled: boolean;
  achievementArtworkBaseUri: string;
  uiStateMirror: Record<string, unknown> | null;
  requestedActiveTab: string | null;
  globalTimeRange: GlobalTimeRange;
  workspaceTab: WorkspaceTab;
  claudeLast30HoursByDay: Record<string, unknown>;
  combinedHeatmapCopy: Record<string, string>;
  apiHeatmapCopy: Record<string, string>;
  sharingWorkspaceCopy: Record<string, string>;
  sharingTemplateCommand: string | null;
  localDataCopy: Record<string, string>;
  chartLabels: {
    inputTokens: string;
    outputTokens: string;
    cacheCreation: string;
    cacheRead: string;
    tokenComposition: string;
    noDataMessage: string;
    noData: string;
    hourlyBreakdown: string;
    dailyBreakdown: string;
    cost: string;
    messages: string;
    hour: string;
    date: string;
    cacheHitRate: string;
    loading: string;
  };
}

declare global {
  interface Window {
    acquireVsCodeApi?: () => VsCodeWebviewApi;
  }
}

const FALLBACK_BOOTSTRAP: DashboardBootstrapData = {
  documentId: '',
  locale: 'en',
  tz: '',
  currencyDisplay: {
    code: 'USD',
    label: 'USD ($)',
    unitsPerUsd: 1,
    converted: false,
    referenceDate: '',
    decimalPlaces: 2,
  },
  adviceCopy: {},
  sessionUxCopy: {},
  sessionDrawerCopy: {},
  dashboardFeedbackCopy: {},
  shareCardDefaults: {},
  achievementDismissLabel: 'Dismiss',
  achievementCopy: {},
  achievementAppearanceCopy: {},
  achievementNoticesEnabled: false,
  achievementArtworkBaseUri: '',
  uiStateMirror: null,
  requestedActiveTab: null,
  globalTimeRange: 'today',
  workspaceTab: 'projects',
  claudeLast30HoursByDay: {},
  combinedHeatmapCopy: {},
  apiHeatmapCopy: {},
  sharingWorkspaceCopy: {},
  sharingTemplateCommand: null,
  localDataCopy: {},
  chartLabels: {
    inputTokens: 'Input',
    outputTokens: 'Output',
    cacheCreation: 'Cache Creation',
    cacheRead: 'Cache Read',
    tokenComposition: 'Token Composition',
    noDataMessage: 'No data',
    noData: 'No data',
    hourlyBreakdown: 'Hourly Breakdown',
    dailyBreakdown: 'Daily Breakdown',
    cost: 'Cost',
    messages: 'Messages',
    hour: 'Hour',
    date: 'Date',
    cacheHitRate: 'Cache Hit Rate',
    loading: 'Loading…',
  },
};

export function readDashboardBootstrap(): DashboardBootstrapData {
  const el = document.getElementById('ccu-bootstrap');
  if (!el || !el.textContent) {
    return FALLBACK_BOOTSTRAP;
  }
  try {
    const parsed = JSON.parse(el.textContent) as Partial<DashboardBootstrapData>;
    return {
      ...FALLBACK_BOOTSTRAP,
      ...parsed,
      chartLabels: {
        ...FALLBACK_BOOTSTRAP.chartLabels,
        ...(parsed.chartLabels ?? {}),
      },
    };
  } catch {
    return FALLBACK_BOOTSTRAP;
  }
}

export function acquireDashboardVsCodeApi(): VsCodeWebviewApi {
  if (typeof window.acquireVsCodeApi === 'function') {
    return window.acquireVsCodeApi();
  }
  return {
    getState: () => undefined,
    setState: () => undefined,
    postMessage: () => undefined,
  };
}
