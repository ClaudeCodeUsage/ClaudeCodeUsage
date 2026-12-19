import { SupportedLanguage } from './types';
import {
  formatUsdBaseline as formatUsdBaselineValue,
  formatUsdForDisplay,
  resolveCurrencyDisplay,
} from './currencyDisplay';
import {
  getTimezone as getSharedTimezone,
  isValidTimeZone as isSharedValidTimeZone,
  setTimezone as setSharedTimezone,
} from './timeZoneState';
import {
  SHARE_BADGE_IDS,
  SUPPORTED_LANGUAGES,
  type AchievementAppearanceCopy,
  type AchievementCopy,
  type AchievementEffortTranslations,
  type AchievementEvidenceHintTranslations,
  type AchievementManagementCopy,
  type AchievementRecordInventoryTranslations,
  type AchievementRecordStatusTranslations,
  type AdviceEffectivenessTranslations,
  type AnnualReviewCopy,
  type ApiHeatmapUiTranslations,
  type DashboardFeedbackTranslations,
  type HeatmapArtifactTranslations,
  type LocaleBundle,
  type ProjectChartControlTranslations,
  type ProviderTranslations,
  type ShareBadgeEntry,
  type ShareCardArtifactTranslations,
  type SharingWorkspaceTranslations,
  type Translations,
  type VisualizationCopyTranslations,
  type WeeklyQuotaPaceTranslations,
  type WeeklyValueCopy,
} from './i18n/types';

export {
  SHARE_BADGE_IDS,
  SUPPORTED_LANGUAGES,
  type AchievementAppearanceCopy,
  type AchievementCopy,
  type AchievementEffortTranslations,
  type AchievementEvidenceHintTranslations,
  type AchievementManagementCopy,
  type AchievementRecordInventoryTranslations,
  type AchievementRecordStatusTranslations,
  type AdviceEffectivenessTranslations,
  type AnnualReviewCopy,
  type ApiHeatmapUiTranslations,
  type DashboardFeedbackTranslations,
  type HeatmapArtifactTranslations,
  type LocaleBundle,
  type ProjectChartControlTranslations,
  type ProviderTranslations,
  type ShareBadgeEntry,
  type ShareCardArtifactTranslations,
  type SharingWorkspaceTranslations,
  type Translations,
  type VisualizationCopyTranslations,
  type WeeklyQuotaPaceTranslations,
  type WeeklyValueCopy,
};

const SUPPORTED_LANGUAGE_SET = new Set<string>(SUPPORTED_LANGUAGES);
const SHARE_BADGE_ID_SET = new Set<string>(SHARE_BADGE_IDS);

function isSupportedLanguage(value: string): value is SupportedLanguage {
  return SUPPORTED_LANGUAGE_SET.has(value);
}

/**
 * Static allowlist require directly at top-level `src/i18n.ts`.
 * Both unbundled `out/i18n.js` and bundled `out/extension.js` live in `out/`,
 * so `./i18n/locales/<lang>` resolves to the exact same path in dev and prod
 * (paired with esbuild `--external:./i18n/locales/*`).
 */
function requireLocaleModule(lang: SupportedLanguage): { default?: LocaleBundle; bundle?: LocaleBundle } {
  switch (lang) {
    case 'en':
      return require('./i18n/locales/en');
    case 'de-DE':
      return require('./i18n/locales/de-DE');
    case 'zh-TW':
      return require('./i18n/locales/zh-TW');
    case 'zh-CN':
      return require('./i18n/locales/zh-CN');
    case 'ja':
      return require('./i18n/locales/ja');
    case 'ko':
      return require('./i18n/locales/ko');
    case 'pt-BR':
      return require('./i18n/locales/pt-BR');
    case 'id':
      return require('./i18n/locales/id');
    case 'tr':
      return require('./i18n/locales/tr');
    case 'fr':
      return require('./i18n/locales/fr');
  }
}

const loadedBundles = new Map<SupportedLanguage, LocaleBundle>();

export function loadLocaleBundle(lang: string): LocaleBundle {
  const safeLang: SupportedLanguage = isSupportedLanguage(lang) ? lang : 'en';
  let cached = loadedBundles.get(safeLang);
  if (cached) {
    return cached;
  }
  const mod = requireLocaleModule(safeLang);
  cached = mod.bundle ?? mod.default;
  if (!cached) {
    throw new Error(`Failed to load locale bundle: ${safeLang}`);
  }
  loadedBundles.set(safeLang, cached);
  return cached;
}

