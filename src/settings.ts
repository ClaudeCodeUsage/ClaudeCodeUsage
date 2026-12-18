import {isValidCodexUsageFormat} from './codexStatus';
import {parseCustomModelPricing} from './pricing';
import * as vscode from 'vscode';
import { parsePortableSettingsImport, serializePortableSettings } from './settingsPortability';
import {
  CODEX_LIVE_REFRESH_SECONDS,
  LIVE_REFRESH_SECONDS,
} from './refreshPolicy';
import {
  DISPLAY_CURRENCY_CODES,
  DISPLAY_CURRENCY_LABELS,
  normalizeDisplayCurrencyCode,
} from './currencyDisplay';

// Single source of truth for every user setting (V2.1: "settings in the
// dashboard"). Most settings moved OUT of VS Code's Settings UI to keep it
// uncluttered — they live in the extension's own globalState and are edited
// from the dashboard's ⚙ Settings tab. A small core stays declared in
// package.json so it remains editable in settings.json and travels with
// Settings Sync:
//   - language        (UI language; people sync this)
//   - dataDirectory   (machine-specific path a power user may script)
//   - codex.dataDirectory (optional machine-specific Codex home)
// API keys are deliberately absent from settings.json/globalState. The
// dashboard writes them to VS Code SecretStorage and never receives a stored
// value back from the extension host.
//
// The catalog below drives BOTH the read/write plumbing and the dashboard
// panel rendering, so adding a setting is a one-line change here.
//
// The English catalog labels/help are fallbacks for the settings-panel copy in i18n.

export type SettingType = 'boolean' | 'number' | 'enum' | 'string';
export type SettingStorage = 'config' | 'state' | 'secret';
export type SettingGroup = 'general' | 'providers' | 'features' | 'statusBar' | 'data' | 'advice';
export type SettingProvider = 'claude' | 'codex' | 'antigravity';

export interface SettingDef {
  key: string; // dotted config key, e.g. 'advice.backend'
  type: SettingType;
  default: boolean | number | string;
  storage: SettingStorage;
  group: SettingGroup;
  label: string; // short English label shown in the panel
  help?: string; // one-line English help
  enumValues?: string[]; // for type 'enum' (the full set of valid values)
  enumLabels?: string[]; // optional display labels (defaults to enumValues)
  // Optional <optgroup> structure for a long enum (e.g. timezone: Common vs All
  // zones). Purely presentational — enumValues stays the flat validation set.
  enumGroups?: { label: string; values: string[]; labels: string[] }[];
  min?: number;
  max?: number;
  step?: number;
  maxLength?: number;
  secret?: boolean; // mask the input (apiKey)
  multiline?: boolean; // render a textarea
  // Compatibility-only settings remain readable/resettable but are omitted
  // from the dashboard so a superseding control can be the single UI switch.
  visible?: boolean;
  // An opt-in boolean is enabled only by an explicit true.
  optIn?: true;
  // Also contributed in package.json so users can edit it in VS Code Settings
  // while keeping globalState (`ccu.setting.<key>`) synchronized for dashboard
  // settings and existing installations.
  mirrorConfig?: true;
  // Dashboard visibility. Omitted settings are Claude-only; explicitly list
  // both providers for truly shared controls.
  providers?: SettingProvider[];
}

export function settingAppliesToProvider(
  def: SettingDef,
  provider: SettingProvider,
): boolean {
  return def.providers?.includes(provider) ?? provider === 'claude';
}

// globalState key prefix for moved settings — namespaced to avoid colliding
// with other globalState entries (consent flags, dismissals, …).
const STATE_PREFIX = 'ccu.setting.';
const SECRET_PREFIX = 'claudeCodeUsage.secret.';
const MIGRATION_FLAG = 'ccu.settingsMigrated.v1';
// V2.2: one-shot conversion of the old double-negative pauseDashboardRefresh to
// the positive dashboardAutoRefresh. Its own flag so it runs even for users who
// already passed the v1 migration.
const AUTOREFRESH_MIGRATION_FLAG = 'ccu.migrated.dashboardAutoRefresh';
// One-shot rename of showOpusWeekly to the model-agnostic showScopedWeekly. The
// usage API stopped populating its per-model Opus field and now scopes weekly
// caps itself, so a setting naming one model could no longer describe the thing
// it controls. Own flag so it runs regardless of the earlier migrations.
const SCOPED_WEEKLY_MIGRATION_FLAG = 'ccu.migrated.showScopedWeekly';
// The early 2.3.2 test build exposed a free-form label and manual USD
// multiplier. The release candidate replaces both with one fixed preset.
const CURRENCY_PRESET_MIGRATION_FLAG = 'ccu.migrated.currencyPreset.v2.3.2';
// Enum only, never a credential: preserves the pre-upgrade effective protocol
// when an existing BYOK key had no explicit format. Also protects ordinary
// defaults reset, which intentionally retains the user's secret.
const ADVICE_FORMAT_MIGRATION_KEY = 'ccu.migrated.adviceDefaultFormat.v2.4.1';

function isAdviceFormat(value: unknown): value is 'anthropic' | 'openai' {
  return value === 'anthropic' || value === 'openai';
}

// Exact configuration/globalState names used by released predecessors but no
// longer present in SETTINGS. They are migration inputs, never a prefix-based
// deletion rule.
const RETIRED_SETTING_KEYS = [
  'fileWatching',
  'pauseDashboardRefresh',
  'showOpusWeekly',
  'advice.backend',
  'advice.subscriptionModel',
  'usdConversionRate',
] as const;

export type SettingsSecretMigrationErrorCode =
  | 'legacy-secret-conflict'
  | 'workspace-secret-requires-manual-migration'
  | 'secret-storage-unavailable'
  | 'secret-storage-failed';

/** A fixed-code error that can never carry the secret or provider error text. */
export class SettingsSecretMigrationError extends Error {
  constructor(readonly code: SettingsSecretMigrationErrorCode) {
    super(`settings-secret-migration:${code}`);
    this.name = 'SettingsSecretMigrationError';
  }
}

export class SettingsLocalDataClearError extends Error {
  readonly code = 'legacy-configuration-requires-manual-removal' as const;

  constructor(readonly keys: readonly string[]) {
    super('settings-local-data-clear:legacy-configuration-requires-manual-removal');
    this.name = 'SettingsLocalDataClearError';
  }
}

// Timezone dropdown ('' = system default). A dropdown (not free text) means an
// invalid value can never be entered (#51). Rather than dump all ~400 IANA
// zones, we curate the common ones — like a typical app's timezone picker — and
// label each with its current UTC offset so it's easy to find (#: "地点 + 时区
// 括号"). An exotic zone set earlier still stays selectable (the settings UI
// injects the stored value if it's not in this list).
//
// Ordered roughly west → east. Offsets are computed live (DST-aware) at load.
// Labels use the canonical IANA time-zone database identifier (the official,
// apolitical standard) — its last path segment as a friendly city name — so no
// editorialised country groupings that could read as taking a side.
const CURATED_ZONES: { zone: string; city: string }[] = [
  { zone: 'Pacific/Honolulu', city: 'Honolulu' },
  { zone: 'America/Anchorage', city: 'Anchorage' },
  { zone: 'America/Los_Angeles', city: 'Los Angeles' },
  { zone: 'America/Denver', city: 'Denver' },
  { zone: 'America/Chicago', city: 'Chicago' },
  { zone: 'America/New_York', city: 'New York' },
  { zone: 'America/Sao_Paulo', city: 'São Paulo' },
  { zone: 'UTC', city: 'UTC' },
  { zone: 'Europe/London', city: 'London' },
  { zone: 'Europe/Paris', city: 'Paris' },
  { zone: 'Europe/Berlin', city: 'Berlin' },
  { zone: 'Europe/Athens', city: 'Athens' },
  { zone: 'Europe/Istanbul', city: 'İstanbul' },
  { zone: 'Europe/Moscow', city: 'Moscow' },
  { zone: 'Asia/Dubai', city: 'Dubai' },
  { zone: 'Asia/Karachi', city: 'Karachi' },
  { zone: 'Asia/Kolkata', city: 'Kolkata' },
  { zone: 'Asia/Dhaka', city: 'Dhaka' },
  { zone: 'Asia/Bangkok', city: 'Bangkok' },
  { zone: 'Asia/Jakarta', city: 'Jakarta (WIB)' },
  { zone: 'Asia/Shanghai', city: 'Shanghai' },
  { zone: 'Asia/Hong_Kong', city: 'Hong Kong' },
  { zone: 'Asia/Singapore', city: 'Singapore' },
  { zone: 'Asia/Makassar', city: 'Makassar (WITA)' },
  { zone: 'Asia/Tokyo', city: 'Tokyo' },
  { zone: 'Asia/Seoul', city: 'Seoul' },
  { zone: 'Asia/Jayapura', city: 'Jayapura (WIT)' },
  { zone: 'Australia/Sydney', city: 'Sydney' },
  { zone: 'Pacific/Auckland', city: 'Auckland' },
];

