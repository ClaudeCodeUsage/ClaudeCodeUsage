import { randomBytes } from 'node:crypto';
import { dayKeyInZone } from '../dateKeys';
import { I18n } from '../i18n';
import type { UsageProvider } from '../providers/providerTypes';
import { AnnualExport, type AnnualFrame } from './export';
import { annualError, annualSurface } from './presentation';
import { annualInput, annualYears, type AnnualSources } from './sources';

export interface AnnualContext {
  documentId: string;
  revision: number;
  sources: AnnualSources;
}

function identity({ documentId, revision, sources: s }: AnnualContext): unknown[] {
  return [
    documentId, revision, I18n.getLocale(), s.timeZone, dayKeyInZone(new Date(s.now), s.timeZone),
    s.availability.claude, s.claudeDays, s.claudeTimeZone, s.claudeComplete,
    s.availability.codex, s.codex?.allTimeDaily, s.codex?.currentManifestVerified, s.codexLoading,
    // The same date arrays may be republished with a different attribution
    // or coverage verdict. Snapshot the values used by annualInput as well.
    s.codex?.periodCoverage.timeZone, s.codex?.periodCoverage.asOfDay, s.codex?.periodCoverage.allTime.complete,
    s.codex?.projectUsageMatrix.coverage, s.codex?.coverage.complete, s.codex?.coverage.identity.complete,
    s.availability.antigravity, s.antigravity?.dailyForHeatmap, s.antigravityLoading,
    s.antigravity?.timeZone, s.antigravity?.snapshotDay, s.antigravity?.coverage.complete,
  ];
}

/** The dashboard only owns a session between an explicit open and close.
 * Do not include the source references in any client message. */
export class AnnualSession {
  // Only closing and selecting a previously offered year can span a refresh.
  readonly openingId = randomBytes(16).toString('hex');
  private frame?: AnnualFrame;
  private refs?: unknown[];
  private years: number[] = [];
  private readonly offeredYears = new Set<number>();
  private svg?: string;
  private highlight?: () => string;
  private selectedYear?: number;
  private readonly observed = new Set<UsageProvider>();
  readonly output = new AnnualExport();

  retire(): void {
    this.frame = undefined;
    this.refs = undefined;
    this.svg = undefined;
    this.highlight = undefined;
    this.output.clear();
  }

  current(context: AnnualContext): boolean {
    return !!this.refs && identity(context).every((value, i) => value === this.refs![i]);
  }

  matches(message: Record<string, unknown>): boolean {
    return !!this.frame && this.frame.documentId === message.documentId && this.frame.viewId === message.viewId;
  }

  select(message: Record<string, unknown>): boolean {
    // A year selection may cross an incoming refresh. Only an option actually
    // offered by this opening remains eligible. Save still needs the exact view.
    const sameOpening = this.frame && this.frame.documentId === message.documentId && message.openingId === this.openingId;
    if ((!sameOpening && !this.matches(message)) || typeof message.year !== 'number' ||
        !this.offeredYears.has(message.year)) return false;
    if (this.selectedYear !== message.year) this.observed.clear();
    this.selectedYear = message.year;
    this.retire();
    return true;
  }

  present(context: AnnualContext) {
    this.retire();
    const { documentId, sources } = context;
    const copy = I18n.annualReview;
    const viewId = randomBytes(16).toString('hex');
    const fallback = Number(dayKeyInZone(new Date(sources.now), sources.timeZone).slice(0, 4));
    // A refresh can temporarily omit a whole year. Never substitute another
    // year for the reader's choice, including while showing an error.
    const year = this.selectedYear ?? fallback;
    this.years = year === fallback ? [year] : [fallback, year];
    let html: string;
    try {
      this.years = annualYears(sources);
      if (!this.years.includes(year)) this.years = [...this.years, year].sort((a, b) => b - a);
      const input = annualInput(sources, year);
      const rendered = annualSurface(input, this.years, copy, I18n.getLocale(), this.observed);
      for (const provider of rendered.activeProviders) this.observed.add(provider);
      this.svg = rendered.svg;
      this.highlight = rendered.highlight;
      html = rendered.html;
    } catch {
      html = annualError(year, this.years, copy);
    }
    this.selectedYear = year;
    for (const option of this.years) this.offeredYears.add(option);
    this.refs = identity(context);
    this.frame = { documentId, viewId, year };
    return { command: 'annualReviewPresent', openingId: this.openingId, ...this.frame, html };
  }

  feedback(year: unknown, result: string) {
    if (this.frame?.year !== year || !this.frame) return;
    return { command: 'annualReviewRefreshedResult', ...this.frame, result };
  }

  accept(message: Record<string, unknown>) {
    if (!this.frame || !this.matches(message) || message.year !== this.frame.year || !this.svg) return;
    const includePeaks = message.includePeaks === true;
    const svg = includePeaks ? this.highlight?.() : this.svg;
    if (!svg) return;
    const { previewId } = this.output.preview(this.frame, svg);
    return { command: 'annualReviewAccepted', ...this.frame, previewId,
      requestId: message.requestId, ...(includePeaks ? { includePeaks, svg } : {}) };
  }
}