/** Diagnostic/test helper reporting which locale chunks are loaded in memory. */
export function getLoadedLocales(): SupportedLanguage[] {
  return [...loadedBundles.keys()];
}

export function createLocaleRecordProxy<T>(
  pick: (bundle: LocaleBundle) => T,
): Record<SupportedLanguage, T> {
  const target = {} as Record<SupportedLanguage, T>;
  return new Proxy(target, {
    get(_target, prop, receiver) {
      if (typeof prop === 'string' && isSupportedLanguage(prop)) {
        return pick(loadLocaleBundle(prop));
      }
      return Reflect.get(_target, prop, receiver);
    },
    has(_target, prop) {
      if (typeof prop === 'string' && isSupportedLanguage(prop)) {
        return true;
      }
      return Reflect.has(_target, prop);
    },
    ownKeys() {
      return [...SUPPORTED_LANGUAGES];
    },
    getOwnPropertyDescriptor(_target, prop) {
      if (typeof prop === 'string' && isSupportedLanguage(prop)) {
        return {
          configurable: true,
          enumerable: true,
          get() {
            return pick(loadLocaleBundle(prop));
          },
        };
      }
      return undefined;
    },
  });
}

export const ACHIEVEMENT_RECORD_INVENTORY_COPY: Record<
  SupportedLanguage,
  AchievementRecordInventoryTranslations
> = createLocaleRecordProxy((b) => b.achievementRecordInventory);

export const ACHIEVEMENT_COPY: Record<SupportedLanguage, AchievementCopy> =
  createLocaleRecordProxy((b) => b.achievementCopy);

export const DASHBOARD_FEEDBACK_TRANSLATIONS: Record<
  SupportedLanguage,
  DashboardFeedbackTranslations
> = createLocaleRecordProxy((b) => b.dashboardFeedback);

export const SHARING_WORKSPACE_TRANSLATIONS: Record<
  SupportedLanguage,
  SharingWorkspaceTranslations
> = createLocaleRecordProxy((b) => b.sharingWorkspace);

export const SHARE_CARD_ARTIFACT_TRANSLATIONS: Record<
  SupportedLanguage,
  ShareCardArtifactTranslations
> = createLocaleRecordProxy((b) => b.shareCardArtifact);

export const HEATMAP_ARTIFACT_TRANSLATIONS: Record<
  SupportedLanguage,
  HeatmapArtifactTranslations
> = createLocaleRecordProxy((b) => b.heatmapArtifact);

export const API_HEATMAP_UI_TRANSLATIONS: Record<
  SupportedLanguage,
  ApiHeatmapUiTranslations
> = createLocaleRecordProxy((b) => b.apiHeatmapUi);

export const PROJECT_CHART_CONTROLS: Record<
  SupportedLanguage,
  ProjectChartControlTranslations
> = createLocaleRecordProxy((b) => b.projectChartControls);

export const VISUALIZATION_COPY: Record<
  SupportedLanguage,
  VisualizationCopyTranslations
> = createLocaleRecordProxy((b) => b.visualization);

const shareBadgeProxyCache = new Map<string, Record<SupportedLanguage, ShareBadgeEntry>>();

function getShareBadgeLocaleProxy(badgeId: string): Record<SupportedLanguage, ShareBadgeEntry> {
  let proxy = shareBadgeProxyCache.get(badgeId);
  if (!proxy) {
    proxy = createLocaleRecordProxy((bundle) => bundle.shareBadges[badgeId]);
    shareBadgeProxyCache.set(badgeId, proxy);
  }
  return proxy;
}

export const SHARE_BADGE_TRANSLATIONS: Record<
  string,
  Record<SupportedLanguage, ShareBadgeEntry>
