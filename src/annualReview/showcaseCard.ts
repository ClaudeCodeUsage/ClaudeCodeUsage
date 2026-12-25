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
  sanitizeAnnualCustomTitle,
  selectAnnualAchievements,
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

const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Hiragino Sans GB','Noto Sans SC','Microsoft YaHei',sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'PingFang SC','Noto Sans SC','Microsoft YaHei',monospace";
const SERIF = "Georgia,Cambria,'Times New Roman','Songti SC','Noto Serif SC',serif";

const PALETTES: Record<AnnualCardTheme, ThemePalette> = {
  telemetry: {
    kind: 'telemetry',
    outerBg: '#0B0B0C',
    cardBg: '#141415',
    cardStroke: '#2A2A2E',
    panelBg: '#19191B',
    panelOpacity: '1',
    panelStroke: '#28282C',
    divider: '#26262A',
    strongDivider: '#35353B',
    textPrimary: '#EDEDED',
    textSecondary: '#A8A8AE',
    textMuted: '#909098',
    accent: '#5B9BD5',
    accentBg: '#1C242D',
    accentStroke: '#304358',
    accentText: '#8EC0EC',
    estimateColor: '#EDEDED',
    barIdle: '#2F2F35',
    barPeak: '#5B9BD5',
    providerColors: { claude: '#D99B4E', codex: '#4DB392', antigravity: '#8B80CF' },
    heatmap: ['#222226', '#1F3A52', '#2C597E', '#427BA9', '#5B9BD5'],
    displayFont: MONO,
    bodyFont: SANS,
    monoFont: MONO,
    cardRadius: 12,
    panelRadius: 8,
    borderWidth: 1,
  },
  editorial: {
    kind: 'editorial',
    outerBg: '#ECE7DD',
    cardBg: '#F7F4EE',
    cardStroke: '#24201B',
    panelBg: '#F2EDE3',
    panelOpacity: '1',
    panelStroke: '#D7D0C3',
    divider: '#DBD4C7',
    strongDivider: '#1F1B16',
    textPrimary: '#1F1B16',
    textSecondary: '#554D43',
    textMuted: '#645B50',
    accent: '#C85535',
    accentBg: '#F1E3DC',
    accentStroke: '#D8A897',
    accentText: '#A63F22',
    estimateColor: '#1F1B16',
    barIdle: '#2A2622',
    barPeak: '#C85535',
    providerColors: { claude: '#C85535', codex: '#247366', antigravity: '#4759A8' },
    heatmap: ['#E6E0D4', '#EBC4B4', '#DF987E', '#D37252', '#C85535'],
    displayFont: SERIF,
    bodyFont: SANS,
    monoFont: MONO,
    cardRadius: 10,
    panelRadius: 6,
    borderWidth: 1.5,
  },
  aurora: {
    kind: 'aurora',
    outerBg: '#07080D',
    cardBg: '#0B0D14',
    cardStroke: '#23293A',
    panelBg: '#11141C',
    panelOpacity: '1',
    panelStroke: '#222838',
    divider: '#1D2230',
    strongDivider: '#2D3448',
    textPrimary: '#EEF0F5',
    textSecondary: '#A6AEBF',
    textMuted: '#8C94AC',
    accent: '#2FB5A3',
    accentBg: '#122628',
    accentStroke: '#224C49',
    accentText: '#6AD2C4',
    estimateColor: '#EEF0F5',
    barIdle: '#252B3B',
    barPeak: '#2FB5A3',
    providerColors: { claude: '#DF8E56', codex: '#2FB5A3', antigravity: '#8F82D6' },
    heatmap: ['#191E2B', '#183C3E', '#1E6160', '#268A82', '#2FB5A3'],
    displayFont: SANS,
    bodyFont: SANS,
    monoFont: MONO,
    cardRadius: 12,
    panelRadius: 8,
    borderWidth: 1,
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
  return '';
}

function formatExactCount(value: number, locale: string): string {
  if (Math.abs(value) >= 100_000) return formatAnnualTokens(value);
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Math.round(value));
}

function renderBackgroundDefs(p: ThemePalette, width: number, height: number): string {
  const margin = 16;
  const innerW = width - margin * 2;
  const innerH = height - margin * 2;
  return (
    `<rect width="${width}" height="${height}" fill="${p.outerBg}"/>` +
    `<rect x="${margin}" y="${margin}" width="${innerW}" height="${innerH}" rx="${p.cardRadius}" fill="${p.cardBg}" stroke="${p.cardStroke}" stroke-width="${p.borderWidth}"/>`
  );
}

function renderTag(
  x: number,
  y: number,
  text: string,
  fill: string,
  stroke: string,
  textColor: string,
  font: string,
  fontSize = 11,
  height = 22,
): { svg: string; width: number } {
  const w = Math.max(48, Math.ceil(approxWidth(text) * fontSize + 16));
  const svg =
    `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w}" height="${height}" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="1"/>` +
    `<text x="${(x + w / 2).toFixed(1)}" y="${(y + height / 2 + fontSize * 0.35).toFixed(1)}" font-family="${font}" font-size="${fontSize}" font-weight="500" text-anchor="middle" fill="${textColor}">${xml(text)}</text>`;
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
    parts.push(`<rect x="${cursor.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${height}" rx="2" fill="${nonZero[i].color}"/>`);
    cursor += w + gap;
  }
  return parts.join('');
}

