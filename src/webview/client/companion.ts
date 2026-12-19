import type { CompanionProviderId, CompanionProviderSnapshot, CompanionState } from '../../companionView';

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K, text = '', className = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(action: string): HTMLButtonElement {
  const node = element('button');
  node.type = 'button';
  node.dataset.action = action;
  return node;
}

function labelButton(node: HTMLButtonElement, label: string, glyph?: string): void {
  node.textContent = glyph ?? label;
  if (glyph) {
    node.title = label;
    node.setAttribute('aria-label', label);
  }
}

function metric(label: string, value: string): HTMLElement {
  const row = element('div', '', 'companion-row');
  row.append(element('span', label), element('strong', value, 'companion-value'));
  return row;
}

const percentFormatters = new Map<string, Intl.NumberFormat>();

function utilization(label: string, value: number, locale: string, estimated = false): HTMLElement {
  const bounded = Math.max(0, Math.min(value, 100));
  let fmt = percentFormatters.get(locale);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
    percentFormatters.set(locale, fmt);
  }
  const text = fmt.format(bounded / 100);
  const row = element('div', '', 'companion-meter');
  const severity = bounded >= 95 ? 'meter-critical' : bounded >= 80 ? 'meter-warning' : '';
  const bar = element('meter', '', severity);
  bar.max = 100;
  bar.value = bounded;
  bar.setAttribute('aria-label', label);
  const display = estimated ? '≈' + text : text;
  if (estimated) bar.setAttribute('aria-valuetext', display);
  row.append(metric(label, display), bar);
  return row;
}

function quota(
  provider: CompanionProviderSnapshot | undefined,
  { copy, locale }: CompanionState,
): HTMLElement[] {
  const rows: HTMLElement[] = [];
  if (provider?.quotaStatus) rows.push(element('p', provider.quotaStatus, 'companion-muted'));
  for (const window of provider?.quotaWindows ?? []) {
    if (!Number.isFinite(window.utilization)) continue;
    const row = utilization(window.label, window.utilization, locale);
    if (window.eta) row.append(element('p', `${copy.fiveHourEta} · ${window.eta}`, 'companion-muted'));
    if (window.resetLabel) row.append(element('p', `${copy.resets} · ${window.resetLabel}`, 'companion-muted'));
    rows.push(row);
  }
  return rows.length > 0 ? rows : [element('p', copy.noData, 'companion-muted')];
}

function todayAndSession(
  provider: CompanionProviderSnapshot | undefined,
  { copy, locale }: CompanionState,
): HTMLElement[] {
  const costLabel = provider?.costLabel ?? copy.cost;
  const rows: HTMLElement[] = [element('h2', copy.today)];
  if (provider?.todayCost) rows.push(metric(costLabel, provider.todayCost));
  if (provider?.coreTokens) rows.push(metric(copy.coreTokens, provider.coreTokens));
  if (provider?.partialNote) rows.push(element('p', provider.partialNote, 'companion-muted'));
  if (rows.length === 1) rows.push(element('p', copy.noData, 'companion-muted'));

  rows.push(element('h2', copy.recentSession, 'companion-session-title'));
  const session = provider?.session;
  const contextPercent = session?.contextPercent;
  const hasContext = contextPercent !== undefined && Number.isFinite(contextPercent);
  if (hasContext) rows.push(utilization(copy.contextWindow, contextPercent, locale, session?.contextEstimated));
  if (session?.cost) rows.push(metric(costLabel, session.cost));
  if (!hasContext && !session?.cost) rows.push(element('p', copy.noData, 'companion-muted'));
  return rows;
}

function startCompanion(): void {
  const bootstrap = document.getElementById('ccu-companion-bootstrap')?.textContent;
  const main = document.getElementById('ccu-companion');
  const api = window.acquireVsCodeApi?.();
  if (!bootstrap || !main || !api) return;

  const initial = JSON.parse(bootstrap) as CompanionState;
  const header = element('header', '', 'companion-header');
  const providers = element('div', '', 'companion-providers');
  providers.setAttribute('role', 'group');
  const actions = element('div', '', 'companion-actions');
  const refresh = button('refresh');
  const settings = button('openSettings');
  const dashboard = button('openDashboard');
  actions.append(refresh, settings, dashboard);
  header.append(providers, actions);

  const quotaCard = element('section', '', 'companion-card');
  const quotaHeader = element('div', '', 'companion-row');
  const quotaTitle = element('h2');
  const refreshQuotas = button('refreshQuotas');
  quotaHeader.append(quotaTitle, refreshQuotas);
  const quotaRows = element('div', '', 'companion-card-content');
  quotaCard.append(quotaHeader, quotaRows);

  const usageCard = element('section', '', 'companion-card');
  main.append(header, quotaCard, usageCard);

  let providerButtons = new Map<CompanionProviderId, HTMLButtonElement>();
  let providerSignature = '';

  function render(state: CompanionState): void {
    const { copy, snapshot, locale } = state;
    document.documentElement.lang = locale;
    providers.setAttribute('aria-label', copy.providersLabel);
    labelButton(refresh, copy.refresh, '↻');
    labelButton(settings, copy.settings, '⚙');
    labelButton(dashboard, copy.openDashboard);
    labelButton(refreshQuotas, copy.refreshQuotas, '↻');
    quotaTitle.textContent = copy.quotaAndPace;

    const visibleProviders = snapshot.providers.map(({ id }) => [id, copy.providers[id]] as const);
    const signature = JSON.stringify(visibleProviders);
    if (signature !== providerSignature) {
      providerSignature = signature;
      providerButtons = new Map(visibleProviders.map(([id, label]) => {
        const node = button('switchProvider');
        node.dataset.provider = id;
        labelButton(node, label);
        return [id, node];
      }));
      providers.replaceChildren(...providerButtons.values());
      providers.hidden = providerButtons.size === 0;
    }
    const selected = snapshot.providers.find(provider => provider.id === snapshot.activeProvider)
      ?? snapshot.providers[0];
    for (const [id, node] of providerButtons) {
      node.setAttribute('aria-pressed', String(id === selected?.id));
    }
    quotaRows.replaceChildren(...quota(selected, state));
    usageCard.replaceChildren(...todayAndSession(selected, state));
  }

  document.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const node = event.target.closest<HTMLButtonElement>('button[data-action]');
    if (!node) return;
    const { action, provider } = node.dataset;
    switch (action) {
      case 'switchProvider':
        if (provider && providerButtons.has(provider as CompanionProviderId)) {
          api.postMessage({ documentId: initial.documentId, action, provider });
        }
        break;
      case 'openDashboard':
      case 'openSettings':
      case 'refresh':
      case 'refreshQuotas':
        api.postMessage({ documentId: initial.documentId, action });
        break;
    }
  });

  window.addEventListener('message', event => {
    const state = event.data;
    if (state?.type === 'state' && state.documentId === initial.documentId) render(state);
  });

  render(initial);
  api.postMessage({ type: 'ready', documentId: initial.documentId });
}

startCompanion();
