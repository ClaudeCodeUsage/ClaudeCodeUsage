import {
  PRICING_RATE_FIELDS,
  pricingEditorRowsFromJson,
  pricingEditorRowsToJson,
  renderStatusTemplatePreview,
  type PricingEditorMode,
  type PricingEditorRow,
  type PricingRateField,
} from '../settingsUxModel';

const QUOTA_KEY = 'statusBarQuotaFormat';
const CODEX_FORMAT_KEY = 'codex.statusBarUsageFormat';
const PRICING_KEY = 'customModelPricing';
const PRICING_FIELDS = new Set<string>(PRICING_RATE_FIELDS);

type SettingValue = boolean | number | string;
type SettingInput = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

function settingId(key: string): string {
  return 'set_' + key.replace(/[^a-zA-Z0-9]/g, '_');
}

function readDefault(row: HTMLElement): SettingValue | undefined {
  const encoded = row.dataset.settingDefault;
  return encoded === undefined ? undefined : JSON.parse(encoded) as SettingValue;
}

function renderStatusPreview(row: HTMLElement, key: string, value: string): boolean {
  const provider = key === QUOTA_KEY ? 'claude' : 'codex';
  const preview = renderStatusTemplatePreview(provider, value);
  const output = row.querySelector<HTMLOutputElement>('[data-template-preview]');
  const error = row.querySelector<HTMLElement>('[data-template-error]');
  const input = row.querySelector<HTMLInputElement>('#' + settingId(key));
  if (output) output.value = preview ?? '—';
  if (error) {
    error.hidden = preview !== undefined;
    error.textContent = preview === undefined ? error.dataset.validationMessage ?? '' : '';
  }
  if (input) {
    if (preview === undefined) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
    input.setCustomValidity(preview === undefined ? input.dataset.validationMessage || error?.textContent || '' : '');
  }
  return preview !== undefined;
}

function newPricingRow(): PricingEditorRow {
  return { model: '', mode: 'rates', rates: { input: 0, output: 0 } };
}

function setPricingModeVisibility(row: HTMLTableRowElement, mode: PricingEditorMode): void {
  for (const input of row.querySelectorAll<HTMLInputElement>('[data-pricing-rate] > input')) {
    input.hidden = mode !== 'rates';
  }
}

function renderPricingRows(editor: HTMLDetailsElement, rows: readonly PricingEditorRow[]): void {
  const body = editor.querySelector<HTMLTableSectionElement>('[data-pricing-rows]');
  if (!body) return;
  const labels = new Map(
    Array.from(editor.querySelectorAll<HTMLElement>('[data-pricing-label]'),
      (element) => [element.dataset.pricingLabel, element.textContent ?? '']),
  );
  const addControl = (
    row: HTMLTableRowElement,
    field: string,
    control: HTMLInputElement | HTMLSelectElement,
  ): HTMLTableCellElement => {
    const cell = row.insertCell();
    control.id = 'pricing-' + row.dataset.pricingRow + '-' + field;
    control.setAttribute('aria-label', labels.get(field) ?? '');
    control.dataset.pricingField = field;
    cell.append(control);
    return cell;
  };
  const fragment = document.createDocumentFragment();
  for (const [index, item] of rows.entries()) {
    const row = document.createElement('tr');
    row.dataset.pricingRow = String(index);
    const model = document.createElement('input');
    model.type = 'text';
    model.value = item.model;
    addControl(row, 'model', model);
    const mode = document.createElement('select');
    mode.append(
      new Option(editor.dataset.modeRates ?? '', 'rates'),
      new Option(editor.dataset.modeFree ?? '', 'free'),
      new Option(editor.dataset.modeIgnore ?? '', 'ignore'),
    );
    mode.value = item.mode;
    addControl(row, 'mode', mode);
    for (const key of PRICING_RATE_FIELDS) {
      const rate = document.createElement('input');
      rate.type = 'number';
      rate.step = 'any';
      rate.min = '0';
      rate.max = '10000';
      const value = item.rates[key];
      rate.value = typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
      addControl(row, key, rate).dataset.pricingRate = key;
    }
    setPricingModeVisibility(row, item.mode);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'btn-secondary btn-small';
    remove.dataset.pricingRemove = '';
    remove.setAttribute('aria-label', editor.dataset.removeLabel ?? '');
    remove.textContent = '×';
    row.insertCell().append(remove);
    fragment.append(row);
  }
  body.replaceChildren(fragment);
}

