import { I18n } from '../i18n';
import type { TimelineCopy } from './host';
import type { TimelineRow } from './provider';
import type { SessionObservation } from './indexed';

type Source = TimelineRow['providers'][number];

export function timelineCopy() {
  const { nativeTimeline: t, providers, popup } = I18n.t;
  const names: Record<Source, string> = {
    claude: providers.claude,
    codex: providers.codexBeta,
    'antigravity-inferred': t.inferred,
  };
  const compact: Record<Source, string> = { claude: 'Cl', codex: 'Cx', 'antigravity-inferred': 'Ag~' };
  const providerName = (source: Source) => names[source];
  const root = (ordinal: number) => t.root.replace('{n}', String(ordinal));
  const describe: TimelineCopy['describe'] = row => {
    const label = (row.multipleRoots ? root(row.rootNumber) : t.short) + ' ' + row.day;
    const tools = row.providers.map(p => compact[p]).join('+');
    const description = '×' + row.sessionCount + ' ' + tools + (row.coverage === 'partial' ? '*' : '');
    const lines = [t.source, root(row.rootNumber), row.day, t.sessionsCount.replace('{n}', String(row.sessionCount)),
      row.providers.map(providerName).join(' · '), row.timeZone];
    if (row.coverage === 'partial') lines.push('* ' + t.partial);
    lines.push(t.toolsKey, t.observation, t.open);
    return { label, description, tooltip: lines.join('\n'), accessibilityLabel: lines.join(' · ') };
  };
  const numbers = new Intl.NumberFormat(I18n.getLocale());
  const metric = (value: number | null) => value === null ? t.unavailable : numbers.format(value);
  return {
    source: t.source, open: t.open, describe, providerName,
    sessionsTitle: (n: number, day: string, zone: string, detail = false) =>
      [root(n), day, detail ? t.summary : popup.sessions, zone].join(' · '),
    session: (ordinal: number, time: string) =>
      [t.session.replace('{n}', String(ordinal)), time].filter(Boolean).join(' · '),
    usage: (row: SessionObservation) => [
      (row.provider === 'claude' ? t.claudeInput : t.input) + ' ' + metric(row.inputTokens),
      t.output + ' ' + metric(row.outputTokens),
    ].join(' · '),
    sessionHint: t.sessionHint, expired: t.expired, back: t.back, unavailable: t.unavailable,
    models: t.models, time: t.time, partial: t.partial,
    enabled: t.enabled, disabled: t.disabled, unsupported: t.unsupported,
  };
}
