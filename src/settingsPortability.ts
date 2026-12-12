import type { SettingDef, SettingView } from './settings';

export const MAX_SETTINGS_IMPORT_BYTES = 64 * 1024;
const SETTINGS_BACKUP_SCHEMA_VERSION = 1;
const LEGACY_SETTINGS_FORMAT = 'claude-code-usage-settings';

/** Earlier v1 backups can include these, but they belong to the destination machine. */
export const EXCLUDED_PORTABLE_SETTING_KEYS: ReadonlySet<string> = new Set([
  'antigravity.quota.enabled',
  'antigravity.inferProjects',
  'usageLimitTracking',
  'enableSessionActions',
  'showCostliestMessages',
  'advice.apiFormat',
]);

/** The pre-release envelope could contain these strings. Never transfer their values. */
const LEGACY_TEXT_KEYS = new Set([
  'advice.apiUrl', 'advice.model', 'advice.userContext',
  'codex.statusBarUsageFormat', 'statusBarQuotaFormat', 'customModelPricing',
]);

type PreferenceValue = boolean | number | string;
export interface PortableSettingChange {
  key: string;
  from: PreferenceValue;
  to: PreferenceValue;
}

type ParsePortableSettingsResult =
  | { ok: true; changes: PortableSettingChange[]; excludedKeys: string[] }
  | { ok: false; errorCode: 'too-large' | 'invalid-json' | 'invalid-format' | 'unsupported-version' | 'invalid-settings' };

function isPreferenceValue(def: SettingDef, value: unknown): value is PreferenceValue {
  switch (def.type) {
    case 'boolean': return typeof value === 'boolean';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value) &&
        def.min !== undefined && def.max !== undefined && value >= def.min && value <= def.max;
    case 'enum': return typeof value === 'string' && def.enumValues?.includes(value) === true;
    default: return false;
  }
}

function isJsonRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isVisiblePreference(def: SettingDef): boolean {
  return def.visible !== false && !def.secret && def.storage !== 'secret';
}

export function serializePortableSettings(snapshot: readonly SettingView[]): string {
  const preferences: Record<string, PreferenceValue> = {};
  for (const def of snapshot) {
    if (isVisiblePreference(def) && !EXCLUDED_PORTABLE_SETTING_KEYS.has(def.key) && isPreferenceValue(def, def.value)) {
      preferences[def.key] = def.value;
    }
  }
  return JSON.stringify({ schemaVersion: SETTINGS_BACKUP_SCHEMA_VERSION, preferences }, null, 2) + '\n';
}

export function parsePortableSettingsImport(
  rawText: string,
  currentSnapshot: readonly SettingView[],
): ParsePortableSettingsResult {
  if (typeof rawText !== 'string' || Buffer.byteLength(rawText, 'utf8') > MAX_SETTINGS_IMPORT_BYTES) {
    return { ok: false, errorCode: 'too-large' };
  }
  let backup: unknown;
  try {
    backup = JSON.parse(rawText);
  } catch {
    return { ok: false, errorCode: 'invalid-json' };
  }
  if (!isJsonRecord(backup)) return { ok: false, errorCode: 'invalid-format' };
  if (backup.schemaVersion !== SETTINGS_BACKUP_SCHEMA_VERSION) {
    return { ok: false, errorCode: 'unsupported-version' };
  }
  // Accept only one unambiguous envelope. Both paths use the same catalog and bounds.
  const legacy = backup.format === LEGACY_SETTINGS_FORMAT;
  const preferences = legacy ? backup.settings : backup.preferences;
  const expectedKeys = legacy ? ('exportedAt' in backup ? 4 : 3) : 2;
  if (!isJsonRecord(preferences) || Object.keys(backup).length !== expectedKeys ||
      (legacy && 'exportedAt' in backup && typeof backup.exportedAt !== 'string')) {
    return { ok: false, errorCode: 'invalid-format' };
  }

  const byKey = new Map(currentSnapshot.map(item => [item.key, item]));
  const changes: PortableSettingChange[] = [];
  const excludedKeys: string[] = [];
  for (const [key, value] of Object.entries(preferences)) {
    const def = byKey.get(key);
    if (!def || !isVisiblePreference(def)) return { ok: false, errorCode: 'invalid-settings' };
    if (legacy && LEGACY_TEXT_KEYS.has(key) && def.type === 'string' && typeof value === 'string') {
      excludedKeys.push(key);
      continue;
    }
    if (!isPreferenceValue(def, value)) return { ok: false, errorCode: 'invalid-settings' };
    if (EXCLUDED_PORTABLE_SETTING_KEYS.has(key)) {
      excludedKeys.push(key);
    } else if (def.value !== value) {
      changes.push({ key, from: def.value, to: value });
    }
  }
  return { ok: true, changes, excludedKeys };
}
