import type { AnnualReview } from './types';

export interface AnonymousAnnualCard {
  year: number;
  yearToDate: boolean;
  coverage: 'partial' | 'complete';
  activeDays: number;
  activeMonths: number;
  tools: number;
  multiToolDays: number | null;
}

/** The only shareable projection. Never spread private objects or pass
 * through raw labels, calendar dates, prices or provider identities. */
export function anonymousAnnualPreview(review: AnnualReview): AnonymousAnnualCard | null {
  if (!review.activeDays || review.coverage === 'unavailable') return null;
  const { claude, codex, antigravity } = review.providers;
  return {
    year: review.year,
    yearToDate: review.yearToDate,
    coverage: review.coverage,
    activeDays: review.activeDays,
    activeMonths: review.months.length,
    tools: [claude, codex, antigravity].filter(source => source?.activeDays).length,
    multiToolDays: review.multiToolDays,
  };
}

export type AnnualChapter =
  | { kind: 'opening'; year: number; yearToDate: boolean; throughDay: string;
      activeDays: number; coverage: AnonymousAnnualCard['coverage'] }
  | { kind: 'rhythm'; months: number[]; activeDays: number }
  | { kind: 'modelChange'; changes: AnnualReview['modelChanges'] }
  | { kind: 'sameDay'; days: number }
  | { kind: 'preview'; card: AnonymousAnnualCard };

/** Stable kinds allow navigation to skip directly to the preview without
 * re-reading the index. This private sequence is never an export payload. */
export function selectAnnualChapters(review: AnnualReview): AnnualChapter[] {
  const card = anonymousAnnualPreview(review);
  if (!card) return [];
  const chapters: AnnualChapter[] = [{
    kind: 'opening', year: card.year, yearToDate: card.yearToDate, throughDay: review.throughDay,
    activeDays: card.activeDays, coverage: card.coverage,
  }];
  if (review.months.length >= 2) {
    const activeDays = Math.max(...review.months.map(row => row.activeDays));
    const months = review.months.filter(row => row.activeDays === activeDays).map(row => row.month);
    chapters.push({ kind: 'rhythm', months, activeDays });
  }
  if (review.modelChanges.length) chapters.push({ kind: 'modelChange', changes: review.modelChanges });
  if (card.multiToolDays) chapters.push({ kind: 'sameDay', days: card.multiToolDays });
  chapters.push({ kind: 'preview', card });
  return chapters;
}
