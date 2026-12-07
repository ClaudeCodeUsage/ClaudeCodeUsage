import { loadLocaleBundle } from '../i18n';
import type { CombinedHeatmapUiCopy, LocalDataUiCopy, ProjectMatrixUiCopy } from './types';

export function localDataUiCopy(locale: string): LocalDataUiCopy {
  return loadLocaleBundle(locale).localData;
}

export function combinedHeatmapIntensityUiCopy(locale: string): Pick<
  CombinedHeatmapUiCopy,
  'intensityLabel' | 'intensityQuantile' | 'intensityLogarithmic' | 'intensityLinear'
> {
  const { intensityLabel, intensityQuantile, intensityLogarithmic, intensityLinear } = combinedHeatmapUiCopy(locale);
  return { intensityLabel, intensityQuantile, intensityLogarithmic, intensityLinear };
}

export function combinedHeatmapUiCopy(locale: string): CombinedHeatmapUiCopy {
  return loadLocaleBundle(locale).combinedHeatmap;
}

export function projectMatrixUiCopy(locale: string): ProjectMatrixUiCopy {
  return loadLocaleBundle(locale).projectMatrix;
}
