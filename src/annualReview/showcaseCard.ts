import type { AnnualReviewCopy } from '../i18n';
import type { UsageProvider } from '../providers/providerTypes';
import { escapeSvgAttribute as esc } from '../svgEscape';
import { renderAnnualCard } from './card';
import {
  formatAnnualCurrency,
  formatAnnualTokens,
  providerDisplayName,
} from './profile';
import type {
  AnnualArchetypeKey,
  AnnualCardOptions,
  AnnualCardTheme,
  AnnualProfile,
} from './types';

interface ThemePalette {
  readonly kind: AnnualCardTheme;
  readonly outerBg: string;
  readonly cardBg: string;
  readonly cardStroke: string;
  readonly panelBg: string;
  readonly panelOpacity: string;
  readonly panelStroke: string;
  readonly divider: string;
  readonly strongDivider: string;
  readonly textPrimary: string;
  readonly textSecondary: string;
  readonly textMuted: string;
  readonly accent: string;
  readonly accentBg: string;
  readonly accentStroke: string;
  readonly accentText: string;
  readonly estimateColor: string;
  readonly barIdle: string;
  readonly barPeak: string;
  readonly providerColors: Record<UsageProvider, string>;
  readonly heatmap: readonly [string, string, string, string, string];
  readonly displayFont: string;
  readonly bodyFont: string;
  readonly monoFont: string;
  readonly cardRadius: number;
  readonly panelRadius: number;
  readonly borderWidth: number;
}

const SANS = 'system-ui,-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif';
const MONO = 'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace';
const SERIF = 'Georgia,Cambria,Times New Roman,serif';

const PALETTES: Record<AnnualCardTheme, ThemePalette> = {
  telemetry: {
    kind: 'telemetry',
    outerBg: '#070A10',
    cardBg: '#0C111B',
    cardStroke: '#253247',
    panelBg: '#111827',
    panelOpacity: '0.92',
    panelStroke: '#223047',
    divider: '#1D293D',
    strongDivider: '#26344B',
    textPrimary: '#F8FAFC',
    textSecondary: '#94A3B8',
    textMuted: '#64748B',
    accent: '#38BDF8',
    accentBg: '#0E2438',
    accentStroke: '#1E4E74',
    accentText: '#7DD3FC',
    estimateColor: '#F59E0B',
    barIdle: '#2D3A4F',
    barPeak: '#38BDF8',
    providerColors: { claude: '#F59E0B', codex: '#10B981', antigravity: '#818CF8' },
    heatmap: ['#161F2E', '#134E6F', '#0E7490', '#06B6D4', '#38BDF8'],
    displayFont: MONO,
    bodyFont: SANS,
    monoFont: MONO,
    cardRadius: 18,
    panelRadius: 12,
    borderWidth: 1.5,
  },
  editorial: {
    kind: 'editorial',
    outerBg: '#EFEAE0',
    cardBg: '#F8F5EE',
    cardStroke: '#1A1917',
    panelBg: '#F3EFE6',
    panelOpacity: '1',
    panelStroke: '#D5CEC0',
    divider: '#D6CFC2',
    strongDivider: '#1A1917',
    textPrimary: '#171614',
    textSecondary: '#57534E',
    textMuted: '#78716C',
    accent: '#D95D39',
    accentBg: '#D95D39',
    accentStroke: '#C24D2B',
    accentText: '#FFFDF9',
    estimateColor: '#171614',
    barIdle: '#1E1D1B',
    barPeak: '#D95D39',
    providerColors: { claude: '#D95D39', codex: '#1E7A6D', antigravity: '#3B5BDB' },
    heatmap: ['#E6E0D3', '#F2C7B7', '#E89B81', '#DF7554', '#D95D39'],
    displayFont: SERIF,
    bodyFont: SANS,
    monoFont: MONO,
    cardRadius: 12,
    panelRadius: 8,
    borderWidth: 2,
  },
  aurora: {
    kind: 'aurora',
    outerBg: '#090C1C',
    cardBg: '#0F152E',
    cardStroke: '#314075',
    panelBg: '#172042',
    panelOpacity: '0.82',
    panelStroke: '#32427A',
    divider: '#253262',
    strongDivider: '#314075',
    textPrimary: '#FFFFFF',
    textSecondary: '#A8B8DA',
    textMuted: '#7C8EB6',
    accent: '#2DD4BF',
    accentBg: '#113A44',
    accentStroke: '#2DD4BF',
    accentText: '#5EEAD4',
    estimateColor: '#FDE68A',
    barIdle: '#31406E',
    barPeak: '#2DD4BF',
    providerColors: { claude: '#FB923C', codex: '#2DD4BF', antigravity: '#A78BFA' },
    heatmap: ['#1D274C', '#1D546B', '#14848F', '#2DD4BF', '#99F6E4'],
    displayFont: SANS,
    bodyFont: SANS,
    monoFont: MONO,
    cardRadius: 20,
    panelRadius: 14,
    borderWidth: 1.5,
  },
};

function clean(value: string): string {
  return value.replace(/[\p{Cc}\p{Cf}]/gu, '');
}

function xml(value: string): string {
  return esc(clean(value));
}

