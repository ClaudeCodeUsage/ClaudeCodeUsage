'use strict';

const { ClaudeDataLoader } = require('../../../out/dataLoader.js');
const { dayKeyInZone, hourKeyInZone } = require('../../../out/dateKeys.js');
const { codexFixtureIdentityKey } = require('../../../out/test/codexFixtures.js');

const PRICING_FIXTURE_NOW = Date.parse('2026-12-10T12:00:00Z');
const DAY = 86_400_000;

const CODEX_MODELS = [
  'gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6.1-terra', 'gpt-6.1-sol',
  'gpt-6-astra', 'gpt-6-sol', 'gpt-6-luna',
  'gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-5.6-luna', 'gpt-5.5', 'gpt-5.4',
  'gpt-5.4-mini', 'gpt-5.3-codex', 'gpt-5.2-codex', 'gpt-5.1-codex',
  'gpt-5.1-codex-max', 'gpt-5.1-codex-mini', 'gpt-5-codex', 'codex-mini-latest',
  'openai/gpt-6.2-sol', 'unknown-model-fixture', 'gpt-6.3-astra',
];

const CLAUDE_MODELS = [
  'claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5', 'claude-fable-5-2',
  'claude-fable-5-1', 'claude-sonnet-5', 'claude-opus-4-8', 'claude-sonnet-4-6',
  'claude-haiku-4-5', 'claude-sonnet-4-5-20250929',
  'deepseek-flash', 'kimi-k3.1-pro', 'glm-5.4', 'minimax-m3',
  'mimo-v2.6-pro', 'qwen3.8-flash', 'hy4', 'step-5',
];

const ANTIGRAVITY_MODELS = [
  'gemini-4-neon', 'gemini-4-carbon', 'gemini-4-argon', 'gemini-4-hydrogen',
  'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.1-flash-lite',
  'gemini-2.5-pro', 'claude-sonnet-5-5', 'gpt-6.2-sol', 'unknown-model-fixture',
];

function tokenCounts(index) {
  const cachedInput = 140_000 + index * 8_000;
  const outputTotal = 35_000 + index * 1_500;
  return { inputTotal: cachedInput + 75_000, cachedInput, outputTotal };
}

function fixtureTimestamp(index, dayOffset) {
  return PRICING_FIXTURE_NOW - dayOffset * DAY - (index % 10) * 3_600_000;
}

function pricingCatalogCodexSnapshot(base, timeZone) {
  const today = dayKeyInZone(new Date(PRICING_FIXTURE_NOW), timeZone);
  const files = [0, 3, 11, 36].flatMap((offset) => CODEX_MODELS.map((model, index) => {
    const source = base.files[index];
    const endedAt = fixtureTimestamp(index, offset);
    const date = new Date(endedAt);
    const day = dayKeyInZone(date, timeZone);
    const hour = hourKeyInZone(date, timeZone);
    const tokens = tokenCounts(index);
    const total = { ...tokens, reasoningOutput: Math.floor(tokens.outputTotal / 4) };
    const byModel = { [model]: total };
    const effort = ['low', 'medium', 'high', 'xhigh'][index % 4];
    const byEffort = { [effort]: total };
    const structural = { ...source.structural, taskCompleteCount: 1 };
    const bucket = { total, byModel };
    return {
      ...source,
      total, byModel, byEffort, structural,
      byDay: { [date.toISOString().slice(0, 10)]: total },
      session: {
        ...source.session,
        parentSessionKey: undefined,
        agentNickname: undefined,
        role: 'root',
        sessionKey: codexFixtureIdentityKey(`pricing-catalog:${offset}:${index}`),
        sessionTitle: `Synthetic model review ${index + 1}`,
        startedAt: endedAt - 600_000,
        endedAt,
      },
      period: { timeZone, indexedThrough: 1, days: { [day]: {
        ...bucket, byEffort, structural, firstObservedAt: endedAt - 600_000, lastObservedAt: endedAt,
      } } },
      today: { ...source.today, timeZone, day: today,
        days: offset <= 29 ? { [day]: { [hour]: bucket } } : {},
        hours: day === today ? { [hour]: bucket } : {} },
    };
  }));
  const total = { inputTotal: 0, cachedInput: 0, outputTotal: 0, reasoningOutput: 0 };
  for (const file of files) {
    for (const key of Object.keys(total)) total[key] += file.total[key];
  }
  const days = {};
  for (const file of files) {
    for (const day of Object.keys(file.today.days)) {
      days[day] ??= { day, indexedFiles: 0, totalFiles: 0, indexedBytes: 0, totalBytes: 0, complete: true };
      const entry = days[day];
      entry.indexedFiles++;
      entry.totalFiles++;
      entry.indexedBytes++;
      entry.totalBytes++;
    }
  }
  const coverage = {
    indexedFiles: files.length, totalFiles: files.length,
    indexedBytes: files.length, totalBytes: files.length, complete: true,
  };
  const migrated = { ...coverage, migratedFiles: files.length, migratedBytes: files.length };
  const hourlyCoverage = { ...base.hourlyCoverage, ...coverage, asOfDay: today, timeZone, days };
  return {
    ...base,
    files, total, hourlyCoverage,
    qualityFlags: {},
    currentManifestVerified: true,
    limits: base.limits.map((limit) => ({
      ...limit,
      observedAt: PRICING_FIXTURE_NOW - 60_000,
      windows: limit.windows.map((window) => ({
        ...window,
        resetsAt: PRICING_FIXTURE_NOW + (window.windowMinutes === 300 ? 3_600_000 : DAY),
      })),
    })),
    weeklyValueInputs: { observations: [], usage: [] },
    coverage: {
      ...base.coverage, ...coverage, hourly: hourlyCoverage,
      today: { ...days[today], timeZone },
      period: { timeZone, asOfDay: today, last7Days: migrated, last30Days: migrated, allTime: migrated },
    },
  };
}

