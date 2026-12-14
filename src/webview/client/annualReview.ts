import type { VsCodeWebviewApi } from './bootstrap';

interface Frame {
  documentId: string;
  year: number;
  viewId: string;
}

interface ReadingPosition {
  year: number;
  chapter: string;
  focus: string;
  scroll: number;
  month?: number;
  chartScroll?: number;
  focusedMonth?: number;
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
  let restoring = false;
  let changingYear = false;
  let month: number | undefined;
  let chartScroll = 0;
  let focusedMonth: number | undefined;
  let previewReturn: ReadingPosition | undefined;
  let requestId = 0;
  let originalCard: Element | undefined;
  const peaks = () => dialog?.querySelector<HTMLInputElement>('[data-annual="peaks"]');
  const monthButton = (value?: number) => dialog?.querySelector<HTMLButtonElement>('button[data-month="' + value + '"]');
  const button = (name: string) => dialog?.querySelector<HTMLButtonElement>('[data-annual="' + name + '"]');
  const status = () => dialog?.querySelector<HTMLElement>('.annual-status');
  const post = (command: string, values = {}) => vscode.postMessage({ command, ...frame, ...values });

  function remember() {
    if (!dialog || !frame || restoring || changingYear) return;
    const focused = document.activeElement as HTMLElement | null;
    if (focused?.dataset.month) focusedMonth = Number(focused.dataset.month);
    const position: Position = {
      year: frame.year, chapter: sections[index]?.dataset.annualChapter ?? '',
      focus: focused?.dataset.annual === 'peaks' ? 'previous' : focused?.dataset.annual ?? 'year',
      scroll: dialog.scrollTop,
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
    sections = [];
    originalCard = undefined;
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

  function resetCard() {
    const option = peaks();
    if (option) option.checked = option.disabled = false;
    if (originalCard) dialog?.querySelector('.annual-card')?.replaceChildren(originalCard);
    originalCard = undefined;
    previewId = undefined;
  }

  function requestPreview() {
    if (changingYear) return;
    const includePeaks = peaks()?.checked;
    if (!includePeaks) resetCard();
    previewId = undefined;
    button('save')!.disabled = true;
    status()!.textContent = '';
    post('annualReviewPreview', { requestId: ++requestId, ...(includePeaks ? { includePeaks } : {}) });
  }

  function show(next: number) {
    if (!dialog || !sections[next]) return;
    const leavingPreview = !restoring && sections[index]?.dataset.annualChapter === 'preview';
    const back = leavingPreview ? previewReturn : undefined;
    if (leavingPreview) {
      post('annualReviewLeavePreview');
      resetCard();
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
    button('save')!.hidden = !preview;
    button('save')!.disabled = true;
    status()!.textContent = '';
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
      case 'save': {
        if (!previewId || button('save')?.disabled) return;
        button('save')!.disabled = true;
        const option = peaks();
        if (option) option.disabled = true;
        status()!.textContent = status()!.dataset.saving ?? '';
        post('annualReviewSave', { previewId });
        break;
      }
    }
  }

  function present(next: Frame, html: string) {
    const saved = vscode.getState()?.annualReview as Position | undefined;
    const previous = saved?.year === next.year ? saved : undefined;
    restoring = true;
    changingYear = false;
    originalCard = undefined;
    previewReturn = previous?.chapter === 'preview' ? previous.returnTo : undefined;
    month = undefined;
    focusedMonth = previous?.focusedMonth;
    chartScroll = previous?.chartScroll ?? 0;
    frame = next;
    previewId = undefined;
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
      dialog.addEventListener('click', action);
      dialog.addEventListener('focusin', remember);
      dialog.addEventListener('scroll', remember);
      dialog.addEventListener('change', event => {
        if (event.target === peaks()) return requestPreview();
        if (!(event.target instanceof HTMLSelectElement)) return;
        changingYear = true;
        resetCard();
        dialog?.querySelectorAll<HTMLElement>('.annual-stories, .annual-footer').forEach(el => { el.hidden = true; });
        previewId = undefined;
        const save = button('save');
        if (save) save.disabled = true;
        event.target.disabled = true;
        post('annualReviewYear', { openingId, year: Number(event.target.value) });
      });
    }
    // Host-authored, escaped markup. No user-authored HTML or client-side SVG.
    dialog.innerHTML = html;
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
      if (data.requestId !== requestId || !!data.includePeaks !== !!peaks()?.checked) return;
      if (data.includePeaks) {
        const card = dialog?.querySelector('.annual-card');
        if (!card?.firstElementChild || typeof data.svg !== 'string') return;
        originalCard ??= card.firstElementChild;
        card.innerHTML = data.svg;
      }
      previewId = data.previewId;
      button('save')!.disabled = false;
    } else if (data.command === 'annualReviewRefreshedResult' ||
        (data.command === 'annualReviewResult' && previewId && data.previewId === previewId)) {
      const feedback = status()!;
      const outcome = ['cancelled', 'saved', 'stale', 'busy'].includes(data.result) ? data.result : 'failed';
      feedback.textContent = feedback.dataset[outcome] ?? '';
      if (data.command === 'annualReviewResult') {
        const option = peaks();
        if (option) option.disabled = false;
        button('save')!.disabled = data.result === 'stale';
      }
    }
  });
  return () => close(false);
}