/** Current UTC offset of a zone as "UTC+08:00" (DST-aware), or '' if unknown. */
function utcOffsetLabel(zone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      timeZoneName: 'longOffset',
    }).formatToParts(new Date());
    const raw = parts.find((p) => p.type === 'timeZoneName')?.value ?? '';
    // "GMT+08:00" → "UTC+08:00"; bare "GMT" (UTC) → "UTC+00:00".
    const norm = raw.replace('GMT', 'UTC');
    return norm === 'UTC' ? 'UTC+00:00' : norm;
  } catch {
    return '';
  }
}

// Full UTC-offset coverage (Carl: it's the *offsets* that must be complete, not
// every city). Whole hours use fixed-offset Etc/GMT zones (POSIX-inverted sign,
// no DST); the real fractional offsets use a representative zone. A region hint
// aids recognition. Labels are computed live so they always match the actual
// bucketing.
// Pure UTC offsets — no place/country names at all (offset is neutral). The
// backing IANA zone is an implementation detail; the label shows only the offset.
const OFFSET_ZONES: { zone: string }[] = [
  { zone: 'Etc/GMT+12' }, { zone: 'Etc/GMT+11' }, { zone: 'Etc/GMT+10' },
  { zone: 'Pacific/Marquesas' }, { zone: 'Etc/GMT+9' }, { zone: 'Etc/GMT+8' },
  { zone: 'Etc/GMT+7' }, { zone: 'Etc/GMT+6' }, { zone: 'Etc/GMT+5' }, { zone: 'Etc/GMT+4' },
  { zone: 'America/St_Johns' }, { zone: 'Etc/GMT+3' }, { zone: 'Etc/GMT+2' },
  { zone: 'Etc/GMT+1' }, { zone: 'UTC' }, { zone: 'Etc/GMT-1' }, { zone: 'Etc/GMT-2' }, { zone: 'Etc/GMT-3' },
  { zone: 'Asia/Tehran' }, { zone: 'Etc/GMT-4' }, { zone: 'Asia/Kabul' },
  { zone: 'Etc/GMT-5' }, { zone: 'Asia/Kolkata' }, { zone: 'Asia/Kathmandu' },
  { zone: 'Etc/GMT-6' }, { zone: 'Asia/Yangon' }, { zone: 'Etc/GMT-7' }, { zone: 'Etc/GMT-8' },
  { zone: 'Australia/Eucla' }, { zone: 'Etc/GMT-9' }, { zone: 'Australia/Darwin' },
  { zone: 'Etc/GMT-10' }, { zone: 'Australia/Lord_Howe' }, { zone: 'Etc/GMT-11' },
  { zone: 'Etc/GMT-12' }, { zone: 'Pacific/Chatham' }, { zone: 'Etc/GMT-13' }, { zone: 'Etc/GMT-14' },
];

const offLabel = (zone: string, name: string): string => {
  const off = utcOffsetLabel(zone);
  return off ? `(${off}) ${name}` : name;
};
const offsetOnly = (zone: string): string => `(${utcOffsetLabel(zone) || 'UTC'})`;

// Flat set (validation accepts any listed zone) + lazy labels/groups so module
// import never constructs 134 Intl.DateTimeFormat instances on startup.
const TIMEZONE_VALUES: string[] = ['', ...CURATED_ZONES.map((z) => z.zone), ...OFFSET_ZONES.map((z) => z.zone)];
let cachedTimezoneOptions: {
  labels: string[];
  groups: { label: string; values: string[]; labels: string[] }[];
} | null = null;
function getTimezoneOptions() {
  if (!cachedTimezoneOptions) {
    const curatedLabels = CURATED_ZONES.map((z) => offLabel(z.zone, z.city));
    const offsetLabels = OFFSET_ZONES.map((z) => offsetOnly(z.zone));
    cachedTimezoneOptions = {
      labels: ['System default', ...curatedLabels, ...offsetLabels],
      groups: [
        { label: 'System', values: [''], labels: ['System default'] },
        { label: 'Common', values: CURATED_ZONES.map((z) => z.zone), labels: curatedLabels },
        { label: 'UTC offset', values: OFFSET_ZONES.map((z) => z.zone), labels: offsetLabels },
      ],
    };
  }
  return cachedTimezoneOptions;
}