function approxWidth(text: string): number {
  let width = 0;
  for (const ch of text) {
    if (/[ .,:;ilI'|!·]/.test(ch)) width += 0.34;
    else if (/[MWmw%]/.test(ch) || ch.charCodeAt(0) > 0x2ff) width += 1.02;
    else width += /[A-Z0-9]/.test(ch) ? 0.72 : 0.58;
  }
  return width;
}

function fitText(text: string, maxChars: number): string {
  const cleaned = clean(text).trim();
  if (approxWidth(cleaned) <= maxChars) return cleaned;
  let out = '';
  let w = 0;
  for (const ch of cleaned) {
    const cw = approxWidth(ch);
    if (w + cw > maxChars - 0.8) break;
    out += ch;
    w += cw;
  }
  return out.trimEnd() + '…';
}

function archetypeTitle(key: AnnualArchetypeKey, copy: AnnualReviewCopy): string {
  switch (key) {
    case 'multiToolNavigator': return copy.archetypeMultiTool;
    case 'cacheArchitect': return copy.archetypeCacheArchitect;
    case 'deepReasoner': return copy.archetypeDeepReasoner;
    case 'steadyBuilder': return copy.archetypeSteadyBuilder;
    case 'sprintFinisher': return copy.archetypeSprintFinisher;
    case 'firstStep': return copy.archetypeFirstStep;
  }
}

function archetypeSubtitle(profile: AnnualProfile, copy: AnnualReviewCopy, showTools: boolean): string {
  switch (profile.archetype) {
    case 'multiToolNavigator': {
      const toolText = showTools
        ? profile.providers.map(pr => providerDisplayName(pr.provider)).join(' · ')
        : `${copy.tools}: ${profile.providers.length}`;
      return `${toolText} · ${profile.multiToolDays ?? 0} ${copy.sameDayShort}`;
    }
    case 'cacheArchitect':
      return `${Math.round((profile.overallCacheHitRate ?? 0) * 100)}% ${copy.cacheHit} · ${formatAnnualTokens(profile.totalCachedTokens)} ${copy.cachedInput}`;
    case 'deepReasoner':
      if (profile.codexSubagentShare !== null) {
        return `${Math.round(profile.codexSubagentShare * 100)}% ${copy.subagentShare} · ${profile.activeDays} ${copy.activeDays}`;
      }
      return `${profile.activeDays} ${copy.activeDays} · ${profile.longestStreak}d ${copy.bestStreak}`;
    case 'steadyBuilder':
      return `${profile.activeMonths} ${copy.activeMonths} · ${profile.longestStreak}d ${copy.bestStreak}`;
    case 'firstStep':
      return copy.oneDay;
    default:
      return showTools
        ? `${profile.providers.map(pr => providerDisplayName(pr.provider)).join(' · ')} · ${profile.activeDays} ${copy.activeDays}`
        : `${profile.activeDays} ${copy.activeDays} · ${profile.activeMonths} ${copy.activeMonths}`;
  }
}

function formatPeakMonths(months: readonly number[], locale: string): string {
  const shown = months.slice(0, 3).map(m => shortMonth(m, locale));
  return months.length > 3 ? `${shown.join('/')}+` : shown.join('/');
}

function monthTicks(locale: string): string[] {
  const isCjk = /^(?:zh|ja|ko)/i.test(locale);
  if (isCjk) return ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];
  const fmt = new Intl.DateTimeFormat(locale, { month: 'narrow', timeZone: 'UTC' });
  return Array.from({ length: 12 }, (_, i) => fmt.format(Date.UTC(2026, i, 1)));
}

function shortMonth(month: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' })
    .format(Date.UTC(2026, month - 1, 1));
}

function renderBackgroundDefs(p: ThemePalette, width: number, height: number): string {
  const defs: string[] = [];
  if (p.kind === 'telemetry') {
    defs.push(
      '<pattern id="ccu-grid" width="24" height="24" patternUnits="userSpaceOnUse">' +
      '<path d="M 24 0 L 0 0 0 24" fill="none" stroke="#151F30" stroke-width="1"/>' +
      '</pattern>',
    );
  } else if (p.kind === 'aurora') {
    defs.push(
      `<linearGradient id="ccu-bg" x1="0" y1="0" x2="0.4" y2="1">` +
      `<stop offset="0%" stop-color="#0B0F24"/><stop offset="55%" stop-color="#111836"/><stop offset="100%" stop-color="#151C3D"/>` +
      `</linearGradient>` +
      `<radialGradient id="ccu-glow-tr" cx="0.88" cy="0.10" r="0.58">` +
      `<stop offset="0%" stop-color="#22D3EE" stop-opacity="0.22"/><stop offset="50%" stop-color="#38BDF8" stop-opacity="0.06"/><stop offset="100%" stop-color="#0B0F24" stop-opacity="0"/>` +
      `</radialGradient>` +
      `<radialGradient id="ccu-glow-bl" cx="0.14" cy="0.86" r="0.60">` +
      `<stop offset="0%" stop-color="#FB923C" stop-opacity="0.16"/><stop offset="45%" stop-color="#A78BFA" stop-opacity="0.10"/><stop offset="100%" stop-color="#0B0F24" stop-opacity="0"/>` +
      `</radialGradient>` +
      `<linearGradient id="ccu-title-grad" x1="0" y1="0" x2="1" y2="0">` +
      `<stop offset="0%" stop-color="#C7D2FE"/><stop offset="52%" stop-color="#F8FAFC"/><stop offset="100%" stop-color="#5EEAD4"/>` +
      `</linearGradient>` +
      `<linearGradient id="ccu-badge-stroke" x1="0" y1="0" x2="1" y2="0">` +
      `<stop offset="0%" stop-color="#2DD4BF"/><stop offset="100%" stop-color="#A78BFA"/>` +
      `</linearGradient>`,
    );
  }
  const margin = 16;
  const innerW = width - margin * 2;
  const innerH = height - margin * 2;
  const bgLayers: string[] = [
    `<rect width="${width}" height="${height}" fill="${p.outerBg}"/>`,
  ];
  if (p.kind === 'aurora') {
    bgLayers.push(
      `<rect x="${margin}" y="${margin}" width="${innerW}" height="${innerH}" rx="${p.cardRadius}" fill="url(#ccu-bg)"/>`,
      `<rect x="${margin}" y="${margin}" width="${innerW}" height="${innerH}" rx="${p.cardRadius}" fill="url(#ccu-glow-tr)"/>`,
      `<rect x="${margin}" y="${margin}" width="${innerW}" height="${innerH}" rx="${p.cardRadius}" fill="url(#ccu-glow-bl)"/>`,
      `<rect x="${margin}" y="${margin}" width="${innerW}" height="${innerH}" rx="${p.cardRadius}" fill="none" stroke="${p.cardStroke}" stroke-width="${p.borderWidth}"/>`,
    );
  } else if (p.kind === 'telemetry') {
    bgLayers.push(
      `<rect x="${margin}" y="${margin}" width="${innerW}" height="${innerH}" rx="${p.cardRadius}" fill="${p.cardBg}"/>`,
      `<rect x="${margin}" y="${margin}" width="${innerW}" height="${innerH}" rx="${p.cardRadius}" fill="url(#ccu-grid)"/>`,
      `<rect x="${margin}" y="${margin}" width="${innerW}" height="${innerH}" rx="${p.cardRadius}" fill="none" stroke="${p.cardStroke}" stroke-width="${p.borderWidth}"/>`,
    );
  } else {
    bgLayers.push(
      `<rect x="${margin}" y="${margin}" width="${innerW}" height="${innerH}" rx="${p.cardRadius}" fill="${p.cardBg}" stroke="${p.cardStroke}" stroke-width="${p.borderWidth}"/>`,
    );
  }
  return (defs.length ? `<defs>${defs.join('')}</defs>` : '') + bgLayers.join('');
}

function renderPill(
  x: number,
  y: number,
  text: string,
  fill: string,
  stroke: string,
  textColor: string,
  font: string,
  fontSize = 11.5,
  height = 24,
): { svg: string; width: number } {
  const w = Math.max(52, Math.ceil(approxWidth(text) * fontSize + 20));
  const svg =
    `<rect x="${x}" y="${y}" width="${w}" height="${height}" rx="${Math.round(height / 2)}" fill="${fill}" stroke="${stroke}" stroke-width="1"/>` +
    `<text x="${x + w / 2}" y="${y + height / 2 + fontSize * 0.35}" font-family="${font}" font-size="${fontSize}" font-weight="600" text-anchor="middle" fill="${textColor}">${xml(text)}</text>`;
  return { svg, width: w };
}

function renderSegmentedBar(
  x: number,
  y: number,
  width: number,
  height: number,
  segments: readonly { color: string; share: number }[],
): string {
  const nonZero = segments.filter(s => s.share > 0);
  if (!nonZero.length) return '';
  const gap = nonZero.length > 1 ? 3 : 0;
  const usable = width - gap * (nonZero.length - 1);
  const minW = Math.min(10, usable / nonZero.length);
  const rawWidths = nonZero.map(s => Math.max(minW, (s.share / 100) * usable));
  const rawSum = rawWidths.reduce((a, b) => a + b, 0);
  const widths = rawWidths.map(w => (w / rawSum) * usable);
  let cursor = x;
  const parts: string[] = [];
  for (let i = 0; i < nonZero.length; i++) {
    const w = Math.max(2, widths[i]);
    parts.push(`<rect x="${cursor.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="${height}" rx="${Math.round(height / 2)}" fill="${nonZero[i].color}"/>`);
    cursor += w + gap;
  }
  return parts.join('');
}

function renderEmblem(cx: number, cy: number, p: ThemePalette): string {
  if (p.kind === 'editorial') {
    return (
      `<rect x="${cx - 14}" y="${cy - 14}" width="28" height="28" rx="4" fill="none" stroke="${p.cardStroke}" stroke-width="1.8"/>` +
      `<path d="M ${cx} ${cy - 8} L ${cx + 7} ${cy} L ${cx} ${cy + 8} L ${cx - 7} ${cy} Z" fill="${p.accent}"/>`
    );
  }
  const stroke = p.kind === 'aurora' ? '#5EEAD4' : '#38BDF8';
  const fill = p.kind === 'aurora' ? '#A78BFA' : '#38BDF8';
  return (
    `<circle cx="${cx}" cy="${cy}" r="15" fill="${p.panelBg}" stroke="${stroke}" stroke-width="1.4"/>` +
    `<path d="M ${cx} ${cy - 9} L ${cx + 7.5} ${cy} L ${cx} ${cy + 9} L ${cx - 7.5} ${cy} Z" fill="${fill}" fill-opacity="0.28" stroke="${stroke}" stroke-width="1.3"/>` +
    `<circle cx="${cx}" cy="${cy}" r="2.2" fill="${stroke}"/>`
  );
}

function renderPortraitOrEngineering(
  profile: AnnualProfile,
  copy: AnnualReviewCopy,
  options: AnnualCardOptions,
  locale: string,
): string {
  const p = PALETTES[options.theme];
  const isEngineering = options.layout === 'engineering';
  const width = 640;
  const height = 876;
  const left = 44;
  const right = width - 44;
  const contentW = right - left;
  const parts: string[] = [];

  // 1. Header
  const scopePillText = isEngineering
    ? copy.noSpendBadge
    : profile.yearToDate
      ? `${copy.localBadge} · ${copy.yearToDate}`
      : copy.localBadge;
  const headerTitle = isEngineering ? copy.engineeringTitle : copy.title;

  if (p.kind === 'editorial') {
    parts.push(
      `<text x="${left}" y="96" font-family="${p.displayFont}" font-size="56" font-weight="700" fill="${p.textPrimary}">${profile.year}</text>`,
      `<text x="${right}" y="66" font-family="${p.monoFont}" font-size="13" font-weight="700" text-anchor="end" letter-spacing="1.2" fill="${p.textPrimary}">${xml(fitText(headerTitle.toUpperCase(), 26))}</text>`,
      `<text x="${right}" y="88" font-family="${p.monoFont}" font-size="11.5" font-weight="500" text-anchor="end" letter-spacing="0.8" fill="${p.textSecondary}">${xml(fitText(scopePillText.toUpperCase(), 28))}</text>`,
      `<line x1="${left}" y1="116" x2="${right}" y2="116" stroke="${p.strongDivider}" stroke-width="2.5"/>`,
    );
  } else if (p.kind === 'aurora') {
    const yearPill = renderPill(left, 44, `${profile.year} · ${fitText(headerTitle, 22)}`, '#1D2752', '#394D8F', '#E0E7FF', p.monoFont, 11.5, 26);
    const rightPillText = fitText(scopePillText, 22);
    const rightPillW = Math.max(76, Math.ceil(approxWidth(rightPillText) * 11 + 22));
    const rightPill = renderPill(right - rightPillW, 44, rightPillText, '#113040', '#2DD4BF', '#99F6E4', p.monoFont, 11, 26);
    parts.push(
      yearPill.svg,
      rightPill.svg,
      `<text x="${left}" y="114" font-family="${p.displayFont}" font-size="34" font-weight="700" fill="url(#ccu-title-grad)">${xml(fitText(isEngineering ? copy.engineeringTagline : copy.tagline, 30))}</text>`,
    );
  } else {
    const pillText = fitText(scopePillText.toUpperCase(), 24);
    const pillW = Math.max(88, Math.ceil(approxWidth(pillText) * 10.5 + 20));
    const rightPill = renderPill(right - pillW, 50, pillText, '#111B2B', '#273852', '#94A3B8', p.monoFont, 10.5, 25);
    parts.push(
      `<text x="${left}" y="70" font-family="${p.monoFont}" font-size="22" font-weight="700" fill="${p.accent}">${profile.year}</text>`,
      `<text x="${left + 68}" y="70" font-family="${p.bodyFont}" font-size="20" font-weight="700" letter-spacing="0.8" fill="${p.textPrimary}">${xml(fitText(headerTitle.toUpperCase(), 24))}</text>`,
      rightPill.svg,
      `<line x1="${left}" y1="98" x2="${right}" y2="98" stroke="${p.divider}" stroke-width="1"/>`,
    );
  }

  // 2. Hero KPI Row (2 columns)
  const kpiTop = p.kind === 'aurora' ? 136 : p.kind === 'editorial' ? 134 : 118;
  const kpiH = 148;
  const colGap = 16;
  const colW = (contentW - colGap) / 2;
  const showEst = !isEngineering && options.showEstimate && profile.totalEstimateUSD !== null;

  let leftHeroVal: string;
  let leftHeroLabel: string;
  let leftChipText: string;
  let rightHeroVal: string;
  let rightHeroLabel: string;
  let rightSubNote: string;
  let rightValColor = p.textPrimary;

  if (isEngineering) {
    if (profile.overallCacheHitRate !== null) {
      leftHeroVal = `${Math.round(profile.overallCacheHitRate * 100)}%`;
      leftHeroLabel = copy.cacheEfficiency;
      leftChipText = `${formatAnnualTokens(profile.totalCachedTokens)} ${copy.cachedInput}`;
    } else {
      leftHeroVal = `${profile.activeDays}`;
      leftHeroLabel = copy.activeDays;
      leftChipText = `${profile.longestStreak}d ${copy.bestStreak}`;
    }
    rightHeroVal = formatAnnualTokens(profile.totalProcessedTokens);
    rightHeroLabel = copy.tokensProcessed;
    rightSubNote = `${copy.outputTokens} ${formatAnnualTokens(profile.totalOutputTokens)} · ${copy.freshInput} ${formatAnnualTokens(profile.totalFreshTokens)}`;
  } else {
    leftHeroVal = formatAnnualTokens(profile.totalProcessedTokens);
    leftHeroLabel = copy.tokensProcessed;
    leftChipText = profile.overallCacheHitRate !== null
      ? `${Math.round(profile.overallCacheHitRate * 100)}% ${copy.cacheHit}`
      : `${profile.activeDays} ${copy.activeDays}`;
    if (showEst) {
      rightHeroVal = formatAnnualCurrency(profile.totalEstimateUSD!, profile.currencyCode, locale);
      rightHeroLabel = copy.apiEquivalentEst;
      rightSubNote = profile.estimateCoverage === 'partial'
        ? `${copy.estimateNotBilled} · ${copy.partialPricing}`
        : copy.estimateNotBilled;
      rightValColor = p.estimateColor;
    } else {
      rightHeroVal = `${profile.activeDays}`;
      rightHeroLabel = copy.activeDays;
      rightSubNote = `${profile.activeMonths} ${copy.activeMonths} · ${profile.longestStreak}d ${copy.bestStreak}`;
      rightValColor = p.accent;
    }
  }

  const drawHeroBox = (x: number, isRight: boolean) => {
    if (p.kind === 'editorial') {
      if (isRight) {
        parts.push(`<line x1="${x - colGap / 2}" y1="${kpiTop + 6}" x2="${x - colGap / 2}" y2="${kpiTop + kpiH - 8}" stroke="${p.divider}" stroke-width="1"/>`);
      }
    } else {
      parts.push(
        `<rect x="${x}" y="${kpiTop}" width="${colW}" height="${kpiH}" rx="${p.panelRadius}" fill="${p.panelBg}" fill-opacity="${p.panelOpacity}" stroke="${p.panelStroke}" stroke-width="1"/>`,
      );
    }
  };
  drawHeroBox(left, false);
  drawHeroBox(left + colW + colGap, true);

  const lx = p.kind === 'editorial' ? left : left + 20;
  const rx = p.kind === 'editorial' ? left + colW + colGap : left + colW + colGap + 20;
  const leftValSize = approxWidth(leftHeroVal) > 7 ? 38 : 48;
  const rightValSize = approxWidth(rightHeroVal) > 9 ? 34 : approxWidth(rightHeroVal) > 7 ? 40 : 48;

  parts.push(
    `<text x="${lx}" y="${kpiTop + 62}" font-family="${p.displayFont}" font-size="${leftValSize}" font-weight="700" fill="${p.textPrimary}">${xml(fitText(leftHeroVal, 11))}</text>`,
    `<text x="${lx}" y="${kpiTop + 90}" font-family="${p.monoFont}" font-size="12" font-weight="600" letter-spacing="0.6" fill="${p.textSecondary}">${xml(fitText(leftHeroLabel.toUpperCase(), 24))}</text>`,
    renderPill(lx, kpiTop + 104, fitText(leftChipText, 24), p.accentBg, p.accentStroke, p.accentText, p.monoFont, 11.5, 25).svg,
    `<text x="${rx}" y="${kpiTop + 62}" font-family="${p.displayFont}" font-size="${rightValSize}" font-weight="700" fill="${rightValColor}">${xml(fitText(rightHeroVal, 13))}</text>`,
    `<text x="${rx}" y="${kpiTop + 90}" font-family="${p.monoFont}" font-size="12" font-weight="600" letter-spacing="0.6" fill="${p.textSecondary}">${xml(fitText(rightHeroLabel.toUpperCase(), 24))}</text>`,
    `<text x="${rx}" y="${kpiTop + 118}" font-family="${p.bodyFont}" font-size="12" fill="${p.textMuted}">${xml(fitText(rightSubNote, 30))}</text>`,
  );

  if (p.kind === 'editorial') {
    parts.push(`<line x1="${left}" y1="${kpiTop + kpiH + 6}" x2="${right}" y2="${kpiTop + kpiH + 6}" stroke="${p.divider}" stroke-width="1"/>`);
  }

  // 3. 12-Month Rhythm Strip
  const rhythmTop = kpiTop + kpiH + 20;
  const rhythmH = 194;
  if (p.kind !== 'editorial') {
    parts.push(
      `<rect x="${left}" y="${rhythmTop}" width="${contentW}" height="${rhythmH}" rx="${p.panelRadius}" fill="${p.panelBg}" fill-opacity="${p.panelOpacity}" stroke="${p.panelStroke}" stroke-width="1"/>`,
    );
  }
  const rhythmPad = p.kind === 'editorial' ? 0 : 20;
  const rLeft = left + rhythmPad;
  const rRight = right - rhythmPad;
  const rInnerW = rRight - rLeft;

  const statBits: string[] = [
    `${profile.activeDays} ${copy.activeDays}`,
    `${profile.activeMonths} ${copy.activeMonths}`,
  ];
  if (profile.longestStreak >= 2) statBits.push(`${profile.longestStreak}d ${copy.bestStreak}`);
  if (profile.multiToolDays !== null && profile.multiToolDays > 0) {
    statBits.push(`${profile.multiToolDays} ${copy.sameDayShort}`);
  }
  parts.push(
    `<text x="${rLeft}" y="${rhythmTop + 30}" font-family="${p.bodyFont}" font-size="14" font-weight="600" fill="${p.textPrimary}">${xml(fitText(statBits.join(' · '), 56))}</text>`,
  );

  const ticks = monthTicks(locale);
  const maxBarVal = Math.max(1, ...profile.monthlyActiveDays);
  const showPeaks = options.showPeakMonths && profile.peakMonths.length > 0;
  const peakSet = new Set(showPeaks ? profile.peakMonths : []);
  const chartBaseY = rhythmTop + 152;
  const chartMaxH = 82;
  const barSlot = rInnerW / 12;
  const barW = Math.min(28, Math.max(14, Math.floor(barSlot * 0.56)));

  for (let i = 0; i < 12; i++) {
    const val = profile.monthlyActiveDays[i] ?? 0;
    const isPeak = peakSet.has(i + 1) && val > 0;
    const bx = rLeft + i * barSlot + (barSlot - barW) / 2;
    const bh = val > 0 ? Math.max(8, Math.round((val / maxBarVal) * chartMaxH)) : 4;
    const by = chartBaseY - bh;
    const fill = val === 0 ? p.divider : isPeak ? p.barPeak : p.barIdle;
    parts.push(
      `<rect x="${bx.toFixed(1)}" y="${by}" width="${barW}" height="${bh}" rx="${Math.min(5, Math.floor(barW / 3))}" fill="${fill}"${val === 0 ? ' fill-opacity="0.45"' : ''}/>`,
      `<text x="${(bx + barW / 2).toFixed(1)}" y="${chartBaseY + 20}" font-family="${p.monoFont}" font-size="11.5" font-weight="${isPeak ? '700' : '500'}" text-anchor="middle" fill="${isPeak ? p.accent : p.textMuted}">${xml(ticks[i])}</text>`,
    );
  }
  if (showPeaks && profile.peakMonths.length > 0) {
    const isCjk = /^(?:zh|ja|ko)/i.test(locale);
    const monthsText = formatPeakMonths(profile.peakMonths, locale);
    const peakLabel = `${isCjk ? monthsText : monthsText.toUpperCase()} · ${profile.peakMonthDays}d`;
    const pillW = Math.max(72, Math.ceil(approxWidth(peakLabel) * 11 + 20));
    // Anchor directly over the bar for a single unique peak; right-align cleanly when multiple months tie.
    const pillX = profile.peakMonths.length === 1
      ? Math.max(rLeft, Math.min(rRight - pillW, rLeft + (profile.peakMonths[0] - 0.5) * barSlot - pillW / 2))
      : rRight - pillW;
    parts.push(
      renderPill(
        pillX,
        rhythmTop + 42,
        peakLabel,
        p.kind === 'editorial' ? '#FBF9F4' : p.accentBg,
        p.kind === 'editorial' ? p.accent : p.accentStroke,
        p.kind === 'editorial' ? p.accent : p.accentText,
        p.monoFont,
        11,
        22,
      ).svg,
    );
  }
  if (p.kind === 'editorial') {
    parts.push(`<line x1="${left}" y1="${rhythmTop + rhythmH + 4}" x2="${right}" y2="${rhythmTop + rhythmH + 4}" stroke="${p.divider}" stroke-width="1"/>`);
  }

  // 4. Two-column Plugin Depth Row (Tool Split + Model Journey / Engineering Breakdown)
  const midTop = rhythmTop + rhythmH + 18;
  const midH = 164;
  const leftBoxX = left;
  const rightBoxX = left + colW + colGap;

  if (p.kind === 'editorial') {
    parts.push(
      `<line x1="${rightBoxX - colGap / 2}" y1="${midTop + 6}" x2="${rightBoxX - colGap / 2}" y2="${midTop + midH - 8}" stroke="${p.divider}" stroke-width="1"/>`,
      `<line x1="${left}" y1="${midTop + midH + 4}" x2="${right}" y2="${midTop + midH + 4}" stroke="${p.divider}" stroke-width="1"/>`,
    );
  } else {
    parts.push(
      `<rect x="${leftBoxX}" y="${midTop}" width="${colW}" height="${midH}" rx="${p.panelRadius}" fill="${p.panelBg}" fill-opacity="${p.panelOpacity}" stroke="${p.panelStroke}" stroke-width="1"/>`,
      `<rect x="${rightBoxX}" y="${midTop}" width="${colW}" height="${midH}" rx="${p.panelRadius}" fill="${p.panelBg}" fill-opacity="${p.panelOpacity}" stroke="${p.panelStroke}" stroke-width="1"/>`,
    );
  }

  const pad = p.kind === 'editorial' ? 4 : 18;
  const leftInnerRight = leftBoxX + colW - (p.kind === 'editorial' ? 12 : pad);
  const boxInnerW = leftInnerRight - (leftBoxX + pad);

  // Left box: Tool Split (or Token Composition if single-provider or tools hidden)
  const showTools = options.showToolsAndModels && profile.providers.length > 0;
  if (showTools && profile.providers.length >= 2) {
    parts.push(
      `<text x="${leftBoxX + pad}" y="${midTop + 28}" font-family="${p.monoFont}" font-size="11.5" font-weight="700" letter-spacing="0.8" fill="${p.textSecondary}">${xml(fitText(copy.toolSplit.toUpperCase(), 24))}</text>`,
      renderSegmentedBar(
        leftBoxX + pad,
        midTop + 42,
        boxInnerW,
        12,
        profile.providers.map(pr => ({ color: p.providerColors[pr.provider], share: pr.sharePercent })),
      ),
    );
    let ly = midTop + 76;
    for (const pr of profile.providers.slice(0, 3)) {
      const rightMeta = isEngineering && pr.cacheHitRate !== null
        ? `${pr.sharePercent}% · ${Math.round(pr.cacheHitRate * 100)}% ${copy.cacheShort}`
        : `${pr.sharePercent}%`;
      parts.push(
        `<circle cx="${leftBoxX + pad + 5}" cy="${ly - 4}" r="4.5" fill="${p.providerColors[pr.provider]}"/>`,
        `<text x="${leftBoxX + pad + 16}" y="${ly}" font-family="${p.bodyFont}" font-size="13" font-weight="600" fill="${p.textPrimary}">${xml(providerDisplayName(pr.provider))}</text>`,
        `<text x="${leftInnerRight}" y="${ly}" font-family="${p.monoFont}" font-size="12.5" font-weight="600" text-anchor="end" fill="${p.textSecondary}">${xml(fitText(rightMeta, 16))}</text>`,
      );
      ly += 27;
    }
  } else {
    // Single provider or tools hidden: show Token Composition (Cached / Fresh / Output)
    const compRaw = [
      { label: copy.cachedInput, val: profile.totalCachedTokens, color: p.accent },
      { label: copy.freshInput, val: profile.totalFreshTokens, color: p.providerColors.claude },
      { label: copy.outputTokens, val: profile.totalOutputTokens, color: p.providerColors.antigravity },
    ].filter(item => item.val > 0);
    const compSum = compRaw.reduce((a, b) => a + b.val, 0) || 1;
    parts.push(
      `<text x="${leftBoxX + pad}" y="${midTop + 28}" font-family="${p.monoFont}" font-size="11.5" font-weight="700" letter-spacing="0.8" fill="${p.textSecondary}">${xml(fitText(copy.tokenComposition.toUpperCase(), 24))}</text>`,
      renderSegmentedBar(
        leftBoxX + pad,
        midTop + 42,
        boxInnerW,
        12,
        compRaw.map(item => ({ color: item.color, share: (item.val / compSum) * 100 })),
      ),
    );
    let ly = midTop + 76;
    for (const item of compRaw.slice(0, 3)) {
      const pct = Math.round((item.val / compSum) * 100);
      parts.push(
        `<circle cx="${leftBoxX + pad + 5}" cy="${ly - 4}" r="4.5" fill="${item.color}"/>`,
        `<text x="${leftBoxX + pad + 16}" y="${ly}" font-family="${p.bodyFont}" font-size="13" font-weight="600" fill="${p.textPrimary}">${xml(fitText(item.label, 14))}</text>`,
        `<text x="${leftInnerRight}" y="${ly}" font-family="${p.monoFont}" font-size="12.5" font-weight="600" text-anchor="end" fill="${p.textSecondary}">${formatAnnualTokens(item.val)} · ${pct}%</text>`,
      );
      ly += 27;
    }
  }

  // Right box: Engineering shows Effort/Subagents + Model Shift; Portrait shows Model Journey (with Top Models / Effort fallback)
  const rxPad = rightBoxX + (p.kind === 'editorial' ? 12 : pad);
  const rxRight = rightBoxX + colW - pad;
  const rightInnerW = rxRight - rxPad;
  if (isEngineering && (profile.codexEfforts.length > 0 || profile.codexSubagentShare !== null)) {
    parts.push(
      `<text x="${rxPad}" y="${midTop + 28}" font-family="${p.monoFont}" font-size="11.5" font-weight="700" letter-spacing="0.8" fill="${p.textSecondary}">${xml(fitText(copy.workflowDepth.toUpperCase(), 24))}</text>`,
    );
    let ry = midTop + 56;
    if (profile.codexEfforts.length > 0) {
      for (const eff of profile.codexEfforts.slice(0, 3)) {
        const barMaxW = Math.max(40, rightInnerW - 108);
        const effW = Math.max(4, Math.round((eff.sharePercent / 100) * barMaxW));
        parts.push(
          `<text x="${rxPad}" y="${ry}" font-family="${p.monoFont}" font-size="12" font-weight="600" fill="${p.textPrimary}">${xml(eff.key.toUpperCase())}</text>`,
          `<rect x="${rxPad + 58}" y="${ry - 9}" width="${barMaxW}" height="8" rx="4" fill="${p.divider}"/>`,
          `<rect x="${rxPad + 58}" y="${ry - 9}" width="${effW}" height="8" rx="4" fill="${p.accent}"/>`,
          `<text x="${rxRight}" y="${ry}" font-family="${p.monoFont}" font-size="12" text-anchor="end" fill="${p.textSecondary}">${eff.sharePercent}%</text>`,
        );
        ry += 27;
      }
    }
    if (profile.codexSubagentShare !== null && ry <= midTop + 148) {
      parts.push(
        `<text x="${rxPad}" y="${ry + 4}" font-family="${p.bodyFont}" font-size="12.5" fill="${p.textSecondary}">${xml(fitText(copy.subagentShare, 18))}</text>`,
        `<text x="${rxRight}" y="${ry + 4}" font-family="${p.monoFont}" font-size="13" font-weight="700" text-anchor="end" fill="${p.accent}">${Math.round(profile.codexSubagentShare * 100)}%</text>`,
      );
    }
  } else if (showTools && (profile.modelShifts.length > 0 || profile.topModels.length > 0)) {
    const heading = profile.modelShifts.length > 0 ? copy.modelJourney : copy.topModels;
    parts.push(
      `<text x="${rxPad}" y="${midTop + 28}" font-family="${p.monoFont}" font-size="11.5" font-weight="700" letter-spacing="0.8" fill="${p.textSecondary}">${xml(fitText(heading.toUpperCase(), 24))}</text>`,
    );
    let ry = midTop + 62;
    const rows = profile.modelShifts.length > 0
      ? profile.modelShifts.slice(0, 3).map(s => ({
          provider: s.provider,
          value: `${s.firstHalf} → ${s.secondHalf}`,
        }))
      : profile.topModels.slice(0, 3).map(m => ({
          provider: m.provider,
          value: m.label,
        }));
    for (const row of rows) {
      parts.push(
        `<circle cx="${rxPad + 5}" cy="${ry - 4}" r="4.5" fill="${p.providerColors[row.provider]}"/>`,
        `<text x="${rxPad + 16}" y="${ry}" font-family="${p.bodyFont}" font-size="12.5" font-weight="600" fill="${p.textSecondary}">${xml(providerDisplayName(row.provider))}</text>`,
        `<text x="${rxRight}" y="${ry}" font-family="${p.monoFont}" font-size="12.5" font-weight="600" text-anchor="end" fill="${p.textPrimary}">${xml(fitText(row.value, 18))}</text>`,
      );
      ry += 30;
    }
  } else {
    parts.push(
      `<text x="${rxPad}" y="${midTop + 28}" font-family="${p.monoFont}" font-size="11.5" font-weight="700" letter-spacing="0.8" fill="${p.textSecondary}">${xml(fitText(copy.cadenceHighlights.toUpperCase(), 24))}</text>`,
      `<text x="${rxPad}" y="${midTop + 68}" font-family="${p.bodyFont}" font-size="13" fill="${p.textSecondary}">${xml(fitText(copy.bestStreak, 16))}</text>`,
      `<text x="${rxRight}" y="${midTop + 68}" font-family="${p.monoFont}" font-size="14" font-weight="700" text-anchor="end" fill="${p.textPrimary}">${profile.longestStreak}d</text>`,
      `<text x="${rxPad}" y="${midTop + 102}" font-family="${p.bodyFont}" font-size="13" fill="${p.textSecondary}">${xml(fitText(copy.activeMonths, 16))}</text>`,
      `<text x="${rxRight}" y="${midTop + 102}" font-family="${p.monoFont}" font-size="14" font-weight="700" text-anchor="end" fill="${p.textPrimary}">${profile.activeMonths}/12</text>`,
    );
  }

  // 5. Pattern Archetype + Milestones Banner
  const badgeTop = midTop + midH + 18;
  const badgeH = 74;
  const badgeStroke = p.kind === 'aurora' ? 'url(#ccu-badge-stroke)' : p.panelStroke;
  if (p.kind === 'editorial') {
    parts.push(
      `<rect x="${left}" y="${badgeTop + 10}" width="${contentW}" height="${badgeH - 12}" rx="6" fill="none" stroke="${p.cardStroke}" stroke-width="1.6"/>`,
    );
  } else {
    parts.push(
      `<rect x="${left}" y="${badgeTop}" width="${contentW}" height="${badgeH}" rx="${p.panelRadius}" fill="${p.panelBg}" fill-opacity="${p.panelOpacity}" stroke="${badgeStroke}" stroke-width="${p.kind === 'aurora' ? '1.6' : '1'}"/>`,
    );
  }
  const emblemX = left + 34;
  const emblemY = badgeTop + (p.kind === 'editorial' ? 41 : 37);
  parts.push(renderEmblem(emblemX, emblemY, p));

  const titleX = left + 62;
  const showMilestones = options.showMilestones && profile.milestonesCount > 0;
  const milestoneText = `${profile.milestonesCount} ${copy.milestones}`;
  const milestoneW = showMilestones ? Math.max(76, Math.ceil(approxWidth(milestoneText) * 11 + 22)) : 0;
  const maxPatternChars = showMilestones ? 26 : 38;
  const patternName = archetypeTitle(profile.archetype, copy);
  const patternSub = archetypeSubtitle(profile, copy, showTools);

  parts.push(
    `<text x="${titleX}" y="${emblemY - 4}" font-family="${p.monoFont}" font-size="14.5" font-weight="700" letter-spacing="0.6" fill="${p.textPrimary}">${xml(fitText(patternName.toUpperCase(), maxPatternChars))}</text>`,
    `<text x="${titleX}" y="${emblemY + 16}" font-family="${p.bodyFont}" font-size="12" fill="${p.textSecondary}">${xml(fitText(patternSub, maxPatternChars + 10))}</text>`,
  );
  if (showMilestones) {
    parts.push(
      renderPill(
        right - milestoneW - 14,
        emblemY - 12,
        fitText(milestoneText, 18),
        p.accentBg,
        p.accentStroke,
        p.accentText,
        p.monoFont,
        11,
        24,
      ).svg,
    );
  }

  // 6. Footer (Attribution + Coverage Note)
  const footerY = height - 42;
  parts.push(`<line x1="${left}" y1="${footerY - 22}" x2="${right}" y2="${footerY - 22}" stroke="${p.divider}" stroke-width="1"/>`);
  const leftFooter = options.showAttribution ? copy.creditLine : copy.local;
  const rightFooter = profile.coverage === 'partial' ? copy.partial : copy.localShort;
  parts.push(
    `<text x="${left}" y="${footerY}" font-family="${p.bodyFont}" font-size="11.5" fill="${p.textMuted}">${xml(fitText(leftFooter, 52))}</text>`,
    `<text x="${right}" y="${footerY}" font-family="${p.monoFont}" font-size="11" text-anchor="end" fill="${profile.coverage === 'partial' ? p.accent : p.textMuted}">${xml(fitText(rightFooter, 24))}</text>`,
  );

  const desc = [
    `${profile.year} ${headerTitle}`,
    `${formatAnnualTokens(profile.totalProcessedTokens)} ${copy.tokensProcessed}`,
    `${profile.activeDays} ${copy.activeDays}`,
    patternName,
  ].join(' · ');

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" role="img" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<title>${xml(`${profile.year} · ${headerTitle}`)}</title>` +
    `<desc>${xml(desc)}</desc>` +
    renderBackgroundDefs(p, width, height) +
    parts.join('') +
    '</svg>'
  );
}

