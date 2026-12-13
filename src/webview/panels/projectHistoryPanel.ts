import { I18n } from '../../i18n';
import { buildProjectHistory } from '../../projectHistory';
import { projectHandle, type HistoryState, type projectCatalog } from '../../projectHistory/catalog';
import { SESSION_PAGE_SIZE, type ProviderDay } from '../../projectHistory/timeline';
import { NEUTRAL_CODEX_PROJECT_KEY } from '../../providers/codex/codexIdentity';
import { dayKeyInRange, type CivilDayRange } from '../../globalTimeRange';
import type { UsageProvider } from '../../providers/providerTypes';
import type { WebviewHost } from '../types';

const names = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity' };
const esc = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export function renderHistoryToggle(host: WebviewHost, provider: UsageProvider, key?: string): string {
  if (!host.projectHistoryScope || !key || (provider === 'claude'
    ? !/^(?:\/|[a-z]:[\\/])/i.test(key)
    : !/^[0-9a-f]{64}$/.test(key) || key === NEUTRAL_CODEX_PROJECT_KEY)) return '';
  const handle = projectHandle(host.projectHistoryScope, provider, key);
  const open = host.projectHistoryState?.project === handle;
  const label = open ? I18n.t.projectHistory.close : I18n.t.projectHistory.open;
  return `<button type="button" class="ph-link" id="ph-${handle}" aria-expanded="${open}"
    data-history-project="${handle}">${esc(label)}</button>`;
}

export function renderHistoryPicker(): string {
  const copy = I18n.t.projectHistory;
  return `<div class="ph-toolbar"><button type="button" id="ph-pick" class="ph-link" data-history-pick>
    ${esc(copy.title)} · ${esc(copy.pick)} ▾</button></div>`;
}

function badge(provider: UsageProvider) {
  return provider === 'antigravity' ? ` <span class="ph-note">${esc(I18n.t.projectHistory.inferred)}</span>` : '';
}

function providerEvent(row: ProviderDay): string {
  const copy = I18n.t.projectHistory;
  const models = row.firstSeen ? row.models : row.firstModels.length ? row.firstModels : row.models;
  const prefix = row.firstSeen ? esc(copy.first) + ' ' : '';
  const change = !row.firstSeen && row.firstModels.length ? esc(copy.newModel) + ' ' : '';
  return `<span class="ph-event">${prefix}<strong>${names[row.provider]}</strong>${badge(row.provider)}${
    models.length ? ' · ' + change + esc(models.join(', ')) : ''}</span>`;
}

type History = ReturnType<typeof buildProjectHistory>;
type Selection = ReturnType<History['select']>;

// Keep one range per host snapshot. Closing or invalidating the history releases it.
const selections = new WeakMap<History, {
  start: string | null; end: string; selected: Selection; milestones: Selection['days'];
}>();

function selectRange(history: History, { startDayKey: start, endDayKey: end }: CivilDayRange) {
  const cached = selections.get(history);
  if (cached && cached.start === start && cached.end === end) return cached;
  const selected = history.select({ startDayKey: start, endDayKey: end });
  const milestones = selected.days.filter(({ day, providers }) => day === selected.firstDay || day === selected.lastDay ||
    providers.some(row => row.firstSeen || row.firstModels.length));
  const entry = { start, end, selected, milestones };
  selections.set(history, entry);
  return entry;
}

