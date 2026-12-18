import type { VsCodeWebviewApi } from './bootstrap';
import { copyPngBlobToClipboard, rasterizeSvgToPng } from './svgPng';

interface Frame {
  documentId: string;
  year: number;
  viewId: string;
}

interface CardSelections {
  theme: string;
  layout: string;
  showEstimate: boolean;
  showToolsAndModels: boolean;
  showRecords: boolean;
  showWeekdayCadence: boolean;
  showWorkflowDepth: boolean;
  showPeakMonths: boolean;
  showMilestones: boolean;
  showAttribution: boolean;
}

interface ReadingPosition {
  year: number;
  chapter: string;
  focus: string;
  scroll: number;
  month?: number;
  chartScroll?: number;
  focusedMonth?: number;
  theme?: string;
  layout?: string;
}

interface Position extends ReadingPosition {
  returnTo?: ReadingPosition;
}

/** Outside #provider-panel so routine patches cannot dismantle a modal. */
export function attachAnnualReview(documentId: string, vscode: VsCodeWebviewApi): () => void {
  let dialog: HTMLDialogElement | undefined;
  let opener: HTMLElement | null = null;
  let frame: Frame | undefined;
  let sections: HTMLElement[] = [];
  let index = 0;
  let openingId: string | undefined;
  let retiredOpening: string | undefined;
  let previewId: string | undefined;
  let acceptedSvg: string | undefined;
  let acceptedMarkdown: string | undefined;
  let restoring = false;
  let changingYear = false;
  let month: number | undefined;
  let chartScroll = 0;
  let focusedMonth: number | undefined;
  let previewReturn: ReadingPosition | undefined;
  let requestId = 0;
  let currentTheme = 'telemetry';
  let currentLayout = 'portrait';

  const input = (name: string) => dialog?.querySelector<HTMLInputElement>('[data-annual="' + name + '"]');
  const peaks = () => input('peaks');
  const monthButton = (value?: number) => dialog?.querySelector<HTMLButtonElement>('button[data-month="' + value + '"]');
  const button = (name: string) => dialog?.querySelector<HTMLButtonElement>('[data-annual="' + name + '"]');
  const status = () => dialog?.querySelector<HTMLElement>('.annual-status');
  const rateRow = () => dialog?.querySelector<HTMLElement>('.annual-rate-row');
  const post = (command: string, values = {}) => vscode.postMessage({ command, ...frame, ...values });

  const PREVIEW_ACTION_NAMES = ['savePng', 'copyPng', 'save', 'copyMarkdown'] as const;

  function setPreviewButtonsDisabled(disabled: boolean) {
    for (const name of PREVIEW_ACTION_NAMES) {
      const btn = button(name);
      if (btn) btn.disabled = disabled;
    }
  }

  function setPreviewControlsDisabled(disabled: boolean) {
    dialog?.querySelectorAll<HTMLInputElement>('.annual-toggles input[type="checkbox"]').forEach(el => {
      el.disabled = disabled;
    });
    dialog?.querySelectorAll<HTMLButtonElement>('.annual-chip').forEach(el => {
      el.disabled = disabled;
    });
  }

  function readSelections(): CardSelections {
    return {
      theme: currentTheme,
      layout: currentLayout,
      showEstimate: input('opt-estimate')?.checked ?? true,
      showToolsAndModels: input('opt-tools')?.checked ?? true,
      showRecords: input('opt-records')?.checked ?? true,
      showWeekdayCadence: input('opt-weekday')?.checked ?? true,
      showWorkflowDepth: input('opt-depth')?.checked ?? true,
      showPeakMonths: peaks()?.checked ?? (currentLayout !== 'anonymous'),
      showMilestones: input('opt-milestones')?.checked ?? true,
      showAttribution: input('opt-attribution')?.checked ?? true,
    };
  }

  function syncControlVisibility() {
    if (!dialog) return;
    const isAnon = currentLayout === 'anonymous';
    const isEng = currentLayout === 'engineering';
    dialog.querySelectorAll<HTMLButtonElement>('[data-annual-theme]').forEach(btn => {
      btn.setAttribute('aria-pressed', btn.dataset.annualTheme === currentTheme ? 'true' : 'false');
    });
    dialog.querySelectorAll<HTMLButtonElement>('[data-annual-layout]').forEach(btn => {
      btn.setAttribute('aria-pressed', btn.dataset.annualLayout === currentLayout ? 'true' : 'false');
    });
    const themeRow = dialog.querySelector<HTMLElement>('[data-annual-theme-row]');
    if (themeRow) themeRow.hidden = isAnon;
    dialog.querySelectorAll<HTMLElement>('[data-annual-opt-scope]').forEach(el => {
      const scope = el.dataset.annualOptScope;
      if (scope === 'estimate') el.hidden = isAnon || isEng;
      else if (scope === 'rich') el.hidden = isAnon;
      else if (scope === 'peaks-rich') el.hidden = isAnon;
      else if (scope === 'peaks-all') el.hidden = false;
    });
    const cardHost = dialog.querySelector<HTMLElement>('.annual-card');
    if (cardHost) cardHost.dataset.annualLayoutActive = currentLayout;
  }

  function remember() {
    if (!dialog || !frame || restoring || changingYear) return;
    const focused = document.activeElement as HTMLElement | null;
    if (focused?.dataset.month) focusedMonth = Number(focused.dataset.month);
    const focusName = focused?.dataset.annual;
    const safeFocus = !focusName || focusName === 'peaks' || focusName.startsWith('opt-')
      ? 'previous'
      : focusName;
    const position: Position = {
      year: frame.year, chapter: sections[index]?.dataset.annualChapter ?? '',
      focus: safeFocus,
      scroll: dialog.scrollTop,
      theme: currentTheme,
      layout: currentLayout,
      ...(month ? { month, chartScroll } : {}),
      ...(focusedMonth ? { focusedMonth } : {}),
      ...(previewReturn && sections[index]?.dataset.annualChapter === 'preview' ? { returnTo: previewReturn } : {}),
    };
    vscode.setState({ ...vscode.getState(), annualReview: position });
  }

  function close(notify: boolean) {
    const state = { ...vscode.getState() };
    if ('annualReview' in state) {
      delete state.annualReview;
      vscode.setState(state);
    }
    if (!dialog) return;
    if (notify) post('annualReviewClose', { openingId });
    retiredOpening = openingId;
    openingId = undefined;
    const node = dialog;
    dialog = undefined;
    frame = undefined;
    previewId = undefined;
    acceptedSvg = undefined;
    acceptedMarkdown = undefined;
    sections = [];
    previewReturn = undefined;
    month = focusedMonth = undefined;
    node.close();
    node.remove();
    const origin = opener?.isConnected && opener !== document.body ? opener :
      document.querySelector<HTMLElement>('[data-action="openAnnualReview"]');
    origin?.focus({ preventScroll: true });
    opener = null;
  }

  function chooseMonth(value?: number) {
    if (!dialog) return;
    const detail = dialog.querySelector<HTMLElement>('[data-annual-dates="' + value + '"]');
    const chart = dialog.querySelector<HTMLElement>('.annual-chart');
    if (!chart) return;
    const previous = month;
    const previousScroll = dialog.scrollTop;
    month = detail ? value : undefined;
    chart.hidden = !!month;
    dialog.querySelectorAll<HTMLElement>('[data-annual-dates]').forEach(el => { el.hidden = el !== detail; });
    if (restoring) return;
    if (detail) {
      chartScroll = previousScroll;
      focusedMonth = month;
      dialog.scrollTop = 0;
      detail.querySelector('button')?.focus({ preventScroll: true });
    } else {
      dialog.scrollTop = chartScroll;
      monthButton(previous)?.focus({ preventScroll: true });
    }
    remember();
  }

  function requestPreview() {
    if (changingYear) return;
    syncControlVisibility();
    const sel = readSelections();
    previewId = undefined;
    acceptedSvg = undefined;
    acceptedMarkdown = undefined;
    setPreviewButtonsDisabled(true);
    const st = status();
    if (st) st.textContent = '';
    post('annualReviewPreview', {
      requestId: ++requestId,
      ...sel,
      ...(sel.layout === 'anonymous' && sel.showPeakMonths ? { includePeaks: true } : {}),
    });
  }

  function show(next: number) {
    if (!dialog || !sections[next]) return;
    const leavingPreview = !restoring && sections[index]?.dataset.annualChapter === 'preview';
    const back = leavingPreview ? previewReturn : undefined;
    if (leavingPreview) {
      post('annualReviewLeavePreview');
      previewId = undefined;
      acceptedSvg = undefined;
      acceptedMarkdown = undefined;
      previewReturn = undefined;
    }
    if (!restoring && sections[next].dataset.annualChapter === 'preview') {
      const saved = vscode.getState()?.annualReview as Position | undefined;
      if (saved && saved.chapter !== 'preview') previewReturn = saved;
    }
    if (month && !restoring) {
      restoring = true;
      chooseMonth();
      restoring = false;
    }
    index = next;
    previewId = undefined;
    const preview = sections[index].dataset.annualChapter === 'preview';
    sections.forEach((section, i) => { section.hidden = i !== index; });
    const progress = dialog.querySelector<HTMLElement>('.annual-progress')!;
    progress.setAttribute('aria-valuenow', String(index + 1));
    progress.querySelectorAll('i').forEach((part, i) => part.classList.toggle('filled', i <= index));
    button('previous')!.disabled = index === 0;
    button('next')!.hidden = preview;
    button('preview')!.hidden = preview;
    for (const name of PREVIEW_ACTION_NAMES) {
      const btn = button(name);
      if (btn) {
        btn.hidden = !preview;
        btn.disabled = true;
      }
    }
    const rate = rateRow();
    if (rate) rate.hidden = !preview;
    const st = status();
    if (st) st.textContent = '';
    if (!restoring) {
      if (preview) button('previous')!.focus({ preventScroll: true });
      else if (!index || document.activeElement === document.body) button('next')!.focus({ preventScroll: true });
      dialog.scrollTop = back?.scroll ?? 0;
      if (back?.month && sections[index].dataset.annualChapter === 'rhythm') {
        chooseMonth(back.month);
        chartScroll = back.chartScroll ?? 0;
        dialog.scrollTop = back.scroll;
      } else if (back?.chapter === 'rhythm') {
        monthButton(back.focusedMonth)?.focus({ preventScroll: true });
      }
      remember();
    }
    if (preview) requestPreview();
  }

  async function savePng() {
    if (!previewId || !acceptedSvg || button('savePng')?.disabled) return;
    setPreviewButtonsDisabled(true);
    setPreviewControlsDisabled(true);
    const st = status();
    if (st) st.textContent = st.dataset.saving ?? '';
    try {
      const { base64 } = await rasterizeSvgToPng(acceptedSvg, 2);
      post('annualReviewSave', { previewId, format: 'png', pngBase64: base64 });
    } catch {
      if (st) st.textContent = st.dataset.failed ?? '';
      setPreviewControlsDisabled(false);
      setPreviewButtonsDisabled(false);
    }
  }

  async function copyPng() {
    if (!previewId || !acceptedSvg || button('copyPng')?.disabled) return;
    const st = status();
    try {
      const { blob } = await rasterizeSvgToPng(acceptedSvg, 2);
      const ok = await copyPngBlobToClipboard(blob);
      if (st) st.textContent = ok ? (st.dataset.copied ?? '') : (st.dataset.copyFailed ?? '');
    } catch {
      if (st) st.textContent = st.dataset.copyFailed ?? '';
    }
  }

  function copyMarkdown() {
    if (!previewId || !acceptedMarkdown || button('copyMarkdown')?.disabled) return;
    post('annualReviewCopyMarkdown', { previewId, markdown: acceptedMarkdown });
  }

  function action(event: MouseEvent) {
    if (!(event.target instanceof Element)) return;
    const target = event.target.closest<HTMLElement>('[data-annual]');
    if (changingYear && target?.dataset.annual !== 'close') return;
    switch (target?.dataset.annual) {
      case 'close': close(true); break;
      case 'next': show(index + 1); break;
      case 'month': chooseMonth(Number(target.dataset.month)); break;
      case 'back': chooseMonth(); break;
      case 'previous': {
        const origin = sections.findIndex(section => section.dataset.annualChapter === previewReturn?.chapter);
        if (month) chooseMonth();
        else show(origin >= 0 ? origin : index - 1);
        break;
      }
      case 'preview': show(sections.length - 1); break;
      case 'retry': post('annualReviewYear'); break;
      case 'theme': {
        const nextTheme = target.dataset.annualTheme;
        if (nextTheme && nextTheme !== currentTheme) {
          currentTheme = nextTheme;
          remember();
          requestPreview();
        }
        break;
      }
      case 'layout': {
        const nextLayout = target.dataset.annualLayout;
        if (nextLayout && nextLayout !== currentLayout) {
          const wasAnon = currentLayout === 'anonymous';
          currentLayout = nextLayout;
          const peakInput = peaks();
          if (peakInput) {
            if (nextLayout === 'anonymous') peakInput.checked = false;
            else if (wasAnon) peakInput.checked = true;
          }
          remember();
          requestPreview();
        }
        break;
      }
      case 'save': {
        if (!previewId || button('save')?.disabled) return;
        setPreviewButtonsDisabled(true);
        setPreviewControlsDisabled(true);
        const st = status();
        if (st) st.textContent = st.dataset.saving ?? '';
        post('annualReviewSave', { previewId });
        break;
      }
      case 'savePng':
        void savePng();
        break;
      case 'copyPng':
        void copyPng();
        break;
      case 'copyMarkdown':
        copyMarkdown();
        break;
      case 'rate':
        post('annualReviewOpenRate');
        break;
    }
  }

  function present(next: Frame, html: string) {
    const saved = vscode.getState()?.annualReview as Position | undefined;
    const previous = saved?.year === next.year ? saved : undefined;
    restoring = true;
    changingYear = false;
    previewReturn = previous?.chapter === 'preview' ? previous.returnTo : undefined;
    month = undefined;
    focusedMonth = previous?.focusedMonth;
    chartScroll = previous?.chartScroll ?? 0;
    frame = next;
    previewId = undefined;
    acceptedSvg = undefined;
    acceptedMarkdown = undefined;
    if (!dialog) {
      opener = document.activeElement as HTMLElement | null;
      dialog = document.createElement('dialog');
      dialog.id = 'annual-review';
      dialog.setAttribute('aria-labelledby', 'annual-title');
      dialog.setAttribute('aria-modal', 'true');
      document.body.append(dialog);
      dialog.addEventListener('cancel', event => {
        event.preventDefault();
        if (month && !changingYear) chooseMonth();
        else close(true);
      });
      let scrollSaveTimer: ReturnType<typeof setTimeout> | undefined;
      const rememberScroll = (): void => {
        if (scrollSaveTimer) clearTimeout(scrollSaveTimer);
        scrollSaveTimer = setTimeout(() => {
          scrollSaveTimer = undefined;
          remember();
        }, 120);
      };
      dialog.addEventListener('click', action);
      dialog.addEventListener('focusin', remember);
      dialog.addEventListener('scroll', rememberScroll, { passive: true });
      dialog.addEventListener('change', event => {
        if (event.target instanceof HTMLInputElement && event.target.type === 'checkbox') {
          return requestPreview();
        }
        if (!(event.target instanceof HTMLSelectElement)) return;
        changingYear = true;
        dialog?.querySelectorAll<HTMLElement>('.annual-stories, .annual-footer').forEach(el => { el.hidden = true; });
        previewId = undefined;
        acceptedSvg = undefined;
        acceptedMarkdown = undefined;
        setPreviewButtonsDisabled(true);
        event.target.disabled = true;
        post('annualReviewYear', { openingId, year: Number(event.target.value) });
      });
    }
    // Host-authored, escaped markup. No user-authored HTML or client-side SVG.
    dialog.innerHTML = html;
    const defaultThemeBtn = dialog.querySelector<HTMLButtonElement>('[data-annual-theme][aria-pressed="true"]');
    const defaultLayoutBtn = dialog.querySelector<HTMLButtonElement>('[data-annual-layout][aria-pressed="true"]');
    currentTheme = previous?.theme ?? defaultThemeBtn?.dataset.annualTheme ?? 'telemetry';
    currentLayout = previous?.layout ?? defaultLayoutBtn?.dataset.annualLayout ?? 'portrait';
    syncControlVisibility();
    sections = Array.from(dialog.querySelectorAll<HTMLElement>('[data-annual-chapter]'));
    index = Math.max(0, sections.findIndex(s => s.dataset.annualChapter === previous?.chapter));
    show(index);
    if (previous?.month && sections[index]?.dataset.annualChapter === 'rhythm') chooseMonth(previous.month);
    if (!dialog.open) dialog.showModal();
    const target = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button')).find(el =>
      !el.closest('[hidden]') && !el.disabled && el.dataset.annual === previous?.focus &&
      (!el.dataset.month || Number(el.dataset.month) === focusedMonth));
    (target ?? dialog.querySelector('#annual-year') as HTMLElement).focus({ preventScroll: true });
    dialog.scrollTop = Number.isFinite(previous?.scroll) ? previous!.scroll : 0;
    restoring = false;
    remember();
  }

  window.addEventListener('message', ({ data }) => {
    if (!data || data.documentId !== documentId) return;
    if (data.command === 'annualReviewClosed' && (!openingId || openingId === data.openingId)) return close(false);
    if (data.command === 'annualReviewPresent' && typeof data.html === 'string' &&
        typeof data.openingId === 'string' && data.openingId !== retiredOpening &&
        typeof data.viewId === 'string' && Number.isInteger(data.year)) {
      openingId = data.openingId;
      present({ documentId, viewId: data.viewId, year: data.year }, data.html);
      return;
    }
    if (changingYear || !frame || frame.viewId !== data.viewId || frame.year !== data.year ||
        sections[index]?.dataset.annualChapter !== 'preview') return;
    if (data.command === 'annualReviewAccepted' && typeof data.previewId === 'string') {
      if (data.requestId !== requestId) return;
      const card = dialog?.querySelector<HTMLElement>('.annual-card');
      if (typeof data.svg === 'string' && card) {
        card.innerHTML = data.svg;
        card.dataset.annualLayoutActive = currentLayout;
        acceptedSvg = data.svg;
      } else if (card?.firstElementChild) {
        acceptedSvg = card.firstElementChild.outerHTML;
      }
      acceptedMarkdown = typeof data.markdown === 'string' ? data.markdown : undefined;
      previewId = data.previewId;
      setPreviewButtonsDisabled(false);
      if (!acceptedMarkdown) {
        const mdBtn = button('copyMarkdown');
        if (mdBtn) mdBtn.disabled = true;
      }
    } else if (data.command === 'annualReviewCopied') {
      const feedback = status();
      if (feedback) {
        feedback.textContent = data.ok ? (feedback.dataset.copied ?? '') : (feedback.dataset.copyFailed ?? '');
      }
    } else if (data.command === 'annualReviewRefreshedResult' ||
        (data.command === 'annualReviewResult' && previewId && data.previewId === previewId)) {
      const feedback = status()!;
      const outcome = ['cancelled', 'saved', 'stale', 'busy'].includes(data.result) ? data.result : 'failed';
      feedback.textContent = feedback.dataset[outcome] ?? '';
      if (data.command === 'annualReviewResult') {
        setPreviewControlsDisabled(false);
        setPreviewButtonsDisabled(data.result === 'stale');
      }
    }
  });
  return () => close(false);
}
