import { normalizeGlobalTimeRange } from './globalTimeRange';

export type SessionDrilldownKind = 'date' | 'model' | 'project' | 'branch' | 'effort';
export type SessionDrilldown = Partial<Record<SessionDrilldownKind, string>>;

export interface SessionRowMetadata {
  dateKeys: string[];
  modelLabels: Record<string, string>;
  projectLabels: Record<string, string>;
  branchLabels: Record<string, string>;
  effortLabels?: Record<string, string>;
  searchText: string;
  hasSubagents: boolean;
  cost: number | null;
  tokens: number;
  cacheMisses: number;
  observedAt: number;
}

export type SessionSort = 'recent' | 'cost-high' | 'cost-low' | 'tokens-high' | 'tokens-low' | 'cache-misses';

export function sanitizeSessionDrilldown(value: unknown): SessionDrilldown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const input = value as Record<string, unknown>;
  const filters: SessionDrilldown = {};
  if (normalizeGlobalTimeRange({ kind: 'custom', startDate: input.date, endDate: input.date })) {
    filters.date = input.date as string;
  }
  const prefixes = { model: 'm', project: 'p', branch: 'b', effort: 'e' } as const;
  for (const kind of ['model', 'project', 'branch', 'effort'] as const) {
    const key = input[kind];
    if (typeof key === 'string' && /^[mpbe]-[0-9a-f]{24}$/.test(key) && key[0] === prefixes[kind]) {
      filters[kind] = key;
    }
  }
  return filters;
}

/** The global range is projected by the host before these filters are applied. */
export function matchesSessionDrilldown(
  row: SessionRowMetadata,
  filters: SessionDrilldown,
  keyword = '',
  hasSubagents = false,
): boolean {
  const terms = keyword.trim().toLowerCase().split(/\s+/u).filter(Boolean);
  const searchable = row.searchText.toLowerCase();
  return (!filters.date || row.dateKeys.includes(filters.date)) &&
    (!filters.model || Object.prototype.hasOwnProperty.call(row.modelLabels, filters.model)) &&
    (!filters.project || Object.prototype.hasOwnProperty.call(row.projectLabels, filters.project)) &&
    (!filters.branch || Object.prototype.hasOwnProperty.call(row.branchLabels, filters.branch)) &&
    (!filters.effort || Object.prototype.hasOwnProperty.call(row.effortLabels ?? {}, filters.effort)) &&
    (!hasSubagents || row.hasSubagents) &&
    terms.every((term) => searchable.includes(term));
}

export function isSessionSort(value: unknown): value is SessionSort {
  return value === 'recent' || value === 'cost-high' || value === 'cost-low' ||
    value === 'tokens-high' || value === 'tokens-low' || value === 'cache-misses';
}

export function compareSessionRows(a: SessionRowMetadata, b: SessionRowMetadata, sort: SessionSort): number {
  let order = 0;
  if (sort === 'cost-high' || sort === 'cost-low') {
    if (a.cost === null) order = b.cost === null ? 0 : 1;
    else if (b.cost === null) order = -1;
    else order = sort === 'cost-high' ? b.cost - a.cost : a.cost - b.cost;
  } else if (sort === 'tokens-high' || sort === 'tokens-low') {
    order = sort === 'tokens-high' ? b.tokens - a.tokens : a.tokens - b.tokens;
  } else if (sort === 'cache-misses') {
    order = b.cacheMisses - a.cacheMisses;
  }
  return order || b.observedAt - a.observedAt;
}
