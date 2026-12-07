import { createLocaleRecordProxy } from './i18n';

export interface ApiHeatmapCopy {
  sourceIncomplete: string;
  compactRange: Record<'30d' | '90d' | 'year', string>;
  /** Product-link copy is identical in every exported artifact locale. */
  promotion: string;
  apiEquivalent: string;
  tokens: string;
  estimated: string;
  exact: string;
  currentPricing: string;
  noData: string;
  unpriced: string;
  subtotal: string;
  coverage: string;
  notBill: string;
  missingLegend: string;
}

/** Compact artifact copy; integration UI is owned by I18n. */
export const API_HEATMAP_COPY = createLocaleRecordProxy((bundle) => bundle.apiHeatmapArtifact);
