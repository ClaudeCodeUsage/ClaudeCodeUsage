import type { VsCodeWebviewApi } from './bootstrap';
import { copyPngPromiseToClipboard, rasterizeSvgToPng } from './svgPng';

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
  showAchievements: boolean;
  showAttribution: boolean;
  selectedAchievementIds?: string[];
  includedProviders?: string[];
  customTitle?: string;
}

interface PersistedCardOptions {
  showEstimate: boolean;
  showToolsAndModels: boolean;
  showRecords: boolean;
  showWeekdayCadence: boolean;
  showWorkflowDepth: boolean;
  showMilestones: boolean;
  showAchievements: boolean;
  showAttribution: boolean;
  monthHighlights: boolean;
  selectedAchievementIds?: string[];
}

interface StoredPrefs {
  theme?: string;
  layout?: string;
  zoom?: 'fit' | 'actual';
  cardOptions?: Partial<PersistedCardOptions>;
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
  cardOptions?: Partial<PersistedCardOptions>;
}

const VALID_THEMES = new Set(['telemetry', 'editorial', 'aurora']);
const VALID_LAYOUTS = new Set(['portrait', 'engineering', 'github', 'anonymous']);
const PREFS_STORAGE_KEY = 'ccu.annualReview.prefs';
const MAX_ACHIEVEMENTS = 4;

function defaultCardOptions(): PersistedCardOptions {
  return {
    showEstimate: true,
    showToolsAndModels: true,
    showRecords: true,
    showWeekdayCadence: true,
    showWorkflowDepth: true,
    showMilestones: true,
    showAchievements: true,
    showAttribution: true,
    monthHighlights: true,
  };
}

function restoreCardOptions(saved?: Partial<PersistedCardOptions>): PersistedCardOptions {
  const defaults = defaultCardOptions();
  if (!saved || typeof saved !== 'object') return defaults;
  const selectedAchievementIds = Array.isArray(saved.selectedAchievementIds)
    ? saved.selectedAchievementIds
        .filter((id): id is string => typeof id === 'string' && /^[a-z0-9-]+$/i.test(id) && id.length <= 64)
        .slice(0, MAX_ACHIEVEMENTS)
    : undefined;
  return {
    showEstimate: typeof saved.showEstimate === 'boolean' ? saved.showEstimate : defaults.showEstimate,
    showToolsAndModels: typeof saved.showToolsAndModels === 'boolean' ? saved.showToolsAndModels : defaults.showToolsAndModels,
    showRecords: typeof saved.showRecords === 'boolean' ? saved.showRecords : defaults.showRecords,
    showWeekdayCadence: typeof saved.showWeekdayCadence === 'boolean' ? saved.showWeekdayCadence : defaults.showWeekdayCadence,
    showWorkflowDepth: typeof saved.showWorkflowDepth === 'boolean' ? saved.showWorkflowDepth : defaults.showWorkflowDepth,
    showMilestones: typeof saved.showMilestones === 'boolean' ? saved.showMilestones : defaults.showMilestones,
    showAchievements: typeof saved.showAchievements === 'boolean' ? saved.showAchievements : defaults.showAchievements,
    showAttribution: typeof saved.showAttribution === 'boolean' ? saved.showAttribution : defaults.showAttribution,
    monthHighlights: typeof saved.monthHighlights === 'boolean' ? saved.monthHighlights : defaults.monthHighlights,
    ...(selectedAchievementIds ? { selectedAchievementIds } : {}),
  };
}

