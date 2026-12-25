import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { ClaudeDataLoader } from '../dataLoader';
import { I18n } from '../i18n';
import {
  compareSessionRows,
  isSessionSort,
  matchesSessionDrilldown,
  sanitizeSessionDrilldown,
  type SessionRowMetadata,
} from '../sessionDrilldown';
import { sessionDrilldownKey, sessionDrilldownLabels } from '../webview/sessionDrilldownMarkup';
import type { ClaudeUsageRecord } from '../types';

test('Claude sessions collect unique reported branches and exact configured-zone activity days', () => {
  const previousZone = I18n.getTimezone();
  try {
    I18n.setTimezone('America/Los_Angeles');
    const records: ClaudeUsageRecord[] = [
      ['2026-07-20T06:59:00Z', 'main'],
      ['2026-07-21T07:00:00Z', 'feature/修复'],
      ['2026-07-21T08:00:00Z', 'main'],
      ['2026-07-21T08:30:00Z', '   '],
    ].map(([timestamp, branch]) => ({
      timestamp, _sessionId: 'test-session', _projectName: 'Shared', _gitBranch: branch,
      message: { model: 'claude-sonnet-4-5', usage: { input_tokens: 500, output_tokens: 100 } },
    }));
    const [session] = ClaudeDataLoader.getSessionBreakdown(records);
    assert.deepEqual(session.branches, ['feature/修复', 'main']);
    assert.deepEqual(session.dayMembership, ['2026-07-19', '2026-07-21']);
  } finally {
    I18n.setTimezone(previousZone);
  }
});

test('session drill-down intersects all sources with keyword and subagent filters', () => {
  const model = sessionDrilldownKey('model', 'CLAUDE-SONNET-4-5');
  const project = sessionDrilldownKey('project', 'C:\\repo\\demo\\');
  assert.equal(project, sessionDrilldownKey('project', 'c:/repo/demo'));
  const branch = sessionDrilldownKey('branch', 'feature/修复');
  assert.notEqual(branch, sessionDrilldownKey('branch', 'Feature/修复'));
  const effort = sessionDrilldownKey('effort', 'High');
  assert.equal(effort, sessionDrilldownKey('effort', 'high'));
  const date = '2026-07-20';
  const filters = sanitizeSessionDrilldown({ date, model, project, branch, effort });
  const row: SessionRowMetadata = {
    dateKeys: [date], hasSubagents: true,
    modelLabels: sessionDrilldownLabels('model', [['claude-sonnet-4-5', 'Sonnet']]),
    projectLabels: sessionDrilldownLabels('project', [['c:/repo/demo', 'Demo']]),
    branchLabels: sessionDrilldownLabels('branch', [['feature/修复', 'feature/修复']]),
    effortLabels: sessionDrilldownLabels('effort', [['high', 'high']]),
    searchText: 'Checkout regression Demo feat/修复 sonnet 7a2dfb high',
    cost: 0.56, tokens: 2200, cacheMisses: 1450, observedAt: 2000,
  };
  assert.ok(matchesSessionDrilldown(row, filters, 'DEMO 7a2dfb', true));
  assert.equal(matchesSessionDrilldown(row, { ...filters, date: '2026-07-21' }), false);
  assert.equal(matchesSessionDrilldown(row, { ...filters, model: sessionDrilldownKey('model', 'haiku') }), false);
  assert.equal(matchesSessionDrilldown(row, { ...filters, project: sessionDrilldownKey('project', '/unrelated') }), false);
  assert.equal(matchesSessionDrilldown(row, { ...filters, branch: sessionDrilldownKey('branch', 'main') }), false);
  assert.equal(matchesSessionDrilldown(row, { ...filters, effort: sessionDrilldownKey('effort', 'low') }), false);
  assert.equal(matchesSessionDrilldown(row, filters, 'missing keyword'), false);
  assert.equal(matchesSessionDrilldown({ ...row, hasSubagents: false }, filters, '', true), false);
});

test('session mirrors admit canonical days and bounded opaque keys only', () => {
  const model = sessionDrilldownKey('model', 'claude-sonnet-4-5');
  const branch = sessionDrilldownKey('branch', 'hotfix');
  assert.deepEqual(sanitizeSessionDrilldown({
    date: '2026-02-29', model, branch, project: '/private/workspace',
    keyword: 'never store user text', transcript: [{ text: 'confidential text' }],
    hasSubagents: true, sort: 'cost-high',
  }), { model, branch });
  assert.deepEqual(sanitizeSessionDrilldown({ model: branch, date: '2024-02-29' }), { date: '2024-02-29' });
});

test('session ranking preserves recency ties and distinguishes unknown cost from free cost', () => {
  const base: SessionRowMetadata = {
    dateKeys: [], modelLabels: {}, projectLabels: {}, branchLabels: {},
    searchText: '', hasSubagents: false, cost: null, tokens: 0, cacheMisses: 0, observedAt: 0,
  };
  const free = { ...base, cost: 0, observedAt: 1, tokens: 300, cacheMisses: 20 };
  const paid = { ...base, cost: 1.25, observedAt: 2, tokens: 20, cacheMisses: 10 };
  const unknown = { ...base, observedAt: 3, tokens: 100, cacheMisses: 200 };
  const ordered = (sort: Parameters<typeof compareSessionRows>[2]) => [free, paid, unknown]
    .sort((a, b) => compareSessionRows(a, b, sort));
  assert.deepEqual(ordered('cost-high'), [paid, free, unknown]);
  assert.deepEqual(ordered('cost-low'), [free, paid, unknown]);
  assert.deepEqual(ordered('tokens-high'), [free, unknown, paid]);
  assert.deepEqual(ordered('tokens-low'), [paid, unknown, free]);
  assert.deepEqual(ordered('cache-misses'), [unknown, free, paid]);
  assert.deepEqual(ordered('recent'), [unknown, paid, free]);
  assert.equal(isSessionSort('cost-high'), true);
  assert.equal(isSessionSort('unknown'), false);
});