> = new Proxy({} as Record<string, Record<SupportedLanguage, ShareBadgeEntry>>, {
  get(_target, prop, receiver) {
    if (typeof prop === 'string' && SHARE_BADGE_ID_SET.has(prop)) {
      return getShareBadgeLocaleProxy(prop);
    }
    return Reflect.get(_target, prop, receiver);
  },
  has(_target, prop) {
    if (typeof prop === 'string' && SHARE_BADGE_ID_SET.has(prop)) {
      return true;
    }
    return Reflect.has(_target, prop);
  },
  ownKeys() {
    return [...SHARE_BADGE_IDS];
  },
  getOwnPropertyDescriptor(_target, prop) {
    if (typeof prop === 'string' && SHARE_BADGE_ID_SET.has(prop)) {
      return {
        configurable: true,
        enumerable: true,
        get() {
          return getShareBadgeLocaleProxy(prop);
        },
      };
    }
    return undefined;
  },
});

export function achievementEvidenceHintCopyFor(
  locale: string,
): AchievementEvidenceHintTranslations {
  return loadLocaleBundle(isSupportedLanguage(locale) ? locale : 'en').achievementEvidenceHint;
}

export function achievementRecordStatusCopyFor(
  locale: string,
): AchievementRecordStatusTranslations {
  return loadLocaleBundle(isSupportedLanguage(locale) ? locale : 'en').achievementRecordStatus;
}

export function achievementCopyFor(locale: string): AchievementCopy {
  return loadLocaleBundle(isSupportedLanguage(locale) ? locale : 'en').achievementCopy;
}

export function achievementAppearanceCopyFor(locale: string): AchievementAppearanceCopy {
  return loadLocaleBundle(isSupportedLanguage(locale) ? locale : 'en').achievementAppearance;
}

export function artifactLocale(value: string | undefined): SupportedLanguage {
  return value && isSupportedLanguage(value) ? value : 'en';
}

export function weeklyQuotaPaceCopy(language: SupportedLanguage): WeeklyQuotaPaceTranslations {
  return loadLocaleBundle(language).weeklyQuotaPace;
}

export function achievementEffortCopyFor(
  language: SupportedLanguage,
): AchievementEffortTranslations {
  return loadLocaleBundle(language).achievementEffort;
}

export class I18n {
  static releaseRecap(): import('./releaseRecap/copy').ReleaseCopy {
    // Load the optional credits catalog only on explicit invocation.
    const { releaseCopy }: typeof import('./releaseRecap/copy') = require('./releaseRecap/copy');
    return releaseCopy(this.currentLanguage);
  }

  private static currentLanguage: SupportedLanguage = 'en';
  private static currentDecimalPlaces: number = 2;
  private static currencyDisplay = resolveCurrencyDisplay('USD');
  // Decimals for COMPACT token display only (1.2M / 345.6K) — separate from the
  // cost decimal places. Does not affect full integer token values.
  private static tokenDecimalPlaces: number = 1;
  private static compactNumbers: boolean = false;

  /** Locale string suitable for Intl APIs (toLocaleString, etc.). */
  static getLocale(): string {
    return this.currentLanguage;
  }

  /** IANA timezone (e.g. "Asia/Hong_Kong"), or '' to use the system zone. */
  static setTimezone(tz: string): void {
    setSharedTimezone(tz);
  }

  static getTimezone(): string {
    return getSharedTimezone();
  }

  /** True if `tz` is an IANA zone Intl accepts (so date formatting won't throw). */
  static isValidTimeZone(tz: string): boolean {
    return isSharedValidTimeZone(tz);
  }

  /** Intl date-format options merged with the configured timezone (if any). */
  static dateFormatOptions(extra: Intl.DateTimeFormatOptions = {}): Intl.DateTimeFormatOptions {
    const tz = getSharedTimezone();
    return tz ? { ...extra, timeZone: tz } : extra;
  }

  /** Set the number of decimal places used by formatCurrency (claudeCodeUsage.decimalPlaces). */
  static setDecimalPlaces(places: number): void {
    if (typeof places === 'number' && isFinite(places) && places >= 0 && places <= 4) {
      this.currentDecimalPlaces = Math.floor(places);
    }
  }

  static getDecimalPlaces(): number {
    return this.currentDecimalPlaces;
  }

  /** Set the local-only display preset; invalid values fail closed to USD. */
  static setCurrencyDisplay(currency: string): void {
    this.currencyDisplay = resolveCurrencyDisplay(currency);
  }