function addPricingCatalogClaudeData(provider, timeZone) {
  const records = [0, 4, 17, 26].flatMap((offset) => CLAUDE_MODELS.map((model, index) => {
    const { inputTotal, cachedInput, outputTotal } = tokenCounts(index);
    return {
      timestamp: new Date(fixtureTimestamp(index, offset)).toISOString(),
      _sessionId: `synthetic-claude-${offset}-${index}`,
      _sessionTitle: `Synthetic model review: ${model}`,
      _projectName: 'Pricing catalog',
      message: { model, usage: {
        input_tokens: inputTotal - cachedInput, output_tokens: outputTotal,
        cache_creation_input_tokens: 18_000 + index * 500, cache_read_input_tokens: cachedInput,
      } },
    };
  }));
  for (const day of ['2026-10-06', '2026-10-07']) {
    records.push({
      timestamp: `${day}T08:00:00Z`,
      _sessionId: `sonnet-cache-transition-${day}`,
      _sessionTitle: `Sonnet cache: ${day}`,
      _projectName: 'Pricing catalog',
      message: { model: 'claude-sonnet-5-5', usage: {
        input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 10_000_000,
      } },
    });
  }
  records.push(...records.map(({ timestamp, _sessionId, _sessionTitle, _projectName }) => ({
    timestamp, _sessionId, _sessionTitle, _projectName, _isUserPrompt: true, message: { usage: { input_tokens: 0, output_tokens: 0 } },
  })));
  const byDay = new Map();
  for (const record of records) {
    const day = dayKeyInZone(new Date(record.timestamp), timeZone);
    const rows = byDay.get(day) ?? [];
    rows.push(record);
    byDay.set(day, rows);
  }
  const usage = (rows) => ClaudeDataLoader.calculateUsageData(rows);
  const today = dayKeyInZone(new Date(PRICING_FIXTURE_NOW), timeZone);
  const todayData = usage(byDay.get(today));
  const recent = records.filter(({ timestamp }) => Date.parse(timestamp) >= PRICING_FIXTURE_NOW - 29 * DAY);
  const daily = [...byDay].map(([date, rows]) => ({ date, data: usage(rows) }))
    .sort((left, right) => left.date.localeCompare(right.date));
  const recentDays = ClaudeDataLoader.getDailyDataForMonth(recent);
  const hourly = Object.fromEntries(recentDays.map(({ date }) =>
    [date, ClaudeDataLoader.getHourlyDataForDate(recent, date)],
  ));
  provider.updateData(
    { ...todayData, sessionStart: new Date(PRICING_FIXTURE_NOW - 3_600_000), sessionEnd: new Date(PRICING_FIXTURE_NOW) },
    todayData, usage(recent), usage(records), recentDays, ClaudeDataLoader.getDailyDataForAllTime(records),
    ClaudeDataLoader.getHourlyDataForToday(records), undefined, undefined, records,
    ClaudeDataLoader.getSessionBreakdown(records), [], null, [], [], [], hourly, null, daily,
  );
}

function expandPricingCatalogAntigravity(snapshot) {
  const template = Object.values(snapshot.index.files)[0];
  const files = {};
  for (const [index, model] of ANTIGRAVITY_MODELS.entries()) {
    const lastTimestamp = fixtureTimestamp(index, index % 4);
    const hour = new Date(lastTimestamp).toISOString().slice(0, 13);
    const total = tokenCounts(index);
    const models = { [model]: total };
    const fileKey = `pricing-antigravity-${index}`;
    files[fileKey] = {
      ...template,
      fileKey, sessionKey: fileKey, shortId: `sample-${index + 1}`, size: 1024, byteOffset: 1024,
      ino: index + 1, mtimeMs: lastTimestamp, firstTimestamp: lastTimestamp - 600_000, lastTimestamp,
      total, models, efforts: {}, turns: 1, checkpoints: 0, subagentCalls: 0,
      utcHours: { [hour]: { tokens: total, turns: 1, checkpoints: 0, models } },
    };
  }
  const size = ANTIGRAVITY_MODELS.length;
  snapshot.index.files = files;
  snapshot.index.coverage = {
    totalFiles: size, indexedFiles: size, failedFiles: 0, complete: true,
    totalBytes: size * 1024, indexedBytes: size * 1024,
  };
}

module.exports = {
  PRICING_FIXTURE_NOW, pricingCatalogCodexSnapshot, addPricingCatalogClaudeData, expandPricingCatalogAntigravity,
};