function renderGitHubBanner(
  profile: AnnualProfile,
  copy: AnnualReviewCopy,
  options: AnnualCardOptions,
  locale: string,
): string {
  const p = PALETTES[options.theme];
  const width = 960;
  const height = 520;
  const left = 40;
  const right = width - 40;
  const parts: string[] = [];

  // Header strip
  const patternName = archetypeTitle(profile.archetype, copy);
  const patternPillText = fitText(patternName.toUpperCase(), 24);
  const patternPillW = Math.max(96, Math.ceil(approxWidth(patternPillText) * 11 + 24));
  const scopeText = profile.yearToDate ? `${copy.localBadge} · ${copy.yearToDate}` : copy.localBadge;
  const scopeW = Math.max(78, Math.ceil(approxWidth(scopeText) * 10.5 + 20));

  parts.push(
    `<text x="${left}" y="66" font-family="${p.displayFont}" font-size="30" font-weight="700" fill="${p.kind === 'aurora' ? 'url(#ccu-title-grad)' : p.accent}">${profile.year}</text>`,
    `<text x="${left + 86}" y="65" font-family="${p.bodyFont}" font-size="22" font-weight="700" fill="${p.textPrimary}">${xml(fitText(copy.title, 28))}</text>`,
    renderPill(right - patternPillW, 43, patternPillText, p.accentBg, p.accentStroke, p.accentText, p.monoFont, 11, 26).svg,
    renderPill(right - patternPillW - scopeW - 10, 43, fitText(scopeText, 22), p.panelBg, p.panelStroke, p.textSecondary, p.monoFont, 10.5, 26).svg,
    `<line x1="${left}" y1="86" x2="${right}" y2="86" stroke="${p.kind === 'editorial' ? p.strongDivider : p.divider}" stroke-width="${p.kind === 'editorial' ? '2' : '1'}"/>`,
  );

  // Left column (x: 40..360, width: 320) & Right column (x: 380..920, width: 540)
  const colTop = 104;
  const leftW = 320;
  const rightX = left + leftW + 20;
  const rightW = right - rightX;

  // Left Card 1: Hero Token + Cache + Estimate / Days
  const leftCard1H = 196;
  parts.push(
    `<rect x="${left}" y="${colTop}" width="${leftW}" height="${leftCard1H}" rx="${p.panelRadius}" fill="${p.panelBg}" fill-opacity="${p.panelOpacity}" stroke="${p.panelStroke}" stroke-width="1"/>`,
  );
  const tokStr = formatAnnualTokens(profile.totalProcessedTokens);
  parts.push(
    `<text x="${left + 20}" y="${colTop + 56}" font-family="${p.displayFont}" font-size="44" font-weight="700" fill="${p.textPrimary}">${xml(tokStr)}</text>`,
    `<text x="${left + 20}" y="${colTop + 78}" font-family="${p.monoFont}" font-size="11.5" font-weight="600" letter-spacing="0.6" fill="${p.textSecondary}">${xml(fitText(copy.tokensProcessed.toUpperCase(), 26))}</text>`,
  );
  if (profile.overallCacheHitRate !== null) {
    parts.push(
      renderPill(
        left + 20,
        colTop + 90,
        fitText(`${Math.round(profile.overallCacheHitRate * 100)}% ${copy.cacheHit}`, 24),
        p.accentBg,
        p.accentStroke,
        p.accentText,
        p.monoFont,
        11,
        24,
      ).svg,
    );
  }
  parts.push(`<line x1="${left + 20}" y1="${colTop + 128}" x2="${left + leftW - 20}" y2="${colTop + 128}" stroke="${p.divider}" stroke-width="1"/>`);

  const showEst = options.showEstimate && profile.totalEstimateUSD !== null;
  const subLeftVal = showEst
    ? formatAnnualCurrency(profile.totalEstimateUSD!, profile.currencyCode, locale)
    : `${profile.longestStreak}d`;
  const subLeftLabel = showEst ? copy.apiEquivalentShort : copy.bestStreak;
  parts.push(
    `<text x="${left + 20}" y="${colTop + 160}" font-family="${p.displayFont}" font-size="22" font-weight="700" fill="${showEst ? p.estimateColor : p.accent}">${xml(fitText(subLeftVal, 13))}</text>`,
    `<text x="${left + 20}" y="${colTop + 180}" font-family="${p.bodyFont}" font-size="11" fill="${p.textMuted}">${xml(fitText(subLeftLabel, 18))}</text>`,
    `<text x="${left + leftW - 20}" y="${colTop + 160}" font-family="${p.displayFont}" font-size="22" font-weight="700" text-anchor="end" fill="${p.textPrimary}">${profile.activeDays}</text>`,
    `<text x="${left + leftW - 20}" y="${colTop + 180}" font-family="${p.bodyFont}" font-size="11" text-anchor="end" fill="${p.textMuted}">${xml(fitText(copy.activeDays, 18))}</text>`,
  );

  // Left Card 2: Model Journey / Highlights
  const leftCard2Top = colTop + leftCard1H + 14;
  const leftCard2H = 148;
  parts.push(
    `<rect x="${left}" y="${leftCard2Top}" width="${leftW}" height="${leftCard2H}" rx="${p.panelRadius}" fill="${p.panelBg}" fill-opacity="${p.panelOpacity}" stroke="${p.panelStroke}" stroke-width="1"/>`,
  );
  const showTools = options.showToolsAndModels && profile.providers.length > 0;
  if (showTools && (profile.modelShifts.length > 0 || profile.topModels.length > 0)) {
    const title = profile.modelShifts.length > 0 ? copy.modelJourney : copy.topModels;
    parts.push(
      `<text x="${left + 20}" y="${leftCard2Top + 26}" font-family="${p.monoFont}" font-size="11" font-weight="700" letter-spacing="0.8" fill="${p.textSecondary}">${xml(fitText(title.toUpperCase(), 26))}</text>`,
    );
    const rows = profile.modelShifts.length > 0
      ? profile.modelShifts.slice(0, 3).map(s => ({ provider: s.provider, value: `${s.firstHalf} → ${s.secondHalf}` }))
      : profile.topModels.slice(0, 3).map(m => ({ provider: m.provider, value: m.label }));
    let my = leftCard2Top + 56;
    for (const row of rows) {
      parts.push(
        `<circle cx="${left + 25}" cy="${my - 4}" r="4" fill="${p.providerColors[row.provider]}"/>`,
        `<text x="${left + 35}" y="${my}" font-family="${p.bodyFont}" font-size="12.5" font-weight="600" fill="${p.textSecondary}">${xml(providerDisplayName(row.provider))}</text>`,
        `<text x="${left + leftW - 20}" y="${my}" font-family="${p.monoFont}" font-size="12" font-weight="600" text-anchor="end" fill="${p.textPrimary}">${xml(fitText(row.value, 18))}</text>`,
      );
      my += 28;
    }
  } else {
    parts.push(
      `<text x="${left + 20}" y="${leftCard2Top + 26}" font-family="${p.monoFont}" font-size="11" font-weight="700" letter-spacing="0.8" fill="${p.textSecondary}">${xml(fitText(copy.cadenceHighlights.toUpperCase(), 26))}</text>`,
      `<text x="${left + 20}" y="${leftCard2Top + 62}" font-family="${p.bodyFont}" font-size="13" fill="${p.textSecondary}">${xml(fitText(copy.activeMonths, 18))}</text>`,
      `<text x="${left + leftW - 20}" y="${leftCard2Top + 62}" font-family="${p.monoFont}" font-size="14" font-weight="700" text-anchor="end" fill="${p.textPrimary}">${profile.activeMonths} / 12</text>`,
      `<text x="${left + 20}" y="${leftCard2Top + 96}" font-family="${p.bodyFont}" font-size="13" fill="${p.textSecondary}">${xml(fitText(copy.bestStreak, 18))}</text>`,
      `<text x="${left + leftW - 20}" y="${leftCard2Top + 96}" font-family="${p.monoFont}" font-size="14" font-weight="700" text-anchor="end" fill="${p.textPrimary}">${profile.longestStreak}d</text>`,
    );
  }

  // Right Card 1: 52-Week Annual Mini-Heatmap (balanced cell proportions, zero dead void)
  const heatCardH = 196;
  parts.push(
    `<rect x="${rightX}" y="${colTop}" width="${rightW}" height="${heatCardH}" rx="${p.panelRadius}" fill="${p.panelBg}" fill-opacity="${p.panelOpacity}" stroke="${p.panelStroke}" stroke-width="1"/>`,
  );
  const heatTitle = `${profile.year} ${copy.activityHeatmap}`;
  const heatRightMeta = options.showPeakMonths && profile.peakMonths.length > 0
    ? `${copy.peakMonths}: ${formatPeakMonths(profile.peakMonths, locale)} (${profile.peakMonthDays}d)`
    : `${profile.activeMonths} ${copy.activeMonths}`;
  parts.push(
    `<text x="${rightX + 20}" y="${colTop + 28}" font-family="${p.monoFont}" font-size="11.5" font-weight="700" letter-spacing="0.8" fill="${p.textSecondary}">${xml(fitText(heatTitle.toUpperCase(), 32))}</text>`,
    `<text x="${rightX + rightW - 20}" y="${colTop + 28}" font-family="${p.monoFont}" font-size="11" text-anchor="end" fill="${p.accent}">${xml(fitText(heatRightMeta, 30))}</text>`,
  );

  // Calendar grid (53 cols x 7 rows) — fill full horizontal width with crisp 11px row pitch
  const gridLeft = rightX + 20;
  const gridTop = colTop + 62;
  const gridAvailW = rightW - 40;
  const weeks = Math.max(52, profile.heatmapWeeks);
  const colStep = gridAvailW / weeks;
  const rowStep = 12;
  const cellW = Math.max(5.5, colStep - 1.8);
  const cellH = 9.5;
  const gridOffsetX = gridLeft;

  // Month tick labels along top of heatmap
  const ticks = monthTicks(locale);
  const jan1Dow = new Date(Date.UTC(profile.year, 0, 1)).getUTCDay();
  for (let m = 0; m < 12; m++) {
    const dayOfYear = Math.round((Date.UTC(profile.year, m, 1) - Date.UTC(profile.year, 0, 1)) / 86_400_000);
    const weekIdx = Math.floor((jan1Dow + dayOfYear) / 7);
    const mx = gridOffsetX + weekIdx * colStep;
    parts.push(
      `<text x="${mx.toFixed(1)}" y="${gridTop - 10}" font-family="${p.monoFont}" font-size="10.5" fill="${p.textMuted}">${xml(ticks[m])}</text>`,
    );
  }
  for (const cell of profile.heatmapCells) {
    const cx = gridOffsetX + cell.week * colStep;
    const cy = gridTop + cell.dayOfWeek * rowStep;
    parts.push(
      `<rect x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" width="${cellW.toFixed(1)}" height="${cellH.toFixed(1)}" rx="2" fill="${p.heatmap[cell.level]}"/>`,
    );
  }

  // Heatmap legend bottom-right
  const legendY = colTop + heatCardH - 22;
  const legendStart = rightX + rightW - 146;
  parts.push(
    `<text x="${gridLeft}" y="${legendY + 7}" font-family="${p.bodyFont}" font-size="11.5" fill="${p.textMuted}">${xml(fitText(archetypeSubtitle(profile, copy, showTools), 44))}</text>`,
    `<text x="${legendStart - 6}" y="${legendY + 7}" font-family="${p.monoFont}" font-size="10.5" text-anchor="end" fill="${p.textMuted}">${xml(copy.heatmapLess)}</text>`,
  );
  for (let lv = 0; lv < 5; lv++) {
    parts.push(
      `<rect x="${legendStart + lv * 14}" y="${legendY - 2}" width="10" height="10" rx="2" fill="${p.heatmap[lv]}"/>`,
    );
  }
  parts.push(
    `<text x="${legendStart + 76}" y="${legendY + 7}" font-family="${p.monoFont}" font-size="10.5" fill="${p.textMuted}">${xml(copy.heatmapMore)}</text>`,
  );

  // Right Card 2: Tool Split + Multi-tool / Milestones
  const rightCard2Top = colTop + heatCardH + 14;
  const rightCard2H = 148;
  parts.push(
    `<rect x="${rightX}" y="${rightCard2Top}" width="${rightW}" height="${rightCard2H}" rx="${p.panelRadius}" fill="${p.panelBg}" fill-opacity="${p.panelOpacity}" stroke="${p.panelStroke}" stroke-width="1"/>`,
  );
  if (showTools) {
    parts.push(
      `<text x="${rightX + 20}" y="${rightCard2Top + 26}" font-family="${p.monoFont}" font-size="11.5" font-weight="700" letter-spacing="0.8" fill="${p.textSecondary}">${xml(fitText(copy.toolSplit.toUpperCase(), 28))}</text>`,
      renderSegmentedBar(
        rightX + 20,
        rightCard2Top + 40,
        rightW - 40,
        14,
        profile.providers.map(pr => ({ color: p.providerColors[pr.provider], share: pr.sharePercent })),
      ),
    );
    let px = rightX + 20;
    const py = rightCard2Top + 78;
    for (const pr of profile.providers.slice(0, 3)) {
      const label = `${providerDisplayName(pr.provider)} ${pr.sharePercent}%`;
      parts.push(
        `<circle cx="${px + 5}" cy="${py - 4}" r="4.5" fill="${p.providerColors[pr.provider]}"/>`,
        `<text x="${px + 15}" y="${py}" font-family="${p.bodyFont}" font-size="13" font-weight="600" fill="${p.textPrimary}">${xml(label)}</text>`,
      );
      px += Math.max(125, Math.ceil(approxWidth(label) * 13 + 34));
    }
  } else {
    parts.push(
      `<text x="${rightX + 20}" y="${rightCard2Top + 26}" font-family="${p.monoFont}" font-size="11.5" font-weight="700" letter-spacing="0.8" fill="${p.textSecondary}">${xml(fitText(copy.tokenComposition.toUpperCase(), 28))}</text>`,
    );
    const total = profile.totalProcessedTokens || 1;
    parts.push(
      renderSegmentedBar(rightX + 20, rightCard2Top + 40, rightW - 40, 14, [
        { color: p.accent, share: (profile.totalCachedTokens / total) * 100 },
        { color: p.providerColors.claude, share: (profile.totalFreshTokens / total) * 100 },
        { color: p.providerColors.antigravity, share: (profile.totalOutputTokens / total) * 100 },
      ]),
      `<text x="${rightX + 20}" y="${rightCard2Top + 78}" font-family="${p.monoFont}" font-size="12.5" fill="${p.textPrimary}">${xml(`${copy.cachedInput} ${formatAnnualTokens(profile.totalCachedTokens)} · ${copy.freshInput} ${formatAnnualTokens(profile.totalFreshTokens)} · ${copy.outputTokens} ${formatAnnualTokens(profile.totalOutputTokens)}`)}</text>`,
    );
  }

  // Bottom badges inside Right Card 2
  const metaChips: string[] = [];
  if (profile.multiToolDays !== null && profile.multiToolDays > 0) {
    metaChips.push(`${profile.multiToolDays} ${copy.sameDayShort}`);
  }
  if (profile.codexSubagentShare !== null) {
    metaChips.push(`${Math.round(profile.codexSubagentShare * 100)}% ${copy.subagentShare}`);
  }
  if (options.showMilestones && profile.milestonesCount > 0) {
    metaChips.push(`${profile.milestonesCount} ${copy.milestones}`);
  }
  if (metaChips.length) {
    parts.push(
      `<text x="${rightX + 20}" y="${rightCard2Top + 110}" font-family="${p.monoFont}" font-size="11.5" fill="${p.textSecondary}">${xml(fitText(metaChips.join('  ·  '), 64))}</text>`,
    );
  }

  // Footer
  const footerY = height - 30;
  parts.push(`<line x1="${left}" y1="${footerY - 18}" x2="${right}" y2="${footerY - 18}" stroke="${p.divider}" stroke-width="1"/>`);
  const leftFooter = options.showAttribution ? copy.creditLine : copy.local;
  const rightFooter = [
    showEst ? copy.estimateNotBilled : null,
    profile.coverage === 'partial' ? copy.partial : copy.localShort,
  ].filter(Boolean).join(' · ');
  parts.push(
    `<text x="${left}" y="${footerY}" font-family="${p.bodyFont}" font-size="11.5" fill="${p.textMuted}">${xml(fitText(leftFooter, 64))}</text>`,
    `<text x="${right}" y="${footerY}" font-family="${p.monoFont}" font-size="11" text-anchor="end" fill="${profile.coverage === 'partial' ? p.accent : p.textMuted}">${xml(fitText(rightFooter, 44))}</text>`,
  );

  const desc = [
    `${profile.year} ${copy.title}`,
    `${formatAnnualTokens(profile.totalProcessedTokens)} ${copy.tokensProcessed}`,
    `${profile.activeDays} ${copy.activeDays}`,
    patternName,
  ].join(' · ');

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" role="img" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<title>${xml(`${profile.year} · ${copy.title}`)}</title>` +
    `<desc>${xml(desc)}</desc>` +
    renderBackgroundDefs(p, width, height) +
    parts.join('') +
    '</svg>'
  );
}

/**
 * Render any of the 3 themes x 4 layouts deterministically from the allowlisted
 * AnnualProfile. Anonymous layout delegates straight to the strict renderAnnualCard.
 */
export function renderAnnualShowcaseCard(
  profile: AnnualProfile,
  copy: AnnualReviewCopy,
  options: AnnualCardOptions,
  locale = 'en',
): string {
  if (options.layout === 'anonymous') {
    const anonCard = {
      year: profile.year,
      yearToDate: profile.yearToDate,
      coverage: profile.coverage,
      activeDays: profile.activeDays,
      activeMonths: profile.activeMonths,
      tools: Math.max(1, Math.min(3, profile.providers.length)),
      multiToolDays: profile.multiToolDays,
    };
    const canPeak = options.showPeakMonths && profile.coverage === 'complete' && profile.peakMonths.length > 0;
    return renderAnnualCard(
      anonCard,
      copy,
      canPeak ? { months: profile.peakMonths, locale } : undefined,
    );
  }
  if (options.layout === 'github') {
    return renderGitHubBanner(profile, copy, options, locale);
  }
  return renderPortraitOrEngineering(profile, copy, options, locale);
}