  static getCurrencyDisplay(): Readonly<{
    code: string;
    label: string;
    unitsPerUsd: number;
    converted: boolean;
    referenceDate: string;
  }> {
    return { ...this.currencyDisplay };
  }

  /** Decimals for compact token display, 0–2 (claudeCodeUsage.tokenDecimalPlaces). */
  static setTokenDecimalPlaces(places: number): void {
    if (typeof places === 'number' && isFinite(places) && places >= 0 && places <= 2) {
      this.tokenDecimalPlaces = Math.floor(places);
    }
  }

  /** Toggle compact number formatting, e.g. 1.2M / 345K (claudeCodeUsage.compactNumbers). */
  static setCompactNumbers(enabled: boolean): void {
    this.compactNumbers = !!enabled;
  }

  static setLanguage(lang: SupportedLanguage | 'auto', editorLocale?: string): void {
    if (lang === 'auto') {
      this.currentLanguage = this.detectLanguage(editorLocale);
    } else if (isSupportedLanguage(lang)) {
      this.currentLanguage = lang;
    } else {
      this.currentLanguage = 'en';
    }
  }

  static getCurrentLanguage(): SupportedLanguage {
    return this.currentLanguage;
  }

  /** Localised + English name of the current UI language, used to instruct LLMs. */
  static getLanguageName(): string {
    switch (this.currentLanguage) {
      case 'zh-CN':
        return '简体中文 (Simplified Chinese)';
      case 'zh-TW':
        return '繁體中文 (Traditional Chinese)';
      case 'ja':
        return '日本語 (Japanese)';
      case 'ko':
        return '한국어 (Korean)';
      case 'de-DE':
        return 'Deutsch (German)';
      case 'pt-BR':
        return 'Português Brasileiro (Brazilian Portuguese)';
      case 'tr':
        return 'Türkçe (Turkish)';
      case 'id':
        return 'Bahasa Indonesia (Indonesian)';
      case 'fr':
        return 'Français (French)';
      case 'en':
      default:
        return 'English';
    }
  }

  static get t(): Translations {
    return loadLocaleBundle(this.currentLanguage).translations;
  }

  static get codexCompressionRuntimeUnsupported(): string {
    return loadLocaleBundle(this.currentLanguage).codexCompressionRuntimeUnsupported;
  }

  static get achievementManagement(): AchievementManagementCopy {
    return loadLocaleBundle(this.currentLanguage).achievementManagement;
  }

  static get annualReview(): AnnualReviewCopy {
    return loadLocaleBundle(this.currentLanguage).annualReview;
  }

  static get sharingWorkspace(): SharingWorkspaceTranslations {
    return loadLocaleBundle(this.currentLanguage).sharingWorkspace;
  }

  static get visualization(): VisualizationCopyTranslations {
    return loadLocaleBundle(this.currentLanguage).visualization;
  }

  static get projectChartControls(): ProjectChartControlTranslations {
    return loadLocaleBundle(this.currentLanguage).projectChartControls;
  }

  static get apiHeatmap() {
    const bundle = loadLocaleBundle(this.currentLanguage);
    return { ...bundle.apiHeatmapArtifact, ...bundle.apiHeatmapUi };
  }

  static get usageDiagnostics() {
    return loadLocaleBundle(this.currentLanguage).usageDiagnostics;
  }

  static get dashboardFeedback(): DashboardFeedbackTranslations {
    return loadLocaleBundle(this.currentLanguage).dashboardFeedback;
  }

  static timezoneOptionText(label: string): string {
    if (this.currentLanguage === 'tr') {
      switch (label) {
        case 'System': return 'Sistem';
        case 'System default': return 'Sistem varsayılanı';
        case 'Common': return 'Yaygın';
        case 'UTC offset': return 'UTC farkı';
        default: return label;
      }
    }
    if (this.currentLanguage === 'zh-CN') {
      switch (label) {
        case 'System': return '系统';
        case 'System default': return '系统默认';
        case 'Common': return '常用时区';
        case 'UTC offset': return 'UTC 偏移';
        default: return label;
      }
    }
    if (this.currentLanguage === 'zh-TW') {
      switch (label) {
        case 'System': return '系統';
        case 'System default': return '系統預設';
        case 'Common': return '常用時區';
        case 'UTC offset': return 'UTC 偏移';
        default: return label;
      }
    }
    return label;
  }

