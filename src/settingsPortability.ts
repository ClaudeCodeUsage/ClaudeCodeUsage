import { isValidCodexUsageFormat } from './codexStatus';
import { normalizeDisplayCurrencyCode } from './currencyDisplay';
import { parseCustomModelPricing } from './customModelPricing';
import { isValidQuotaStatusTemplate } from './quotaFormat';
import type { SettingDef, SettingView } from './settings';

export const SETTINGS_BACKUP_FORMAT = 'claude-code-usage-settings';
export const SETTINGS_BACKUP_SCHEMA_VERSION = 1;
export const MAX_SETTINGS_IMPORT_BYTES = 256 * 1024;

/** Keep paths, private text, request destinations and local permissions on the original machine. */
export const EXCLUDED_PORTABLE_SETTING_KEYS: ReadonlySet<string> = new Set([
  'dataDirectory',
  'codex.dataDirectory',
  'antigravity.dataDirectory',
  'antigravity.quota.cliPath',
  'antigravity.quota.enabled',
  'advice.apiUrl',
  'advice.apiFormat',
  'advice.model',
  'advice.userContext',
  'usageLimitTracking',
  'enableSessionActions',
  'showCostliestMessages',
]);

export type PortableSettingValue = boolean | number | string;

export interface PortableSettingChange {
  key: string;
  from: PortableSettingValue;
  to: PortableSettingValue;
}

export type ParsePortableSettingsResult =
  | {
      ok: true;
      changes: PortableSettingChange[];
      unchangedCount: number;
      excludedKeys: string[];
      skippedKeys: string[];
      invalidKeys: string[];
    }
  | {
      ok: false;
      errorCode:
        | 'too-large'
        | 'invalid-json'
        | 'invalid-format'
        | 'unsupported-version'
        | 'invalid-settings';
    };

export function isPortableSetting(def: Pick<SettingDef, 'key' | 'storage' | 'secret' | 'visible'>): boolean {
  return (
    def.storage !== 'secret' &&
    !def.secret &&
    def.visible !== false &&
    !EXCLUDED_PORTABLE_SETTING_KEYS.has(def.key)
  );
}

export function serializePortableSettings(
  snapshot: readonly SettingView[],
  exportedAt = new Date().toISOString(),
): string {
  const entries = snapshot
    .filter((item) => isPortableSetting(item))
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((item) => [item.key, item.value] as const);

  return (
    JSON.stringify(
      {
        format: SETTINGS_BACKUP_FORMAT,
        schemaVersion: SETTINGS_BACKUP_SCHEMA_VERSION,
        exportedAt,
        settings: Object.fromEntries(entries),
      },
      null,
      2,
    ) + '\n'
  );
}

function validateSettingValue(
  def: SettingView,
  raw: unknown,
): { ok: true; value: PortableSettingValue } | { ok: false } {
  if (def.type === 'boolean') {
    if (typeof raw !== 'boolean') return { ok: false };
    return { ok: true, value: def.optIn ? raw === true : raw };
  }
  if (def.type === 'number') {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) return { ok: false };
    let num = raw;
    if (def.min !== undefined) num = Math.max(def.min, num);
    if (def.max !== undefined) num = Math.min(def.max, num);
    return { ok: true, value: num };
  }
  if (def.type === 'enum') {
    if (typeof raw !== 'string') return { ok: false };
    if (def.key === 'displayCurrency') {
      return { ok: true, value: normalizeDisplayCurrencyCode(raw) };
    }
    const allowed = def.enumValues ?? [];
    if (!allowed.includes(raw)) return { ok: false };
    return { ok: true, value: raw };
  }
  if (typeof raw !== 'string') return { ok: false };
  const text = def.key === 'codex.statusBarUsageFormat' ? raw.trim() : raw;
  const bounded =
    def.maxLength === undefined
      ? text
      : Array.from(text).slice(0, def.maxLength).join('');
  if (def.key === 'customModelPricing' && !parseCustomModelPricing(bounded).ok) {
    return { ok: false };
  }
  if (def.key === 'codex.statusBarUsageFormat' && !isValidCodexUsageFormat(bounded)) {
    return { ok: false };
  }
  if (def.key === 'statusBarQuotaFormat' && bounded !== '' && !isValidQuotaStatusTemplate(bounded)) {
    return { ok: false };
  }
  return { ok: true, value: bounded };
}

export function parsePortableSettingsImport(
  rawText: string,
  currentSnapshot: readonly SettingView[],
): ParsePortableSettingsResult {
  if (typeof rawText !== 'string' || Buffer.byteLength(rawText, 'utf8') > MAX_SETTINGS_IMPORT_BYTES) {
    return { ok: false, errorCode: 'too-large' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, errorCode: 'invalid-json' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, errorCode: 'invalid-format' };
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.format !== SETTINGS_BACKUP_FORMAT) {
    return { ok: false, errorCode: 'invalid-format' };
  }
  if (obj.schemaVersion !== SETTINGS_BACKUP_SCHEMA_VERSION) {
    return { ok: false, errorCode: 'unsupported-version' };
  }
  if (!obj.settings || typeof obj.settings !== 'object' || Array.isArray(obj.settings)) {
    return { ok: false, errorCode: 'invalid-settings' };
  }

  const byKey = new Map<string, SettingView>(currentSnapshot.map((item) => [item.key, item]));
  const changes: PortableSettingChange[] = [];
  let unchangedCount = 0;
  const excludedKeys: string[] = [];
  const skippedKeys: string[] = [];
  const invalidKeys: string[] = [];

  for (const [key, rawValue] of Object.entries(obj.settings as Record<string, unknown>)) {
    const def = byKey.get(key);
    if (!def) {
      if (EXCLUDED_PORTABLE_SETTING_KEYS.has(key) || key === 'advice.apiKey') {
        excludedKeys.push(key);
      } else {
        skippedKeys.push(key);
      }
      continue;
    }
    if (def.storage === 'secret' || def.secret || EXCLUDED_PORTABLE_SETTING_KEYS.has(key)) {
      excludedKeys.push(key);
      continue;
    }
    if (def.visible === false) {
      skippedKeys.push(key);
      continue;
    }
    const validated = validateSettingValue(def, rawValue);
    if (!validated.ok) {
      invalidKeys.push(key);
      continue;
    }
    if (validated.value === def.value) {
      unchangedCount += 1;
    } else {
      changes.push({ key, from: def.value, to: validated.value });
    }
  }

  return {
    ok: true,
    changes,
    unchangedCount,
    excludedKeys,
    skippedKeys,
    invalidKeys,
  };
}
