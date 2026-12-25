import type { ConversationTurn, TurnKind } from '../../conversationLog';
import type { Translations } from '../../i18n/types';

type DrawerCopy = Translations['sessionDrawer'];
type Provider = 'claude' | 'codex' | 'antigravity';

interface DrawerOptions {
  documentId: string;
  postMessage: (message: unknown) => void;
  locale: string;
  timeZone?: string;
  copy: DrawerCopy;
}

interface ActiveDrawer {
  provider: Provider;
  requestId: number;
  key: string;
  opener: HTMLElement;
  history: boolean;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K, className: string, text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function makeButton(text: string, action?: string): HTMLButtonElement {
  const button = element('button', 'btn-secondary', text);
  button.type = 'button';
  if (action) button.dataset.action = action;
  return button;
}

function createDrawer(copy: DrawerCopy) {
  const dialog = element('dialog', 'session-drawer');
  dialog.id = 'session-drawer';
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'session-drawer-title');
  dialog.setAttribute('closedby', 'any');
  const body = element('aside', 'session-drawer-body');
  body.setAttribute('role', 'presentation');
  const header = element('div', 'session-drawer-heading');
  const title = element('h2', 'session-drawer-title');
  title.id = 'session-drawer-title';
  const close = makeButton(copy.close, 'closeSessionDrawer');
  close.autofocus = true;
  header.append(title, close);
  const summary = element('dl', 'session-drawer-summary');
  const controls = element('div', 'session-drawer-controls');
  const openInNewTab = makeButton(copy.openInNewTab, 'viewConversation');
  const searchLabel = element('label', 'session-drawer-search', copy.searchTurns);
  const search = element('input', '');
  search.type = 'search';
  search.dataset.drawerTurnSearch = '';
  const next = makeButton(copy.nextMatch);
  const status = element('p', 'session-drawer-status');
  status.id = 'session-drawer-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  search.setAttribute('aria-describedby', status.id);
  search.autocomplete = 'off';
  searchLabel.append(search);
  controls.append(openInNewTab, searchLabel, next);
  const turns = element('ol', 'session-drawer-turns');
  body.append(header, summary, controls, status, turns);
  dialog.append(body);
  document.body.append(dialog);
  return { dialog, title, close, summary, controls, openInNewTab, search, next, status, turns };
}

const allowedKinds: ReadonlySet<string> = new Set<TurnKind>(['prompt', 'text', 'thinking', 'tool_use', 'tool_result']);

function isConversationTurn(value: unknown): value is ConversationTurn {
  if (!value || typeof value !== 'object') return false;
  const turn = value as Partial<ConversationTurn>;
  return (turn.role === 'user' || turn.role === 'assistant') && typeof turn.kind === 'string' &&
    allowedKinds.has(turn.kind) && typeof turn.text === 'string';
}

function renderHighlightedText(node: HTMLElement, content: string, match?: RegExp): void {
  if (!match) {
    node.textContent = content;
    return;
  }
  const fragments = document.createDocumentFragment();
  let offset = 0;
  for (const part of content.matchAll(match)) {
    const index = part.index ?? offset;
    fragments.append(content.slice(offset, index), element('mark', '', part[0]));
    offset = index + part[0].length;
  }
  fragments.append(content.slice(offset));
  node.replaceChildren(fragments);
}