  /** Localised label / help for a settings-panel entry, for the current UI
   * language. Missing entries fall back to the English catalog in settings.ts. */
  static settingText(key: string): Partial<LocaleBundle['settingsI18n'][string]> {
    const m = loadLocaleBundle(this.currentLanguage).settingsI18n;
    return (m && m[key]) || {};
  }

  private static detectLanguage(editorLocale?: string): SupportedLanguage {
    // The editor display language is authoritative. LANG is only a fallback
    // for callers outside a VS Code extension host (for example local tests).
    const locale = (editorLocale || process.env.LANG || process.env.LANGUAGE || 'en')
      .replace(/_/g, '-')
      .split(/[.@:]/, 1)[0]
      .toLowerCase();

    if (locale === 'zh' || locale.startsWith('zh-')) {
      if (
        locale.startsWith('zh-tw') ||
        locale.startsWith('zh-hk') ||
        locale.startsWith('zh-mo') ||
        locale.startsWith('zh-hant')
      ) {
        return 'zh-TW';
      }
      return 'zh-CN';
    }

    if (locale === 'de' || locale.startsWith('de-')) return 'de-DE';
    if (locale === 'ja' || locale.startsWith('ja-')) return 'ja';
    if (locale === 'ko' || locale.startsWith('ko-')) return 'ko';
    if (locale === 'pt' || locale.startsWith('pt-')) return 'pt-BR';
    if (locale === 'tr' || locale.startsWith('tr-')) return 'tr';
    if (locale === 'id' || locale.startsWith('id-')) return 'id';
    if (locale === 'fr' || locale.startsWith('fr-')) return 'fr';

    return 'en';
  }

  static formatCurrency(amount: number, decimalPlaces?: number): string {
    const places = decimalPlaces != null ? decimalPlaces : this.currentDecimalPlaces;
    return formatUsdForDisplay(amount, this.currencyDisplay.code, places);
  }

  /** Provider-native USD money (for example actual usage credits), never the
   * user's display conversion. */
  static formatUsdBaseline(amount: number, decimalPlaces = 2): string {
    return formatUsdBaselineValue(amount, decimalPlaces);
  }

  private static readonly numberFormatters = new Map<string, Intl.NumberFormat>();

  private static formatLocaleNumber(num: number): string {
    const lang = this.currentLanguage;
    let fmt = this.numberFormatters.get(lang);
    if (!fmt) {
      fmt = new Intl.NumberFormat(lang);
      this.numberFormatters.set(lang, fmt);
    }
    return fmt.format(num);
  }

  /** Always-compact token count (k / M / B / T) honouring the user's decimal
   * places — used by the status-bar "tokens" metric so it stays short. */
  static formatTokensCompact(num: number): string {
    const p = this.tokenDecimalPlaces;
    const abs = Math.abs(num);
    if (abs >= 1_000_000_000_000) {
      return (num / 1_000_000_000_000).toFixed(p) + 'T';
    }
    if (abs >= 1_000_000_000) {
      return (num / 1_000_000_000).toFixed(p) + 'B';
    }
    if (abs >= 1_000_000) {
      return (num / 1_000_000).toFixed(p) + 'M';
    }
    if (abs >= 1_000) {
      return (num / 1_000).toFixed(p) + 'k';
    }
    return this.formatLocaleNumber(num);
  }

  static formatNumber(num: number): string {
    if (this.compactNumbers) {
      // Compact token display honours tokenDecimalPlaces (0–2); parseFloat trims
      // trailing zeros so 1.20M reads as 1.2M.
      const p = this.tokenDecimalPlaces;
      const abs = Math.abs(num);
      if (abs >= 1_000_000_000) {
        return parseFloat((num / 1_000_000_000).toFixed(p)) + 'B';
      }
      if (abs >= 1_000_000) {
        return parseFloat((num / 1_000_000).toFixed(p)) + 'M';
      }
      if (abs >= 1_000) {
        return parseFloat((num / 1_000).toFixed(p)) + 'K';
      }
    }
    // Use the user's selected locale so the thousands separator etc. match
    // the UI language instead of the system default (addresses upstream PR #8).
    return this.formatLocaleNumber(num);
  }
}