function sessions(selected: Selection, state: HistoryState, name: string, day: string, incomplete: boolean,
  sessionHandle: ReturnType<typeof projectCatalog>['sessionHandle']) {
  const copy = I18n.t.projectHistory;
  const popup = I18n.t.popup;
  let offset = state.offset ?? 0;
  let { rows, total } = selected.sessionsOn(day, offset, sessionHandle);
  if (offset && offset >= total) {
    offset = Math.floor(Math.max(0, total - 1) / SESSION_PAGE_SIZE) * SESSION_PAGE_SIZE;
    rows = selected.sessionsOn(day, offset, sessionHandle).rows;
  }
  const metric = (value: number | null) => value === null ? '—' : I18n.formatNumber(value);
  const links = rows.map(row => {
    const provider = names[row.provider];
    const model = row.models.join(', ') || '—';
    const title = `${provider} · ${copy.session} #${row.handle!.slice(-6)}`;
    const summary = [
      [popup.project, name], [popup.date, day], [popup.model, model],
      [popup.inputTokens, metric(row.inputTokens)], [popup.outputTokens, metric(row.outputTokens)],
      [copy.dated, `${row.firstDay} – ${row.lastDay}`],
      [copy.inRange, String(row.activeDays)],
    ];
    if (row.provider === 'antigravity') summary.push([provider, copy.inferred]);
    return `<div class="ph-session"><span class="ph-${row.provider}">${provider}${badge(row.provider)} · ${esc(model)} <span class="ph-code">#${row.handle!.slice(-6)}</span>
        <span class="ph-metrics">${esc(popup.inputTokens)} ${metric(row.inputTokens)} · ${esc(popup.outputTokens)} ${metric(row.outputTokens)}</span></span>
      <button type="button" class="ph-link" data-action="openSessionDrawer" data-drawer-history
        data-drawer-key="history-${state.project}-${day}-${row.provider}-${row.handle}" data-drawer-provider="${row.provider}"
        data-title="${esc(title)}" data-drawer-summary="${esc(JSON.stringify(summary))}"
        aria-label="${esc(copy.view + ' · ' + title)}">${esc(copy.view)} →</button></div>`;
  }).join('');
  const page = (n: number, label: string) => `<button type="button" class="ph-link" data-history-offset="${n}">${esc(label)}</button>`;
  const subset = incomplete && rows.length ? `<div class="ph-subset">${esc(copy.linked)} · ${I18n.formatNumber(total)}</div>` : '';
  const controls = total > SESSION_PAGE_SIZE ? `<div class="ph-pages">
    ${offset ? page(offset - SESSION_PAGE_SIZE, copy.previous) : ''}
    <span>${offset + 1}–${offset + rows.length} / ${total}</span>
    ${offset + rows.length < total ? page(offset + SESSION_PAGE_SIZE, copy.next) : ''}</div>` : '';
  return { offset, html: `<div class="ph-sessions">${subset}${links || esc(copy.noSessions)}${controls}</div>` };
}

