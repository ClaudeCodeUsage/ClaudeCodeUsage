import { loadLocaleBundle } from './i18n';

export interface AchievementRollingCopy {
  scope: string;
  window: string;
  legacy: string;
  legacyShort: string;
  pending: string;
}

export function achievementRollingCopyFor(locale: string): AchievementRollingCopy {
  return loadLocaleBundle(locale).achievementRolling;
}