export const SETTINGS: SettingDef[] = [
  // --- General ---
  {
    key: 'language',
    type: 'enum',
    default: 'auto',
    storage: 'config',
    group: 'general',
    label: 'Display language',
    help: 'UI language. "auto" follows VS Code.',
    enumValues: ['auto', 'en', 'de-DE', 'zh-TW', 'zh-CN', 'ja', 'ko', 'pt-BR', 'id', 'tr', 'fr'],
    enumLabels: ['auto', 'en', 'de-DE', 'zh-TW', 'zh-CN', 'ja', 'ko', 'pt-BR', 'id', 'Türkçe', 'Français'],
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'decimalPlaces',
    type: 'number',
    default: 2,
    storage: 'state',
    group: 'general',
    label: 'Cost decimal places',
    min: 0,
    max: 4,
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'displayCurrency',
    type: 'enum',
    default: 'USD',
    storage: 'state',
    group: 'general',
    label: 'Cost display currency',
    help: 'Display only. Uses bundled reference rates dated 2026-09-09; rates are not editable or fetched, and underlying estimates remain USD.',
    enumValues: DISPLAY_CURRENCY_CODES,
    enumLabels: DISPLAY_CURRENCY_LABELS,
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'tokenDecimalPlaces',
    type: 'number',
    default: 1,
    storage: 'state',
    group: 'general',
    label: 'Token decimal places',
    help: 'Decimals for compact token display (1.2M / 345.6K). Full integer counts are unaffected.',
    min: 0,
    max: 2,
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'compactNumbers',
    type: 'boolean',
    default: false,
    storage: 'state',
    group: 'general',
    label: 'Compact token counts',
    help: 'Show 1.2M / 345K instead of full numbers.',
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'releaseAnnouncements',
    type: 'boolean',
    default: true,
    storage: 'state',
    group: 'general',
    label: 'Release announcements',
    help: "Show one What's New notification after an extension upgrade.",
    providers: ['claude', 'codex', 'antigravity'],
  },

  // --- Providers ---
  {
    key: 'pricingBackend',
    type: 'enum',
    default: 'anthropic',
    storage: 'state',
    group: 'providers',
    label: 'Claude pricing backend',
    help: 'Select AWS Bedrock in-region rates when Claude Code usage is routed through Bedrock.',
    enumValues: ['anthropic', 'aws-bedrock-in-region'],
    enumLabels: ['Anthropic direct API', 'AWS Bedrock (in-region)'],
    providers: ['claude'],
  },
  {
    key: 'codex.enabled',
    type: 'boolean',
    default: true,
    storage: 'state',
    group: 'providers',
    label: 'Enable Codex',
    help: 'Read privacy-safe usage aggregates from local Codex session logs.',
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'codex.dataDirectory',
    type: 'string',
    default: '',
    storage: 'config',
    group: 'providers',
    label: 'Custom Codex data directory',
    help: 'Empty = CODEX_HOME, then ~/.codex. Authentication files are never read.',
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'codex.fileWatchSeconds',
    type: 'enum',
    default: '30',
    storage: 'state',
    group: 'providers',
    label: 'Codex live refresh delay',
    help: 'Quiet debounce after local Codex JSONL changes. Off disables watching.',
    enumValues: [...CODEX_LIVE_REFRESH_SECONDS],
    enumLabels: ['Off', '10s', '30s', '60s', '120s', '300s'],
    providers: ['codex'],
  },
  {
    key: 'codex.optimization.enabled',
    type: 'boolean',
    default: true,
    storage: 'state',
    group: 'providers',
    label: 'Show Codex behavior optimization',
    help: 'Show local, deterministic Codex behavior metrics and recommendations.',
    providers: ['codex'],
  },
  {
    key: 'antigravity.enabled',
    type: 'boolean',
    default: true,
    storage: 'state',
    group: 'providers',
    label: 'Enable Antigravity (Beta)',
    help: 'Read privacy-safe usage aggregates from local Antigravity transcript.jsonl logs.',
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'antigravity.dataDirectory',
    type: 'string',
    default: '',
    storage: 'config',
    group: 'providers',
    label: 'Custom Antigravity brain directory',
    help: 'Empty = ~/.gemini/antigravity/brain and ~/.gemini/antigravity-cli/brain.',
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'antigravity.inferProjects',
    type: 'boolean',
    default: true,
    storage: 'state',
    group: 'providers',
    label: 'Infer Antigravity projects',
    help: 'Match file operations to registered local folders for the default log directories. Reports include inferred folder names.',
    providers: ['antigravity'],
  },
  {
    key: 'antigravity.fileWatchSeconds',
    type: 'enum',
    default: '30',
    storage: 'state',
    group: 'providers',
    label: 'Antigravity live refresh delay',
    help: 'Quiet debounce after local Antigravity transcript.jsonl changes. Off disables watching.',
    enumValues: [...CODEX_LIVE_REFRESH_SECONDS],
    enumLabels: ['Off', '10s', '30s', '60s', '120s', '300s'],
    providers: ['antigravity'],
  },
  {
    key: 'antigravity.quota.enabled',
    type: 'boolean',
    default: false,
    storage: 'state',
    group: 'providers',
    label: 'Enable Antigravity quota tracking (opt-in)',
    help: "Off by default. Runs official 'agy -p /usage --output-format json' (zero tokens) to display 5-hour and weekly model-group quotas.",
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'antigravity.quota.cliPath',
    type: 'string',
    default: '',
    storage: 'state',
    group: 'providers',
    label: 'Custom agy CLI path',
    help: "Optional path to the 'agy' CLI executable (empty = auto-detect in PATH or ~/.local/bin/agy).",
    maxLength: 512,
    providers: ['antigravity'],
  },
  {
    key: 'showWeeklyEquivalentValue',
    type: 'boolean',
    default: true,
    storage: 'state',
    group: 'features',
    label: 'Show weekly API-equivalent value',
    help: 'On by default. Show the historical weekly API-equivalent value panel in All-time and Compare. This is an estimate, not a bill or subscription allowance.',
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'showProjectUsageMatrix',
    type: 'boolean',
    default: true,
    storage: 'state',
    group: 'features',
    label: 'Show project usage matrix',
    help: 'On by default. Add a local 30/90-day Token heatmap and stacked trend to Projects. Reuses indexed aggregates and never allocates subscription quota by project.',
    providers: ['claude', 'codex'],
  },
  {
    key: 'showHeatmap',
    type: 'boolean',
    default: false,
    storage: 'state',
    group: 'features',
    label: 'Show token heatmap (All-time tab)',
    help: 'Show a GitHub-style yearly token heatmap on the All tab. Off by default — mainly a shareable view of what you can already see elsewhere. Use "Export Token Heatmap" for a GitHub-profile SVG.',
    visible: false,
  },
  {
    key: 'showEfficiency',
    type: 'boolean',
    default: true,
    storage: 'state',
    group: 'features',
    label: 'Show efficiency insights',
    help: 'On by default. Adds cost/message, tokens/message and realised cache savings to Today / month / all-time and the projects table. (The "top 10 costliest messages" prompt view has its own toggle below.)',
  },
  {
    key: 'enableShareCard',
    type: 'boolean',
    default: true,
    storage: 'state',
    group: 'features',
    label: 'Enable sharing workspace',
    help: 'On by default. Show the single preview-first sharing workspace. Turn it off to hide sharing UI; the legacy export commands still open the matching preview explicitly.',
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'enableAchievements',
    type: 'boolean',
    default: true,
    storage: 'state',
    group: 'features',
    label: 'Show local achievements',
    help: 'On by default. Recognize evidence-backed local usage milestones and show the Achievements tab. Turning it off hides the tab and stops new grants without deleting existing badges.',
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'showAchievementNotices',
    type: 'boolean',
    default: true,
    storage: 'state',
    group: 'features',
    label: 'Show achievement notices',
    help: 'Show brief in-panel unlock notices. Turning them off keeps achievements and unread records.',
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'showCostliestMessages',
    type: 'boolean',
    default: false,
    storage: 'state',
    group: 'features',
    label: 'Show "top 10 costliest messages"',
    help: 'Off by default. Adds a panel on the Content tab that ranks your single most expensive turns and, on expand, shows the prompt that triggered each (plus a cost split so you can tell a cache miss from a long answer). It reads and displays your own prompt text, so it stays opt-in.',
  },
  {
    key: 'showUsageThroughput', type: 'boolean', default: false, storage: 'state', group: 'features',
    providers: ['claude', 'codex', 'antigravity'], label: 'Output per elapsed hour',
    help: 'Off by default. Uses existing numeric aggregates only; no extra scans, collection or requests.',
  },
  {
    key: 'showUsageChange', type: 'boolean', default: false, storage: 'state', group: 'features',
    providers: ['claude', 'codex', 'antigravity'], label: 'Usage change breakdown',
    help: 'Off by default. Uses existing numeric aggregates only; no extra scans, collection or requests.',
  },
  {
    key: 'showInsights',
    type: 'boolean',
    default: true,
    storage: 'state',
    group: 'features',
    label: 'Show experimental insights',
    help: 'On by default. Adds an "Experimental insights" section to the Content tab — local estimates from your logs (cache-churn bill, cache warmth by model, big one-shots, active hours, skill ROI, and numeric top-spend breakdown). These are computed heuristics, not standardized metrics, and stay labelled as estimates.',
  },
  {
    key: 'enableSessionActions',
    type: 'boolean',
    default: false,
    storage: 'state',
    group: 'features',
    label: 'Enable session resume & delete actions',
    help: 'Off by default. When on, the Sessions tab shows Resume and Delete buttons. Both ACT on your Claude Code — resume reopens a conversation (and reloads it into context), delete moves its log file to the OS trash — which is at odds with this extension being read-only, so they stay opt-in together.',
  },
  {
    key: 'enableSidebarCompanion',
    type: 'boolean',
    default: false,
    optIn: true,
    storage: 'state',
    group: 'features',
    label: 'Show sidebar companion',
    help: 'Show a compact usage and quota view in the VS Code sidebar.',
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'dailyBudgetUsd',
    type: 'number',
    default: 0,
    min: 0,
    max: 100000,
    step: 1,
    storage: 'state',
    group: 'features',
    label: 'Daily spending budget (USD)',
    help: 'Show a daily budget progress bar in Overview when greater than 0. Set to 0 to hide.',
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'monthlyBudgetUsd',
    type: 'number',
    default: 0,
    min: 0,
    max: 1000000,
    step: 5,
    storage: 'state',
    group: 'features',
    label: 'Monthly spending budget (USD)',
    help: 'Show a monthly budget progress bar in Overview when greater than 0. Set to 0 to hide.',
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'budgetAlertNotifications',
    type: 'boolean',
    default: false,
    optIn: true,
    storage: 'state',
    group: 'features',
    label: 'Notify on budget and quota thresholds',
    help: 'Off by default. Show a VS Code notification once per cycle when daily/monthly budgets reach 80%/100%, live quotas reach 80%/95%, or 5h quota is projected to cap before reset.',
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'showConversationViewer',
    type: 'boolean',
    default: true,
    storage: 'state',
    group: 'features',
    label: 'Enable conversation viewer',
    help: 'On by default. The Sessions tab shows a "view" button that opens a read-only reader for a past conversation — so you can re-read your prompts and the model\'s answers to jog your memory WITHOUT loading them back into the model\'s context (unlike resume). It only reads your local log files (read-only), so it is on by default; turn it off to hide the button.',
  },
  {
    key: 'timezone',
    type: 'enum',
    default: '',
    storage: 'state',
    group: 'general',
    label: 'Timezone for dates',
    help: 'Pick a common zone or a UTC offset (every offset is covered), or the system default. Labels show the current UTC offset.',
    enumValues: TIMEZONE_VALUES,
    get enumLabels() { return getTimezoneOptions().labels; },
    get enumGroups() { return getTimezoneOptions().groups; },
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'projectGroupingMode',
    type: 'enum',
    default: 'git',
    storage: 'state',
    group: 'general',
    label: 'Projects grouping',
    help: 'git = by repo · folder = top-level · flat = each cwd.',
    enumValues: ['git', 'folder', 'flat'],
  },

  // --- Status bar ---
  {
    key: 'statusBarProvider',
    type: 'enum',
    default: 'auto',
    storage: 'state',
    group: 'statusBar',
    label: 'Status-bar provider',
    help: 'Auto prefers Claude, then Codex, then Antigravity. Combinations show only enabled providers.',
    enumValues: [
      'auto', 'claude', 'codex', 'antigravity',
      'claude+codex', 'claude+antigravity', 'codex+antigravity', 'claude+codex+antigravity',
    ],
    enumLabels: [
      'Auto', 'Claude', 'Codex', 'Antigravity',
      'Claude + Codex', 'Claude + Antigravity', 'Codex + Antigravity', 'Claude + Codex + Antigravity',
    ],
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'statusBarMultiMetric',
    type: 'enum',
    default: 'weekly',
    storage: 'state',
    group: 'statusBar',
    label: 'Metric for combined providers',
    help: 'Applies only to combinations. Choosing a metric leaves quota tracking unchanged.',
    enumValues: ['weekly', 'fiveHour', 'usage'],
    enumLabels: ['Weekly quota used (%)', '5-hour quota used (%)', 'Provider usage metrics'],
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'statusBarHoverQuickActions',
    type: 'boolean',
    default: false,
    optIn: true,
    storage: 'state',
    group: 'statusBar',
    label: 'Status bar hover actions',
    help: 'Refresh usage or quotas, switch providers, or open dashboard settings from the hover.',
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'statusBarHoverMultiProvider',
    type: 'boolean',
    default: false,
    optIn: true,
    storage: 'state',
    group: 'statusBar',
    label: 'All providers in status bar hover',
    help: 'Compare today’s cost, tokens, and remaining quota for enabled providers.',
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'codex.statusMetric',
    type: 'enum',
    default: 'processed',
    storage: 'state',
    group: 'statusBar',
    label: 'Codex status metric',
    help: "Today's processed tokens (default), uncached usage, or output tokens.",
    enumValues: ['processed', 'fresh', 'output'],
    enumLabels: ['Processed', 'Uncached', 'Output'],
    providers: ['codex'],
  },
  {
    key: 'codex.statusBarUsageFormat', type: 'string', default: '', storage: 'state',
    group: 'statusBar', providers: ['codex'], maxLength: 120,
    label: 'Codex usage status-bar format',
    help: 'Empty keeps the current metric. Example: CX | In {input} | Out {output} | Cache {cacheHitRate}%. Fields: {input}, {output}, {cachedInput}, {cacheHitRate}, {processed}. Input includes cached input; cache rate is cached/input. Unavailable values show —. Plain text only; maximum 120 characters.',
  },
  {
    key: 'antigravity.statusMetric',
    type: 'enum',
    default: 'cost',
    storage: 'state',
    group: 'statusBar',
    label: 'Antigravity status metric',
    help: "Today's API-equivalent cost (falls back to tokens if unpriced), processed tokens, uncached usage, or output tokens.",
    enumValues: ['cost', 'processed', 'fresh', 'output'],
    enumLabels: ['API-equivalent cost', 'Processed tokens', 'Uncached tokens', 'Output tokens'],
    providers: ['antigravity'],
  },
  {
    key: 'showCost',
    type: 'boolean',
    default: true,
    storage: 'state',
    group: 'statusBar',
    label: "Show today's cost / tokens",
    providers: ['claude', 'antigravity'],
  },
  {
    key: 'statusBarMetric',
    type: 'enum',
    default: 'cost',
    storage: 'state',
    group: 'statusBar',
    label: 'Status-bar metric',
    help: "What the first status-bar item shows: today's cost, this month's cost, or today's total token count (k/M).",
    enumValues: ['cost', 'monthly-cost', 'tokens'],
    enumLabels: ["Today's cost", "Monthly cost", 'Token count'],
  },
  {
    key: 'showContext',
    type: 'boolean',
    default: false,
    storage: 'state',
    group: 'statusBar',
    label: 'Show context-window fill (experimental)',
    help:
      'Off by default. Estimates the current session context %, like /context, from the latest log record. It can only show the input-side total, not /context’s category breakdown (those are Claude Code internals not written to disk), so it is approximate — a "~" marks a guessed window size.',
  },
  {
    key: 'contextWindowOverride',
    type: 'number',
    default: 0,
    storage: 'state',
    group: 'statusBar',
    label: 'Context window override (tokens)',
    help: '0 = auto-detect from the model. Set your real window (e.g. 1000000) for proxied/custom models the auto-detect cannot recognise.',
    min: 0,
    max: 10_000_000,
  },
  {
    key: 'usageLimitTracking',
    type: 'boolean',
    default: true,
    storage: 'state',
    group: 'statusBar',
    label: 'Show 5h / weekly quota',
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'showWeeklyQuotaPace',
    type: 'boolean',
    default: false,
    storage: 'state',
    group: 'statusBar',
    providers: ['claude', 'codex'],
    label: 'Weekly quota pace',
    help: 'Off by default. Compare account-wide weekly use with uniform progress to the quota reset. The start is inferred as reset minus seven days; this cycle-average estimate includes other devices and members. No forecast in the first six hours or after thirty minutes without a fresh observation. Uses existing snapshots and does not enable quota tracking.',
  },
  {
    // Opt-in model-scoped weekly caps in the status bar. Was showOpusWeekly
    // (PR #38, @wheelbarrel00) until the API began naming the scope itself.
    key: 'showScopedWeekly',
    type: 'boolean',
    default: false,
    storage: 'state',
    group: 'statusBar',
    label: 'Show per-model weekly limit',
    help: 'Add any model-specific weekly cap your plan meters to the weekly figure, e.g. "wk 9% (fable 17%)", once it has usage against it. Anthropic supplies the name, so it follows whichever model is capped. Leaving this off does not hide it from the tooltip.',
  },
  {
    // Show only the 5-hour quota window; drop every weekly figure from the bar.
    key: 'quotaFiveHourOnly',
    type: 'boolean',
    default: false,
    storage: 'state',
    group: 'statusBar',
    label: 'Quota: 5-hour window only',
    help: 'Show only the 5-hour quota in the status bar, hiding the weekly figures (reset details stay in the tooltip).',
    providers: ['claude', 'antigravity'],
  },
  {
    // Append the 5h / weekly reset countdown to the status-bar quota item.
    key: 'showResetInStatusBar',
    type: 'boolean',
    default: false,
    storage: 'state',
    group: 'statusBar',
    label: 'Quota: show reset countdown',
    help: 'Append a compact reset countdown in the status bar (5h 6% ↻4.8h). Off keeps it clean (5h 6% · wk 1%); the tooltip always shows full reset times.',
    providers: ['claude', 'antigravity'],
  },
  {
    // Format of the reset countdown appended by showResetInStatusBar (#74).
    key: 'resetCountdownFormat',
    type: 'enum',
    default: 'decimal',
    storage: 'state',
    group: 'statusBar',
    label: 'Quota: reset countdown format',
    help: 'Only applies when "Quota: show reset countdown" is on. Decimal (4.8h / 1.6d), whole units (4h 48m / 1d 14h), or your computer\'s local clock time / date (18:20 / 2026-07-22).',
    enumValues: ['decimal', 'units', 'clock'],
    enumLabels: ['Decimal (4.8h / 1.6d)', 'Units (4h 48m / 1d 14h)', 'Local time (18:20 / 2026-07-22)'],
    providers: ['claude', 'antigravity'],
  },
  {
    // Explicit status-bar layout replacing the built-in one; grammar in quotaFormat.ts.
    key: 'statusBarQuotaFormat',
    type: 'string',
    default: '',
    storage: 'state',
    group: 'statusBar',
    label: 'Quota: status bar format',
    help: 'Empty keeps the built-in layout (5h 6% · wk 1%). Otherwise: {5h.pct}, {wk.pct} (or {7d.pct}) and {model:Fable.pct}, each also taking .reset and .label, plus {5h_eta} (or {5h.eta}) for projected 5h hit-cap countdown — e.g. "{5h.pct} · cap {5h_eta} | {7d.pct}". A window your plan does not report (or idle ETA) renders empty. .reset/.eta can name a style: :units, :decimal, :clock or :at (wall clock).',
    maxLength: 120,
  },
  {
    key: 'workflowQuotaWarnPercent',
    type: 'number',
    default: 50,
    storage: 'state',
    group: 'statusBar',
    label: 'Workflow quota warning %',
    help: 'Warn before a run when remaining 5h quota is below this. 0 = off.',
    min: 0,
    max: 100,
  },

  // --- Data & refresh ---
  {
    key: 'dataDirectory',
    type: 'string',
    default: '',
    storage: 'config',
    group: 'data',
    label: 'Custom data directory',
    help: 'Claude data dir; empty = auto-detect.',
  },
  {
    key: 'refreshInterval',
    type: 'number',
    default: 60,
    storage: 'state',
    mirrorConfig: true,
    group: 'data',
    label: 'Refresh interval (s)',
    min: 30,
    max: 3600,
  },
  {
    key: 'fileWatchSeconds',
    type: 'enum',
    default: '2',
    storage: 'state',
    mirrorConfig: true,
    group: 'data',
    label: 'Live refresh delay',
    help: 'Wait after the last local JSONL change before refreshing (quiet debounce; each new event restarts the delay). No API call is made; quota fetches are throttled separately. Off disables watching, and 60–300s is the lowest-CPU option for large histories.',
    enumValues: [...LIVE_REFRESH_SECONDS],
    enumLabels: ['Off', '1s', '2s', '5s', '10s', '20s', '30s', '60s', '120s', '300s'],
  },
  {
    // V2.2: positive wording, replacing the old double-negative
    // `pauseDashboardRefresh` (migrated by SettingsStore.migrateDashboardAutoRefresh).
    key: 'dashboardAutoRefresh',
    type: 'boolean',
    default: true,
    storage: 'state',
    group: 'data',
    label: 'Dashboard auto-refresh',
    help: 'Auto-refresh the dashboard as new usage lands. Off = manual refresh only (the status bar still updates).',
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'customModelPricing',
    type: 'string',
    default: '',
    storage: 'state',
    group: 'data',
    multiline: true,
    maxLength: 16_384,
    label: 'Custom model pricing (USD / 1M tokens)',
    help: 'Optional JSON map for custom/unpriced or gateway models (supports 0 / "ignore" and prefix wildcards), e.g. {"gateway/*":0,"gemini-4-neon":{"input":3,"output":15,"cacheRead":0.15}}.',
    providers: ['claude', 'codex', 'antigravity'],
  },
  {
    key: 'enableContentAnalysis',
    type: 'boolean',
    default: true,
    storage: 'state',
    group: 'data',
    label: 'Content analysis (Content tab)',
    help: 'Disable to skip the CPU-heavy text scan.',
  },
  {
    key: 'analysis.calibrate',
    type: 'boolean',
    default: true,
    storage: 'state',
    group: 'data',
    label: 'Calibrate content figures',
    help: 'Scale estimates to exact billed token totals.',
  },

  // --- AI advice & Optimizer ---
  {
    key: 'advice.effectiveness.enabled',
    type: 'boolean',
    default: false,
    storage: 'state',
    group: 'advice',
    label: 'Enable AI advice effectiveness preview',
    help: 'Off by default. Shows local evidence, an optional exact BYOK request preview/send flow, local feedback, and comparable-task results. Previewing never sends; sending requires a separate click.',
    providers: ['claude', 'codex'],
  },
  // Claude Code OAuth/subscription credentials remain quota-only. AI requests
  // have no dormant subscription transport: both surfaces require an exact
  // Prepared preview plus a separate Send click through configured BYOK.
  {
    key: 'advice.apiKey',
    type: 'string',
    default: '',
    storage: 'secret',
    group: 'advice',
    label: 'API key',
    help: 'Bring-your-own key for the configured endpoint. It is stored in VS Code SecretStorage and is never sent to the dashboard or placed in a preview body.',
    secret: true,
  },
  {
    key: 'advice.apiFormat',
    type: 'enum',
    default: 'openai',
    storage: 'state',
    group: 'advice',
    label: 'API format',
    help: 'anthropic = /v1/messages · openai = chat-completions.',
    enumValues: ['anthropic', 'openai'],
  },
  {
    key: 'advice.apiUrl',
    type: 'string',
    default: 'https://api.deepseek.com/chat/completions',
    storage: 'state',
    group: 'advice',
    label: 'API URL',
    help: 'Endpoint for the api backend.',
  },
  {
    key: 'advice.model',
    type: 'string',
    default: 'deepseek-v4-pro',
    storage: 'state',
    group: 'advice',
    label: 'API model',
  },
  {
    key: 'advice.reasoningEffort',
    type: 'enum',
    default: 'max',
    storage: 'state',
    group: 'advice',
    label: 'Reasoning effort (openai)',
    enumValues: ['', 'high', 'max'],
    enumLabels: ['(off)', 'high', 'max'],
  },
  {
    key: 'advice.promptWindowDays',
    type: 'number',
    default: 30,
    storage: 'state',
    group: 'advice',
    label: 'Evidence and prompt window (days)',
    min: 1,
    max: 365,
  },
  {
    key: 'advice.userContext',
    type: 'string',
    default: '',
    storage: 'state',
    group: 'advice',
    label: 'Personal/project context',
    help: 'Optional free text. It may leave the machine only with separate prompt-personalization consent and appears verbatim in the exact request preview.',
    multiline: true,
  },
  {
    key: 'advice.optimizer.enabled',
    type: 'boolean',
    default: false,
    storage: 'state',
    group: 'advice',
    label: 'Enable Usage Optimizer',
    help: 'Show the opt-in Optimizer card on the Content tab. Its user-draft-only request is previewed before a separate Send action.',
  },
];