export function createSettingsUx(
  postMessage: (message: { command: 'resetSetting'; key: string }) => void,
  saveSetting: (key: string, value: SettingValue, type: string) => void,
): { restore(): void; acceptSetting(key: string, value: SettingValue): boolean; clearDrafts(): void } {
  // View state stays in this script instance. JSON drafts and settings search
  // never enter the Webview mirror or VS Code's persisted Webview state.
  let panel: HTMLElement | null = null;
  let query = '';
  let modifiedOnly = false;
  let pricingOpen = false;
  let pricingRows: PricingEditorRow[] = [];
  let lastPricingText: string | undefined;
  let pricingDraft: string | undefined;
  let visualDraft = false;
  let saveTimer: number | undefined;
  let pendingPricing: string | undefined;

  function pricingInput(): HTMLTextAreaElement | null {
    return panel?.querySelector<HTMLTextAreaElement>('#set_customModelPricing') ?? null;
  }

  function pricingEditor(): HTMLDetailsElement | null {
    return panel?.querySelector<HTMLDetailsElement>('[data-pricing-editor]') ?? null;
  }

  function applySearch(): void {
    if (!panel) return;
    const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const rows = Array.from(panel.querySelectorAll<HTMLElement>('[data-setting-row-key]'));
    let count = 0;
    for (const row of rows) {
      let text = row.dataset.searchIndex;
      if (text === undefined) {
        const label = row.querySelector('.set-label > label')?.textContent ?? '';
        const helps = Array.from(row.querySelectorAll('.set-help:not(.settings-ux-error)'), (el) => el.textContent ?? '');
        const chips = Array.from(row.querySelectorAll('[data-template-chip]'), (el) => el.textContent ?? '');
        text = [row.dataset.settingRowKey, label, ...helps, ...chips].join(' ').toLocaleLowerCase();
        row.dataset.searchIndex = text;
      }
      const show = (!modifiedOnly || row.dataset.modified === 'true') && words.every((word) => text.includes(word));
      row.hidden = !show;
      if (show) count += 1;
    }
    for (const group of panel.querySelectorAll<HTMLElement>('[data-settings-group]')) {
      group.hidden = !group.querySelector('[data-setting-row-key]:not([hidden])');
    }
    const status = panel.querySelector<HTMLElement>('[data-settings-count]');
    if (status) {
      const next = (status.dataset.countTemplate ?? '').replace('{shown}', String(count)).replace('{total}', String(rows.length));
      if (status.textContent !== next) status.textContent = next;
    }
    const empty = panel.querySelector<HTMLElement>('[data-settings-empty]');
    if (empty) empty.hidden = count > 0;
  }

  function refreshModified(row: HTMLElement, value: SettingValue): void {
    const fallback = readDefault(row);
    const changed = fallback !== undefined && value !== fallback;
    row.dataset.modified = String(changed);
    const actions = row.querySelector<HTMLElement>('[data-modified-actions]');
    if (actions) actions.hidden = !changed;
    applySearch();
  }

  function refreshPricingTableError(visible: boolean): void {
    const editor = pricingEditor();
    const error = editor?.querySelector<HTMLElement>('[data-pricing-table-error]');
    if (!editor || !error) return;
    error.hidden = !visible;
    error.textContent = visible ? editor.dataset.validationTable ?? '' : '';
  }

  function refreshRawPricingValidity(input: HTMLTextAreaElement, valid: boolean): void {
    const editor = pricingEditor();
    const fields = editor?.querySelector<HTMLFieldSetElement>('[data-pricing-fields]');
    if (fields) fields.disabled = !valid;
    const error = panel?.querySelector<HTMLElement>('#set_customModelPricing_error');
    if (error) {
      error.hidden = valid;
      const text = valid ? '' : editor?.dataset.validationRaw ?? '';
      if (text !== error.textContent) error.textContent = text;
    }
    if (valid) input.removeAttribute('aria-invalid');
    else input.setAttribute('aria-invalid', 'true');
  }

  function readPricingText(input: HTMLTextAreaElement, force = false): boolean {
    if (!force && input.value === lastPricingText) return input.getAttribute('aria-invalid') !== 'true';
    const editor = pricingEditor();
    if (!editor) return true;
    const parsed = pricingEditorRowsFromJson(input.value);
    refreshRawPricingValidity(input, parsed !== undefined);
    lastPricingText = input.value;
    if (parsed) {
      pricingRows = parsed;
      visualDraft = false;
      renderPricingRows(editor, pricingRows);
      refreshPricingTableError(false);
    }
    return parsed !== undefined;
  }

  function cancelPricingSave(): void {
    if (saveTimer !== undefined) window.clearTimeout(saveTimer);
    saveTimer = undefined;
    pendingPricing = undefined;
  }

  function flushPricingSave(): void {
    const next = pendingPricing;
    cancelPricingSave();
    if (next !== undefined) saveSetting(PRICING_KEY, next, 'string');
  }

  function editPricingRows(saveImmediately: boolean): void {
    const input = pricingInput();
    if (!input) return;
    const next = pricingEditorRowsToJson(pricingRows);
    visualDraft = next === undefined;
    refreshPricingTableError(visualDraft);
    if (next === undefined) {
      cancelPricingSave();
      return;
    }
    if (next === input.value) {
      if (saveImmediately) flushPricingSave();
      return;
    }
    cancelPricingSave();
    input.value = next;
    pricingDraft = lastPricingText = next;
    pendingPricing = next;
    if (saveImmediately) flushPricingSave();
    else saveTimer = window.setTimeout(flushPricingSave, 250);
  }

  function restore(): void {
    const next = document.querySelector<HTMLElement>('.settings-panel');
    if (!next || next === panel) return;
    panel = next;
    const search = panel.querySelector<HTMLInputElement>('#settings-search');
    const modified = panel.querySelector<HTMLInputElement>('#settings-only-modified');
    if (search) search.value = query;
    if (modified) modified.checked = modifiedOnly;

    const pricing = pricingInput();
    const editor = pricingEditor();
    if (pricing && editor) {
      editor.open = pricingOpen;
      if (pricingDraft === pricing.defaultValue) pricingDraft = undefined;
      if (pricingDraft !== undefined) pricing.value = pricingDraft;
      if (visualDraft || (pricingDraft !== undefined && pricingDraft === lastPricingText)) {
        renderPricingRows(editor, pricingRows);
        refreshRawPricingValidity(pricing, pricingEditorRowsFromJson(pricing.value) !== undefined);
        refreshPricingTableError(visualDraft);
      } else {
        readPricingText(pricing, true);
      }
    }
    for (const key of [QUOTA_KEY, CODEX_FORMAT_KEY]) {
      const input = panel.querySelector<HTMLInputElement>('#' + settingId(key));
      const row = input?.closest<HTMLElement>('[data-setting-row-key]');
      if (!input || !row) continue;
      const preset = row.querySelector<HTMLSelectElement>('#set_statusBarQuotaFormat_preset');
      const value = preset && preset.value !== 'custom' ? preset.value : input.value;
      renderStatusPreview(row, key, value);
    }
    applySearch();
  }

  function acceptSetting(key: string, value: SettingValue): boolean {
    restore();
    const row = Array.from(panel?.querySelectorAll<HTMLElement>('[data-setting-row-key]') ?? [])
      .find((setting) => setting.dataset.settingRowKey === key);
    if (!row) return true;
    if ((key === CODEX_FORMAT_KEY || key === QUOTA_KEY) && !renderStatusPreview(row, key, String(value))) {
      return false;
    }
    if (key === PRICING_KEY) {
      const input = pricingInput();
      if (input && !readPricingText(input)) return false;
    }
    refreshModified(row, value);
    return true;
  }

  function resetSetting(row: HTMLElement): void {
    const key = row.dataset.settingRowKey;
    const value = readDefault(row);
    if (key === undefined || value === undefined) return;
    const control = row.querySelector<SettingInput>('#' + settingId(key));
    if (!control) return;

    if (control instanceof HTMLInputElement && control.type === 'checkbox') control.checked = Boolean(value);
    else control.value = String(value);
    if (key === QUOTA_KEY) {
      const preset = row.querySelector<HTMLSelectElement>('#set_statusBarQuotaFormat_preset');
      const custom = row.querySelector<HTMLElement>('#set_statusBarQuotaFormat_custom');
      if (preset) preset.value = String(value);
      if (custom) custom.hidden = true;
    }
    if (key === PRICING_KEY) {
      cancelPricingSave();
      pricingDraft = undefined;
      visualDraft = false;
      if (control instanceof HTMLTextAreaElement) readPricingText(control, true);
    }
    if (!acceptSetting(key, value)) return;
    const focus = row.querySelector<HTMLElement>('#set_statusBarQuotaFormat_preset') ?? control;
    (row.hidden ? panel?.querySelector<HTMLElement>('#settings-search') : focus)?.focus();
    postMessage({ command: 'resetSetting', key });
  }

  function handlePricingField(control: HTMLInputElement | HTMLSelectElement, immediate: boolean): void {
    const row = control.closest<HTMLTableRowElement>('[data-pricing-row]');
    const model = row && pricingRows[Number(row.dataset.pricingRow)];
    const field = control.dataset.pricingField;
    if (!model || !field) return;
    if (field === 'model') model.model = control.value;
    else if (field === 'mode' && ['rates', 'free', 'ignore'].includes(control.value)) {
      model.mode = control.value as PricingEditorMode;
      if (model.mode === 'rates' && typeof model.rates.input !== 'number' && typeof model.rates.output !== 'number') {
        model.rates = { input: 0, output: 0 };
      }
      setPricingModeVisibility(row, model.mode);
    } else if (PRICING_FIELDS.has(field) && control instanceof HTMLInputElement) {
      if (control.validity.badInput) model.rates[field] = null;
      else if (control.value !== '') model.rates[field] = Number(control.value);
      else delete model.rates[field as PricingRateField];
    }
    editPricingRows(immediate);
  }

  document.addEventListener('input', (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) && !(input instanceof HTMLTextAreaElement)) return;
    if (!input.closest('.settings-panel')) return;
    restore();
    if (input.id === 'settings-search') {
      query = input.value;
      applySearch();
    } else if (input.id === 'set_customModelPricing' && input instanceof HTMLTextAreaElement) {
      cancelPricingSave();
      pricingDraft = input.value;
      readPricingText(input, true);
    } else if (input.dataset.pricingField && input instanceof HTMLInputElement) {
      handlePricingField(input, false);
    } else if (input.id === settingId(QUOTA_KEY) || input.id === settingId(CODEX_FORMAT_KEY)) {
      const row = input.closest<HTMLElement>('[data-setting-row-key]');
      if (row) renderStatusPreview(row, row.dataset.settingRowKey ?? '', input.value);
    }
  });

  document.addEventListener('change', (event) => {
    const control = event.target;
    if (!(control instanceof HTMLInputElement) && !(control instanceof HTMLSelectElement)) return;
    if (!control.closest('.settings-panel')) return;
    restore();
    if (control.id === 'settings-only-modified' && control instanceof HTMLInputElement) {
      modifiedOnly = control.checked;
      applySearch();
    } else if (control.dataset.pricingField) {
      if (control instanceof HTMLSelectElement) handlePricingField(control, true);
      else flushPricingSave();
    }
  });

  document.addEventListener('toggle', (event) => {
    const editor = event.target;
    if (editor instanceof HTMLDetailsElement && editor.matches('[data-pricing-editor]')) {
      pricingOpen = editor.open;
    }
  }, true);

  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>('button');
    if (!button || !button.closest('.settings-panel')) return;
    restore();
    if (button.matches('[data-settings-clear]')) {
      query = '';
      modifiedOnly = false;
      const search = panel?.querySelector<HTMLInputElement>('#settings-search');
      if (search) {
        search.value = '';
        search.focus();
      }
      const modifiedToggle = panel?.querySelector<HTMLInputElement>('#settings-only-modified');
      if (modifiedToggle) modifiedToggle.checked = false;
      applySearch();
      return;
    }
    const row = button.closest<HTMLElement>('[data-setting-row-key]');
    if (!row) return;
    if (button.matches('[data-reset-setting]')) {
      resetSetting(row);
      return;
    }
    const chip = button.dataset.templateChip;
    const key = row.dataset.settingRowKey;
    if (chip && (key === QUOTA_KEY || key === CODEX_FORMAT_KEY)) {
      const input = row.querySelector<HTMLInputElement>('#' + settingId(key));
      if (!input || (key === QUOTA_KEY && row.querySelector<HTMLSelectElement>('#set_statusBarQuotaFormat_preset')?.value !== 'custom')) return;
      const start = input.selectionStart ?? input.value.length;
      const end = input.selectionEnd ?? start;
      const spacer = start === input.value.length && start > 0 && /\S$/.test(input.value) ? ' ' : '';
      if (input.value.length - (end - start) + chip.length + spacer.length <= input.maxLength) {
        input.setRangeText(spacer + chip, start, end, 'end');
        saveSetting(key, input.value, 'string');
      }
      input.focus();
      return;
    }

    const editor = button.closest<HTMLDetailsElement>('[data-pricing-editor]');
    if (!editor) return;
    if (button.matches('[data-pricing-add]')) {
      pricingRows.push(newPricingRow());
      renderPricingRows(editor, pricingRows);
      editor.querySelector<HTMLInputElement>('#pricing-' + (pricingRows.length - 1) + '-model')?.focus();
      editPricingRows(true);
    } else if (button.matches('[data-pricing-remove]')) {
      const index = Number(button.closest<HTMLElement>('[data-pricing-row]')?.dataset.pricingRow);
      if (!Number.isSafeInteger(index) || index < 0 || index >= pricingRows.length) return;
      pricingRows.splice(index, 1);
      renderPricingRows(editor, pricingRows);
      editPricingRows(true);
      const nextModel = editor.querySelector<HTMLInputElement>('#pricing-' + Math.min(index, pricingRows.length - 1) + '-model');
      (nextModel ?? editor.querySelector<HTMLElement>('[data-pricing-add]'))?.focus();
    }
  });

  return {
    restore,
    acceptSetting,
    clearDrafts() {
      cancelPricingSave();
      pricingDraft = lastPricingText = undefined;
      pricingRows = [];
      visualDraft = false;
    },
  };
}