function readStoredPrefs(): StoredPrefs | undefined {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as StoredPrefs;
    return parsed && typeof parsed === 'object' ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function writeStoredPrefs(prefs: StoredPrefs): void {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch { /* Private/disabled storage. */ }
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
  let currentZoom: 'fit' | 'actual' = 'fit';
  let customTitle = '';
  let customTitleTimer: ReturnType<typeof setTimeout> | undefined;
  let cardOptions: PersistedCardOptions = defaultCardOptions();

  const input = (name: string) => dialog?.querySelector<HTMLInputElement>('[data-annual="' + name + '"]');
  const peaks = () => input('peaks');
  const monthButton = (value?: number) => dialog?.querySelector<HTMLButtonElement>('button[data-month="' + value + '"]');
  const button = (name: string) => dialog?.querySelector<HTMLButtonElement>('[data-annual="' + name + '"]');
  const status = () => dialog?.querySelector<HTMLElement>('.annual-status');
  const post = (command: string, values = {}) => vscode.postMessage({ command, ...frame, ...values });

  const PREVIEW_ACTION_NAMES = ['savePng', 'copyPng', 'save', 'copyMarkdown'] as const;

  function setPreviewButtonsDisabled(disabled: boolean) {
    for (const name of PREVIEW_ACTION_NAMES) {
      const btn = button(name);
      if (btn) btn.disabled = disabled;
    }
  }

  function setPreviewControlsDisabled(disabled: boolean) {
    dialog?.querySelectorAll<HTMLInputElement>('.annual-toggles input[type="checkbox"], .annual-achievement-list input[type="checkbox"]').forEach(el => {
      el.disabled = disabled;
    });
    dialog?.querySelectorAll<HTMLButtonElement>('.annual-chip').forEach(el => {
      el.disabled = disabled;
    });
    const titleEl = input('custom-title');
    if (titleEl) titleEl.disabled = disabled;
  }

  function syncAchievementPicker() {
    if (!dialog) return;
    const picker = dialog.querySelector<HTMLElement>('[data-annual-achievement-picker]');
    if (!picker) return;
    const isAnon = currentLayout === 'anonymous';
    const isEng = currentLayout === 'engineering';
    const showAchievements = input('opt-achievements')?.checked ?? cardOptions.showAchievements;
    picker.hidden = isAnon || !showAchievements;
    const pills = Array.from(picker.querySelectorAll<HTMLElement>('.annual-achievement-pill'));
    const visibleBoxes: HTMLInputElement[] = [];
    for (const pill of pills) {
      const isMoney = pill.dataset.annualAchievementMoney === 'true';
      pill.hidden = isEng && isMoney;
      const box = pill.querySelector<HTMLInputElement>('input[type="checkbox"]');
      if (box && !pill.hidden) visibleBoxes.push(box);
    }
    const checked = visibleBoxes.filter(b => b.checked);
    checked.slice(MAX_ACHIEVEMENTS).forEach(b => { b.checked = false; });
    const activeCount = Math.min(MAX_ACHIEVEMENTS, checked.length);
    for (const box of visibleBoxes) {
      box.disabled = activeCount >= MAX_ACHIEVEMENTS && !box.checked;
    }
    const counter = picker.querySelector<HTMLElement>('[data-annual-achievement-count]');
    if (counter) counter.textContent = `${activeCount}/${MAX_ACHIEVEMENTS}`;
  }

  function readSelectedAchievementIds(): string[] | undefined {
    const picker = dialog?.querySelector<HTMLElement>('[data-annual-achievement-picker]');
    if (!picker) return cardOptions.selectedAchievementIds;
    const isEng = currentLayout === 'engineering';
    const ids: string[] = [];
    picker.querySelectorAll<HTMLElement>('.annual-achievement-pill').forEach(pill => {
      if (isEng && pill.dataset.annualAchievementMoney === 'true') return;
      const box = pill.querySelector<HTMLInputElement>('input[type="checkbox"]');
      if (box?.checked && box.dataset.annualAchievement) ids.push(box.dataset.annualAchievement);
    });
    return ids.slice(0, MAX_ACHIEVEMENTS);
  }

  function readIncludedProviders(): string[] | undefined {
    const buttons = Array.from(dialog?.querySelectorAll<HTMLButtonElement>('[data-annual-provider]') ?? []);
    if (buttons.length < 2) return undefined;
    const active = buttons
      .filter(b => b.getAttribute('aria-pressed') === 'true' && b.dataset.annualProvider)
      .map(b => b.dataset.annualProvider!);
    return active.length > 0 && active.length < buttons.length ? active : undefined;
  }

  function applyZoomToDom() {
    if (!dialog) return;
    const cardHost = dialog.querySelector<HTMLElement>('.annual-card');
    if (cardHost) cardHost.dataset.annualZoom = currentZoom;
    const zoomBtn = button('zoom');
    if (zoomBtn) {
      zoomBtn.setAttribute('aria-pressed', currentZoom === 'actual' ? 'true' : 'false');
      zoomBtn.textContent = currentZoom === 'actual'
        ? (zoomBtn.dataset.zoomFit ?? 'Fit')
        : (zoomBtn.dataset.zoomActual ?? '100%');
    }
  }

  function applyCardOptionsToDom() {
    const apply = (name: string, value: boolean) => {
      const el = input(name);
      if (el) el.checked = value;
    };
    apply('opt-estimate', cardOptions.showEstimate);
    apply('opt-tools', cardOptions.showToolsAndModels);
    apply('opt-records', cardOptions.showRecords);
    apply('opt-weekday', cardOptions.showWeekdayCadence);
    apply('opt-depth', cardOptions.showWorkflowDepth);
    apply('opt-milestones', cardOptions.showMilestones);
    apply('opt-achievements', cardOptions.showAchievements);
    apply('opt-attribution', cardOptions.showAttribution);
    // Opt-in anonymous peak months always starts unchecked and resets on refresh/leave.
    apply('peaks', currentLayout === 'anonymous' ? false : cardOptions.monthHighlights);
    if (Array.isArray(cardOptions.selectedAchievementIds) && dialog) {
      const chosen = new Set(cardOptions.selectedAchievementIds);
      dialog.querySelectorAll<HTMLInputElement>('[data-annual-achievement]').forEach(box => {
        box.checked = Boolean(box.dataset.annualAchievement && chosen.has(box.dataset.annualAchievement));
      });
    }
    const titleEl = input('custom-title');
    if (titleEl && customTitle) titleEl.value = customTitle;
  }

  function readSelections(): CardSelections {
    const peakEl = peaks();
    const showPeakMonths = currentLayout === 'anonymous'
      ? Boolean(peakEl && !peakEl.closest('[hidden]') && peakEl.checked)
      : (peakEl?.checked ?? cardOptions.monthHighlights);
    const showAchievements = input('opt-achievements')?.checked ?? cardOptions.showAchievements;
    const selectedAchievementIds = readSelectedAchievementIds();
    const includedProviders = readIncludedProviders();
    const trimmedTitle = customTitle.trim().slice(0, 32);
    return {
      theme: currentTheme,
      layout: currentLayout,
      showEstimate: input('opt-estimate')?.checked ?? cardOptions.showEstimate,
      showToolsAndModels: input('opt-tools')?.checked ?? cardOptions.showToolsAndModels,
      showRecords: input('opt-records')?.checked ?? cardOptions.showRecords,
      showWeekdayCadence: input('opt-weekday')?.checked ?? cardOptions.showWeekdayCadence,
      showWorkflowDepth: input('opt-depth')?.checked ?? cardOptions.showWorkflowDepth,
      showPeakMonths,
      showMilestones: input('opt-milestones')?.checked ?? cardOptions.showMilestones,
      showAchievements,
      showAttribution: input('opt-attribution')?.checked ?? cardOptions.showAttribution,
      ...(selectedAchievementIds !== undefined ? { selectedAchievementIds } : {}),
      ...(includedProviders ? { includedProviders } : {}),
      ...(trimmedTitle && currentLayout !== 'anonymous' ? { customTitle: trimmedTitle } : {}),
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
    syncAchievementPicker();
    applyZoomToDom();
    const cardHost = dialog.querySelector<HTMLElement>('.annual-card');
    if (cardHost) cardHost.dataset.annualLayoutActive = currentLayout;
  }

  function persistPrefs() {
    writeStoredPrefs({
      theme: currentTheme,
      layout: currentLayout,
      zoom: currentZoom,
      cardOptions: { ...cardOptions },
    });
  }

  function remember() {
    if (!dialog || !frame || restoring || changingYear) return;
    const focused = document.activeElement as HTMLElement | null;
    if (focused?.dataset.month) focusedMonth = Number(focused.dataset.month);
    const focusName = focused?.dataset.annual;
    const safeFocus = !focusName || focusName === 'peaks' || focusName.startsWith('opt-') ||
      focusName === 'achievement-choice' || focusName === 'custom-title'
      ? 'previous'
      : focusName;
    const position: Position = {
      year: frame.year, chapter: sections[index]?.dataset.annualChapter ?? '',
      focus: safeFocus,
      scroll: dialog.scrollTop,
      theme: currentTheme,
      layout: currentLayout,
      cardOptions: { ...cardOptions },
      ...(month ? { month, chartScroll } : {}),
      ...(focusedMonth ? { focusedMonth } : {}),
      ...(previewReturn && sections[index]?.dataset.annualChapter === 'preview' ? { returnTo: previewReturn } : {}),
    };
    vscode.setState({ ...vscode.getState(), annualReview: position });
  }

  function close(notify: boolean) {
    if (customTitleTimer) {
      clearTimeout(customTitleTimer);
      customTitleTimer = undefined;
    }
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
    customTitle = '';
    currentTheme = 'telemetry';
    currentLayout = 'portrait';
    currentZoom = 'fit';
    cardOptions = defaultCardOptions();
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
      if (currentLayout === 'anonymous') {
        const peakInput = peaks();
        if (peakInput) peakInput.checked = false;
      }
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
    const activeKind = sections[index].dataset.annualChapter ?? '';
    const preview = activeKind === 'preview';
    dialog.dataset.annualChapterActive = activeKind;
    sections.forEach((section, i) => { section.hidden = i !== index; });
    const progress = dialog.querySelector<HTMLElement>('.annual-progress')!;
    progress.setAttribute('aria-valuenow', String(index + 1));
    progress.querySelectorAll('i').forEach((part, i) => part.classList.toggle('filled', i <= index));
    dialog.querySelectorAll<HTMLButtonElement>('[data-annual="step"]').forEach((stepBtn, i) => {
      stepBtn.setAttribute('aria-current', i === index ? 'step' : 'false');
    });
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
    const activePreviewId = previewId;
    setPreviewButtonsDisabled(true);
    setPreviewControlsDisabled(true);
    const st = status();
    if (st) st.textContent = st.dataset.saving ?? '';
    try {
      const { base64 } = await rasterizeSvgToPng(acceptedSvg, 2);
      if (previewId !== activePreviewId) return;
      post('annualReviewSave', { previewId: activePreviewId, format: 'png', pngBase64: base64 });
    } catch {
      if (previewId !== activePreviewId) return;
      if (st) st.textContent = st.dataset.failed ?? '';
      setPreviewControlsDisabled(false);
      setPreviewButtonsDisabled(false);
    }
  }

  async function copyPng() {
    const copyBtn = button('copyPng');
    if (!previewId || !acceptedSvg || copyBtn?.disabled) return;
    const activePreviewId = previewId;
    const svg = acceptedSvg;
    const st = status();
    if (copyBtn) {
      copyBtn.disabled = true;
      copyBtn.setAttribute('aria-busy', 'true');
    }
    try {
      const blobPromise = rasterizeSvgToPng(svg, 2).then(res => res.blob);
      const ok = await copyPngPromiseToClipboard(blobPromise);
      if (previewId !== activePreviewId) return;
      if (st) st.textContent = ok ? (st.dataset.copied ?? '') : (st.dataset.copyFailed ?? '');
    } catch {
      if (previewId !== activePreviewId) return;
      if (st) st.textContent = st.dataset.copyFailed ?? '';
    } finally {
      if (copyBtn) {
        copyBtn.removeAttribute('aria-busy');
        if (previewId === activePreviewId) copyBtn.disabled = false;
      }
    }
  }

  function copyMarkdown() {
    if (!previewId || !acceptedMarkdown || button('copyMarkdown')?.disabled) return;
    post('annualReviewCopyMarkdown', { previewId });
  }

  function action(event: MouseEvent) {
    if (event.target === dialog && dialog) {
      const rect = dialog.getBoundingClientRect();
      const outside = event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom;
      if (outside) {
        close(true);
        return;
      }
    }
    if (!(event.target instanceof Element)) return;
    const target = event.target.closest<HTMLElement>('[data-annual]');
    if (changingYear && target?.dataset.annual !== 'close') return;
    switch (target?.dataset.annual) {
      case 'close': close(true); break;
      case 'next': show(index + 1); break;
      case 'month': chooseMonth(Number(target.dataset.month)); break;
      case 'back': chooseMonth(); break;
      case 'step': {
        const stepIdx = Number(target.dataset.annualStep);
        if (Number.isInteger(stepIdx) && stepIdx >= 0 && stepIdx < sections.length && stepIdx !== index) {
          show(stepIdx);
        }
        break;
      }
      case 'previous': {
        const origin = sections.findIndex(section => section.dataset.annualChapter === previewReturn?.chapter);
        if (month) chooseMonth();
        else show(origin >= 0 ? origin : index - 1);
        break;
      }
      case 'preview': show(sections.length - 1); break;
      case 'retry': post('annualReviewYear'); break;
      case 'refresh': {
        const refreshBtn = button('refresh');
        if (refreshBtn) refreshBtn.disabled = true;
        post('annualReviewRefresh');
        break;
      }
      case 'zoom': {
        currentZoom = currentZoom === 'fit' ? 'actual' : 'fit';
        applyZoomToDom();
        persistPrefs();
        break;
      }
      case 'provider': {
        const providerButtons = Array.from(dialog?.querySelectorAll<HTMLButtonElement>('[data-annual-provider]') ?? []);
        const pressedCount = providerButtons.filter(b => b.getAttribute('aria-pressed') === 'true').length;
        const currentlyPressed = target.getAttribute('aria-pressed') === 'true';
        if (currentlyPressed && pressedCount <= 1) break;
        target.setAttribute('aria-pressed', currentlyPressed ? 'false' : 'true');
        requestPreview();
        break;
      }
      case 'theme': {
        const nextTheme = target.dataset.annualTheme;
        if (nextTheme && nextTheme !== currentTheme) {
          currentTheme = nextTheme;
          persistPrefs();
          remember();
          requestPreview();
        }
        break;
      }
      case 'layout': {
        const nextLayout = target.dataset.annualLayout;
        if (nextLayout && nextLayout !== currentLayout) {
          currentLayout = nextLayout;
          const peakInput = peaks();
          if (peakInput) {
            peakInput.checked = nextLayout === 'anonymous' ? false : cardOptions.monthHighlights;
          }
          persistPrefs();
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
    const stored = readStoredPrefs();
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
      dialog.addEventListener('keydown', event => {
        if (changingYear || month) return;
        const tag = (event.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (event.key === 'ArrowRight' && index < sections.length - 1) {
          event.preventDefault();
          show(index + 1);
        } else if (event.key === 'ArrowLeft' && index > 0) {
          event.preventDefault();
          show(index - 1);
        }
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
      dialog.addEventListener('input', event => {
        if (event.target instanceof HTMLInputElement && event.target.dataset.annual === 'custom-title') {
          customTitle = event.target.value.slice(0, 32);
          if (customTitleTimer) clearTimeout(customTitleTimer);
          customTitleTimer = setTimeout(() => {
            customTitleTimer = undefined;
            if (sections[index]?.dataset.annualChapter === 'preview') requestPreview();
          }, 220);
        }
      });
      dialog.addEventListener('change', event => {
        if (event.target instanceof HTMLInputElement && event.target.type === 'checkbox') {
          const name = event.target.dataset.annual;
          if (name === 'opt-estimate') cardOptions.showEstimate = event.target.checked;
          else if (name === 'opt-tools') cardOptions.showToolsAndModels = event.target.checked;
          else if (name === 'opt-records') cardOptions.showRecords = event.target.checked;
          else if (name === 'opt-weekday') cardOptions.showWeekdayCadence = event.target.checked;
          else if (name === 'opt-depth') cardOptions.showWorkflowDepth = event.target.checked;
          else if (name === 'opt-milestones') cardOptions.showMilestones = event.target.checked;
          else if (name === 'opt-achievements') cardOptions.showAchievements = event.target.checked;
          else if (name === 'opt-attribution') cardOptions.showAttribution = event.target.checked;
          else if (name === 'achievement-choice') {
            syncAchievementPicker();
            cardOptions.selectedAchievementIds = readSelectedAchievementIds();
          } else if (name === 'peaks' && currentLayout !== 'anonymous') {
            cardOptions.monthHighlights = event.target.checked;
          }
          if (!(name === 'peaks' && currentLayout === 'anonymous')) {
            persistPrefs();
            remember();
          }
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
    const defaultTheme = defaultThemeBtn?.dataset.annualTheme ?? 'telemetry';
    const defaultLayout = defaultLayoutBtn?.dataset.annualLayout ?? 'portrait';
    const savedTheme = saved?.theme ?? stored?.theme;
    const savedLayout = saved?.layout ?? stored?.layout;
    currentTheme = savedTheme && VALID_THEMES.has(savedTheme) ? savedTheme : defaultTheme;
    currentLayout = savedLayout && VALID_LAYOUTS.has(savedLayout) ? savedLayout : defaultLayout;
    currentZoom = stored?.zoom === 'actual' ? 'actual' : 'fit';
    cardOptions = restoreCardOptions(saved?.cardOptions ?? stored?.cardOptions);
    applyCardOptionsToDom();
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
    } else if (data.command === 'annualReviewCopied' && (!data.previewId || data.previewId === previewId)) {
      const feedback = status();
      if (feedback) {
        feedback.textContent = data.ok
          ? (feedback.dataset.copied ?? '')
          : data.stale
            ? (feedback.dataset.stale ?? feedback.dataset.copyFailed ?? '')
            : (feedback.dataset.copyFailed ?? '');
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