/** Exact globalState entries owned by the current catalog or known releases. */
export const OWNED_SETTING_GLOBAL_STATE_KEYS: readonly string[] = [
  ...SETTINGS
    .filter((definition) => definition.storage === 'state' || definition.storage === 'secret')
    .map((definition) => STATE_PREFIX + definition.key),
  ...RETIRED_SETTING_KEYS.map((key) => STATE_PREFIX + key),
];

/** Only these still-registered configuration keys may be updated through VS Code. */
export const REGISTERED_CONFIGURATION_SETTING_KEYS: readonly string[] = SETTINGS
  .filter((definition) => definition.storage === 'config' || definition.mirrorConfig)
  .map((definition) => definition.key);

/** Current and released keys inspected before a local-data clear. */
export const KNOWN_CONFIGURATION_SETTING_KEYS: readonly string[] = [
  ...new Set([
    ...SETTINGS.map((definition) => definition.key),
    ...RETIRED_SETTING_KEYS,
  ]),
];

const BY_KEY: Map<string, SettingDef> = new Map(SETTINGS.map((d) => [d.key, d]));

/** A snapshot of one setting for the webview panel: definition + current value. */
export interface SettingView extends SettingDef {
  value: boolean | number | string;
  /** Secret values never cross into the webview; it receives only this bit. */
  configured?: boolean;
}