export function attachSessionDrawer(options: DrawerOptions): { close(): void; reconcileHistory(): void } {
  const { copy, documentId, postMessage } = options;
  let drawer: ReturnType<typeof createDrawer> | undefined;
  let active: ActiveDrawer | undefined;
  let requestSequence = 0;
  let matches: HTMLElement[] = [];
  let nextMatch = 0;
  let searchTimer: number | undefined;
  let turnRows: { node: HTMLLIElement; body: HTMLElement; text: string; searchText: string }[] = [];
  const formatNumber = new Intl.NumberFormat(options.locale);
  const seconds = new Intl.NumberFormat(options.locale, {
    style: 'unit', unit: 'second', unitDisplay: 'short', maximumFractionDigits: 2,
  });
  const timestamp = new Intl.DateTimeFormat(options.locale, {
    hour: 'numeric', minute: '2-digit', ...(options.timeZone ? { timeZone: options.timeZone } : {}),
  });
  const roleLabels: Record<TurnKind, string> = {
    prompt: copy.user, text: copy.assistant, thinking: copy.thinking, tool_use: copy.toolUse, tool_result: copy.toolResult,
  };

  function jumpToMatch(): void {
    if (searchTimer !== undefined) filterTurns();
    if (!matches.length || !drawer?.search.value.trim()) return;
    const target = matches[nextMatch++ % matches.length];
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'nearest' });
  }

  function cancelTurnSearch(): void {
    window.clearTimeout(searchTimer);
    searchTimer = undefined;
  }

  function filterTurns(): void {
    cancelTurnSearch();
    if (!drawer?.dialog.open) return;
    const query = drawer.search.value.trim();
    // Treat search as literal text, including punctuation from pasted prompts.
    const match = query ? new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu') : undefined;
    matches = [];
    nextMatch = 0;
    for (const row of turnRows) {
      const visible = !match || row.searchText.search(match) !== -1;
      row.node.hidden = !visible;
      if (!visible) continue;
      matches.push(row.node);
      renderHighlightedText(row.body, row.text, match);
    }
    drawer.next.disabled = !query || matches.length === 0;
    drawer.status.textContent = copy.turnMatches
      .replace('{matches}', formatNumber.format(matches.length))
      .replace('{total}', formatNumber.format(turnRows.length));
  }

  function finishClose(): void {
    if (!active || !drawer || drawer.dialog.open) return;
    cancelTurnSearch();
    const closed = active;
    active = undefined;
    // Remove transcript, highlights and the search string from the DOM and
    // JS references. These are never written to either dashboard state store.
    drawer.search.value = '';
    drawer.status.textContent = '';
    drawer.title.textContent = '';
    drawer.turns.replaceChildren();
    drawer.summary.replaceChildren();
    drawer.openInNewTab.removeAttribute('data-session-id');
    drawer.openInNewTab.removeAttribute('data-title');
    turnRows = [];
    matches = [];
    if (!closed.history && closed.provider === 'claude') {
      postMessage({ command: 'closeConversationDrawer', documentId, requestId: closed.requestId });
    }
    if (closed.opener.isConnected) {
      closed.opener.focus({ preventScroll: true });
      if (closed.history) closed.opener.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } else {
      // A normal dashboard refresh may replace the session rows while open.
      const replacement = Array.from(document.querySelectorAll<HTMLElement>('[data-action="openSessionDrawer"]'))
        .find(node => node.dataset.drawerProvider === closed.provider && node.dataset.drawerKey === closed.key &&
          node.classList.contains('session-action') === closed.opener.classList.contains('session-action'));
      const fallback = closed.history ? document.querySelector<HTMLElement>('[data-history-day][aria-expanded="true"], #ph-pick')
        : document.getElementById('tab-sessions');
      (replacement ?? fallback)?.focus({ preventScroll: true });
    }
  }

  function closeDrawer(): void {
    if (drawer?.dialog.open) drawer.dialog.close();
    finishClose();
  }

  function getDrawer() {
    if (drawer) return drawer;
    drawer = createDrawer(copy);
    const { close, dialog, next, search } = drawer;
    close.addEventListener('click', closeDrawer);
    dialog.addEventListener('close', finishClose);
    // Older supported Webviews do not support the closedby light-dismiss
    // mode. Keep native Esc/focus and recognize a genuine backdrop click.
    if (!('closedBy' in dialog)) {
      let beganOutside = false;
      const outside = (event: MouseEvent): boolean => {
        const box = dialog.getBoundingClientRect();
        return event.target === dialog &&
          (event.clientX < box.left || event.clientX >= box.right || event.clientY < box.top || event.clientY >= box.bottom);
      };
      dialog.addEventListener('pointerdown', event => { beganOutside = outside(event); });
      dialog.addEventListener('click', event => {
        if (beganOutside && outside(event)) closeDrawer();
        beganOutside = false;
      });
    }
    search.addEventListener('input', () => {
      if (!search.value.trim()) {
        filterTurns();
        return;
      }
      cancelTurnSearch();
      searchTimer = window.setTimeout(filterTurns, 75);
    });
    search.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        jumpToMatch();
      }
    });
    next.addEventListener('click', jumpToMatch);
    return drawer;
  }

  document.addEventListener('click', (event) => {
    const origin = event.target;
    if (!(origin instanceof Element)) return;
    const opener = origin.closest<HTMLElement>('[data-action="openSessionDrawer"]');
    const provider = opener?.dataset.drawerProvider;
    const key = opener?.dataset.drawerKey;
    if (!opener || !key || (provider !== 'claude' && provider !== 'codex' && provider !== 'antigravity') || drawer?.dialog.open) return;

    finishClose();
    const shell = getDrawer();
    const history = opener.hasAttribute('data-drawer-history');
    const conversation = !history && provider === 'claude';
    active = { provider, key, opener, history, requestId: ++requestSequence };
    const title = opener.dataset.title ?? opener.textContent ?? '';
    shell.title.textContent = title;
    try {
      const summaryJson = opener.dataset.drawerSummary
        ?? opener.closest('tr')?.querySelector<HTMLElement>('[data-drawer-summary]')?.dataset.drawerSummary
        ?? '[]';
      const rows: unknown = JSON.parse(summaryJson);
      if (Array.isArray(rows)) {
        for (const row of rows) {
          if (!Array.isArray(row) || typeof row[0] !== 'string' || typeof row[1] !== 'string') continue;
          const metric = element('div', '');
          metric.append(element('dt', '', row[0]), element('dd', '', row[1]));
          shell.summary.append(metric);
        }
      }
    } catch { /* Session details still open if a metric is unavailable. */ }
    shell.controls.hidden = !conversation;
    shell.openInNewTab.dataset.sessionId = conversation ? key : '';
    shell.openInNewTab.dataset.title = title;
    shell.search.disabled = shell.next.disabled = true;
    shell.status.textContent = history ? '' : conversation ? copy.loading : copy.claudeOnly;
    shell.dialog.showModal();
    shell.dialog.scrollTop = 0;
    if (conversation) {
      postMessage({ command: 'openConversationDrawer', documentId, requestId: active.requestId, sessionId: key });
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) closeDrawer();
  });

  window.addEventListener('message', ({ data }) => {
    if (!drawer?.dialog.open || active?.provider !== 'claude' || active.history || data?.command !== 'conversationDrawerData' ||
        data.documentId !== documentId || data.requestId !== active.requestId) return;
    if (data.error === true || !Array.isArray(data.turns)) {
      drawer.status.textContent = copy.unavailable;
      return;
    }
    const valid = data.turns.filter(isConversationTurn);
    turnRows = valid.map((turn: ConversationTurn) => {
      const node = element('li', 'session-drawer-turn');
      node.dataset.drawerTurn = '';
      node.tabIndex = -1;
      const header = element('div', 'session-drawer-turn-heading');
      header.append(element('strong', '', roleLabels[turn.kind]));
      const details = [turn.model, turn.toolName].filter((part) => typeof part === 'string').join(' · ');
      if (details) header.append(element('span', '', details));
      if (typeof turn.ts === 'string') {
        const millis = Date.parse(turn.ts);
        if (Number.isFinite(millis)) {
          const time = element('time', '', timestamp.format(millis));
          time.dateTime = new Date(millis).toISOString();
          header.append(time);
        }
      }
      if (typeof turn.durationMs === 'number' && Number.isFinite(turn.durationMs) && turn.durationMs >= 0) {
        const elapsed = seconds.format(turn.durationMs / 1000);
        if (turn.durationMs >= 10_000) {
          const badge = element('span', 'session-drawer-badge', copy.slowTurn + ' · ' + elapsed);
          badge.dataset.drawerSlowTurn = '';
          header.append(badge);
        } else {
          header.append(element('span', '', elapsed));
        }
      }
      if (Array.isArray(turn.cacheBreak) && turn.cacheBreak.some(kind => kind === 'read-drop' || kind === 'write-spike')) {
        const badge = element('span', 'session-drawer-badge', copy.cacheBreak);
        badge.dataset.drawerCacheBreak = '';
        header.append(badge);
      }
      const body = element('p', 'session-drawer-turn-body');
      node.append(header, body);
      return { node, body, text: turn.text, searchText: turn.text + ' ' + details };
    });
    drawer.turns.replaceChildren(...turnRows.map(row => row.node));
    drawer.search.disabled = false;
    filterTurns();
  });

  function reconcileHistory(): void {
    const current = active;
    if (!current?.history || current.opener.isConnected) return;
    const replacement = Array.from(document.querySelectorAll<HTMLElement>('[data-drawer-history]'))
      .find(node => node.dataset.drawerKey === current.key);
    if (!replacement) {
      closeDrawer();
      return;
    }
    current.opener = replacement;
    if (drawer?.dialog.open && replacement.dataset.drawerSummary) {
      try {
        const summary = JSON.parse(replacement.dataset.drawerSummary) as unknown;
        if (Array.isArray(summary)) {
          drawer.summary.replaceChildren(...summary
            .filter((item): item is [string, string] => Array.isArray(item) && typeof item[0] === 'string' && typeof item[1] === 'string')
            .map(([label, value]) => {
              const row = element('div', 'session-drawer-stat');
              row.append(element('dt', '', label), element('dd', '', value));
              return row;
            }));
        }
      } catch { /* Keep existing summary if replacement JSON is unreadable. */ }
    }
  }

  return { close: closeDrawer, reconcileHistory };
}
