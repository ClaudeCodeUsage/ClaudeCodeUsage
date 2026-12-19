import { createHash, randomBytes } from 'node:crypto';
import { dayKeyInZone } from '../dateKeys';
import { I18n } from '../i18n';
import type { UsageProvider } from '../providers/providerTypes';
import { buildAnnualReview } from './aggregate';
import { AnnualExport, type AnnualFrame } from './export';
import { annualError, annualSurface } from './presentation';
import {
  annualCardFileStem,
  buildAnnualMarkdown,
  buildAnnualProfile,
  defaultAnnualCardOptions,
  MAX_ANNUAL_ACHIEVEMENT_BADGES,
  normalizeAnnualCardLayout,
  normalizeAnnualCardTheme,
  sanitizeAnnualCustomTitle,
} from './profile';
import { renderAnnualShowcaseCard } from './showcaseCard';
import { annualInput, annualYears, type AnnualSources } from './sources';
import type { AnnualCardOptions, AnnualInput } from './types';

export interface AnnualContext {
  documentId: string;
  revision: number;
  sources: AnnualSources;
}

function yearDataSignature(s: AnnualSources, year: number): string {
  const prefix = `${year}-`;
  const hash = createHash('sha256');
  try {
    for (const row of s.claudeDays) {
      if (!row.date.startsWith(prefix)) continue;
      const d = row.data;
      const modelKeys = d.modelBreakdown ? Object.keys(d.modelBreakdown).sort().join(',') : '';
      hash.update(`c:${row.date}:${d.totalInputTokens}:${d.totalOutputTokens}:${d.totalCacheCreationTokens}:${d.totalCacheReadTokens}:${d.totalCost}:${d.messageCount}:${modelKeys};`);
    }
  } catch {
    hash.update('c:err;');
  }
  try {
    for (const row of s.codex?.allTimeDaily ?? []) {
      if (!row.day.startsWith(prefix)) continue;
      hash.update(`x:${row.day}:${row.total.processed}:${row.total.input}:${row.total.cachedInput}:${row.total.output}:${row.apiEquivalent.equivalentUsd}:${row.apiEquivalent.pricedTokens};`);
    }
  } catch {
    hash.update('x:err;');
  }
  try {
    for (const row of s.antigravity?.dailyForHeatmap ?? []) {
      if (!row.day.startsWith(prefix)) continue;
      hash.update(`a:${row.day}:${row.totals.processed}:${row.totals.input}:${row.totals.cachedInput}:${row.totals.output}:${row.apiEquivalent.equivalentUsd}:${row.apiEquivalent.pricedTokens};`);
    }
  } catch {
    hash.update('a:err;');
  }
  return hash.digest('hex');
}

function identity({ documentId, sources: s }: AnnualContext, selectedYear?: number): unknown[] {
  let today = '';
  let yearsKey = '';
  try {
    today = dayKeyInZone(new Date(s.now), s.timeZone);
    yearsKey = annualYears(s).join(',');
  } catch {
    today = 'invalid';
    yearsKey = 'invalid';
  }
  const year = selectedYear ?? Number(today.slice(0, 4));
  const codexComplete = Boolean(
    s.codex?.currentManifestVerified &&
    s.codex.coverage.complete &&
    s.codex.coverage.identity.complete &&
    s.codex.periodCoverage.allTime.complete,
  );
  const agComplete = Boolean(s.antigravity?.coverage.complete && s.antigravity.snapshotDay === today);
  return [
    documentId, I18n.getLocale(), s.timeZone, today, yearsKey,
    s.currencyCode, s.milestonesCount, s.defaultTheme,
    (s.achievements ?? []).map(a => `${a.id}:${a.pinned ? 1 : 0}`).join(','),
    s.availability.claude, s.claudeTimeZone, s.claudeComplete,
    s.claudeStats?.sessions, s.claudeStats?.projects, s.claudeStats?.branches,
    s.availability.codex, s.codex?.currentManifestVerified,
    // Steady-state background polls toggle *Loading on already-complete indexes;
    // only react to loading transitions while coverage is still incomplete.
    codexComplete ? false : s.codexLoading,
    s.codex?.periodCoverage.timeZone, s.codex?.periodCoverage.asOfDay, s.codex?.periodCoverage.allTime.complete,
    s.codex?.projectUsageMatrix.coverage, s.codex?.coverage.complete, s.codex?.coverage.identity.complete,
    s.codex?.allTime?.threads, s.codex?.allTime?.childThreads,
    s.availability.antigravity,
    agComplete ? false : s.antigravityLoading,
    s.antigravity?.timeZone, s.antigravity?.snapshotDay, s.antigravity?.coverage.complete,
    s.antigravity?.allTime?.sessions, s.antigravity?.allTime?.subagentSessions,
    Number.isInteger(year) ? yearDataSignature(s, year) : 'none',
  ];
}