/**
 * Read/write layer over VS Code configuration, globalState, and SecretStorage.
 * All entries are addressed by the same dotted catalog key.
 */
export class SettingsStore {
  private readonly secretValues = new Map<string, string>();

  constructor(private context: vscode.ExtensionContext) {}

  private secretKey(key: string): string {
    return SECRET_PREFIX + key;
  }

  /**
   * Load secrets before the extension starts. Legacy plaintext values migrate
   * only after SecretStorage succeeds, then are removed from globalState and
   * the old global configuration entry. This method is idempotent.
   */
  async initializeSecrets(): Promise<void> {
    // A retry must never leave a previously loaded key available after a
    // failed migration or SecretStorage read.
    this.secretValues.clear();
    const secrets = this.context.secrets;
    if (!secrets) {
      throw new SettingsSecretMigrationError('secret-storage-unavailable');
    }
    try {
      const rootConfiguration = this.cfg();
      for (const def of SETTINGS) {
        if (def.storage !== 'secret') {
          continue;
        }
        const storageKey = this.secretKey(def.key);
        let value = await secrets.get(storageKey);
        const legacyStateKey = STATE_PREFIX + def.key;
        const legacyState = this.context.globalState.get<unknown>(legacyStateKey);
        const inspected = rootConfiguration.inspect<unknown>(def.key);
        const folderScopes = (vscode.workspace.workspaceFolders ?? []).map((folder) => {
          const configuration = vscode.workspace.getConfiguration('claudeCodeUsage', folder.uri);
          return {
            configuration,
            value: configuration.inspect<unknown>(def.key)?.workspaceFolderValue,
          };
        });
        const legacyScopes = [
          legacyState,
          inspected?.globalValue,
          inspected?.workspaceValue,
          ...folderScopes.map((scope) => scope.value),
        ];
        const strings = legacyScopes
          .filter((candidate): candidate is string => typeof candidate === 'string')
          .map((candidate) => candidate.trim())
          .filter((candidate) => candidate !== '');

        const configurationPlaintext = [
          inspected?.globalValue,
          inspected?.workspaceValue,
          ...folderScopes.map((scope) => scope.value),
        ].some((candidate) =>
          typeof candidate === 'string' && candidate.trim() !== '',
        );
        if (configurationPlaintext) {
          // `advice.apiKey` is intentionally no longer registered. VS Code
          // refuses programmatic updates to unregistered settings, so an
          // automatic migration could copy the secret yet leave plaintext in
          // settings.json. Require explicit manual removal instead.
          throw new SettingsSecretMigrationError(
            'workspace-secret-requires-manual-migration',
          );
        }

        if (!value) {
          const machineCandidates = [legacyState, inspected?.globalValue]
            .filter((candidate): candidate is string => typeof candidate === 'string')
            .map((candidate) => candidate.trim())
            .filter((candidate) => candidate !== '');
          const distinctMachineCandidates = [...new Set(machineCandidates)];
          if (distinctMachineCandidates.length > 1) {
            throw new SettingsSecretMigrationError('legacy-secret-conflict');
          }
          const machineCandidate = distinctMachineCandidates[0];
          const workspaceCandidates = [
            inspected?.workspaceValue,
            ...folderScopes.map((scope) => scope.value),
          ].filter((candidate): candidate is string => typeof candidate === 'string');

          if (!machineCandidate && workspaceCandidates.some((candidate) => candidate.trim() !== '')) {
            // A global SecretStorage slot cannot safely preserve a workspace-
            // specific key. Leave the plaintext untouched and ask the user to
            // migrate it explicitly instead of selecting one folder silently.
            throw new SettingsSecretMigrationError('workspace-secret-requires-manual-migration');
          }
          if (
            machineCandidate &&
            workspaceCandidates.some((candidate) => candidate.trim() !== machineCandidate)
          ) {
            throw new SettingsSecretMigrationError('legacy-secret-conflict');
          }
          if (machineCandidate) {
            // A second Extension Host may have completed the same machine-wide
            // migration after our first read. Re-read before writing; all safe
            // automatic candidates are already required to be identical.
            const concurrentValue = await secrets.get(storageKey);
            if (concurrentValue) {
              value = concurrentValue;
            } else {
              await secrets.store(storageKey, machineCandidate);
              value = machineCandidate;
            }
          }
        }

        // Delete legacy entries only when a secure value is present, or when
        // every explicit legacy entry is empty. This prevents a partial
        // migration from destroying the only recoverable credential.
        if (value || strings.length === 0) {
          if (legacyState !== undefined) {
            await this.context.globalState.update(legacyStateKey, undefined);
          }
        }
        if (value) {
          this.secretValues.set(def.key, value);
        }
      }
      await this.migrateAdviceDefaultFormat();
    } catch (error) {
      this.secretValues.clear();
      if (error instanceof SettingsSecretMigrationError) {
        throw error;
      }
      throw new SettingsSecretMigrationError('secret-storage-failed');
    }
  }

