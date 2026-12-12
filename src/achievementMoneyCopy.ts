import { loadLocaleBundle } from './i18n';

export interface AchievementMoneyArtifactCopy {
  unit: string;
  reference: string;
  coverage: string;
  unpriced: string;
  total: string;
  session: string;
  task: string;
  note: string;
  earnedReference: string;
}

export function achievementMoneyCopyFor(locale: string): AchievementMoneyArtifactCopy & { week: string } {
  const bundle = loadLocaleBundle(locale);
  return { ...bundle.achievementMoney, week: bundle.achievementRolling.scope };
}
