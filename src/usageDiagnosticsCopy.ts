import { loadLocaleBundle } from './i18n';
import type { SupportedLanguage } from './types';

const keys=['title','throughput','change','settingHelp','outputPerHour','tokenUnit','hour','partial','unavailable','basis','model','role','before','after','delta','overlap','throughputNote','tps','seven','sevenUnavailable','scope','root','subagent','reviewer','unknown','zero'] as const;
export type UsageDiagnosticsCopy=Record<typeof keys[number],string>;

export function usageDiagnosticsCopyFor(locale: SupportedLanguage): UsageDiagnosticsCopy {
  return loadLocaleBundle(locale).usageDiagnostics;
}

export const USAGE_DIAGNOSTIC_SETTING_KEYS = ['showUsageThroughput', 'showUsageChange'] as const;