  /** Runs before activation exposes a key to advice/Optimizer. New installs use
   * the matching OpenAI-compatible default; existing keys retain the old
   * Anthropic default rather than silently moving to a different host. */
  private async migrateAdviceDefaultFormat(): Promise<void> {
    if (isAdviceFormat(this.context.globalState.get(ADVICE_FORMAT_MIGRATION_KEY))) return;
    const stateKey = STATE_PREFIX + 'advice.apiFormat';
    let explicit = this.context.globalState.get<unknown>(stateKey);
    if (explicit === undefined && !this.context.globalState.get<boolean>(MIGRATION_FLAG, false)) {
      const legacy = this.cfg().inspect<unknown>('advice.apiFormat');
      const configured = legacy?.globalValue ?? legacy?.workspaceFolderValue ?? legacy?.workspaceValue;
      if (isAdviceFormat(configured)) {
        // The generic settings migration is queued later. Preserve this
        // explicit choice now, without updating an unregistered config key.
        if (this.context.globalState.get(stateKey) === undefined) {
          await this.context.globalState.update(stateKey, configured);
        }
        explicit = this.context.globalState.get<unknown>(stateKey);
      }
    }
    // Once settings have migrated, old VS Code configuration is no longer
    // authoritative: removing a local override must not revive a stale format.
    const compatibleDefault = isAdviceFormat(explicit)
      ? explicit : this.secretValues.has('advice.apiKey') ? 'anthropic' : 'openai';
    if (explicit === undefined && this.secretValues.has('advice.apiKey')) {
      await this.context.globalState.update(stateKey, compatibleDefault);
    }
    // A failed write leaves advice keyless for this activation; a retry can
    // finish from the already-pinned format without losing the stored secret.
    await this.context.globalState.update(ADVICE_FORMAT_MIGRATION_KEY, compatibleDefault);
  }

  /** Secret migration is advice-only; a failure must not disable usage views. */
  async initializeSecretsForActivation(): Promise<SettingsSecretMigrationErrorCode | null> {
    try {
      await this.initializeSecrets();
      return null;
    } catch (error) {
      this.secretValues.clear();
      return error instanceof SettingsSecretMigrationError
        ? error.code
        : 'secret-storage-failed';
    }
  }

  private cfg(): vscode.WorkspaceConfiguration {
    return vscode.workspace.getConfiguration('claudeCodeUsage');
  }

  private explicitMirroredConfigValue(def: SettingDef): boolean | number | string | undefined {
    if (!def.mirrorConfig) return undefined;
    const cfg = this.cfg();
    const inspected = typeof cfg?.inspect === 'function' ? cfg.inspect<unknown>(def.key) : undefined;
    const raw = inspected?.workspaceFolderValue ?? inspected?.workspaceValue ?? inspected?.globalValue;
    if (raw === undefined) return undefined;
    if (def.type === 'number') {
      if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
      return this.coerce(def, raw);
    }
    if (def.type === 'enum') {
      if (typeof raw !== 'string') return undefined;
      const allowed = def.enumValues ?? [];
      return allowed.includes(raw) ? raw : undefined;
    }
    if (def.type === 'boolean') {
      return typeof raw === 'boolean' ? raw : undefined;
    }
    return typeof raw === 'string' ? this.coerce(def, raw) : undefined;
  }

  /** Sync an external VS Code Settings edit for a mirrored key into globalState. Returns true if the effective value changed. */
  async syncMirroredConfigurationChange(key: string): Promise<boolean> {
    const def = BY_KEY.get(key);
    if (!def || !def.mirrorConfig || def.storage !== 'state') return false;
    const stateKey = STATE_PREFIX + def.key;
    const current = this.context.globalState.get<unknown>(stateKey);
    const next = this.explicitMirroredConfigValue(def);
    if (current === next) return false;
    await this.context.globalState.update(stateKey, next);
    return true;
  }

  /** Current value for a key (typed by the caller), with the catalog default. */
  get<T>(key: string): T {
    const def = BY_KEY.get(key);
    if (!def) {
      throw new Error(`Unknown setting: ${key}`);
    }
    if (def.storage === 'config') {
      return this.cfg().get<T>(def.key, def.default as unknown as T);
    }
    if (def.storage === 'secret') {
      return (this.secretValues.get(def.key) ?? def.default) as unknown as T;
    }
    if (def.mirrorConfig) {
      const mirrored = this.explicitMirroredConfigValue(def);
      if (mirrored !== undefined) return mirrored as T;
    }
    const compatibleFormat = def.key === 'advice.apiFormat'
      ? this.context.globalState.get<unknown>(ADVICE_FORMAT_MIGRATION_KEY) : undefined;
    const defaultValue = isAdviceFormat(compatibleFormat) ? compatibleFormat : def.default;
    const value = this.context.globalState.get<unknown>(STATE_PREFIX + def.key, defaultValue);
    if (def.optIn) return (value === true) as T;
    if (def.key === 'codex.statusBarUsageFormat') return (isValidCodexUsageFormat(value) ? value.trim() : '') as T;
    return (def.key === 'displayCurrency'
      ? normalizeDisplayCurrencyCode(value)
      : value) as T;
  }

