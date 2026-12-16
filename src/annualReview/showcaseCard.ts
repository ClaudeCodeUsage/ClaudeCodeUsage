import type { AnnualReviewCopy } from '../i18n';
import type { UsageProvider } from '../providers/providerTypes';
import { escapeSvgAttribute as esc } from '../svgEscape';
import { renderAnnualCard } from './card';
import {
  formatAnnualCount,
  formatAnnualCurrency,
  formatAnnualTokens,
  formatPeakDayShort,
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

function shortMonth(month: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' })
    .format(Date.UTC(2026, month - 1, 1));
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

function weekdayTicks(locale: string): string[] {
  if (/^zh/i.test(locale)) return ['一', '二', '三', '四', '五', '六', '日'];
  if (/^ja/i.test(locale)) return ['月', '火', '水', '木', '金', '土', '日'];
  if (/^ko/i.test(locale)) return ['월', '화', '수', '목', '금', '토', '일'];
  const fmt = new Intl.DateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' });
  // 2026-01-05 is Monday UTC.
  return Array.from({ length: 7 }, (_, i) => fmt.format(Date.UTC(2026, 0, 5 + i)));
}

function weekdayShortLabel(monIdx: number, locale: string): string {
  const fmt = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  return fmt.format(Date.UTC(2026, 0, 5 + monIdx));
}

function capitalizeFirst(text: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

function formatSharePct(val: number, total: number): string {
  if (val <= 0 || total <= 0) return '0%';
  const pct = Math.round((val / total) * 100);
  return pct === 0 ? '<1%' : `${pct}%`;
}

function formatTopWeekdays(profile: AnnualProfile, locale: string): string {
  const maxVal = Math.max(...profile.weekdayActiveDays);
  if (maxVal <= 0) return '';
  const tied: number[] = [];
  for (let i = 0; i < 7; i++) {
    if (profile.weekdayActiveDays[i] === maxVal) tied.push(i);
  }
  if (tied.length === 1) return `${weekdayShortLabel(tied[0], locale)} (${maxVal}d)`;
  if (tied.length <= 3) return `${tied.map(i => weekdayShortLabel(i, locale)).join('/')} (${maxVal}d)`;
  return `${maxVal}d max`;
}

function formatExactCount(value: number, locale: string): string {
  if (Math.abs(value) >= 100_000) return formatAnnualTokens(value);
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Math.round(value));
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
      `<radialGradient id="ccu-glow-tr" cx="0.88" cy="0.08" r="0.55">` +
      `<stop offset="0%" stop-color="#22D3EE" stop-opacity="0.22"/><stop offset="50%" stop-color="#38BDF8" stop-opacity="0.06"/><stop offset="100%" stop-color="#0B0F24" stop-opacity="0"/>` +
      `</radialGradient>` +
      `<radialGradient id="ccu-glow-bl" cx="0.14" cy="0.88" r="0.58">` +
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
    `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w}" height="${height}" rx="${Math.round(height / 2)}" fill="${fill}" stroke="${stroke}" stroke-width="1"/>` +
    `<text x="${(x + w / 2).toFixed(1)}" y="${(y + height / 2 + fontSize * 0.35).toFixed(1)}" font-family="${font}" font-size="${fontSize}" font-weight="600" text-anchor="middle" fill="${textColor}">${xml(text)}</text>`;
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
    parts.push(`<rect x="${cursor.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${height}" rx="${Math.round(height / 2)}" fill="${nonZero[i].color}"/>`);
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

function buildWorkflowAgentLines(profile: AnnualProfile, copy: AnnualReviewCopy, locale: string): string[] {
  const lines: string[] = [];
  const codexParts: string[] = [];
  if (profile.codexSubagentShare !== null) {
    codexParts.push(`${copy.subagentShare} ${Math.round(profile.codexSubagentShare * 100)}%`);
  }
  if (profile.codexToolCalls > 0) {
    codexParts.push(`${formatAnnualCount(profile.codexToolCalls, locale)} ${copy.toolCallsLabel}`);
  } else if (profile.codexTaskCompletes > 0) {
    codexParts.push(`${formatAnnualCount(profile.codexTaskCompletes, locale)} ${copy.tasksLabel}`);
  }
  if (codexParts.length) lines.push(codexParts.join(' · '));

  const secondParts: string[] = [];
  if (profile.antigravityTurns > 0) {
    secondParts.push(`${formatAnnualCount(profile.antigravityTurns, locale)} ${copy.turnsLabel}`);
    if (profile.antigravityCheckpoints > 0) {
      secondParts.push(`${formatExactCount(profile.antigravityCheckpoints, locale)} ${copy.checkpointsLabel}`);
    }
  } else if (profile.codexTaskCompletes > 0 && profile.codexToolCalls > 0) {
    secondParts.push(`${formatAnnualCount(profile.codexTaskCompletes, locale)} ${copy.tasksLabel}`);
  }
  if (!secondParts.length && profile.workspaceCount > 0) {
    secondParts.push(`${formatExactCount(profile.workspaceCount, locale)} ${copy.reposLabel}`);
    if (profile.branchCount > 0) {
      secondParts.push(`${formatExactCount(profile.branchCount, locale)} ${copy.branchesLabel}`);
    }
  }
  if (secondParts.length) lines.push(secondParts.join(' · '));
  return lines;
}

function buildModelDisplayRows(profile: AnnualProfile) {
  const shiftMap = new Map(profile.modelShifts.map(s => [s.provider, s]));
  if (profile.modelRoster.length > 0) {
    return profile.modelRoster.slice(0, 3).map(entry => {
      const primary = entry.models[0];
      const runnerUp = entry.models[1];
      const shift = shiftMap.get(entry.provider);
      const sub = shift
        ? `${shift.firstHalf} → ${shift.secondHalf}`
        : runnerUp
          ? `${primary.sharePercent}% · ${runnerUp.label} ${runnerUp.sharePercent}%`
          : `${primary.sharePercent}%`;
      return {
        provider: entry.provider,
        primary: primary.label,
        sub,
        isShift: !!shift,
      };
    });
  }
  return profile.topModels.slice(0, 3).map(m => {
    const shift = shiftMap.get(m.provider);
    return {
      provider: m.provider,
      primary: m.label,
      sub: shift ? `${shift.firstHalf} → ${shift.secondHalf}` : '',
      isShift: !!shift,
    };
  });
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
  const left = 44;
  const right = width - 44;
  const contentW = right - left;
  const colGap = 16;
  const colW = (contentW - colGap) / 2;
  const parts: string[] = [];

  const drawPanel = (x: number, y: number, w: number, h: number) => {
    if (p.kind !== 'editorial') {
      parts.push(
        `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${p.panelRadius}" fill="${p.panelBg}" fill-opacity="${p.panelOpacity}" stroke="${p.panelStroke}" stroke-width="1"/>`,
      );
    }
  };
  const drawEditorialRule = (y: number) => {
    if (p.kind === 'editorial') {
      parts.push(`<line x1="${left}" y1="${y}" x2="${right}" y2="${y}" stroke="${p.divider}" stroke-width="1"/>`);
    }
  };

  // 1. Header
  const scopePillText = isEngineering
    ? copy.noSpendBadge
    : profile.yearToDate
      ? `${copy.localBadge} · ${copy.yearToDate}`
      : copy.localBadge;
  const headerTitle = isEngineering ? copy.engineeringTitle : copy.title;
  let y = 114;

  if (p.kind === 'editorial') {
    parts.push(
      `<text x="${left}" y="92" font-family="${p.displayFont}" font-size="54" font-weight="700" fill="${p.textPrimary}">${profile.year}</text>`,
      `<text x="${right}" y="64" font-family="${p.monoFont}" font-size="13" font-weight="700" text-anchor="end" letter-spacing="1.2" fill="${p.textPrimary}">${xml(fitText(headerTitle.toUpperCase(), 26))}</text>`,
      `<text x="${right}" y="86" font-family="${p.monoFont}" font-size="11.5" font-weight="500" text-anchor="end" letter-spacing="0.8" fill="${p.textSecondary}">${xml(fitText(scopePillText.toUpperCase(), 28))}</text>`,
      `<line x1="${left}" y1="110" x2="${right}" y2="110" stroke="${p.strongDivider}" stroke-width="2.5"/>`,
    );
    y = 126;
  } else if (p.kind === 'aurora') {
    const yearPill = renderPill(left, 42, `${profile.year} · ${fitText(headerTitle, 22)}`, '#1D2752', '#394D8F', '#E0E7FF', p.monoFont, 11.5, 26);
    const rightPillText = fitText(scopePillText, 22);
    const rightPillW = Math.max(76, Math.ceil(approxWidth(rightPillText) * 11 + 22));
    const rightPill = renderPill(right - rightPillW, 42, rightPillText, '#113040', '#2DD4BF', '#99F6E4', p.monoFont, 11, 26);
    parts.push(
      yearPill.svg,
      rightPill.svg,
      `<text x="${left}" y="110" font-family="${p.displayFont}" font-size="32" font-weight="700" fill="url(#ccu-title-grad)">${xml(fitText(isEngineering ? copy.engineeringTagline : copy.tagline, 30))}</text>`,
    );
    y = 130;
  } else {
    const pillText = fitText(scopePillText.toUpperCase(), 24);
    const pillW = Math.max(88, Math.ceil(approxWidth(pillText) * 10.5 + 20));
    const rightPill = renderPill(right - pillW, 48, pillText, '#111B2B', '#273852', '#94A3B8', p.monoFont, 10.5, 25);
    parts.push(
      `<text x="${left}" y="68" font-family="${p.monoFont}" font-size="22" font-weight="700" fill="${p.accent}">${profile.year}</text>`,
      `<text x="${left + 68}" y="68" font-family="${p.bodyFont}" font-size="20" font-weight="700" letter-spacing="0.8" fill="${p.textPrimary}">${xml(fitText(headerTitle.toUpperCase(), 24))}</text>`,
      rightPill.svg,
      `<line x1="${left}" y1="94" x2="${right}" y2="94" stroke="${p.divider}" stroke-width="1"/>`,
    );
    y = 112;
  }

  // 2. Hero KPI Row (2 columns)
  const kpiTop = y;
  const kpiH = 138;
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
    rightSubNote = `${copy.freshInput} ${formatAnnualTokens(profile.totalFreshTokens)} · ${copy.outputTokens} ${formatAnnualTokens(profile.totalOutputTokens)}`;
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

  drawPanel(left, kpiTop, colW, kpiH);
  drawPanel(left + colW + colGap, kpiTop, colW, kpiH);
  if (p.kind === 'editorial') {
    parts.push(`<line x1="${left + colW + colGap / 2}" y1="${kpiTop + 6}" x2="${left + colW + colGap / 2}" y2="${kpiTop + kpiH - 8}" stroke="${p.divider}" stroke-width="1"/>`);
  }

  const lx = p.kind === 'editorial' ? left : left + 18;
  const rx = p.kind === 'editorial' ? left + colW + colGap : left + colW + colGap + 18;
  const leftValSize = approxWidth(leftHeroVal) > 7 ? 36 : 46;
  const rightValSize = approxWidth(rightHeroVal) > 9 ? 32 : approxWidth(rightHeroVal) > 7 ? 38 : 46;

  parts.push(
    `<text x="${lx}" y="${kpiTop + 58}" font-family="${p.displayFont}" font-size="${leftValSize}" font-weight="700" fill="${p.textPrimary}">${xml(fitText(leftHeroVal, 11))}</text>`,
    `<text x="${lx}" y="${kpiTop + 84}" font-family="${p.monoFont}" font-size="11.5" font-weight="600" letter-spacing="0.6" fill="${p.textSecondary}">${xml(fitText(leftHeroLabel.toUpperCase(), 24))}</text>`,
    renderPill(lx, kpiTop + 98, fitText(leftChipText, 24), p.accentBg, p.accentStroke, p.accentText, p.monoFont, 11, 24).svg,
    `<text x="${rx}" y="${kpiTop + 58}" font-family="${p.displayFont}" font-size="${rightValSize}" font-weight="700" fill="${rightValColor}">${xml(fitText(rightHeroVal, 13))}</text>`,
    `<text x="${rx}" y="${kpiTop + 84}" font-family="${p.monoFont}" font-size="11.5" font-weight="600" letter-spacing="0.6" fill="${p.textSecondary}">${xml(fitText(rightHeroLabel.toUpperCase(), 24))}</text>`,
    `<text x="${rx}" y="${kpiTop + 112}" font-family="${p.bodyFont}" font-size="11.5" fill="${p.textMuted}">${xml(fitText(rightSubNote, 30))}</text>`,
  );
  y = kpiTop + kpiH + 14;
  drawEditorialRule(y - 7);

  // 3. Optional Annual Records Strip (4-cell horizontal telemetry)
  if (options.showRecords) {
    const recTop = y;
    const recH = 74;
    const cellGap = 10;
    const cellW = (contentW - cellGap * 3) / 4;
    const peakDateStr = profile.peakDay ? formatPeakDayShort(profile.peakDay.day, locale) : '';

    const cells: { label: string; value: string; sub: string; accent?: boolean }[] = [
      {
        label: copy.activeDays,
        value: `${profile.activeDays}d`,
        sub: `${profile.activeMonths}/12 ${copy.activeMonths}`,
      },
      profile.totalSessions !== null && profile.totalSessions > 0
        ? {
            label: copy.sessionsLabel,
            value: formatExactCount(profile.totalSessions, locale),
            sub: `${formatAnnualTokens(profile.avgTokensPerActiveDay)} / d`,
          }
        : {
            label: copy.dailyAvg,
            value: formatAnnualTokens(profile.avgTokensPerActiveDay),
            sub: copy.tokensProcessed,
          },
      {
        label: copy.bestStreak,
        value: `${profile.longestStreak}d`,
        sub: profile.multiToolDays !== null && profile.multiToolDays > 0
          ? `${profile.multiToolDays} ${copy.sameDayShort}`
          : `${profile.activeMonths} ${copy.activeMonths}`,
      },
      profile.peakDay
        ? {
            label: copy.peakDay,
            value: formatAnnualTokens(profile.peakDay.tokens),
            sub: peakDateStr,
            accent: true,
          }
        : {
            label: copy.dailyAvg,
            value: formatAnnualTokens(profile.avgTokensPerActiveDay),
            sub: `${profile.activeDays}d`,
          },
    ];

    for (let i = 0; i < cells.length; i++) {
      const cx = left + i * (cellW + cellGap);
      const cell = cells[i];
      if (p.kind === 'editorial') {
        if (i > 0) {
          parts.push(`<line x1="${(cx - cellGap / 2).toFixed(1)}" y1="${recTop + 8}" x2="${(cx - cellGap / 2).toFixed(1)}" y2="${recTop + recH - 8}" stroke="${p.divider}" stroke-width="1"/>`);
        }
      } else {
        drawPanel(cx, recTop, cellW, recH);
      }
      const tx = p.kind === 'editorial' ? cx + 4 : cx + 11;
      const valColor = cell.accent ? p.accent : p.textPrimary;
      const valSize = approxWidth(cell.value) > 7 ? 17 : 20;
      parts.push(
        `<text x="${tx.toFixed(1)}" y="${recTop + 20}" font-family="${p.monoFont}" font-size="9.5" font-weight="700" letter-spacing="0.5" fill="${p.textMuted}">${xml(fitText(cell.label.toUpperCase(), 15))}</text>`,
        `<text x="${tx.toFixed(1)}" y="${recTop + 45}" font-family="${p.displayFont}" font-size="${valSize}" font-weight="700" fill="${valColor}">${xml(fitText(cell.value, 10))}</text>`,
        `<text x="${tx.toFixed(1)}" y="${recTop + 63}" font-family="${p.bodyFont}" font-size="10.5" fill="${p.textSecondary}">${xml(fitText(cell.sub, 18))}</text>`,
      );
    }
    y = recTop + recH + 14;
    drawEditorialRule(y - 7);
  }

  // 4. Rhythm Panel (12-Month Bars + Optional Mon-Sun Weekday Cadence)
  const rhythmTop = y;
  const rhythmH = 186;
  drawPanel(left, rhythmTop, contentW, rhythmH);
  const rhythmPad = p.kind === 'editorial' ? 2 : 18;
  const rLeft = left + rhythmPad;
  const rRight = right - rhythmPad;
  const rInnerW = rRight - rLeft;

  const showWeekday = options.showWeekdayCadence;
  const monthAreaW = showWeekday ? Math.floor(rInnerW * 0.625) : rInnerW;
  const monthAreaRight = rLeft + monthAreaW;
  const showPeaks = options.showPeakMonths && profile.peakMonths.length > 0;
  const isCjk = /^(?:zh|ja|ko)/i.test(locale);
  const peakLabel = showPeaks
    ? `${isCjk ? formatPeakMonths(profile.peakMonths, locale) : formatPeakMonths(profile.peakMonths, locale).toUpperCase()} · ${profile.peakMonthDays}d`
    : '';
  const peakPillW = showPeaks ? Math.max(66, Math.ceil(approxWidth(peakLabel) * 10.5 + 18)) : 0;
  const peakPillX = showPeaks ? Math.max(rLeft + 88, monthAreaRight - peakPillW) : monthAreaRight;

  const rhythmTitleBits: string[] = options.showRecords
    ? [copy.rhythm]
    : [`${profile.activeDays} ${copy.activeDays}`, `${profile.activeMonths} ${copy.activeMonths}`];
  if (!options.showRecords && profile.longestStreak >= 2) {
    rhythmTitleBits.push(`${profile.longestStreak}d ${copy.bestStreak}`);
  }
  const availTitlePx = showPeaks ? Math.max(72, peakPillX - rLeft - 10) : monthAreaW;
  const maxRhythmTitleChars = Math.max(10, Math.floor(availTitlePx / 11.2));
  parts.push(
    `<text x="${rLeft}" y="${rhythmTop + 27}" font-family="${p.monoFont}" font-size="11.5" font-weight="700" letter-spacing="0.6" fill="${p.textSecondary}">${xml(fitText(rhythmTitleBits.join(' · ').toUpperCase(), maxRhythmTitleChars))}</text>`,
  );

  const ticks = monthTicks(locale);
  const maxBarVal = Math.max(1, ...profile.monthlyActiveDays);
  const peakSet = new Set(showPeaks ? profile.peakMonths : []);
  const chartBaseY = rhythmTop + 146;
  const chartMaxH = 86;
  const barSlot = monthAreaW / 12;
  const barW = Math.min(26, Math.max(11, Math.floor(barSlot * 0.56)));

  for (let i = 0; i < 12; i++) {
    const val = profile.monthlyActiveDays[i] ?? 0;
    const isPeak = peakSet.has(i + 1) && val > 0;
    const bx = rLeft + i * barSlot + (barSlot - barW) / 2;
    const bh = val > 0 ? Math.max(8, Math.round((val / maxBarVal) * chartMaxH)) : 4;
    const by = chartBaseY - bh;
    const fill = val === 0 ? p.divider : isPeak ? p.barPeak : p.barIdle;
    parts.push(
      `<rect x="${bx.toFixed(1)}" y="${by}" width="${barW}" height="${bh}" rx="${Math.min(5, Math.floor(barW / 3))}" fill="${fill}"${val === 0 ? ' fill-opacity="0.45"' : ''}/>`,
      `<text x="${(bx + barW / 2).toFixed(1)}" y="${chartBaseY + 20}" font-family="${p.monoFont}" font-size="10.5" font-weight="${isPeak ? '700' : '500'}" text-anchor="middle" fill="${isPeak ? p.accent : p.textMuted}">${xml(ticks[i])}</text>`,
    );
  }
  if (showPeaks) {
    parts.push(
      renderPill(
        peakPillX,
        rhythmTop + 12,
        peakLabel,
        p.kind === 'editorial' ? '#FBF9F4' : p.accentBg,
        p.kind === 'editorial' ? p.accent : p.accentStroke,
        p.kind === 'editorial' ? p.accent : p.accentText,
        p.monoFont,
        10.5,
        21,
      ).svg,
    );
  }

  if (showWeekday) {
    const divX = monthAreaRight + 12;
    const wkLeft = divX + 14;
    const wkW = rRight - wkLeft;
    parts.push(
      `<line x1="${divX}" y1="${rhythmTop + 16}" x2="${divX}" y2="${rhythmTop + rhythmH - 16}" stroke="${p.divider}" stroke-width="1"/>`,
      `<text x="${wkLeft}" y="${rhythmTop + 27}" font-family="${p.monoFont}" font-size="11" font-weight="700" letter-spacing="0.6" fill="${p.textSecondary}">${xml(fitText(copy.weekdayPattern.toUpperCase(), 18))}</text>`,
    );
    const wkTicks = weekdayTicks(locale);
    const maxWk = Math.max(1, ...profile.weekdayActiveDays);
    const tiedCount = profile.weekdayActiveDays.filter(v => v === maxWk && v > 0).length;
    const wkSlot = wkW / 7;
    const wkBarW = Math.min(14, Math.max(8, Math.floor(wkSlot * 0.56)));
    const wkBaseY = rhythmTop + 132;
    const wkMaxH = 74;
    for (let d = 0; d < 7; d++) {
      const val = profile.weekdayActiveDays[d] ?? 0;
      const isTop = val > 0 && val === maxWk && tiedCount <= 4;
      const isWeekend = d >= 5;
      const bx = wkLeft + d * wkSlot + (wkSlot - wkBarW) / 2;
      const bh = val > 0 ? Math.max(7, Math.round((val / maxWk) * wkMaxH)) : 4;
      const by = wkBaseY - bh;
      const fill = val === 0 ? p.divider : isTop ? p.barPeak : p.barIdle;
      const opacityAttr = val === 0 ? ' fill-opacity="0.4"' : isWeekend && !isTop ? ' fill-opacity="0.65"' : '';
      parts.push(
        `<rect x="${bx.toFixed(1)}" y="${by}" width="${wkBarW}" height="${bh}" rx="3" fill="${fill}"${opacityAttr}/>`,
        `<text x="${(bx + wkBarW / 2).toFixed(1)}" y="${wkBaseY + 18}" font-family="${p.monoFont}" font-size="10" font-weight="${isTop ? '700' : '500'}" text-anchor="middle" fill="${isTop ? p.accent : p.textMuted}">${xml(wkTicks[d])}</text>`,
      );
    }
    const splitCaption = `${copy.weekdayShort} ${profile.weekdaySharePercent}% · ${copy.weekendShort} ${profile.weekendSharePercent}%`;
    parts.push(
      `<text x="${wkLeft}" y="${rhythmTop + 172}" font-family="${p.monoFont}" font-size="10" fill="${p.textSecondary}">${xml(fitText(splitCaption, 24))}</text>`,
    );
  }
  y = rhythmTop + rhythmH + 14;
  drawEditorialRule(y - 7);

  // 5. Optional Full-Width Three-Provider Scorecard
  const showTools = options.showToolsAndModels && profile.providers.length > 0;
  if (showTools) {
    const scoreTop = y;
    const rows = profile.providers.slice(0, 3);
    const scoreH = 66 + rows.length * 30;
    drawPanel(left, scoreTop, contentW, scoreH);
    const sPad = p.kind === 'editorial' ? 2 : 18;
    const sLeft = left + sPad;
    const sRight = right - sPad;
    const sInnerW = sRight - sLeft;

    const showLastEst = !isEngineering && showEst;
    const colLastX = sRight;
    const colCacheX = sRight - 114;
    const colDaysX = sRight - 176;
    const colTokX = sRight - 234;

    parts.push(
      `<text x="${sLeft}" y="${scoreTop + 26}" font-family="${p.monoFont}" font-size="11.5" font-weight="700" letter-spacing="0.7" fill="${p.textSecondary}">${xml(fitText(copy.providerScorecard.toUpperCase(), 24))}</text>`,
      `<text x="${colTokX}" y="${scoreTop + 26}" font-family="${p.monoFont}" font-size="10" font-weight="600" text-anchor="end" fill="${p.textMuted}">${xml(fitText('TOKENS', 10))}</text>`,
      `<text x="${colDaysX}" y="${scoreTop + 26}" font-family="${p.monoFont}" font-size="10" font-weight="600" text-anchor="end" fill="${p.textMuted}">${xml(fitText(copy.daysShort.toUpperCase(), 8))}</text>`,
      `<text x="${colCacheX}" y="${scoreTop + 26}" font-family="${p.monoFont}" font-size="10" font-weight="600" text-anchor="end" fill="${p.textMuted}">${xml(fitText(copy.cacheShort.toUpperCase(), 8))}</text>`,
      `<text x="${colLastX}" y="${scoreTop + 26}" font-family="${p.monoFont}" font-size="10" font-weight="600" text-anchor="end" fill="${p.textMuted}">${xml(fitText((showLastEst ? copy.estShort : copy.sessionsLabel).toUpperCase(), 12))}</text>`,
      renderSegmentedBar(
        sLeft,
        scoreTop + 37,
        sInnerW,
        10,
        rows.map(pr => ({ color: p.providerColors[pr.provider], share: pr.sharePercent })),
      ),
    );

    let ry = scoreTop + 72;
    for (const pr of rows) {
      const tokText = `${formatAnnualTokens(pr.processedTokens)} (${pr.sharePercent}%)`;
      const daysText = `${pr.activeDays}d`;
      const cacheText = pr.cacheHitRate !== null ? `${Math.round(pr.cacheHitRate * 100)}%` : '—';
      const lastText = showLastEst
        ? (pr.estimateUSD !== null ? formatAnnualCurrency(pr.estimateUSD, profile.currencyCode, locale) : '—')
        : (pr.sessions !== null && pr.sessions > 0 ? formatExactCount(pr.sessions, locale) : '—');
      const lastColor = showLastEst && pr.estimateUSD !== null ? p.estimateColor : p.textSecondary;
      parts.push(
        `<circle cx="${sLeft + 5}" cy="${ry - 4}" r="4.5" fill="${p.providerColors[pr.provider]}"/>`,
        `<text x="${sLeft + 16}" y="${ry}" font-family="${p.bodyFont}" font-size="13" font-weight="600" fill="${p.textPrimary}">${xml(providerDisplayName(pr.provider))}</text>`,
        `<text x="${colTokX}" y="${ry}" font-family="${p.monoFont}" font-size="12" font-weight="600" text-anchor="end" fill="${p.textPrimary}">${xml(tokText)}</text>`,
        `<text x="${colDaysX}" y="${ry}" font-family="${p.monoFont}" font-size="12" text-anchor="end" fill="${p.textSecondary}">${xml(daysText)}</text>`,
        `<text x="${colCacheX}" y="${ry}" font-family="${p.monoFont}" font-size="12" font-weight="600" text-anchor="end" fill="${pr.cacheHitRate !== null && pr.cacheHitRate >= 0.8 ? p.accent : p.textSecondary}">${xml(cacheText)}</text>`,
        `<text x="${colLastX}" y="${ry}" font-family="${p.monoFont}" font-size="12" font-weight="600" text-anchor="end" fill="${lastColor}">${xml(fitText(lastText, 13))}</text>`,
      );
      ry += 30;
    }
    y = scoreTop + scoreH + 14;
    drawEditorialRule(y - 7);
  }

  // 6. Deep Dive Row (Model Roster + Workflow & Agent Depth — 2-col, 1-col, or omitted)
  const modelRows = showTools ? buildModelDisplayRows(profile) : [];
  const showModelsCard = showTools && modelRows.length > 0;
  const showDepthCard = options.showWorkflowDepth;

  if (showModelsCard || showDepthCard) {
    const deepTop = y;
    const bothCards = showModelsCard && showDepthCard;
    const deepH = bothCards ? 206 : showDepthCard ? 168 : 48 + modelRows.length * 42;
    const pad = p.kind === 'editorial' ? 4 : 18;

    const renderModelsInto = (boxX: number, boxW: number) => {
      const mx = boxX + pad;
      const mRight = boxX + boxW - (p.kind === 'editorial' && bothCards ? 12 : pad);
      const heading = profile.modelShifts.length > 0 && !profile.modelRoster.length ? copy.modelJourney : copy.topModels;
      parts.push(
        `<text x="${mx}" y="${deepTop + 26}" font-family="${p.monoFont}" font-size="11.5" font-weight="700" letter-spacing="0.7" fill="${p.textSecondary}">${xml(fitText(heading.toUpperCase(), 24))}</text>`,
      );
      const pitch = bothCards ? 52 : 40;
      let my = deepTop + 56;
      for (const row of modelRows) {
        parts.push(
          `<circle cx="${mx + 5}" cy="${my - 4}" r="4.5" fill="${p.providerColors[row.provider]}"/>`,
          `<text x="${mx + 16}" y="${my}" font-family="${p.bodyFont}" font-size="12.5" font-weight="600" fill="${p.textSecondary}">${xml(providerDisplayName(row.provider))}</text>`,
          `<text x="${mRight}" y="${my}" font-family="${p.monoFont}" font-size="12.5" font-weight="700" text-anchor="end" fill="${p.textPrimary}">${xml(fitText(row.primary, bothCards ? 18 : 30))}</text>`,
        );
        if (row.sub) {
          parts.push(
            `<text x="${mRight}" y="${my + 16}" font-family="${p.monoFont}" font-size="10.5" text-anchor="end" fill="${row.isShift ? p.accent : p.textMuted}">${xml(fitText(row.sub, bothCards ? 28 : 48))}</text>`,
          );
        }
        my += pitch;
      }
    };

    const renderDepthInto = (boxX: number, boxW: number, fullWidth: boolean) => {
      const dx = boxX + (p.kind === 'editorial' && bothCards ? 12 : pad);
      const dRight = boxX + boxW - pad;
      const dInnerW = dRight - dx;
      parts.push(
        `<text x="${dx}" y="${deepTop + 26}" font-family="${p.monoFont}" font-size="11.5" font-weight="700" letter-spacing="0.7" fill="${p.textSecondary}">${xml(fitText(copy.workflowDepth.toUpperCase(), 24))}</text>`,
      );

      const compRaw = [
        { label: capitalizeFirst(copy.cacheShort), val: profile.totalCachedTokens, color: p.accent },
        { label: copy.freshInput, val: profile.totalFreshTokens, color: p.providerColors.claude },
        { label: copy.outputTokens, val: profile.totalOutputTokens, color: p.providerColors.antigravity },
      ].filter(item => item.val > 0);
      const compSum = compRaw.reduce((a, b) => a + b.val, 0) || 1;
      const agentLines = buildWorkflowAgentLines(profile, copy, locale);

      if (fullWidth) {
        // Two internal sub-columns inside full-width depth card.
        const splitX = dx + Math.floor(dInnerW * 0.5) - 10;
        const leftSubW = splitX - dx;
        const rightSubX = splitX + 24;
        const rightSubW = dRight - rightSubX;

        parts.push(
          renderSegmentedBar(dx, deepTop + 40, leftSubW, 9, compRaw.map(c => ({ color: c.color, share: (c.val / compSum) * 100 }))),
        );
        let cy = deepTop + 68;
        for (const item of compRaw.slice(0, 3)) {
          const pctStr = formatSharePct(item.val, compSum);
          parts.push(
            `<circle cx="${dx + 4}" cy="${cy - 4}" r="3.8" fill="${item.color}"/>`,
            `<text x="${dx + 14}" y="${cy}" font-family="${p.bodyFont}" font-size="12" fill="${p.textSecondary}">${xml(fitText(item.label, 14))}</text>`,
            `<text x="${splitX}" y="${cy}" font-family="${p.monoFont}" font-size="11.5" font-weight="600" text-anchor="end" fill="${p.textPrimary}">${formatAnnualTokens(item.val)} · ${xml(pctStr)}</text>`,
          );
          cy += 23;
        }
        if (agentLines[0]) {
          parts.push(`<text x="${dx}" y="${deepTop + 148}" font-family="${p.monoFont}" font-size="11" fill="${p.accent}">${xml(fitText(agentLines[0], 34))}</text>`);
        }

        parts.push(`<line x1="${splitX + 12}" y1="${deepTop + 36}" x2="${splitX + 12}" y2="${deepTop + deepH - 16}" stroke="${p.divider}" stroke-width="1"/>`);
        let ey = deepTop + 56;
        if (profile.codexEfforts.length > 0) {
          for (const eff of profile.codexEfforts.slice(0, 4)) {
            const barMaxW = Math.max(40, rightSubW - 92);
            const effW = Math.max(4, Math.round((eff.sharePercent / 100) * barMaxW));
            parts.push(
              `<text x="${rightSubX}" y="${ey}" font-family="${p.monoFont}" font-size="11" font-weight="600" fill="${p.textPrimary}">${xml(eff.key.toUpperCase())}</text>`,
              `<rect x="${rightSubX + 50}" y="${ey - 8}" width="${barMaxW}" height="7" rx="3.5" fill="${p.divider}"/>`,
              `<rect x="${rightSubX + 50}" y="${ey - 8}" width="${effW}" height="7" rx="3.5" fill="${p.accent}"/>`,
              `<text x="${dRight}" y="${ey}" font-family="${p.monoFont}" font-size="11" text-anchor="end" fill="${p.textSecondary}">${eff.sharePercent}%</text>`,
            );
            ey += 22;
          }
        }
        if (agentLines[1]) {
          parts.push(`<text x="${rightSubX}" y="${deepTop + 148}" font-family="${p.monoFont}" font-size="11" fill="${p.textSecondary}">${xml(fitText(agentLines[1], 32))}</text>`);
        }
        return;
      }

      // Half-width card layout (h = 206)
      parts.push(
        renderSegmentedBar(dx, deepTop + 37, dInnerW, 8, compRaw.map(c => ({ color: c.color, share: (c.val / compSum) * 100 }))),
      );
      const compSummary = compRaw
        .map(c => `${c.label} ${formatSharePct(c.val, compSum)}`)
        .join(' · ');
      parts.push(
        `<text x="${dx}" y="${deepTop + 58}" font-family="${p.monoFont}" font-size="10" fill="${p.textSecondary}">${xml(fitText(compSummary, 34))}</text>`,
        `<line x1="${dx}" y1="${deepTop + 67}" x2="${dRight}" y2="${deepTop + 67}" stroke="${p.divider}" stroke-width="1"/>`,
      );

      if (profile.codexEfforts.length > 0) {
        let ey = deepTop + 86;
        const barMaxW = Math.max(40, dInnerW - 88);
        for (const eff of profile.codexEfforts.slice(0, 4)) {
          const effW = Math.max(4, Math.round((eff.sharePercent / 100) * barMaxW));
          parts.push(
            `<text x="${dx}" y="${ey}" font-family="${p.monoFont}" font-size="10.5" font-weight="600" fill="${p.textPrimary}">${xml(eff.key.toUpperCase())}</text>`,
            `<rect x="${dx + 46}" y="${ey - 8}" width="${barMaxW}" height="7" rx="3.5" fill="${p.divider}"/>`,
            `<rect x="${dx + 46}" y="${ey - 8}" width="${effW}" height="7" rx="3.5" fill="${p.accent}"/>`,
            `<text x="${dRight}" y="${ey}" font-family="${p.monoFont}" font-size="10.5" text-anchor="end" fill="${p.textSecondary}">${eff.sharePercent}%</text>`,
          );
          ey += 19;
        }
      } else {
        // No Codex efforts: display absolute token composition volumes cleanly
        let cy = deepTop + 92;
        for (const item of compRaw.slice(0, 3)) {
          parts.push(
            `<circle cx="${dx + 4}" cy="${cy - 4}" r="3.5" fill="${item.color}"/>`,
            `<text x="${dx + 14}" y="${cy}" font-family="${p.bodyFont}" font-size="11.5" fill="${p.textSecondary}">${xml(fitText(item.label, 14))}</text>`,
            `<text x="${dRight}" y="${cy}" font-family="${p.monoFont}" font-size="11.5" font-weight="600" text-anchor="end" fill="${p.textPrimary}">${formatAnnualTokens(item.val)}</text>`,
          );
          cy += 22;
        }
      }

      if (agentLines[0]) {
        parts.push(
          `<text x="${dx}" y="${deepTop + 170}" font-family="${p.monoFont}" font-size="10.5" font-weight="600" fill="${p.accent}">${xml(fitText(agentLines[0], 33))}</text>`,
        );
      }
      if (agentLines[1]) {
        parts.push(
          `<text x="${dx}" y="${deepTop + 188}" font-family="${p.monoFont}" font-size="10.5" fill="${p.textSecondary}">${xml(fitText(agentLines[1], 33))}</text>`,
        );
      }
    };

    if (bothCards) {
      const rightBoxX = left + colW + colGap;
      drawPanel(left, deepTop, colW, deepH);
      drawPanel(rightBoxX, deepTop, colW, deepH);
      if (p.kind === 'editorial') {
        parts.push(`<line x1="${rightBoxX - colGap / 2}" y1="${deepTop + 6}" x2="${rightBoxX - colGap / 2}" y2="${deepTop + deepH - 8}" stroke="${p.divider}" stroke-width="1"/>`);
      }
      renderModelsInto(left, colW);
      renderDepthInto(rightBoxX, colW, false);
    } else if (showModelsCard) {
      drawPanel(left, deepTop, contentW, deepH);
      renderModelsInto(left, contentW);
    } else {
      drawPanel(left, deepTop, contentW, deepH);
      renderDepthInto(left, contentW, true);
    }

    y = deepTop + deepH + 14;
    drawEditorialRule(y - 7);
  }

  // 7. Pattern Archetype + Milestones Banner
  const badgeTop = y;
  const badgeH = 74;
  const badgeStroke = p.kind === 'aurora' ? 'url(#ccu-badge-stroke)' : p.panelStroke;
  if (p.kind === 'editorial') {
    parts.push(
      `<rect x="${left}" y="${badgeTop + 8}" width="${contentW}" height="${badgeH - 12}" rx="6" fill="none" stroke="${p.cardStroke}" stroke-width="1.6"/>`,
    );
  } else {
    parts.push(
      `<rect x="${left}" y="${badgeTop}" width="${contentW}" height="${badgeH}" rx="${p.panelRadius}" fill="${p.panelBg}" fill-opacity="${p.panelOpacity}" stroke="${badgeStroke}" stroke-width="${p.kind === 'aurora' ? '1.6' : '1'}"/>`,
    );
  }
  const emblemX = left + 34;
  const emblemY = badgeTop + (p.kind === 'editorial' ? 39 : 37);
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

  // 8. Footer (Attribution + Coverage Note)
  const footerDividerY = badgeTop + badgeH + 16;
  const footerY = footerDividerY + 22;
  const height = footerY + 34;
  parts.push(`<line x1="${left}" y1="${footerDividerY}" x2="${right}" y2="${footerDividerY}" stroke="${p.divider}" stroke-width="1"/>`);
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
  const width = 1040;
  const height = 600;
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

  // Left column (x: 40..396, width: 356) & Right column (x: 414..1000, width: 586)
  const colTop = 102;
  const leftW = 356;
  const rightX = left + leftW + 18;
  const rightW = right - rightX;
  const topRowH = 224;
  const bottomRowTop = colTop + topRowH + 14;
  const bottomRowH = 196;

  // Left Card 1: Hero Token + Cache + 2x2 Records/Estimate Grid
  parts.push(
    `<rect x="${left}" y="${colTop}" width="${leftW}" height="${topRowH}" rx="${p.panelRadius}" fill="${p.panelBg}" fill-opacity="${p.panelOpacity}" stroke="${p.panelStroke}" stroke-width="1"/>`,
  );
  const tokStr = formatAnnualTokens(profile.totalProcessedTokens);
  parts.push(
    `<text x="${left + 20}" y="${colTop + 52}" font-family="${p.displayFont}" font-size="42" font-weight="700" fill="${p.textPrimary}">${xml(tokStr)}</text>`,
    `<text x="${left + 20}" y="${colTop + 72}" font-family="${p.monoFont}" font-size="11" font-weight="600" letter-spacing="0.6" fill="${p.textSecondary}">${xml(fitText(copy.tokensProcessed.toUpperCase(), 28))}</text>`,
  );
  if (profile.overallCacheHitRate !== null) {
    parts.push(
      renderPill(
        left + 20,
        colTop + 82,
        fitText(`${Math.round(profile.overallCacheHitRate * 100)}% ${copy.cacheHit} · ${formatAnnualTokens(profile.totalCachedTokens)}`, 28),
        p.accentBg,
        p.accentStroke,
        p.accentText,
        p.monoFont,
        10.5,
        23,
      ).svg,
    );
  }
  parts.push(`<line x1="${left + 20}" y1="${colTop + 116}" x2="${left + leftW - 20}" y2="${colTop + 116}" stroke="${p.divider}" stroke-width="1"/>`);

  const showEst = options.showEstimate && profile.totalEstimateUSD !== null;
  const r1LeftVal = showEst
    ? formatAnnualCurrency(profile.totalEstimateUSD!, profile.currencyCode, locale)
    : formatAnnualTokens(profile.avgTokensPerActiveDay);
  const r1LeftLabel = showEst ? copy.apiEquivalentShort : copy.dailyAvg;
  const r1RightVal = `${profile.activeDays}d`;
  const r1RightLabel = copy.activeDays;

  const peakLabel = profile.peakDay
    ? `${formatAnnualTokens(profile.peakDay.tokens)} · ${formatPeakDayShort(profile.peakDay.day, locale)}`
    : `${profile.activeMonths}/12`;
  const r2LeftVal = options.showRecords
    ? (profile.totalSessions !== null && profile.totalSessions > 0
      ? formatExactCount(profile.totalSessions, locale)
      : `${profile.longestStreak}d`)
    : `${profile.activeMonths}/12`;
  const r2LeftLabel = options.showRecords
    ? (profile.totalSessions !== null && profile.totalSessions > 0 ? copy.sessionsLabel : copy.bestStreak)
    : copy.activeMonths;
  const r2RightVal = options.showRecords
    ? (profile.peakDay ? peakLabel : `${profile.longestStreak}d`)
    : `${profile.longestStreak}d`;
  const r2RightLabel = options.showRecords
    ? (profile.peakDay ? copy.peakDay : copy.bestStreak)
    : copy.bestStreak;

  parts.push(
    `<text x="${left + 20}" y="${colTop + 144}" font-family="${p.displayFont}" font-size="20" font-weight="700" fill="${showEst ? p.estimateColor : p.accent}">${xml(fitText(r1LeftVal, 14))}</text>`,
    `<text x="${left + 20}" y="${colTop + 160}" font-family="${p.bodyFont}" font-size="10.5" fill="${p.textMuted}">${xml(fitText(r1LeftLabel, 20))}</text>`,
    `<text x="${left + leftW - 20}" y="${colTop + 144}" font-family="${p.displayFont}" font-size="20" font-weight="700" text-anchor="end" fill="${p.textPrimary}">${xml(r1RightVal)}</text>`,
    `<text x="${left + leftW - 20}" y="${colTop + 160}" font-family="${p.bodyFont}" font-size="10.5" text-anchor="end" fill="${p.textMuted}">${xml(fitText(r1RightLabel, 18))}</text>`,

    `<text x="${left + 20}" y="${colTop + 194}" font-family="${p.displayFont}" font-size="18" font-weight="700" fill="${p.textPrimary}">${xml(fitText(r2LeftVal, 14))}</text>`,
    `<text x="${left + 20}" y="${colTop + 210}" font-family="${p.bodyFont}" font-size="10.5" fill="${p.textMuted}">${xml(fitText(r2LeftLabel, 20))}</text>`,
    `<text x="${left + leftW - 20}" y="${colTop + 194}" font-family="${p.displayFont}" font-size="17" font-weight="700" text-anchor="end" fill="${options.showRecords && profile.peakDay ? p.accent : p.textPrimary}">${xml(fitText(r2RightVal, 16))}</text>`,
    `<text x="${left + leftW - 20}" y="${colTop + 210}" font-family="${p.bodyFont}" font-size="10.5" text-anchor="end" fill="${p.textMuted}">${xml(fitText(r2RightLabel, 18))}</text>`,
  );

  // Left Card 2: Model Roster + Compact Workflow Depth (or Depth-only / Cadence fallback)
  parts.push(
    `<rect x="${left}" y="${bottomRowTop}" width="${leftW}" height="${bottomRowH}" rx="${p.panelRadius}" fill="${p.panelBg}" fill-opacity="${p.panelOpacity}" stroke="${p.panelStroke}" stroke-width="1"/>`,
  );
  const showTools = options.showToolsAndModels && profile.providers.length > 0;
  const modelRows = showTools ? buildModelDisplayRows(profile) : [];
  const effortSummary = profile.codexEfforts
    .slice(0, 3)
    .map(e => `${e.key.toUpperCase()} ${e.sharePercent}%`)
    .join(' · ');

  if (showTools && modelRows.length > 0) {
    parts.push(
      `<text x="${left + 20}" y="${bottomRowTop + 26}" font-family="${p.monoFont}" font-size="11" font-weight="700" letter-spacing="0.8" fill="${p.textSecondary}">${xml(fitText(copy.topModels.toUpperCase(), 28))}</text>`,
    );
    let my = bottomRowTop + 54;
    for (const row of modelRows) {
      const rosterEntry = profile.modelRoster.find(r => r.provider === row.provider);
      const primaryPct = rosterEntry?.models[0]?.sharePercent;
      const valueText = row.isShift
        ? `${row.primary} · ${row.sub}`
        : primaryPct
          ? `${row.primary} (${primaryPct}%)`
          : row.primary;
      parts.push(
        `<circle cx="${left + 25}" cy="${my - 4}" r="4" fill="${p.providerColors[row.provider]}"/>`,
        `<text x="${left + 35}" y="${my}" font-family="${p.bodyFont}" font-size="12.5" font-weight="600" fill="${p.textSecondary}">${xml(providerDisplayName(row.provider))}</text>`,
        `<text x="${left + leftW - 20}" y="${my}" font-family="${p.monoFont}" font-size="12" font-weight="700" text-anchor="end" fill="${p.textPrimary}">${xml(fitText(valueText, 24))}</text>`,
      );
      my += 30;
    }
    if (options.showWorkflowDepth) {
      parts.push(`<line x1="${left + 20}" y1="${bottomRowTop + 144}" x2="${left + leftW - 20}" y2="${bottomRowTop + 144}" stroke="${p.divider}" stroke-width="1"/>`);
      const depthFoot = effortSummary
        ? effortSummary
        : `${capitalizeFirst(copy.cacheShort)} ${formatAnnualTokens(profile.totalCachedTokens)} · ${copy.outputTokens} ${formatAnnualTokens(profile.totalOutputTokens)}`;
      parts.push(
        `<text x="${left + 20}" y="${bottomRowTop + 166}" font-family="${p.monoFont}" font-size="10.5" font-weight="600" fill="${p.accent}">${xml(fitText(depthFoot, 42))}</text>`,
      );
      const subParts: string[] = [];
      if (profile.codexSubagentShare !== null) {
        subParts.push(`${copy.subagentShare} ${Math.round(profile.codexSubagentShare * 100)}%`);
      }
      if (profile.longestStreak >= 2 && options.showRecords) {
        subParts.push(`${profile.longestStreak}d ${copy.bestStreak}`);
      }
      if (subParts.length) {
        parts.push(
          `<text x="${left + 20}" y="${bottomRowTop + 183}" font-family="${p.monoFont}" font-size="10.5" fill="${p.textSecondary}">${xml(fitText(subParts.join(' · '), 42))}</text>`,
        );
      }
    }
  } else if (options.showWorkflowDepth) {
    parts.push(
      `<text x="${left + 20}" y="${bottomRowTop + 26}" font-family="${p.monoFont}" font-size="11" font-weight="700" letter-spacing="0.8" fill="${p.textSecondary}">${xml(fitText(copy.workflowDepth.toUpperCase(), 28))}</text>`,
    );
    let ey = bottomRowTop + 56;
    if (profile.codexEfforts.length > 0) {
      const barMaxW = leftW - 134;
      for (const eff of profile.codexEfforts.slice(0, 4)) {
        const effW = Math.max(4, Math.round((eff.sharePercent / 100) * barMaxW));
        parts.push(
          `<text x="${left + 20}" y="${ey}" font-family="${p.monoFont}" font-size="11" font-weight="600" fill="${p.textPrimary}">${xml(eff.key.toUpperCase())}</text>`,
          `<rect x="${left + 72}" y="${ey - 8}" width="${barMaxW}" height="7" rx="3.5" fill="${p.divider}"/>`,
          `<rect x="${left + 72}" y="${ey - 8}" width="${effW}" height="7" rx="3.5" fill="${p.accent}"/>`,
          `<text x="${left + leftW - 20}" y="${ey}" font-family="${p.monoFont}" font-size="11" text-anchor="end" fill="${p.textSecondary}">${eff.sharePercent}%</text>`,
        );
        ey += 24;
      }
    }
    const agentLines = buildWorkflowAgentLines(profile, copy, locale);
    if (agentLines[0]) {
      parts.push(`<text x="${left + 20}" y="${bottomRowTop + 168}" font-family="${p.monoFont}" font-size="11" fill="${p.accent}">${xml(fitText(agentLines[0], 42))}</text>`);
    }
  } else {
    parts.push(
      `<text x="${left + 20}" y="${bottomRowTop + 26}" font-family="${p.monoFont}" font-size="11" font-weight="700" letter-spacing="0.8" fill="${p.textSecondary}">${xml(fitText(copy.cadenceHighlights.toUpperCase(), 28))}</text>`,
      `<text x="${left + 20}" y="${bottomRowTop + 68}" font-family="${p.bodyFont}" font-size="13" fill="${p.textSecondary}">${xml(fitText(copy.activeMonths, 18))}</text>`,
      `<text x="${left + leftW - 20}" y="${bottomRowTop + 68}" font-family="${p.monoFont}" font-size="14" font-weight="700" text-anchor="end" fill="${p.textPrimary}">${profile.activeMonths} / 12</text>`,
      `<text x="${left + 20}" y="${bottomRowTop + 104}" font-family="${p.bodyFont}" font-size="13" fill="${p.textSecondary}">${xml(fitText(copy.bestStreak, 18))}</text>`,
      `<text x="${left + leftW - 20}" y="${bottomRowTop + 104}" font-family="${p.monoFont}" font-size="14" font-weight="700" text-anchor="end" fill="${p.textPrimary}">${profile.longestStreak}d</text>`,
    );
  }

  // Right Card 1: 52-Week Activity Heatmap + Weekday Cadence Split
  parts.push(
    `<rect x="${rightX}" y="${colTop}" width="${rightW}" height="${topRowH}" rx="${p.panelRadius}" fill="${p.panelBg}" fill-opacity="${p.panelOpacity}" stroke="${p.panelStroke}" stroke-width="1"/>`,
  );
  const heatTitle = `${profile.year} ${copy.activityHeatmap}`;
  const heatRightMeta = options.showPeakMonths && profile.peakMonths.length > 0
    ? `${copy.peakMonths}: ${formatPeakMonths(profile.peakMonths, locale)} (${profile.peakMonthDays}d)`
    : `${profile.activeMonths} ${copy.activeMonths}`;
  parts.push(
    `<text x="${rightX + 20}" y="${colTop + 28}" font-family="${p.monoFont}" font-size="11.5" font-weight="700" letter-spacing="0.8" fill="${p.textSecondary}">${xml(fitText(heatTitle.toUpperCase(), 34))}</text>`,
    `<text x="${rightX + rightW - 20}" y="${colTop + 28}" font-family="${p.monoFont}" font-size="11" text-anchor="end" fill="${p.accent}">${xml(fitText(heatRightMeta, 34))}</text>`,
  );

  // Calendar grid (53 cols x 7 rows)
  const gridLeft = rightX + 20;
  const gridTop = colTop + 66;
  const gridAvailW = rightW - 40;
  const weeks = Math.max(52, profile.heatmapWeeks);
  const colStep = gridAvailW / weeks;
  const rowStep = 14;
  const cellW = Math.max(6.2, colStep - 1.9);
  const cellH = 11;

  const ticks = monthTicks(locale);
  const jan1Dow = new Date(Date.UTC(profile.year, 0, 1)).getUTCDay();
  for (let m = 0; m < 12; m++) {
    const dayOfYear = Math.round((Date.UTC(profile.year, m, 1) - Date.UTC(profile.year, 0, 1)) / 86_400_000);
    const weekIdx = Math.floor((jan1Dow + dayOfYear) / 7);
    const mx = gridLeft + weekIdx * colStep;
    parts.push(
      `<text x="${mx.toFixed(1)}" y="${gridTop - 11}" font-family="${p.monoFont}" font-size="10.5" fill="${p.textMuted}">${xml(ticks[m])}</text>`,
    );
  }
  for (const cell of profile.heatmapCells) {
    const cx = gridLeft + cell.week * colStep;
    const cy = gridTop + cell.dayOfWeek * rowStep;
    parts.push(
      `<rect x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" width="${cellW.toFixed(1)}" height="${cellH.toFixed(1)}" rx="2.2" fill="${p.heatmap[cell.level]}"/>`,
    );
  }

  // Heatmap footer: Weekday cadence split left + Less..More legend right
  const legendY = colTop + topRowH - 24;
  const legendStart = rightX + rightW - 148;
  const topWkText = formatTopWeekdays(profile, locale);
  const heatLeftMeta = options.showWeekdayCadence
    ? `${copy.weekdayShort} ${profile.weekdaySharePercent}% · ${copy.weekendShort} ${profile.weekendSharePercent}%${topWkText ? ` · ${topWkText}` : ''}`
    : archetypeSubtitle(profile, copy, showTools);
  parts.push(
    `<text x="${gridLeft}" y="${legendY + 7}" font-family="${p.monoFont}" font-size="11" fill="${p.textSecondary}">${xml(fitText(heatLeftMeta, 48))}</text>`,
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

  // Right Card 2: Three-Provider Scorecard + Scale / Milestones Footer
  parts.push(
    `<rect x="${rightX}" y="${bottomRowTop}" width="${rightW}" height="${bottomRowH}" rx="${p.panelRadius}" fill="${p.panelBg}" fill-opacity="${p.panelOpacity}" stroke="${p.panelStroke}" stroke-width="1"/>`,
  );
  const rcLeft = rightX + 20;
  const rcRight = rightX + rightW - 20;
  const rcInnerW = rcRight - rcLeft;

  if (showTools) {
    const colLastX = rcRight;
    const colCacheX = rcRight - 116;
    const colDaysX = rcRight - 180;
    const colTokX = rcRight - 242;

    parts.push(
      `<text x="${rcLeft}" y="${bottomRowTop + 26}" font-family="${p.monoFont}" font-size="11.5" font-weight="700" letter-spacing="0.8" fill="${p.textSecondary}">${xml(fitText(copy.providerScorecard.toUpperCase(), 26))}</text>`,
      `<text x="${colTokX}" y="${bottomRowTop + 26}" font-family="${p.monoFont}" font-size="10" font-weight="600" text-anchor="end" fill="${p.textMuted}">TOKENS</text>`,
      `<text x="${colDaysX}" y="${bottomRowTop + 26}" font-family="${p.monoFont}" font-size="10" font-weight="600" text-anchor="end" fill="${p.textMuted}">${xml(fitText(copy.daysShort.toUpperCase(), 8))}</text>`,
      `<text x="${colCacheX}" y="${bottomRowTop + 26}" font-family="${p.monoFont}" font-size="10" font-weight="600" text-anchor="end" fill="${p.textMuted}">${xml(fitText(copy.cacheShort.toUpperCase(), 8))}</text>`,
      `<text x="${colLastX}" y="${bottomRowTop + 26}" font-family="${p.monoFont}" font-size="10" font-weight="600" text-anchor="end" fill="${p.textMuted}">${xml(fitText((showEst ? copy.estShort : copy.sessionsLabel).toUpperCase(), 12))}</text>`,
      renderSegmentedBar(
        rcLeft,
        bottomRowTop + 37,
        rcInnerW,
        10,
        profile.providers.map(pr => ({ color: p.providerColors[pr.provider], share: pr.sharePercent })),
      ),
    );

    let py = bottomRowTop + 72;
    for (const pr of profile.providers.slice(0, 3)) {
      const tokText = `${formatAnnualTokens(pr.processedTokens)} (${pr.sharePercent}%)`;
      const daysText = `${pr.activeDays}d`;
      const cacheText = pr.cacheHitRate !== null ? `${Math.round(pr.cacheHitRate * 100)}%` : '—';
      const lastText = showEst
        ? (pr.estimateUSD !== null ? formatAnnualCurrency(pr.estimateUSD, profile.currencyCode, locale) : '—')
        : (pr.sessions !== null && pr.sessions > 0 ? formatExactCount(pr.sessions, locale) : '—');
      const lastColor = showEst && pr.estimateUSD !== null ? p.estimateColor : p.textSecondary;
      parts.push(
        `<circle cx="${rcLeft + 5}" cy="${py - 4}" r="4.5" fill="${p.providerColors[pr.provider]}"/>`,
        `<text x="${rcLeft + 16}" y="${py}" font-family="${p.bodyFont}" font-size="13" font-weight="600" fill="${p.textPrimary}">${xml(providerDisplayName(pr.provider))}</text>`,
        `<text x="${colTokX}" y="${py}" font-family="${p.monoFont}" font-size="12" font-weight="600" text-anchor="end" fill="${p.textPrimary}">${xml(tokText)}</text>`,
        `<text x="${colDaysX}" y="${py}" font-family="${p.monoFont}" font-size="12" text-anchor="end" fill="${p.textSecondary}">${xml(daysText)}</text>`,
        `<text x="${colCacheX}" y="${py}" font-family="${p.monoFont}" font-size="12" font-weight="600" text-anchor="end" fill="${pr.cacheHitRate !== null && pr.cacheHitRate >= 0.8 ? p.accent : p.textSecondary}">${xml(cacheText)}</text>`,
        `<text x="${colLastX}" y="${py}" font-family="${p.monoFont}" font-size="12" font-weight="600" text-anchor="end" fill="${lastColor}">${xml(fitText(lastText, 13))}</text>`,
      );
      py += 29;
    }
  } else {
    parts.push(
      `<text x="${rcLeft}" y="${bottomRowTop + 26}" font-family="${p.monoFont}" font-size="11.5" font-weight="700" letter-spacing="0.8" fill="${p.textSecondary}">${xml(fitText(copy.tokenComposition.toUpperCase(), 28))}</text>`,
    );
    const total = profile.totalProcessedTokens || 1;
    parts.push(
      renderSegmentedBar(rcLeft, bottomRowTop + 40, rcInnerW, 12, [
        { color: p.accent, share: (profile.totalCachedTokens / total) * 100 },
        { color: p.providerColors.claude, share: (profile.totalFreshTokens / total) * 100 },
        { color: p.providerColors.antigravity, share: (profile.totalOutputTokens / total) * 100 },
      ]),
      `<text x="${rcLeft}" y="${bottomRowTop + 82}" font-family="${p.monoFont}" font-size="12.5" fill="${p.textPrimary}">${xml(`${copy.cachedInput} ${formatAnnualTokens(profile.totalCachedTokens)} · ${copy.freshInput} ${formatAnnualTokens(profile.totalFreshTokens)} · ${copy.outputTokens} ${formatAnnualTokens(profile.totalOutputTokens)}`)}</text>`,
    );
  }

  // Bottom badges inside Right Card 2
  const metaChips: string[] = [];
  if (profile.multiToolDays !== null && profile.multiToolDays > 0) {
    metaChips.push(`${profile.multiToolDays} ${copy.sameDayShort}`);
  }
  if (options.showWorkflowDepth) {
    if (profile.codexToolCalls > 0) {
      metaChips.push(`${formatAnnualCount(profile.codexToolCalls, locale)} ${copy.toolCallsLabel}`);
    }
    if (profile.antigravityTurns > 0) {
      metaChips.push(`${formatAnnualCount(profile.antigravityTurns, locale)} ${copy.turnsLabel}`);
    }
  }
  if (options.showMilestones && profile.milestonesCount > 0) {
    metaChips.push(`${profile.milestonesCount} ${copy.milestones}`);
  }
  if (metaChips.length) {
    parts.push(
      `<line x1="${rcLeft}" y1="${bottomRowTop + 150}" x2="${rcRight}" y2="${bottomRowTop + 150}" stroke="${p.divider}" stroke-width="1"/>`,
      `<text x="${rcLeft}" y="${bottomRowTop + 174}" font-family="${p.monoFont}" font-size="11.5" fill="${p.textSecondary}">${xml(fitText(metaChips.join('  ·  '), 68))}</text>`,
    );
  }

  // Footer
  const footerY = height - 28;
  parts.push(`<line x1="${left}" y1="${footerY - 20}" x2="${right}" y2="${footerY - 20}" stroke="${p.divider}" stroke-width="1"/>`);
  const leftFooter = options.showAttribution ? copy.creditLine : copy.local;
  const rightFooter = [
    showEst ? copy.estimateNotBilled : null,
    profile.coverage === 'partial' ? copy.partial : copy.localShort,
  ].filter(Boolean).join(' · ');
  parts.push(
    `<text x="${left}" y="${footerY}" font-family="${p.bodyFont}" font-size="11.5" fill="${p.textMuted}">${xml(fitText(leftFooter, 68))}</text>`,
    `<text x="${right}" y="${footerY}" font-family="${p.monoFont}" font-size="11" text-anchor="end" fill="${profile.coverage === 'partial' ? p.accent : p.textMuted}">${xml(fitText(rightFooter, 48))}</text>`,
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
