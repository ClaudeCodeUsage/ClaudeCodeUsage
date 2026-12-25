import { createHash } from 'node:crypto';
import { I18n } from '../i18n';
import type { SessionDrilldownKind, SessionRowMetadata } from '../sessionDrilldown';
import type { WebviewHost } from './types';

const DRILLDOWN_KEY_CACHE = new Map<string, string>();
const MAX_DRILLDOWN_KEY_CACHE = 2048;

export function sessionDrilldownKey(kind: SessionDrilldownKind, value: string): string {
  if (kind === 'date') return value;
  const cacheKey = kind + '\0' + value;
  const cached = DRILLDOWN_KEY_CACHE.get(cacheKey);
  if (cached !== undefined) return cached;
  const key = kind === 'project'
    ? value.trim().replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
    : (kind === 'model' || kind === 'effort') ? value.trim().toLowerCase() : value.trim();
  const hashed = kind[0] + '-' + createHash('sha256').update(key, 'utf8').digest('hex').slice(0, 24);
  if (DRILLDOWN_KEY_CACHE.size >= MAX_DRILLDOWN_KEY_CACHE) DRILLDOWN_KEY_CACHE.clear();
  DRILLDOWN_KEY_CACHE.set(cacheKey, hashed);
  return hashed;
}

export function sessionDrilldownLabels(
  kind: Exclude<SessionDrilldownKind, 'date'>,
  entries: readonly (readonly [string, string])[],
): Record<string, string> {
  return Object.fromEntries(entries.filter(([id]) => id.trim()).map(([id, label]) => [sessionDrilldownKey(kind, id), label]));
}

export function renderSessionDrilldownButton(
  host: Pick<WebviewHost, 'escapeHtml'>,
  kind: SessionDrilldownKind,
  value: string,
  label: string,
): string {
  const tooltip = I18n.t.sessionUx.openSessions.replace('{value}', () => label);
  return '<button type="button" class="session-drilldown-button" data-session-drilldown="' + kind +
    '" data-drilldown-key="' + host.escapeHtml(sessionDrilldownKey(kind, value)) +
    '" data-drilldown-label="' + host.escapeHtml(label) +
    '" title="' + host.escapeHtml(tooltip) + '" aria-label="' + host.escapeHtml(tooltip) + '">↗</button>';
}

export function sessionRowMetadata(host: Pick<WebviewHost, 'escapeHtml'>, meta: SessionRowMetadata): string {
  return ' data-session-meta="' + host.escapeHtml(JSON.stringify(meta)) + '"';
}

export function renderEnhancedSessionToolbar(host: Pick<WebviewHost, 'escapeHtml'>, subagentCount = 0): string {
  const copy = I18n.t.sessionUx;
  const esc = (value: string) => host.escapeHtml(value);
  const options = [
    ['recent', copy.recent],
    ['cost-high', copy.costHigh],
    ['cost-low', copy.costLow],
    ['tokens-high', copy.tokensHigh],
    ['tokens-low', copy.tokensLow],
    ['cache-misses', copy.cacheMisses],
  ];
  return '<div class="session-toolbar">' +
    '<div class="session-toolbar-controls">' +
      '<label>' + esc(copy.search) + '<input type="search" maxlength="160" data-session-search></label>' +
      '<label>' + esc(copy.sort) + '<select data-session-sort>' +
      options.map(([value, label]) => '<option value="' + value + '">' + esc(label) + '</option>').join('') +
      '</select></label><label class="session-subagents-filter"><input type="checkbox" data-session-subagents' +
      (subagentCount > 0 ? ' data-signal="subagent"' : '') + '>' + esc(copy.hasSubagents) +
      (subagentCount > 0 ? ' (' + esc(I18n.formatNumber(subagentCount)) + ')' : '') + '</label>' +
    '</div><div class="session-filter-pills"><div data-session-pills></div>' +
    '<p class="table-hint" data-session-result-count data-result-template="' + esc(copy.resultCount) +
    '" aria-live="polite" aria-atomic="true"></p>' +
    '<button type="button" class="btn-secondary btn-small" data-session-clear hidden>' + esc(copy.clearAll) + '</button></div></div>';
}