  exportPreferences(): string {
    return serializePortableSettings(this.snapshot());
  }

  /** Validate once, confirm only counts, then write the exact changes that were reviewed. */
  async importPreferences(
    json: string,
    confirm?: (changes: number, excluded: number) => Promise<boolean>,
  ): Promise<number> {
    const plan = parsePortableSettingsImport(json, this.snapshot());
    if (!plan.ok) throw new Error(plan.errorCode);
    const { changes, excludedKeys } = plan;
    if (confirm && !await confirm(changes.length, excludedKeys.length)) return 0;
    const undo: Array<() => Thenable<void>> = [];
    try {
      // Apply VS Code configuration last so its change listener observes the new state.
      const stateFirst = (key: string) => Number(BY_KEY.get(key)?.storage === 'config');
      for (const { key, from, to } of changes.sort((a, b) => stateFirst(a.key) - stateFirst(b.key))) {
        const def = BY_KEY.get(key);
        if (!def || this.get(key) !== from) throw new Error('stale-import');
        if (def.storage === 'config') {
          const cfg = this.cfg();
          const before = cfg.inspect(key)?.globalValue;
          await this.set(key, to);
          undo.push(() => cfg.update(key, before, vscode.ConfigurationTarget.Global));
        } else {
          const state = this.context.globalState;
          const before = state.get(STATE_PREFIX + key);
          const cfg = def.mirrorConfig ? this.cfg() : undefined;
          const beforeConfig = typeof cfg?.inspect === 'function' ? cfg.inspect(key)?.globalValue : undefined;
          await this.set(key, to);
          undo.push(async () => {
            await state.update(STATE_PREFIX + key, before);
            if (cfg && typeof cfg.update === 'function') {
              await cfg.update(key, beforeConfig, vscode.ConfigurationTarget.Global);
            }
          });
        }
      }
      return changes.length;
    } catch (error) {
      // Restore the original persisted scopes, including absence of an override.
      let failed = false;
      for (const restore of undo.reverse()) {
        try { await restore(); } catch { failed = true; }
      }
      if (failed) throw new Error('Could not restore all preferences');
      throw error;
    }
  }

  /** Persist a value to whichever store owns the key. */
  async set(key: string, value: boolean | number | string): Promise<void> {
    const def = BY_KEY.get(key);
    if (!def) {
      throw new Error(`Unknown setting: ${key}`);
    }
    if (key === 'codex.statusBarUsageFormat' && !isValidCodexUsageFormat(value)) return;
    if (key === 'customModelPricing') {
      const check = parseCustomModelPricing(String(value));
      if (!check.ok) {
        throw new Error(check.error);
      }
    }
    const coerced = this.coerce(def, value);
    if (def.storage === 'config') {
      await this.cfg().update(def.key, coerced, vscode.ConfigurationTarget.Global);
    } else if (def.storage === 'secret') {
      const secret = String(coerced).trim();
      if (secret === '') {
        await this.context.secrets.delete(this.secretKey(def.key));
        this.secretValues.delete(def.key);
      } else {
        await this.context.secrets.store(this.secretKey(def.key), secret);
        this.secretValues.set(def.key, secret);
      }
    } else {
      await this.context.globalState.update(STATE_PREFIX + def.key, coerced);
      if (def.mirrorConfig) {
        const cfg = this.cfg();
        if (typeof cfg?.update === 'function') {
          await cfg.update(def.key, coerced, vscode.ConfigurationTarget.Global);
        }
      }
    }
  }

  /** Restore one setting to its catalog default. */
  async reset(key: string): Promise<void> {
    const def = BY_KEY.get(key);
    if (!def) {
      return;
    }
    if (def.storage === 'config') {
      await this.cfg().update(def.key, undefined, vscode.ConfigurationTarget.Global);
    } else if (def.storage === 'secret') {
      await this.context.secrets.delete(this.secretKey(def.key));
      this.secretValues.delete(def.key);
    } else {
      await this.context.globalState.update(STATE_PREFIX + def.key, undefined);
      if (def.mirrorConfig) {
        const cfg = this.cfg();
        if (typeof cfg?.inspect === 'function' && typeof cfg?.update === 'function' &&
            cfg.inspect(def.key)?.globalValue !== undefined) {
          await cfg.update(def.key, undefined, vscode.ConfigurationTarget.Global);
        }
      }
    }
  }

  private explicitConfigurationScopes(key: string): Array<{
    configuration: vscode.WorkspaceConfiguration;
    target: vscode.ConfigurationTarget;
  }> {
    const scopes: Array<{
      configuration: vscode.WorkspaceConfiguration;
      target: vscode.ConfigurationTarget;
    }> = [];
    const root = this.cfg();
    const rootValues = root.inspect<unknown>(key);
    if (rootValues?.globalValue !== undefined) {
      scopes.push({ configuration: root, target: vscode.ConfigurationTarget.Global });
    }
    const workspaceOpen = vscode.workspace.workspaceFile !== undefined ||
      (vscode.workspace.workspaceFolders?.length ?? 0) > 0;
    if (workspaceOpen && rootValues?.workspaceValue !== undefined) {
      scopes.push({ configuration: root, target: vscode.ConfigurationTarget.Workspace });
    }
    for (const folder of vscode.workspace.workspaceFolders ?? []) {
      const configuration = vscode.workspace.getConfiguration('claudeCodeUsage', folder.uri);
      if (configuration.inspect<unknown>(key)?.workspaceFolderValue !== undefined) {
        scopes.push({
          configuration,
          target: vscode.ConfigurationTarget.WorkspaceFolder,
        });
      }
    }
    return scopes;
  }

  private preflightConfigurationClear(keys: readonly string[]): void {
    const registered = new Set(REGISTERED_CONFIGURATION_SETTING_KEYS);
    const blocked = keys.filter((key) =>
      !registered.has(key) && this.explicitConfigurationScopes(key).length > 0,
    );
    if (blocked.length > 0) {
      // VS Code rejects updates to keys no longer registered by the current
      // manifest. Stop before deleting SecretStorage/globalState so the user
      // never receives a misleading partial-clear success.
      throw new SettingsLocalDataClearError([...new Set(blocked)].sort());
    }
  }

  private async clearRegisteredConfigurationScopes(key: string): Promise<void> {
    for (const scope of this.explicitConfigurationScopes(key)) {
      await scope.configuration.update(key, undefined, scope.target);
    }
  }

  private async clearOwnedSetting(def: SettingDef): Promise<void> {
    if (def.storage === 'state') {
      await this.context.globalState.update(STATE_PREFIX + def.key, undefined);
    } else if (def.storage === 'secret') {
      await this.context.secrets.delete(this.secretKey(def.key));
      this.secretValues.delete(def.key);
      // Released development builds briefly used the state slot as a
      // plaintext migration source. Remove only this exact key.
      await this.context.globalState.update(STATE_PREFIX + def.key, undefined);
    }
    if (def.storage === 'config' || def.mirrorConfig) {
      await this.clearRegisteredConfigurationScopes(def.key);
    }
  }

  private async verifyOwnedSettingsCleared(definitions: readonly SettingDef[]): Promise<void> {
    for (const definition of definitions) {
      if (
        (definition.storage === 'state' || definition.storage === 'secret') &&
        this.context.globalState.get(STATE_PREFIX + definition.key) !== undefined
      ) {
        throw new Error('settings-local-data-clear:state-postcondition-failed');
      }
      if (
        definition.storage === 'secret' &&
        await this.context.secrets.get(this.secretKey(definition.key)) !== undefined
      ) {
        throw new Error('settings-local-data-clear:secret-postcondition-failed');
      }
      if (
        (definition.storage === 'config' || definition.mirrorConfig) &&
        this.explicitConfigurationScopes(definition.key).length > 0
      ) {
        throw new Error('settings-local-data-clear:configuration-postcondition-failed');
      }
    }
  }