function renderEmblem(cx: number, cy: number, p: ThemePalette): string {
  const stroke = p.kind === 'editorial' ? p.cardStroke : p.strongDivider;
  const bg = p.kind === 'editorial' ? 'none' : p.cardBg;
  return (
    `<rect x="${cx - 14}" y="${cy - 14}" width="28" height="28" rx="4" fill="${bg}" stroke="${stroke}" stroke-width="1"/>` +
    `<rect x="${cx - 7}" y="${cy}" width="3.5" height="7" rx="1" fill="${p.textMuted}"/>` +
    `<rect x="${cx - 1.75}" y="${cy - 4}" width="3.5" height="11" rx="1" fill="${p.textSecondary}"/>` +
    `<rect x="${cx + 3.5}" y="${cy - 8}" width="3.5" height="15" rx="1" fill="${p.accent}"/>`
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
  const isCjk = /^(?:zh|ja|ko)/i.test(locale);
  const headingWeight = isCjk ? '600' : '500';
  const width = 640;
  const left = 40;
  const right = width - 40;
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
  const customTitle = sanitizeAnnualCustomTitle(options.customTitle);
  const scopeBase = isEngineering
    ? copy.noSpendBadge
    : profile.yearToDate
      ? `${copy.localBadge} · ${copy.yearToDate}`
      : copy.localBadge;
  const scopeText = customTitle ? `${customTitle} · ${scopeBase}` : scopeBase;
  const headerTitle = isEngineering ? copy.engineeringTitle : copy.title;
  let y = 112;

  if (p.kind === 'editorial') {
    parts.push(
      `<text x="${left}" y="88" font-family="${p.displayFont}" font-size="52" font-weight="600"${isCjk ? '' : ' letter-spacing="-0.02em"'} fill="${p.textPrimary}">${profile.year}</text>`,
      `<text x="${right}" y="62" font-family="${p.bodyFont}" font-size="14" font-weight="600" text-anchor="end" fill="${p.textPrimary}">${xml(fitText(headerTitle, 28))}</text>`,
      `<text x="${right}" y="82" font-family="${p.monoFont}" font-size="11.5" font-weight="400" text-anchor="end" fill="${p.textSecondary}">${xml(fitText(scopeText, 30))}</text>`,
      `<line x1="${left}" y1="104" x2="${right}" y2="104" stroke="${p.strongDivider}" stroke-width="2"/>`,
    );
    y = 120;
  } else if (p.kind === 'aurora') {
    parts.push(
      `<text x="${left}" y="58" font-family="${p.monoFont}" font-size="12" font-weight="500" fill="${p.accentText}">${profile.year} · ${xml(fitText(headerTitle, 28))}</text>`,
      `<text x="${right}" y="58" font-family="${p.monoFont}" font-size="11" font-weight="400" text-anchor="end" fill="${p.textMuted}">${xml(fitText(scopeText, 28))}</text>`,
      `<text x="${left}" y="96" font-family="${p.displayFont}" font-size="28" font-weight="600"${isCjk ? '' : ' letter-spacing="-0.02em"'} fill="${p.textPrimary}">${xml(fitText(isEngineering ? copy.engineeringTagline : copy.tagline, 32))}</text>`,
      `<line x1="${left}" y1="112" x2="${right}" y2="112" stroke="${p.divider}" stroke-width="1"/>`,
    );
    y = 128;
  } else {
    parts.push(
      `<text x="${left}" y="66" font-family="${p.monoFont}" font-size="22" font-weight="600" fill="${p.accent}">${profile.year}</text>`,
      `<text x="${left + 64}" y="66" font-family="${p.bodyFont}" font-size="20" font-weight="${headingWeight}" fill="${p.textPrimary}">${xml(fitText(headerTitle, 26))}</text>`,
      `<text x="${right}" y="64" font-family="${p.monoFont}" font-size="11" font-weight="400" text-anchor="end" fill="${p.textMuted}">${xml(fitText(scopeText, 28))}</text>`,
      `<line x1="${left}" y1="88" x2="${right}" y2="88" stroke="${p.divider}" stroke-width="1"/>`,
    );
    y = 104;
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

  const lx = p.kind === 'editorial' ? left : left + 16;
  const rx = p.kind === 'editorial' ? left + colW + colGap : left + colW + colGap + 16;
  const leftValSize = approxWidth(leftHeroVal) > 6.5 ? 32 : approxWidth(leftHeroVal) > 5.2 ? 36 : 44;
  const rightValSize = approxWidth(rightHeroVal) > 6.5 ? 30 : approxWidth(rightHeroVal) > 5.5 ? 34 : approxWidth(rightHeroVal) > 4.6 ? 38 : 44;

  parts.push(
    `<text x="${lx}" y="${kpiTop + 56}" font-family="${p.displayFont}" font-size="${leftValSize}" font-weight="600"${isCjk ? '' : ' letter-spacing="-0.02em"'} fill="${p.textPrimary}">${xml(fitText(leftHeroVal, 11))}</text>`,
    `<text x="${lx}" y="${kpiTop + 82}" font-family="${p.bodyFont}" font-size="12" font-weight="${headingWeight}" fill="${p.textSecondary}">${xml(fitText(leftHeroLabel, 24))}</text>`,
    renderTag(lx, kpiTop + 96, fitText(leftChipText, 24), p.accentBg, p.accentStroke, p.accentText, p.monoFont, 11, 22).svg,
    `<text x="${rx}" y="${kpiTop + 56}" font-family="${p.displayFont}" font-size="${rightValSize}" font-weight="600"${isCjk ? '' : ' letter-spacing="-0.02em"'} fill="${rightValColor}">${xml(fitText(rightHeroVal, 13))}</text>`,
    `<text x="${rx}" y="${kpiTop + 82}" font-family="${p.bodyFont}" font-size="12" font-weight="${headingWeight}" fill="${p.textSecondary}">${xml(fitText(rightHeroLabel, 24))}</text>`,
    `<text x="${rx}" y="${kpiTop + 110}" font-family="${p.bodyFont}" font-size="11.5" fill="${p.textMuted}">${xml(fitText(rightSubNote, 30))}</text>`,
  );
  y = kpiTop + kpiH + 16;
  drawEditorialRule(y - 8);

  // 3. Optional Annual Records Strip (4-cell horizontal telemetry)
  if (options.showRecords) {
    const recTop = y;
    const recH = 76;
    const cellGap = 12;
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
        label: capitalizeFirst(copy.bestStreak),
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
      const tx = p.kind === 'editorial' ? cx + 4 : cx + 12;
      const valColor = cell.accent ? p.accent : p.textPrimary;
      const valSize = approxWidth(cell.value) > 7 ? 17 : 20;
      parts.push(
        `<text x="${tx.toFixed(1)}" y="${recTop + 21}" font-family="${p.bodyFont}" font-size="11" font-weight="${headingWeight}" fill="${p.textMuted}">${xml(fitText(cell.label, 16))}</text>`,
        `<text x="${tx.toFixed(1)}" y="${recTop + 46}" font-family="${p.displayFont}" font-size="${valSize}" font-weight="600" fill="${valColor}">${xml(fitText(cell.value, 10))}</text>`,
        `<text x="${tx.toFixed(1)}" y="${recTop + 64}" font-family="${p.bodyFont}" font-size="10.5" fill="${p.textSecondary}">${xml(fitText(cell.sub, 18))}</text>`,
      );
    }
    y = recTop + recH + 16;
    drawEditorialRule(y - 8);
  }

  // 4. Rhythm Panel (12-Month Bars + Optional Mon-Sun Weekday Cadence)
  const rhythmTop = y;
  const rhythmH = 184;
  drawPanel(left, rhythmTop, contentW, rhythmH);
  const rhythmPad = p.kind === 'editorial' ? 2 : 16;
  const rLeft = left + rhythmPad;
  const rRight = right - rhythmPad;
  const rInnerW = rRight - rLeft;

  const showWeekday = options.showWeekdayCadence;
  const monthAreaW = showWeekday ? Math.floor(rInnerW * 0.625) : rInnerW;
  const monthAreaRight = rLeft + monthAreaW;
  const showPeaks = options.showPeakMonths && profile.peakMonths.length > 0;
  const peakLabel = showPeaks
    ? `${formatPeakMonths(profile.peakMonths, locale)} · ${profile.peakMonthDays}d`
    : '';
  const peakTextW = showPeaks ? Math.max(56, Math.ceil(approxWidth(peakLabel) * 11 + 8)) : 0;

  const rhythmTitleBits: string[] = options.showRecords
    ? [copy.rhythm]
    : [`${profile.activeDays} ${copy.activeDays}`, `${profile.activeMonths} ${copy.activeMonths}`];
  const availTitlePx = showPeaks ? Math.max(72, monthAreaW - peakTextW - 8) : monthAreaW;
  const maxRhythmTitleChars = Math.max(10, Math.floor(availTitlePx / 10.5));
  parts.push(
    `<text x="${rLeft}" y="${rhythmTop + 26}" font-family="${p.bodyFont}" font-size="12" font-weight="${headingWeight}" fill="${p.textSecondary}">${xml(fitText(rhythmTitleBits.join(' · '), maxRhythmTitleChars))}</text>`,
  );

  const ticks = monthTicks(locale);
  const maxBarVal = Math.max(1, ...profile.monthlyActiveDays);
  const peakSet = new Set(showPeaks ? profile.peakMonths : []);
  const chartBaseY = rhythmTop + 144;
  const chartMaxH = 84;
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
      `<rect x="${bx.toFixed(1)}" y="${by}" width="${barW}" height="${bh}" rx="2" fill="${fill}"${val === 0 ? ' fill-opacity="0.45"' : ''}/>`,
      `<text x="${(bx + barW / 2).toFixed(1)}" y="${chartBaseY + 20}" font-family="${p.monoFont}" font-size="10.5" font-weight="${isPeak ? '600' : '400'}" text-anchor="middle" fill="${isPeak ? p.accentText : p.textMuted}">${xml(ticks[i])}</text>`,
    );
  }
  if (showPeaks) {
    parts.push(
      `<text x="${monthAreaRight}" y="${rhythmTop + 26}" font-family="${p.monoFont}" font-size="11" font-weight="500" text-anchor="end" fill="${p.accentText}">${xml(peakLabel)}</text>`,
    );
  }

  if (showWeekday) {
    const divX = monthAreaRight + 12;
    const wkLeft = divX + 14;
    const wkW = rRight - wkLeft;
    parts.push(
      `<line x1="${divX}" y1="${rhythmTop + 16}" x2="${divX}" y2="${rhythmTop + rhythmH - 16}" stroke="${p.divider}" stroke-width="1"/>`,
      `<text x="${wkLeft}" y="${rhythmTop + 26}" font-family="${p.bodyFont}" font-size="12" font-weight="${headingWeight}" fill="${p.textSecondary}">${xml(fitText(copy.weekdayPattern, 20))}</text>`,
    );
    const wkTicks = weekdayTicks(locale);
    const maxWk = Math.max(1, ...profile.weekdayActiveDays);
    const tiedCount = profile.weekdayActiveDays.filter(v => v === maxWk && v > 0).length;
    const wkSlot = wkW / 7;
    const wkBarW = Math.min(14, Math.max(8, Math.floor(wkSlot * 0.56)));
    const wkBaseY = rhythmTop + 130;
    const wkMaxH = 72;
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
        `<rect x="${bx.toFixed(1)}" y="${by}" width="${wkBarW}" height="${bh}" rx="2" fill="${fill}"${opacityAttr}/>`,
        `<text x="${(bx + wkBarW / 2).toFixed(1)}" y="${wkBaseY + 18}" font-family="${p.monoFont}" font-size="10" font-weight="${isTop ? '600' : '400'}" text-anchor="middle" fill="${isTop ? p.accentText : p.textMuted}">${xml(wkTicks[d])}</text>`,
      );
    }
    const splitCaption = `${copy.weekdayShort} ${profile.weekdaySharePercent}% · ${copy.weekendShort} ${profile.weekendSharePercent}%`;
    parts.push(
      `<text x="${wkLeft}" y="${rhythmTop + 170}" font-family="${p.monoFont}" font-size="10" fill="${p.textSecondary}">${xml(fitText(splitCaption, 24))}</text>`,
    );
  }
  y = rhythmTop + rhythmH + 16;
  drawEditorialRule(y - 8);

  // 5. Optional Full-Width Three-Provider Scorecard
  const showTools = options.showToolsAndModels && profile.providers.length > 0;
  if (showTools) {
    const scoreTop = y;
    const rows = profile.providers.slice(0, 3);
    const scoreH = 64 + rows.length * 30;
    drawPanel(left, scoreTop, contentW, scoreH);
    const sPad = p.kind === 'editorial' ? 2 : 16;
    const sLeft = left + sPad;
    const sRight = right - sPad;
    const sInnerW = sRight - sLeft;

    const showLastEst = !isEngineering && showEst;
    const colLastX = sRight;
    const colCacheX = sRight - 112;
    const colDaysX = sRight - 172;
    const colTokX = sRight - 232;

    parts.push(
      `<text x="${sLeft}" y="${scoreTop + 26}" font-family="${p.bodyFont}" font-size="12" font-weight="${headingWeight}" fill="${p.textSecondary}">${xml(fitText(copy.providerScorecard, 24))}</text>`,
      `<text x="${colTokX}" y="${scoreTop + 26}" font-family="${p.monoFont}" font-size="10.5" font-weight="500" text-anchor="end" fill="${p.textMuted}">${xml(fitText(copy.tokensShort, 10))}</text>`,
      `<text x="${colDaysX}" y="${scoreTop + 26}" font-family="${p.monoFont}" font-size="10.5" font-weight="500" text-anchor="end" fill="${p.textMuted}">${xml(fitText(capitalizeFirst(copy.daysShort), 8))}</text>`,
      `<text x="${colCacheX}" y="${scoreTop + 26}" font-family="${p.monoFont}" font-size="10.5" font-weight="500" text-anchor="end" fill="${p.textMuted}">${xml(fitText(capitalizeFirst(copy.cacheShort), 8))}</text>`,
      `<text x="${colLastX}" y="${scoreTop + 26}" font-family="${p.monoFont}" font-size="10.5" font-weight="500" text-anchor="end" fill="${p.textMuted}">${xml(fitText(capitalizeFirst(showLastEst ? copy.estShort : copy.sessionsLabel), 12))}</text>`,
      renderSegmentedBar(
        sLeft,
        scoreTop + 36,
        sInnerW,
        8,
        rows.map(pr => ({ color: p.providerColors[pr.provider], share: pr.sharePercent })),
      ),
    );

    let ry = scoreTop + 70;
    for (const pr of rows) {
      const tokText = `${formatAnnualTokens(pr.processedTokens)} (${pr.sharePercent}%)`;
      const daysText = `${pr.activeDays}d`;
      const cacheText = pr.cacheHitRate !== null ? `${Math.round(pr.cacheHitRate * 100)}%` : '—';
      const lastText = showLastEst
        ? (pr.estimateUSD !== null ? formatAnnualCurrency(pr.estimateUSD, profile.currencyCode, locale) : '—')
        : (pr.sessions !== null && pr.sessions > 0 ? formatExactCount(pr.sessions, locale) : '—');
      const lastColor = showLastEst && pr.estimateUSD !== null ? p.estimateColor : p.textSecondary;
      parts.push(
        `<circle cx="${sLeft + 4.5}" cy="${ry - 4}" r="4" fill="${p.providerColors[pr.provider]}"/>`,
        `<text x="${sLeft + 15}" y="${ry}" font-family="${p.bodyFont}" font-size="13" font-weight="500" fill="${p.textPrimary}">${xml(providerDisplayName(pr.provider))}</text>`,
        `<text x="${colTokX}" y="${ry}" font-family="${p.monoFont}" font-size="12" font-weight="500" text-anchor="end" fill="${p.textPrimary}">${xml(tokText)}</text>`,
        `<text x="${colDaysX}" y="${ry}" font-family="${p.monoFont}" font-size="12" text-anchor="end" fill="${p.textSecondary}">${xml(daysText)}</text>`,
        `<text x="${colCacheX}" y="${ry}" font-family="${p.monoFont}" font-size="12" font-weight="500" text-anchor="end" fill="${p.textSecondary}">${xml(cacheText)}</text>`,
        `<text x="${colLastX}" y="${ry}" font-family="${p.monoFont}" font-size="12" font-weight="500" text-anchor="end" fill="${lastColor}">${xml(fitText(lastText, 13))}</text>`,
      );
      ry += 30;
    }
    y = scoreTop + scoreH + 16;
    drawEditorialRule(y - 8);
  }

  // 6. Deep Dive Row (Model Roster + Workflow & Agent Depth — 2-col, 1-col, or omitted)
  const modelRows = showTools ? buildModelDisplayRows(profile) : [];
  const showModelsCard = showTools && modelRows.length > 0;
  const showDepthCard = options.showWorkflowDepth;

  if (showModelsCard || showDepthCard) {
    const deepTop = y;
    const bothCards = showModelsCard && showDepthCard;
    const deepH = bothCards ? 204 : showDepthCard ? 168 : 48 + modelRows.length * 42;
    const pad = p.kind === 'editorial' ? 4 : 16;

    const renderModelsInto = (boxX: number, boxW: number) => {
      const mx = boxX + pad;
      const mRight = boxX + boxW - (p.kind === 'editorial' && bothCards ? 12 : pad);
      const heading = profile.modelShifts.length > 0 && !profile.modelRoster.length ? copy.modelJourney : copy.topModels;
      parts.push(
        `<text x="${mx}" y="${deepTop + 26}" font-family="${p.bodyFont}" font-size="12" font-weight="${headingWeight}" fill="${p.textSecondary}">${xml(fitText(heading, 24))}</text>`,
      );
      const pitch = bothCards ? 52 : 40;
      let my = deepTop + 56;
      for (const row of modelRows) {
        parts.push(
          `<circle cx="${mx + 4.5}" cy="${my - 4}" r="4" fill="${p.providerColors[row.provider]}"/>`,
          `<text x="${mx + 15}" y="${my}" font-family="${p.bodyFont}" font-size="12.5" font-weight="500" fill="${p.textSecondary}">${xml(providerDisplayName(row.provider))}</text>`,
          `<text x="${mRight}" y="${my}" font-family="${p.monoFont}" font-size="12.5" font-weight="600" text-anchor="end" fill="${p.textPrimary}">${xml(fitText(row.primary, bothCards ? 18 : 30))}</text>`,
        );
        if (row.sub) {
          parts.push(
            `<text x="${mRight}" y="${my + 16}" font-family="${p.monoFont}" font-size="10.5" text-anchor="end" fill="${row.isShift ? p.accentText : p.textMuted}">${xml(fitText(row.sub, bothCards ? 28 : 48))}</text>`,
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
        `<text x="${dx}" y="${deepTop + 26}" font-family="${p.bodyFont}" font-size="12" font-weight="${headingWeight}" fill="${p.textSecondary}">${xml(fitText(copy.workflowDepth, 24))}</text>`,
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
          renderSegmentedBar(dx, deepTop + 40, leftSubW, 8, compRaw.map(c => ({ color: c.color, share: (c.val / compSum) * 100 }))),
        );
        let cy = deepTop + 68;
        for (const item of compRaw.slice(0, 3)) {
          const pctStr = formatSharePct(item.val, compSum);
          parts.push(
            `<circle cx="${dx + 4}" cy="${cy - 4}" r="3.5" fill="${item.color}"/>`,
            `<text x="${dx + 14}" y="${cy}" font-family="${p.bodyFont}" font-size="12" fill="${p.textSecondary}">${xml(fitText(item.label, 14))}</text>`,
            `<text x="${splitX}" y="${cy}" font-family="${p.monoFont}" font-size="11.5" font-weight="500" text-anchor="end" fill="${p.textPrimary}">${formatAnnualTokens(item.val)} · ${xml(pctStr)}</text>`,
          );
          cy += 23;
        }
        if (agentLines[0]) {
          parts.push(`<text x="${dx}" y="${deepTop + 148}" font-family="${p.monoFont}" font-size="11" font-weight="500" fill="${p.textPrimary}">${xml(fitText(agentLines[0], 34))}</text>`);
        }

        parts.push(`<line x1="${splitX + 12}" y1="${deepTop + 36}" x2="${splitX + 12}" y2="${deepTop + deepH - 16}" stroke="${p.divider}" stroke-width="1"/>`);
        let ey = deepTop + 56;
        if (profile.codexEfforts.length > 0) {
          for (const eff of profile.codexEfforts.slice(0, 4)) {
            const barMaxW = Math.max(40, rightSubW - 92);
            const effW = Math.max(4, Math.round((eff.sharePercent / 100) * barMaxW));
            parts.push(
              `<text x="${rightSubX}" y="${ey}" font-family="${p.monoFont}" font-size="11" font-weight="500" fill="${p.textPrimary}">${xml(eff.key.toUpperCase())}</text>`,
              `<rect x="${rightSubX + 50}" y="${ey - 7}" width="${barMaxW}" height="6" rx="2" fill="${p.divider}"/>`,
              `<rect x="${rightSubX + 50}" y="${ey - 7}" width="${effW}" height="6" rx="2" fill="${p.accent}"/>`,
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

      // Half-width card layout (h = 204)
      parts.push(
        renderSegmentedBar(dx, deepTop + 38, dInnerW, 7, compRaw.map(c => ({ color: c.color, share: (c.val / compSum) * 100 }))),
      );
      const compSummary = compRaw
        .map(c => `${c.label} ${formatSharePct(c.val, compSum)}`)
        .join(' · ');
      parts.push(
        `<text x="${dx}" y="${deepTop + 58}" font-family="${p.monoFont}" font-size="10" fill="${p.textSecondary}">${xml(fitText(compSummary, 34))}</text>`,
        `<line x1="${dx}" y1="${deepTop + 68}" x2="${dRight}" y2="${deepTop + 68}" stroke="${p.divider}" stroke-width="1"/>`,
      );

      if (profile.codexEfforts.length > 0) {
        let ey = deepTop + 88;
        const barMaxW = Math.max(40, dInnerW - 88);
        for (const eff of profile.codexEfforts.slice(0, 4)) {
          const effW = Math.max(4, Math.round((eff.sharePercent / 100) * barMaxW));
          parts.push(
            `<text x="${dx}" y="${ey}" font-family="${p.monoFont}" font-size="10.5" font-weight="500" fill="${p.textPrimary}">${xml(eff.key.toUpperCase())}</text>`,
            `<rect x="${dx + 46}" y="${ey - 7}" width="${barMaxW}" height="6" rx="2" fill="${p.divider}"/>`,
            `<rect x="${dx + 46}" y="${ey - 7}" width="${effW}" height="6" rx="2" fill="${p.accent}"/>`,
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
            `<text x="${dRight}" y="${cy}" font-family="${p.monoFont}" font-size="11.5" font-weight="500" text-anchor="end" fill="${p.textPrimary}">${formatAnnualTokens(item.val)}</text>`,
          );
          cy += 22;
        }
      }

      if (agentLines[0]) {
        parts.push(
          `<text x="${dx}" y="${deepTop + 170}" font-family="${p.monoFont}" font-size="10.5" font-weight="500" fill="${p.textPrimary}">${xml(fitText(agentLines[0], 33))}</text>`,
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

    y = deepTop + deepH + 16;
    drawEditorialRule(y - 8);
  }

  // 7. Pattern Archetype + Milestones & High-Value Achievements Banner
  const selectedBadges = selectAnnualAchievements(profile, options);
  const badgeTop = y;
  const pillGap = 8;
  const pillRowStep = 28;
  const maxPillsW = contentW - 32;
  const perPillMaxChars = selectedBadges.length <= 2 ? 26 : 20;
  const laidOutPills: { svg: string; row: number }[] = [];
  if (selectedBadges.length > 0) {
    let px = left + 16;
    let row = 0;
    for (const badge of selectedBadges) {
      const label = fitText(`★ ${badge.title}`, perPillMaxChars);
      let pill = renderTag(
        px,
        badgeTop + 78 + row * pillRowStep,
        label,
        p.accentBg,
        p.accentStroke,
        p.accentText,
        p.bodyFont,
        10.5,
        22,
      );
      if (px > left + 16 && px + pill.width > left + 16 + maxPillsW) {
        row += 1;
        px = left + 16;
        pill = renderTag(
          px,
          badgeTop + 78 + row * pillRowStep,
          label,
          p.accentBg,
          p.accentStroke,
          p.accentText,
          p.bodyFont,
          10.5,
          22,
        );
      }
      laidOutPills.push({ svg: pill.svg, row });
      px += pill.width + pillGap;
    }
  }
  const pillRows = laidOutPills.length > 0 ? laidOutPills[laidOutPills.length - 1].row + 1 : 0;
  const badgeH = pillRows === 0 ? 72 : 84 + pillRows * pillRowStep;
  if (p.kind === 'editorial') {
    parts.push(
      `<rect x="${left}" y="${badgeTop + 4}" width="${contentW}" height="${badgeH - 8}" rx="${p.panelRadius}" fill="none" stroke="${p.cardStroke}" stroke-width="1.2"/>`,
    );
  } else {
    parts.push(
      `<rect x="${left}" y="${badgeTop}" width="${contentW}" height="${badgeH}" rx="${p.panelRadius}" fill="${p.panelBg}" fill-opacity="${p.panelOpacity}" stroke="${p.panelStroke}" stroke-width="1"/>`,
    );
  }
  const emblemX = left + 30;
  const emblemY = badgeTop + 36;
  parts.push(renderEmblem(emblemX, emblemY, p));

  const titleX = left + 56;
  const showMilestones = options.showMilestones && profile.milestonesCount > 0;
  const milestoneText = `${profile.milestonesCount} ${copy.milestones}`;
  const milestoneW = showMilestones ? Math.max(72, Math.ceil(approxWidth(milestoneText) * 11 + 18)) : 0;
  const maxPatternChars = showMilestones ? 28 : 40;
  const patternName = archetypeTitle(profile.archetype, copy);
  const patternSub = archetypeSubtitle(profile, copy, showTools);

  parts.push(
    `<text x="${titleX}" y="${emblemY - 4}" font-family="${p.bodyFont}" font-size="14.5" font-weight="600" fill="${p.textPrimary}">${xml(fitText(patternName, maxPatternChars))}</text>`,
    `<text x="${titleX}" y="${emblemY + 15}" font-family="${p.bodyFont}" font-size="12" fill="${p.textSecondary}">${xml(fitText(patternSub, maxPatternChars + 10))}</text>`,
  );
  if (showMilestones) {
    parts.push(
      renderTag(
        right - milestoneW - 16,
        emblemY - 11,
        fitText(milestoneText, 18),
        p.kind === 'editorial' ? p.panelBg : p.cardBg,
        p.kind === 'editorial' ? p.panelStroke : p.strongDivider,
        p.textSecondary,
        p.monoFont,
        11,
        22,
      ).svg,
    );
  }
  if (laidOutPills.length > 0) {
    parts.push(
      `<line x1="${left + 16}" y1="${badgeTop + 68}" x2="${right - 16}" y2="${badgeTop + 68}" stroke="${p.divider}" stroke-width="1"/>`,
      ...laidOutPills.map(item => item.svg),
    );
  }

  // 8. Footer (Attribution + Coverage Note)
  const footerDividerY = badgeTop + badgeH + 16;
  const footerY = footerDividerY + 24;
  const height = footerY + 32;
  parts.push(`<line x1="${left}" y1="${footerDividerY}" x2="${right}" y2="${footerDividerY}" stroke="${p.divider}" stroke-width="1"/>`);
  const leftFooter = options.showAttribution ? copy.creditLine : copy.local;
  const rightFooter = profile.coverage === 'partial' ? copy.partial : copy.localShort;
  parts.push(
    `<text x="${left}" y="${footerY}" font-family="${p.bodyFont}" font-size="11.5" fill="${p.textMuted}">${xml(fitText(leftFooter, 52))}</text>`,
    `<text x="${right}" y="${footerY}" font-family="${p.monoFont}" font-size="11" text-anchor="end" fill="${p.textMuted}">${xml(fitText(rightFooter, 24))}</text>`,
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
  const isCjk = /^(?:zh|ja|ko)/i.test(locale);
  const headingWeight = isCjk ? '600' : '500';
  const width = 1040;
  const height = 600;
  const left = 40;
  const right = width - 40;
  const parts: string[] = [];

  // Header strip
  const customTitle = sanitizeAnnualCustomTitle(options.customTitle);
  const patternName = archetypeTitle(profile.archetype, copy);
  const patternTagText = fitText(patternName, 26);
  const patternTagW = Math.max(88, Math.ceil(approxWidth(patternTagText) * 11 + 18));
  const scopeBase = profile.yearToDate ? `${copy.localBadge} · ${copy.yearToDate}` : copy.localBadge;
  const scopeText = customTitle ? `${customTitle} · ${scopeBase}` : scopeBase;

  parts.push(
    `<text x="${left}" y="66" font-family="${p.displayFont}" font-size="28" font-weight="600"${isCjk ? '' : ' letter-spacing="-0.02em"'} fill="${p.accent}">${profile.year}</text>`,
    `<text x="${left + 80}" y="65" font-family="${p.bodyFont}" font-size="22" font-weight="${headingWeight}" fill="${p.textPrimary}">${xml(fitText(copy.title, 28))}</text>`,
    renderTag(right - patternTagW, 44, patternTagText, p.accentBg, p.accentStroke, p.accentText, p.monoFont, 11, 24).svg,
    `<text x="${right - patternTagW - 14}" y="60" font-family="${p.monoFont}" font-size="11" font-weight="400" text-anchor="end" fill="${p.textMuted}">${xml(fitText(scopeText, 24))}</text>`,
    `<line x1="${left}" y1="88" x2="${right}" y2="88" stroke="${p.kind === 'editorial' ? p.strongDivider : p.divider}" stroke-width="${p.kind === 'editorial' ? '2' : '1'}"/>`,
  );

  // Left column (x: 40..396, width: 356) & Right column (x: 412..1000, width: 588)
  const colTop = 104;
  const leftW = 356;
  const rightX = left + leftW + 16;
  const rightW = right - rightX;
  const topRowH = 220;
  const bottomRowTop = colTop + topRowH + 16;
  const bottomRowH = 196;

  // Left Card 1: Hero Token + Cache + 2x2 Records/Estimate Grid
  parts.push(
    `<rect x="${left}" y="${colTop}" width="${leftW}" height="${topRowH}" rx="${p.panelRadius}" fill="${p.panelBg}" fill-opacity="${p.panelOpacity}" stroke="${p.panelStroke}" stroke-width="1"/>`,
  );
  const tokStr = formatAnnualTokens(profile.totalProcessedTokens);
  parts.push(
    `<text x="${left + 20}" y="${colTop + 50}" font-family="${p.displayFont}" font-size="40" font-weight="600"${isCjk ? '' : ' letter-spacing="-0.02em"'} fill="${p.textPrimary}">${xml(tokStr)}</text>`,
    `<text x="${left + 20}" y="${colTop + 72}" font-family="${p.bodyFont}" font-size="12" font-weight="${headingWeight}" fill="${p.textSecondary}">${xml(fitText(copy.tokensProcessed, 28))}</text>`,
  );
  if (profile.overallCacheHitRate !== null) {
    parts.push(
      renderTag(
        left + 20,
        colTop + 82,
        fitText(`${Math.round(profile.overallCacheHitRate * 100)}% ${copy.cacheHit} · ${formatAnnualTokens(profile.totalCachedTokens)}`, 28),
        p.accentBg,
        p.accentStroke,
        p.accentText,
        p.monoFont,
        10.5,
        22,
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
  const hasTotalSessions = profile.totalSessions !== null && profile.totalSessions > 0;
  const r2LeftUsesDailyAvg = options.showRecords && !hasTotalSessions && showEst;
  const r2LeftShowsStreak = options.showRecords && !hasTotalSessions && !showEst;
  const r2RightShowsStreak = !options.showRecords || !profile.peakDay;
  const r2LeftVal = options.showRecords
    ? (hasTotalSessions
      ? formatExactCount(profile.totalSessions!, locale)
      : r2LeftUsesDailyAvg
        ? formatAnnualTokens(profile.avgTokensPerActiveDay)
        : `${profile.longestStreak}d`)
    : `${profile.activeMonths}/12`;
  const r2LeftLabel = options.showRecords
    ? (hasTotalSessions
      ? copy.sessionsLabel
      : r2LeftUsesDailyAvg
        ? copy.dailyAvg
        : capitalizeFirst(copy.bestStreak))
    : copy.activeMonths;
  const r2RightVal = options.showRecords
    ? (profile.peakDay ? peakLabel : `${profile.longestStreak}d`)
    : formatAnnualTokens(profile.avgTokensPerActiveDay);
  const r2RightLabel = options.showRecords
    ? (profile.peakDay ? copy.peakDay : capitalizeFirst(copy.bestStreak))
    : copy.dailyAvg;

  parts.push(
    `<text x="${left + 20}" y="${colTop + 144}" font-family="${p.displayFont}" font-size="20" font-weight="600" fill="${showEst ? p.estimateColor : p.accent}">${xml(fitText(r1LeftVal, 14))}</text>`,
    `<text x="${left + 20}" y="${colTop + 160}" font-family="${p.bodyFont}" font-size="10.5" fill="${p.textMuted}">${xml(fitText(r1LeftLabel, 20))}</text>`,
    `<text x="${left + leftW - 20}" y="${colTop + 144}" font-family="${p.displayFont}" font-size="20" font-weight="600" text-anchor="end" fill="${p.textPrimary}">${xml(r1RightVal)}</text>`,
    `<text x="${left + leftW - 20}" y="${colTop + 160}" font-family="${p.bodyFont}" font-size="10.5" text-anchor="end" fill="${p.textMuted}">${xml(fitText(r1RightLabel, 18))}</text>`,

    `<text x="${left + 20}" y="${colTop + 192}" font-family="${p.displayFont}" font-size="18" font-weight="600" fill="${p.textPrimary}">${xml(fitText(r2LeftVal, 14))}</text>`,
    `<text x="${left + 20}" y="${colTop + 208}" font-family="${p.bodyFont}" font-size="10.5" fill="${p.textMuted}">${xml(fitText(r2LeftLabel, 20))}</text>`,
    `<text x="${left + leftW - 20}" y="${colTop + 192}" font-family="${p.displayFont}" font-size="17" font-weight="600" text-anchor="end" fill="${options.showRecords && profile.peakDay ? p.accent : p.textPrimary}">${xml(fitText(r2RightVal, 16))}</text>`,
    `<text x="${left + leftW - 20}" y="${colTop + 208}" font-family="${p.bodyFont}" font-size="10.5" text-anchor="end" fill="${p.textMuted}">${xml(fitText(r2RightLabel, 18))}</text>`,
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
      `<text x="${left + 20}" y="${bottomRowTop + 26}" font-family="${p.bodyFont}" font-size="12" font-weight="${headingWeight}" fill="${p.textSecondary}">${xml(fitText(copy.topModels, 28))}</text>`,
    );
    let my = bottomRowTop + 52;
    const allowTwoLineShift = modelRows.length <= 2;
    for (const row of modelRows) {
      const rosterEntry = profile.modelRoster.find(r => r.provider === row.provider);
      const primaryPct = rosterEntry?.models[0]?.sharePercent;
      const singleLineText = primaryPct ? `${row.primary} (${primaryPct}%)` : row.primary;
      parts.push(
        `<circle cx="${left + 24.5}" cy="${my - 4}" r="3.8" fill="${p.providerColors[row.provider]}"/>`,
        `<text x="${left + 35}" y="${my}" font-family="${p.bodyFont}" font-size="12.5" font-weight="500" fill="${p.textSecondary}">${xml(providerDisplayName(row.provider))}</text>`,
        `<text x="${left + leftW - 20}" y="${my}" font-family="${p.monoFont}" font-size="12" font-weight="600" text-anchor="end" fill="${p.textPrimary}">${xml(fitText(row.isShift && allowTwoLineShift ? row.primary : singleLineText, 15))}</text>`,
      );
      if (row.isShift && allowTwoLineShift) {
        parts.push(
          `<text x="${left + leftW - 20}" y="${my + 16}" font-family="${p.monoFont}" font-size="10.5" text-anchor="end" fill="${p.accentText}">${xml(fitText(row.sub, 22))}</text>`,
        );
        my += 44;
      } else {
        my += 30;
      }
    }
    if (options.showWorkflowDepth) {
      parts.push(`<line x1="${left + 20}" y1="${bottomRowTop + 144}" x2="${left + leftW - 20}" y2="${bottomRowTop + 144}" stroke="${p.divider}" stroke-width="1"/>`);
      const depthFoot = effortSummary
        ? effortSummary
        : `${capitalizeFirst(copy.cacheShort)} ${formatAnnualTokens(profile.totalCachedTokens)} · ${copy.outputTokens} ${formatAnnualTokens(profile.totalOutputTokens)}`;
      parts.push(
        `<text x="${left + 20}" y="${bottomRowTop + 166}" font-family="${p.monoFont}" font-size="10.5" font-weight="500" fill="${p.textPrimary}">${xml(fitText(depthFoot, 42))}</text>`,
      );
      const subParts: string[] = [];
      if (profile.codexSubagentShare !== null) {
        subParts.push(`${copy.subagentShare} ${Math.round(profile.codexSubagentShare * 100)}%`);
      }
      if (profile.longestStreak >= 2 && options.showRecords && !r2LeftShowsStreak && !r2RightShowsStreak) {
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
      `<text x="${left + 20}" y="${bottomRowTop + 26}" font-family="${p.bodyFont}" font-size="12" font-weight="${headingWeight}" fill="${p.textSecondary}">${xml(fitText(copy.workflowDepth, 28))}</text>`,
    );
    let ey = bottomRowTop + 56;
    if (profile.codexEfforts.length > 0) {
      const barMaxW = leftW - 134;
      for (const eff of profile.codexEfforts.slice(0, 4)) {
        const effW = Math.max(4, Math.round((eff.sharePercent / 100) * barMaxW));
        parts.push(
          `<text x="${left + 20}" y="${ey}" font-family="${p.monoFont}" font-size="11" font-weight="500" fill="${p.textPrimary}">${xml(eff.key.toUpperCase())}</text>`,
          `<rect x="${left + 72}" y="${ey - 7}" width="${barMaxW}" height="6" rx="2" fill="${p.divider}"/>`,
          `<rect x="${left + 72}" y="${ey - 7}" width="${effW}" height="6" rx="2" fill="${p.accent}"/>`,
          `<text x="${left + leftW - 20}" y="${ey}" font-family="${p.monoFont}" font-size="11" text-anchor="end" fill="${p.textSecondary}">${eff.sharePercent}%</text>`,
        );
        ey += 24;
      }
    } else {
      const comp = [
        { label: capitalizeFirst(copy.cacheShort), val: profile.totalCachedTokens, color: p.accent },
        { label: copy.freshInput, val: profile.totalFreshTokens, color: p.providerColors.claude },
        { label: copy.outputTokens, val: profile.totalOutputTokens, color: p.providerColors.antigravity },
      ].filter(item => item.val > 0);
      const compSum = comp.reduce((a, b) => a + b.val, 0) || 1;
      parts.push(
        renderSegmentedBar(left + 20, bottomRowTop + 42, leftW - 40, 8, comp.map(c => ({ color: c.color, share: (c.val / compSum) * 100 }))),
      );
      let cy = bottomRowTop + 74;
      for (const item of comp) {
        parts.push(
          `<circle cx="${left + 24}" cy="${cy - 4}" r="3.5" fill="${item.color}"/>`,
          `<text x="${left + 34}" y="${cy}" font-family="${p.bodyFont}" font-size="12" fill="${p.textSecondary}">${xml(fitText(item.label, 16))}</text>`,
          `<text x="${left + leftW - 20}" y="${cy}" font-family="${p.monoFont}" font-size="12" font-weight="500" text-anchor="end" fill="${p.textPrimary}">${formatAnnualTokens(item.val)} (${Math.round((item.val / compSum) * 100)}%)</text>`,
        );
        cy += 24;
      }
    }
    const agentLines = buildWorkflowAgentLines(profile, copy, locale);
    if (agentLines[0]) {
      parts.push(`<text x="${left + 20}" y="${bottomRowTop + 168}" font-family="${p.monoFont}" font-size="11" font-weight="500" fill="${p.textPrimary}">${xml(fitText(agentLines[0], 42))}</text>`);
    }
  } else {
    parts.push(
      `<text x="${left + 20}" y="${bottomRowTop + 26}" font-family="${p.bodyFont}" font-size="12" font-weight="${headingWeight}" fill="${p.textSecondary}">${xml(fitText(copy.cadenceHighlights, 28))}</text>`,
      `<text x="${left + 20}" y="${bottomRowTop + 68}" font-family="${p.bodyFont}" font-size="13" fill="${p.textSecondary}">${xml(fitText(copy.activeMonths, 18))}</text>`,
      `<text x="${left + leftW - 20}" y="${bottomRowTop + 68}" font-family="${p.monoFont}" font-size="14" font-weight="600" text-anchor="end" fill="${p.textPrimary}">${profile.activeMonths} / 12</text>`,
      `<text x="${left + 20}" y="${bottomRowTop + 104}" font-family="${p.bodyFont}" font-size="13" fill="${p.textSecondary}">${xml(fitText(capitalizeFirst(copy.bestStreak), 18))}</text>`,
      `<text x="${left + leftW - 20}" y="${bottomRowTop + 104}" font-family="${p.monoFont}" font-size="14" font-weight="600" text-anchor="end" fill="${p.textPrimary}">${profile.longestStreak}d</text>`,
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
    `<text x="${rightX + 20}" y="${colTop + 28}" font-family="${p.bodyFont}" font-size="12" font-weight="${headingWeight}" fill="${p.textSecondary}">${xml(fitText(heatTitle, 34))}</text>`,
    `<text x="${rightX + rightW - 20}" y="${colTop + 28}" font-family="${p.monoFont}" font-size="11" font-weight="500" text-anchor="end" fill="${p.accentText}">${xml(fitText(heatRightMeta, 34))}</text>`,
  );

  // Calendar grid (53 cols x 7 rows)
  const gridLeft = rightX + 20;
  const gridTop = colTop + 64;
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
      `<rect x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" width="${cellW.toFixed(1)}" height="${cellH.toFixed(1)}" rx="2" fill="${p.heatmap[cell.level]}"/>`,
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
      `<text x="${rcLeft}" y="${bottomRowTop + 26}" font-family="${p.bodyFont}" font-size="12" font-weight="${headingWeight}" fill="${p.textSecondary}">${xml(fitText(copy.providerScorecard, 26))}</text>`,
      `<text x="${colTokX}" y="${bottomRowTop + 26}" font-family="${p.monoFont}" font-size="10.5" font-weight="500" text-anchor="end" fill="${p.textMuted}">${xml(fitText(copy.tokensShort, 10))}</text>`,
      `<text x="${colDaysX}" y="${bottomRowTop + 26}" font-family="${p.monoFont}" font-size="10.5" font-weight="500" text-anchor="end" fill="${p.textMuted}">${xml(fitText(capitalizeFirst(copy.daysShort), 8))}</text>`,
      `<text x="${colCacheX}" y="${bottomRowTop + 26}" font-family="${p.monoFont}" font-size="10.5" font-weight="500" text-anchor="end" fill="${p.textMuted}">${xml(fitText(capitalizeFirst(copy.cacheShort), 8))}</text>`,
      `<text x="${colLastX}" y="${bottomRowTop + 26}" font-family="${p.monoFont}" font-size="10.5" font-weight="500" text-anchor="end" fill="${p.textMuted}">${xml(fitText(capitalizeFirst(showEst ? copy.estShort : copy.sessionsLabel), 12))}</text>`,
      renderSegmentedBar(
        rcLeft,
        bottomRowTop + 37,
        rcInnerW,
        8,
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
        `<circle cx="${rcLeft + 4.5}" cy="${py - 4}" r="4" fill="${p.providerColors[pr.provider]}"/>`,
        `<text x="${rcLeft + 15}" y="${py}" font-family="${p.bodyFont}" font-size="13" font-weight="500" fill="${p.textPrimary}">${xml(providerDisplayName(pr.provider))}</text>`,
        `<text x="${colTokX}" y="${py}" font-family="${p.monoFont}" font-size="12" font-weight="500" text-anchor="end" fill="${p.textPrimary}">${xml(tokText)}</text>`,
        `<text x="${colDaysX}" y="${py}" font-family="${p.monoFont}" font-size="12" text-anchor="end" fill="${p.textSecondary}">${xml(daysText)}</text>`,
        `<text x="${colCacheX}" y="${py}" font-family="${p.monoFont}" font-size="12" font-weight="500" text-anchor="end" fill="${p.textSecondary}">${xml(cacheText)}</text>`,
        `<text x="${colLastX}" y="${py}" font-family="${p.monoFont}" font-size="12" font-weight="500" text-anchor="end" fill="${lastColor}">${xml(fitText(lastText, 13))}</text>`,
      );
      py += 29;
    }
  } else {
    parts.push(
      `<text x="${rcLeft}" y="${bottomRowTop + 26}" font-family="${p.bodyFont}" font-size="12" font-weight="${headingWeight}" fill="${p.textSecondary}">${xml(fitText(copy.tokenComposition, 28))}</text>`,
    );
    const total = profile.totalProcessedTokens || 1;
    parts.push(
      renderSegmentedBar(rcLeft, bottomRowTop + 40, rcInnerW, 10, [
        { color: p.accent, share: (profile.totalCachedTokens / total) * 100 },
        { color: p.providerColors.claude, share: (profile.totalFreshTokens / total) * 100 },
        { color: p.providerColors.antigravity, share: (profile.totalOutputTokens / total) * 100 },
      ]),
      `<text x="${rcLeft}" y="${bottomRowTop + 82}" font-family="${p.monoFont}" font-size="12.5" fill="${p.textPrimary}">${xml(fitText(`${copy.cachedInput} ${formatAnnualTokens(profile.totalCachedTokens)} · ${copy.freshInput} ${formatAnnualTokens(profile.totalFreshTokens)} · ${copy.outputTokens} ${formatAnnualTokens(profile.totalOutputTokens)}`, 64))}</text>`,
    );
  }

  // Bottom badges inside Right Card 2
  const githubBadges = selectAnnualAchievements(profile, options);
  const metaChips: string[] = [];
  if (githubBadges.length > 0) {
    for (const badge of githubBadges.slice(0, 4)) {
      metaChips.push(fitText(`★ ${badge.title}`, 22));
    }
  } else {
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
  }
  const milestoneMeta = options.showMilestones && profile.milestonesCount > 0
    ? fitText(`${profile.milestonesCount} ${copy.milestones}`, 18)
    : '';
  if (metaChips.length || milestoneMeta) {
    const dividerY = bottomRowTop + 148;
    const sep = '  ·  ';
    // Right Card 2 inner width is 548px; at 10.5px bodyFont (~11px per approxWidth unit),
    // 45 approxWidth units leaves generous right margin and never overflows rcRight.
    const maxLineUnits = 45;
    const allItems = milestoneMeta ? [...metaChips, milestoneMeta] : metaChips;
    const singleLine = allItems.join(sep);
    parts.push(
      `<line x1="${rcLeft}" y1="${dividerY}" x2="${rcRight}" y2="${dividerY}" stroke="${p.divider}" stroke-width="1"/>`,
    );
    if (approxWidth(singleLine) <= maxLineUnits) {
      parts.push(
        `<text x="${rcLeft}" y="${bottomRowTop + 174}" font-family="${p.bodyFont}" font-size="11" fill="${p.textSecondary}">${xml(singleLine)}</text>`,
      );
    } else {
      const splitAt = Math.max(1, Math.ceil(metaChips.length / 2));
      const line1 = fitText(metaChips.slice(0, splitAt).join(sep), maxLineUnits);
      const line2Items = metaChips.slice(splitAt);
      const line2Max = milestoneMeta
        ? Math.max(16, maxLineUnits - Math.ceil(approxWidth(milestoneMeta)) - 2)
        : maxLineUnits;
      const line2 = fitText(line2Items.join(sep), line2Max);
      parts.push(
        `<text x="${rcLeft}" y="${bottomRowTop + 167}" font-family="${p.bodyFont}" font-size="10.5" fill="${p.textSecondary}">${xml(line1)}</text>`,
      );
      if (line2) {
        parts.push(
          `<text x="${rcLeft}" y="${bottomRowTop + 184}" font-family="${p.bodyFont}" font-size="10.5" fill="${p.textSecondary}">${xml(line2)}</text>`,
        );
      }
      if (milestoneMeta) {
        parts.push(
          `<text x="${rcRight}" y="${bottomRowTop + 184}" font-family="${p.monoFont}" font-size="10.5" text-anchor="end" fill="${p.textMuted}">${xml(milestoneMeta)}</text>`,
        );
      }
    }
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
    `<text x="${right}" y="${footerY}" font-family="${p.monoFont}" font-size="11" text-anchor="end" fill="${p.textMuted}">${xml(fitText(rightFooter, 48))}</text>`,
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
