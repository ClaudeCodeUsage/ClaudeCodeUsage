import { randomBytes } from 'node:crypto';
import { dayKeyInZone } from '../dateKeys';
import { I18n } from '../i18n';
import type { UsageProvider } from '../providers/providerTypes';
import { AnnualExport, type AnnualFrame } from './export';
import { annualError, annualSurface } from './presentation';
import {
  defaultAnnualCardOptions,
  normalizeAnnualCardLayout,
  normalizeAnnualCardTheme,
} from './profile';
import { annualInput, annualYears, type AnnualSources } from './sources';
import type { AnnualCardOptions } from './types';

export interface AnnualContext {
  documentId: string;
  revision: number;
  sources: AnnualSources;
}

function identity({ documentId, revision, sources: s }: AnnualContext): unknown[] {
  return [
    documentId, revision, I18n.getLocale(), s.timeZone, dayKeyInZone(new Date(s.now), s.timeZone),
    s.currencyCode, s.milestonesCount, s.defaultTheme,
    s.availability.claude, s.claudeDays, s.claudeTimeZone, s.claudeComplete,
    s.claudeStats?.sessions, s.claudeStats?.projects, s.claudeStats?.branches,
    s.availability.codex, s.codex?.allTimeDaily, s.codex?.allTime, s.codex?.currentManifestVerified, s.codexLoading,
    // The same date arrays may be republished with a different attribution
    // or coverage verdict. Snapshot the values used by annualInput as well.
    s.codex?.periodCoverage.timeZone, s.codex?.periodCoverage.asOfDay, s.codex?.periodCoverage.allTime.complete,
    s.codex?.projectUsageMatrix.coverage, s.codex?.coverage.complete, s.codex?.coverage.identity.complete,
    s.availability.antigravity, s.antigravity?.dailyForHeatmap, s.antigravity?.allTime, s.antigravityLoading,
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
  private defaultOptions: AnnualCardOptions = defaultAnnualCardOptions();
  private renderCard?: (options: AnnualCardOptions) => string | undefined;
  private buildMarkdown?: (options: AnnualCardOptions) => string;
  private selectedYear?: number;
  private readonly observed = new Set<UsageProvider>();
  readonly output = new AnnualExport();

  retire(): void {
    this.frame = undefined;
    this.refs = undefined;
    this.svg = undefined;
    this.renderCard = undefined;
    this.buildMarkdown = undefined;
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
      this.defaultOptions = rendered.defaultOptions ?? defaultAnnualCardOptions(sources.defaultTheme);
      this.renderCard = rendered.renderCard;
      this.buildMarkdown = rendered.markdown;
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

  private resolveOptions(message: Record<string, unknown>): AnnualCardOptions {
    const base = this.defaultOptions;
    const layout = message.layout !== undefined ? normalizeAnnualCardLayout(message.layout) : base.layout;
    const theme = message.theme !== undefined ? normalizeAnnualCardTheme(message.theme, base.theme) : base.theme;
    // Preserve anonymous opt-in semantics when layout is explicitly anonymous
    // (default showPeakMonths is false in anonymous mode unless explicitly opted in).
    const defaultPeaks = layout === 'anonymous' ? false : base.showPeakMonths;
    const showPeakMonths = typeof message.showPeakMonths === 'boolean'
      ? message.showPeakMonths
      : typeof message.includePeaks === 'boolean'
        ? message.includePeaks
        : defaultPeaks;
    return {
      theme,
      layout,
      showEstimate: typeof message.showEstimate === 'boolean' ? message.showEstimate : base.showEstimate,
      showToolsAndModels: typeof message.showToolsAndModels === 'boolean' ? message.showToolsAndModels : base.showToolsAndModels,
      showRecords: typeof message.showRecords === 'boolean' ? message.showRecords : base.showRecords,
      showWeekdayCadence: typeof message.showWeekdayCadence === 'boolean' ? message.showWeekdayCadence : base.showWeekdayCadence,
      showWorkflowDepth: typeof message.showWorkflowDepth === 'boolean' ? message.showWorkflowDepth : base.showWorkflowDepth,
      showPeakMonths,
      showMilestones: typeof message.showMilestones === 'boolean' ? message.showMilestones : base.showMilestones,
      showAttribution: typeof message.showAttribution === 'boolean' ? message.showAttribution : base.showAttribution,
    };
  }

  accept(message: Record<string, unknown>) {
    if (!this.frame || !this.matches(message) || message.year !== this.frame.year || !this.svg || !this.renderCard) return;
    const options = this.resolveOptions(message);
    const svg = this.renderCard(options);
    if (!svg) return;
    const stem = options.layout === 'anonymous'
      ? `annual-review-${this.frame.year}`
      : `annual-review-${this.frame.year}-${options.layout}-${options.theme}`;
    const { previewId } = this.output.preview(this.frame, svg, stem);
    const markdown = this.buildMarkdown?.(options) ?? '';
    return {
      command: 'annualReviewAccepted',
      ...this.frame,
      previewId,
      requestId: message.requestId,
      options,
      svg,
      markdown,
      ...(options.layout === 'anonymous' && options.showPeakMonths ? { includePeaks: true } : {}),
    };
  }
}