  /** Clear a bounded subset of catalogued settings from every visible scope. */
  async resetOwnedSettings(keys: readonly string[]): Promise<void> {
    const definitions = keys.map((key) => {
      const definition = BY_KEY.get(key);
      if (!definition) throw new Error(`Unknown setting: ${key}`);
      return definition;
    });
    this.preflightConfigurationClear(definitions.map((definition) => definition.key));
    for (const def of definitions) {
      await this.clearOwnedSetting(def);
    }
    await this.verifyOwnedSettingsCleared(definitions);
  }

  /** Clear the secret and every exact plaintext migration location we can inspect. */
  async clearByokOwnedData(): Promise<void> {
    await this.resetOwnedSettings(['advice.apiKey']);
  }

  /** Reset both host-side feature toggles owned by sharing/heatmap UI. */
  async resetSharingOwnedData(): Promise<void> {
    await this.resetOwnedSettings(['showHeatmap', 'enableShareCard']);
  }

  preflightResetAllOwnedData(): void {
    this.preflightConfigurationClear(KNOWN_CONFIGURATION_SETTING_KEYS);
  }

  /**
   * Clear the exact settings catalog from globalState, SecretStorage, and all
   * currently inspectable configuration scopes. This is intentionally an
   * allowlist; it never deletes arbitrary `claudeCodeUsage` configuration.
   */
  async resetAllOwnedData(): Promise<void> {
    this.preflightResetAllOwnedData();
    for (const def of SETTINGS) {
      await this.clearOwnedSetting(def);
    }
    // Retired names are migration inputs, not an invitation to prefix-delete
    // unknown future settings.
    for (const key of RETIRED_SETTING_KEYS) {
      await this.context.globalState.update(STATE_PREFIX + key, undefined);
    }
    await this.verifyOwnedSettingsCleared(SETTINGS);
    for (const key of RETIRED_SETTING_KEYS) {
      if (this.context.globalState.get(STATE_PREFIX + key) !== undefined) {
        throw new Error('settings-local-data-clear:retired-state-postcondition-failed');
      }
    }
  }

  /** Clamp/validate a value against the def so the panel can't store garbage. */
  private coerce(def: SettingDef, value: boolean | number | string): boolean | number | string {
    if (def.type === 'boolean') {
      return def.optIn ? value === true : !!value;
    }
    if (def.type === 'number') {
      let n = typeof value === 'number'
        ? value
        : String(value).trim() === ''
          ? Number.NaN
          : Number(value);
      if (!Number.isFinite(n)) {
        n = def.default as number;
      }
      if (def.min !== undefined) {
        n = Math.max(def.min, n);
      }
      if (def.max !== undefined) {
        n = Math.min(def.max, n);
      }
      return n;
    }
    if (def.type === 'enum') {
      if (def.key === 'displayCurrency') {
        return normalizeDisplayCurrencyCode(value);
      }
      const allowed = def.enumValues || [];
      return allowed.includes(String(value)) ? String(value) : (def.default as string);
    }
    const stringValue = def.key === 'codex.statusBarUsageFormat' ? String(value).trim() : String(value);
    return def.maxLength === undefined
      ? stringValue
      : Array.from(stringValue).slice(0, def.maxLength).join('');
  }

  /** Catalog + current values, for rendering the dashboard settings panel. */
  snapshot(): SettingView[] {
    return SETTINGS.map((def) => def.storage === 'secret'
      ? {
          ...def,
          value: '',
          configured: this.secretValues.has(def.key),
        }
      : { ...def, value: this.get(def.key) });
  }

  /**
   * One-time migration when upgrading from a version that declared every
   * setting in package.json: copy any explicit user value from settings.json
   * into globalState for the keys that have since moved. Idempotent — guarded
   * by a globalState flag — so it runs at most once.
   */
  async migrateOnce(): Promise<void> {
    if (this.context.globalState.get<boolean>(MIGRATION_FLAG, false)) {
      return;
    }
    const cfg = this.cfg();
    for (const def of SETTINGS) {
      if (def.storage !== 'state') {
        continue;
      }
      // Only copy if the user has no globalState value yet AND had set an
      // explicit value in settings.json (inspect still reports it even though
      // the key is no longer declared).
      const already = this.context.globalState.get(STATE_PREFIX + def.key);
      if (already !== undefined) {
        continue;
      }
      const info = cfg.inspect(def.key);
      const userVal =
        info?.globalValue ??
        info?.workspaceFolderValue ??
        info?.workspaceValue;
      if (userVal !== undefined) {
        await this.context.globalState.update(STATE_PREFIX + def.key, this.coerce(def, userVal as never));
      }
    }
    await this.context.globalState.update(MIGRATION_FLAG, true);
  }

  /**
   * One-shot V2.2 migration: the old `pauseDashboardRefresh` (double negative)
   * becomes `dashboardAutoRefresh` (positive), inverted:
   *   pauseDashboardRefresh === true  → dashboardAutoRefresh = false
   *   false / undefined               → dashboardAutoRefresh = true (the default)
   * Reads the old value from globalState (2.1) or settings.json (pre-2.1).
   */
  async migrateDashboardAutoRefresh(): Promise<void> {
    if (this.context.globalState.get<boolean>(AUTOREFRESH_MIGRATION_FLAG, false)) {
      return;
    }
    const newKey = STATE_PREFIX + 'dashboardAutoRefresh';
    if (this.context.globalState.get(newKey) === undefined) {
      let oldPause = this.context.globalState.get<boolean>(STATE_PREFIX + 'pauseDashboardRefresh');
      if (oldPause === undefined) {
        const info = this.cfg().inspect('pauseDashboardRefresh');
        const v = info?.globalValue ?? info?.workspaceFolderValue ?? info?.workspaceValue;
        if (typeof v === 'boolean') {
          oldPause = v;
        }
      }
      // Only write when the user had actually set the old flag; otherwise leave
      // dashboardAutoRefresh at its catalog default (true).
      if (oldPause !== undefined) {
        await this.context.globalState.update(newKey, !oldPause);
      }
    }
    await this.context.globalState.update(AUTOREFRESH_MIGRATION_FLAG, true);
  }

  /**
   * One-shot rename: `showOpusWeekly` → `showScopedWeekly`, same meaning, no
   * inversion. Anyone who opted into the weekly Opus figure wanted the scoped
   * weekly cap, whatever model it now names, so the old value carries straight
   * over. Reads from globalState (2.1+) or settings.json (pre-2.1).
   */
  async migrateScopedWeekly(): Promise<void> {
    if (this.context.globalState.get<boolean>(SCOPED_WEEKLY_MIGRATION_FLAG, false)) {
      return;
    }
    const newKey = STATE_PREFIX + 'showScopedWeekly';
    if (this.context.globalState.get(newKey) === undefined) {
      let old = this.context.globalState.get<boolean>(STATE_PREFIX + 'showOpusWeekly');
      if (old === undefined) {
        const info = this.cfg().inspect('showOpusWeekly');
        const v = info?.globalValue ?? info?.workspaceFolderValue ?? info?.workspaceValue;
        if (typeof v === 'boolean') {
          old = v;
        }
      }
      // Only write when the old flag was actually set; otherwise leave
      // showScopedWeekly at its catalog default (false).
      if (old !== undefined) {
        await this.context.globalState.update(newKey, old);
      }
    }
    await this.context.globalState.update(SCOPED_WEEKLY_MIGRATION_FLAG, true);
  }

  /**
   * Replace the early 2.3.2 free-form currency pair with one preset code.
   * Existing supported codes and unambiguous symbols survive; the obsolete
   * manual multiplier is removed because bundled rates are now authoritative.
   */
  async migrateCurrencyPreset(): Promise<void> {
    if (this.context.globalState.get<boolean>(CURRENCY_PRESET_MIGRATION_FLAG, false)) {
      return;
    }
    const currencyKey = STATE_PREFIX + 'displayCurrency';
    const storedCurrency = this.context.globalState.get<unknown>(currencyKey);
    if (storedCurrency !== undefined) {
      await this.context.globalState.update(
        currencyKey,
        normalizeDisplayCurrencyCode(storedCurrency),
      );
    }
    await this.context.globalState.update(STATE_PREFIX + 'usdConversionRate', undefined);
    await this.context.globalState.update(CURRENCY_PRESET_MIGRATION_FLAG, true);
  }
}