function filterAnnualInputByProviders(input: AnnualInput, included: readonly UsageProvider[]): AnnualInput {
  const allow = new Set<UsageProvider>(included);
  return {
    ...input,
    claude: allow.has('claude') ? input.claude : undefined,
    claudeSupplement: allow.has('claude') ? input.claudeSupplement : undefined,
    codex: allow.has('codex') ? input.codex : undefined,
    codexSupplement: allow.has('codex') ? input.codexSupplement : undefined,
    antigravity: allow.has('antigravity') ? input.antigravity : undefined,
    antigravitySupplement: allow.has('antigravity') ? input.antigravitySupplement : undefined,
  };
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
  private baseInput?: AnnualInput;
  private activeProviders: UsageProvider[] = [];
  private renderCard?: (options: AnnualCardOptions) => string | undefined;
  private buildMarkdown?: (options: AnnualCardOptions) => string;
  private selectedYear?: number;
  private readonly observed = new Set<UsageProvider>();
  readonly output = new AnnualExport();

  retire(): void {
    this.frame = undefined;
    this.refs = undefined;
    this.svg = undefined;
    this.baseInput = undefined;
    this.activeProviders = [];
    this.renderCard = undefined;
    this.buildMarkdown = undefined;
    this.output.clear();
  }

  current(context: AnnualContext): boolean {
    return !!this.refs && identity(context, this.selectedYear).every((value, i) => value === this.refs![i]);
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
    const locale = I18n.getLocale();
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
      const rendered = annualSurface(input, this.years, copy, locale, this.observed);
      for (const provider of rendered.activeProviders) this.observed.add(provider);
      this.svg = rendered.svg;
      this.baseInput = input;
      this.activeProviders = [...rendered.activeProviders];
      this.defaultOptions = rendered.defaultOptions ?? defaultAnnualCardOptions(sources.defaultTheme);
      this.renderCard = (options: AnnualCardOptions) => {
        const subset = options.layout !== 'anonymous' && options.includedProviders?.length
          ? options.includedProviders.filter(p => this.activeProviders.includes(p))
          : [];
        if (subset.length > 0 && subset.length < this.activeProviders.length && this.baseInput) {
          const filtered = filterAnnualInputByProviders(this.baseInput, subset);
          const filteredReview = buildAnnualReview(filtered);
          const filteredProfile = buildAnnualProfile(filtered, filteredReview);
          if (filteredProfile) return renderAnnualShowcaseCard(filteredProfile, copy, options, locale);
        }
        return rendered.renderCard?.(options);
      };
      this.buildMarkdown = (options: AnnualCardOptions) => {
        const subset = options.layout !== 'anonymous' && options.includedProviders?.length
          ? options.includedProviders.filter(p => this.activeProviders.includes(p))
          : [];
        if (subset.length > 0 && subset.length < this.activeProviders.length && this.baseInput) {
          const filtered = filterAnnualInputByProviders(this.baseInput, subset);
          const filteredReview = buildAnnualReview(filtered);
          const filteredProfile = buildAnnualProfile(filtered, filteredReview);
          if (filteredProfile) return buildAnnualMarkdown(filteredProfile, copy, options, locale);
        }
        return rendered.markdown?.(options) ?? '';
      };
      html = rendered.html;
    } catch {
      html = annualError(year, this.years, copy);
    }
    this.selectedYear = year;
    for (const option of this.years) this.offeredYears.add(option);
    this.refs = identity(context, year);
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
    const selectedAchievementIds = Array.isArray(message.selectedAchievementIds)
      ? message.selectedAchievementIds
          .filter((id): id is string => typeof id === 'string' && id.length <= 64)
          .slice(0, MAX_ANNUAL_ACHIEVEMENT_BADGES)
      : undefined;
    const includedProviders = Array.isArray(message.includedProviders)
      ? message.includedProviders.filter(
          (p): p is UsageProvider => p === 'claude' || p === 'codex' || p === 'antigravity',
        )
      : undefined;
    const customTitle = layout === 'anonymous' ? undefined : sanitizeAnnualCustomTitle(message.customTitle);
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
      showAchievements: typeof message.showAchievements === 'boolean' ? message.showAchievements : base.showAchievements,
      showAttribution: typeof message.showAttribution === 'boolean' ? message.showAttribution : base.showAttribution,
      ...(selectedAchievementIds !== undefined ? { selectedAchievementIds } : {}),
      ...(includedProviders && includedProviders.length > 0 ? { includedProviders } : {}),
      ...(customTitle ? { customTitle } : {}),
    };
  }

  accept(message: Record<string, unknown>) {
    if (!this.frame || !this.matches(message) || message.year !== this.frame.year || !this.svg || !this.renderCard) return;
    const options = this.resolveOptions(message);
    const svg = this.renderCard(options);
    if (!svg) return;
    const stem = annualCardFileStem(this.frame.year, options);
    const markdown = this.buildMarkdown?.(options) ?? '';
    const { previewId } = this.output.preview(this.frame, svg, stem, markdown);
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
