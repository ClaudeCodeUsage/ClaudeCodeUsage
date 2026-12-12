import type { GlobalTimeRange } from './timeRangeProjection';

export type DashboardTab = 'overview' | 'sessions' | 'workspaces' | 'insights' | 'achievements' | 'settings';
export type WorkspaceTab = 'projects' | 'branches' | 'workflows';

export interface DashboardRoute {
  tab: DashboardTab;
  timeRange?: GlobalTimeRange;
  subTab?: WorkspaceTab;
}

export function isWorkspaceTab(value: unknown): value is WorkspaceTab {
  return value === 'projects' || value === 'branches' || value === 'workflows';
}

export function resolveDashboardRoute(value: unknown): DashboardRoute | undefined {
  switch (value) {
    case 'today': return { tab: 'overview', timeRange: 'today' };
    case 'month': return { tab: 'overview', timeRange: '30d' };
    case 'all': return { tab: 'overview', timeRange: 'all' };
    case 'projects':
    case 'branches':
    case 'workflows': return { tab: 'workspaces', subTab: value };
    case 'content': return { tab: 'insights' };
    case 'overview':
    case 'sessions':
    case 'workspaces':
    case 'insights':
    case 'achievements':
    case 'settings': return { tab: value };
    default: return undefined;
  }
}