export function renderProjectHistory(
  catalog: ReturnType<typeof projectCatalog>, state: HistoryState, bounds: CivilDayRange,
  timeZone: string, asOfDay: string, prepared?: History,
): string {
  const copy = I18n.t.projectHistory;
  const choice = catalog.choice(state.project);
  const binding = catalog.resolve(state);
  const section = (page?: number) =>
    `<section class="ph" data-project-history data-history-state="${esc(JSON.stringify({ ...state, page: page || undefined }))}"
    aria-label="${esc(copy.title)}" tabindex="-1">`;
  const close = `<button type="button" class="ph-link" data-history-close aria-label="${esc(copy.close)}" title="${esc(copy.close)}">×</button>`;
  if (!binding || !choice) return section() + close + esc(copy.noProject) + '</section>';
  const history = prepared ?? buildProjectHistory({ ...binding, timeZone, asOfDay });
  const { selected, milestones } = selectRange(history, bounds);
  if (state.day && !dayKeyInRange(state.day, bounds)) state = { ...state, day: undefined, offset: undefined };
  const partial = history.sources.filter(row => row.coverage === 'partial');
  const issues = partial.map(row => names[row.provider]).join(', ');
  const overlap = partial.some(row => row.issues.includes('ambiguous-day'));
  const hinted = partial.some(row => row.issues.includes('directory-hint'));
  const coverage = partial.length ? `<details class="ph-coverage" data-persist="project-history-coverage"><summary id="ph-coverage" class="ph-note">ⓘ ${esc(copy.partial)}</summary>
    ${issues} · ${esc(copy.unavailable)} ${hinted ? esc(copy.hint) : ''} ${overlap ? esc(copy.overlap) : ''}</details>` : '';
  const link = catalog.codexChoices.find(row => row.handle === state.codex);
  const codex = catalog.codexChoices.length && choice.providers.join() !== 'codex'
    ? `<button type="button" class="ph-link" data-history-codex>${esc(copy.chooseCodex)} · ${
      link ? esc(link.name) + ' ' + link.handle.slice(-6) : esc(copy.automatic)} ▾</button>` : '';
  const timeline = state.showAll ? selected.days : milestones;
  const pageSize = 60;
  const last = Math.max(0, Math.ceil(timeline.length / pageSize) - 1);
  const expanded = state.day ? timeline.findIndex(item => item.day === state.day) : -1;
  const gap = state.day && expanded < 0;
  const page = expanded < 0 ? Math.min(last, state.page ?? 0) : Math.floor(expanded / pageSize);
  const start = page * pageSize;
  const end = Math.min(start + pageSize, timeline.length);
  const pageLink = (n: number, label: string) =>
    `<button type="button" class="ph-link" data-history-page="${n}">${esc(label)}</button>`;
  const paging = last ? `<div class="ph-pages">${page ? pageLink(page - 1, copy.previous) : ''}
    <span>${page + 1} / ${last + 1}</span>
    ${page < last ? pageLink(page + 1, copy.next) : ''}</div>` : '';
  const lines = timeline.slice(start, end).map(item => {
    const { day, providers } = item;
    const open = state.day === day;
    const total = providers.reduce((sum, p) => sum + (p.sessionCount ?? 0), 0);
    const incomplete = providers.some(p => p.sessionCount === null);
    const count = incomplete ? esc(copy.unknownCount)
      : esc((total === 1 ? copy.oneSession : copy.sessions).replace('{count}', I18n.formatNumber(total)));
    const links = open ? sessions(selected, state, choice.name, day, incomplete, catalog.sessionHandle) : undefined;
    if (links) state = { ...state, offset: links.offset || undefined };
    return `<li><button type="button" class="ph-day" id="ph-day-${day}" data-history-day="${day}" aria-expanded="${open}"
      ${open && milestones.includes(item) ? 'data-history-milestone' : ''}>
      <time datetime="${day}">${day}</time><span>${providers.map(providerEvent).join('')}</span>
      <span class="ph-count">${count} ${open ? '⌄' : '›'}</span></button>
      ${links?.html ?? ''}</li>`;
  }).join('');
  const all = bounds.startDayKey !== null ? `<button type="button" data-history-all class="ph-link">${esc(copy.allDates)}</button>` : '';
  const mode = (showAll: boolean, label: string, count: number) => {
    const active = !!state.showAll === showAll;
    return `<button type="button" class="ph-link" data-history-mode="${showAll ? 'all' : 'key'}"
      aria-pressed="${active}" ${active ? '' : 'data-history-toggle'}>${esc(label)} <b>${I18n.formatNumber(count)}</b></button>`;
  };
  const navigation = lines ? `<div class="ph-nav">
    <div class="ph-modes">${mode(false, copy.milestones, milestones.length)}${mode(true, copy.allDays, selected.days.length)}</div>
    ${last ? `<span class="ph-position">${start + 1}–${end} / ${timeline.length}</span>` : ''}
    <div class="ph-jump">
      <input type="date" id="ph-target" required aria-label="${esc(copy.go)}" aria-describedby="ph-gap"
        min="${bounds.startDayKey ?? '0001-01-01'}" max="${bounds.endDayKey}" value="${state.day ?? ''}">
      <button type="button" class="ph-link" data-history-go>${esc(copy.go)}</button>
      <button type="button" class="ph-link" data-history-latest="${selected.lastDay}">${esc(copy.recent)}</button>
    </div></div>
    <div id="ph-gap" role="status">${gap ? state.day + ' · ' + esc(copy.gap) : ''}</div>` : '';
  const empty = history.firstDay ? I18n.t.dashboardNavigation.noRangeData : copy.noActivity;
  const range = bounds.startDayKey ? `<span>${bounds.startDayKey} – ${bounds.endDayKey}</span>` : '';
  return `${section(page)}<div class="ph-heading"><strong>${esc(copy.title)} · ${esc(choice.name)}</strong>${coverage}
    <div class="ph-actions">${codex}${close}</div></div>
    <div class="ph-stats"><span>${esc(copy.earliest)} <b>${history.firstDay ?? '—'}</b></span>
      <span>${esc(copy.latest)} <b>${history.lastDay ?? '—'}</b></span>
      <span>${esc(bounds.startDayKey ? copy.inRange : copy.active)} <b>${selected.activeDays ? I18n.formatNumber(selected.activeDays) : '—'}</b></span>
      ${range}<span>${esc(timeZone)}</span>${all}</div>
    ${navigation}
    ${lines ? `<ol class="ph-rail">${lines}</ol>` : `<p>${esc(empty)}${hinted ? ' ' + esc(copy.hint) : ''}</p>`}
    <div class="ph-footer">${paging}</div></section>`;
}
