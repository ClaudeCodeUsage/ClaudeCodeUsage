import { I18n } from '../../i18n';
import {
  SettingProvider,
  SettingView,
  settingAppliesToProvider,
} from '../../settings';
import {
  CUSTOM_QUOTA_STATUS_TEMPLATE,
  FIVE_HOUR_QUOTA_STATUS_TEMPLATE,
  WEEKLY_QUOTA_STATUS_TEMPLATE,
} from '../../quotaFormat';
import type { WebviewHost } from '../types';
import { localDataUiCopy } from '../sharingCopy';
import { PRICING_RATE_FIELDS, renderStatusTemplatePreview, STATUS_TEMPLATE_PLACEHOLDERS } from '../settingsUxModel';

function settingRowAttributes(host: WebviewHost, item: SettingView): string {
  const resettable = !item.secret && item.storage !== 'secret';
  return ' data-setting-row-key="' + host.escapeHtml(item.key) + '"' +
    ' data-modified="' + (resettable && item.value !== item.default) + '"' +
    (resettable ? ' data-setting-default="' + host.escapeHtml(JSON.stringify(item.default)) + '"' : '');
}

function renderSettingReset(host: WebviewHost, item: SettingView, label: string): string {
  if (item.secret || item.storage === 'secret') return '';
  const t = I18n.t.settingsUx;
  const hidden = item.value === item.default ? ' hidden' : '';
  return '<div class="settings-modified-actions" data-modified-actions' + hidden + '>' +
    '<span class="settings-modified-badge">' + host.escapeHtml(t.modified) + '</span>' +
    '<button class="btn-secondary btn-small" type="button" data-reset-setting aria-label="' +
    host.escapeHtml(t.reset + ' · ' + label) + '">' + host.escapeHtml(t.reset) + '</button></div>';
}

function renderTemplatePreview(host: WebviewHost, provider: 'claude' | 'codex', raw: string): string {
  const t = I18n.t.settingsUx;
  const id = provider === 'claude' ? 'set_statusBarQuotaFormat' : 'set_codex_statusBarUsageFormat';
  const preview = renderStatusTemplatePreview(provider, raw);
  const label = host.escapeHtml(t.samplePreview);
  return '<div class="template-preview">' +
    '<span class="set-help">' + label + '</span>' +
    '<output data-template-preview for="' + id + '" aria-label="' + label + '">' +
    host.escapeHtml(preview ?? '—') + '</output>' +
    '<p id="' + id + '_error" class="set-help settings-ux-error" role="status" data-template-error' +
    ' data-validation-message="' + host.escapeHtml(t.invalidTemplate) + '"' +
    (preview === undefined ? '>' + host.escapeHtml(t.invalidTemplate) : ' hidden>') + '</p></div>';
}

function renderTemplateChips(host: WebviewHost, provider: 'claude' | 'codex'): string {
  const label = host.escapeHtml(I18n.t.settingsUx.placeholders);
  return '<div class="template-chips" role="group" aria-label="' + label + '">' +
    STATUS_TEMPLATE_PLACEHOLDERS[provider].map((token) =>
      '<button type="button" class="btn-secondary btn-small" data-template-chip="' + token + '">' +
      token + '</button>').join('') + '</div>';
}

function renderPricingEditor(host: WebviewHost): string {
  const t = I18n.t.settingsUx;
  const esc = (value: string): string => host.escapeHtml(value);
  const rateLabels = { input: t.inputRate, output: t.outputRate, cacheRead: t.cacheReadRate, cacheWrite: t.cacheWriteRate };
  return '<details class="settings-pricing-editor" data-pricing-editor' +
    ' data-validation-raw="' + esc(t.invalidPricing) + '"' +
    ' data-validation-table="' + esc(t.invalidPricingRows) + '"' +
    ' data-mode-rates="' + esc(t.customRates) + '"' +
    ' data-mode-free="' + esc(t.free) + '"' +
    ' data-mode-ignore="' + esc(t.ignore) + '"' +
    ' data-remove-label="' + esc(t.deleteModelRule) + '">' +
    '<summary>' + esc(t.pricingEditor) + '</summary>' +
    '<fieldset data-pricing-fields><legend class="sr-only">' + esc(t.pricingEditor) + '</legend>' +
    '<div class="pricing-editor-scroll" role="region" aria-labelledby="customPricingTableCaption" tabindex="0">' +
    '<table><caption id="customPricingTableCaption" class="sr-only">' + esc(t.pricingEditor) + '</caption>' +
    '<thead><tr><th scope="col" data-pricing-label="model">' + esc(t.modelRule) + '</th>' +
    '<th scope="col" data-pricing-label="mode">' + esc(t.mode) + '</th>' +
    PRICING_RATE_FIELDS.map((key) =>
      '<th scope="col" data-pricing-label="' + key + '">' + esc(rateLabels[key]) + '</th>').join('') +
    '<th scope="col"><span class="sr-only">' + esc(t.deleteModelRule) + '</span></th></tr></thead>' +
    '<tbody data-pricing-rows></tbody></table></div>' +
    '<button class="btn-secondary btn-small" type="button" data-pricing-add>+ ' + esc(t.addModelRule) + '</button>' +
    '</fieldset><p class="set-help settings-ux-error" role="status" data-pricing-table-error hidden></p></details>';
}


export function renderSettingsPanel(this: WebviewHost, provider: SettingProvider): string {
    const t = I18n.t.popup;
    const snap: SettingView[] = this.settings ? this.settings.snapshot() : [];
    const visible = snap.filter((setting) =>
      setting.visible !== false && settingAppliesToProvider(setting, provider),
    );
    const groups: { key: string; label: string }[] = [
      { key: 'general', label: t.settingsGroupGeneral },
      { key: 'providers', label: t.settingsGroupProviders },
      { key: 'features', label: t.settingsGroupFeatures },
      { key: 'statusBar', label: t.settingsGroupStatusBar },
      { key: 'data', label: t.settingsGroupData },
      { key: 'advice', label: t.settingsGroupAdvice },
    ];
    const ux = I18n.t.settingsUx;
    const esc = (value: string): string => this.escapeHtml(value);
    let html = '<div class="settings-panel">' +
      '<div class="settings-search-header">' +
      '<label for="settings-search">' + esc(ux.search) + '</label>' +
      '<div class="settings-search-controls">' +
      '<input id="settings-search" type="search">' +
      '<button class="btn-secondary btn-small" type="button" data-settings-clear>' + esc(ux.clearSearch) + '</button>' +
      '<label class="settings-search-modified"><input id="settings-only-modified" type="checkbox"> ' + esc(ux.onlyModified) +
      '</label></div>' +
      '<p data-settings-count role="status" aria-live="polite" data-count-template="' + esc(ux.resultCount) + '">' +
      esc(ux.resultCount.replace('{shown}', String(visible.length)).replace('{total}', String(visible.length))) +
      '</p></div><p data-settings-empty class="table-hint" hidden>' + esc(ux.noMatches) + '</p>';
    html += '<p class="table-hint">' + t.settingsIntro + '</p>';
    html +=
      '<div class="settings-toolbar">' +
      '<button class="btn-secondary btn-small" data-action="resetAllSettings" data-reset-keys="' +
      this.escapeHtml(JSON.stringify(visible.filter((setting) => !setting.secret && setting.storage !== 'secret').map((setting) => setting.key))) +
      '">' +
      t.settingsResetAll +
      '</button><span class="table-hint">' + this.escapeHtml(I18n.dashboardFeedback.resetPreservesKey) + '</span></div>' +
      '<div class="settings-portability-actions">' +
      '<button class="btn-secondary btn-small" type="button" data-action="exportSettingsJson">' + esc(ux.exportSettings) + '</button>' +
      '<button class="btn-secondary btn-small" type="button" data-action="importSettingsJson">' + esc(ux.importSettings) + '</button>' +
      '<button class="btn-secondary btn-small" type="button" data-action="shareSettingsSetup">' + esc(ux.shareSetup) + '</button>' +
      '<span id="settingsPortabilityStatus" class="table-hint" role="status" aria-live="polite"></span>' +
      '</div>';
    for (const g of groups) {
      const items = visible.filter((s) => s.group === g.key);
      if (items.length === 0) {
        continue;
      }
      html += '<div class="settings-group" data-settings-group><h3>' + this.escapeHtml(g.label) + '</h3>';
      for (const it of items) {
        html += this.renderSettingRow(it);
      }
      html += '</div>';
    }
    const rateCopy = I18n.annualReview;
    html += '<footer class="ccu-dashboard-footer ccu-settings-footer"><span>' + esc(rateCopy.ratePrompt) + '</span> ' +
      '<button type="button" class="ccu-footer-link" data-action="openExtensionRate">' + esc(rateCopy.rateLink) + '</button></footer>';
    html += '</div>';
    return html;
  }

export function renderLocalDataControls(this: WebviewHost): string {
    const copy = localDataUiCopy(I18n.getLocale());
    const esc = (value: string): string => this.escapeHtml(value);
    return (
      '<section class="settings-group local-data-controls" aria-labelledby="localDataTitle">' +
      '<h3 id="localDataTitle">' + esc(copy.title) + '</h3>' +
      '<p class="table-hint">' + esc(copy.intro) + '</p>' +
      '<div class="local-data-heading"><h4>' + esc(copy.inventory) + '</h4>' +
      '<button class="btn-secondary btn-small" type="button" data-action="requestLocalDataInventory">' +
      esc(copy.refresh) + '</button></div>' +
      '<div class="table-wrap local-data-table-wrap" role="region" tabindex="0" aria-label="' +
      esc(copy.inventory) + '"><table class="data-table local-data-table">' +
      '<thead><tr><th>' + esc(copy.category) + '</th><th>' + esc(copy.location) + '</th>' +
      '<th>' + esc(copy.schema) + '</th><th>' + esc(copy.sizeCount) + '</th>' +
      '<th>' + esc(copy.dateRange) + '</th><th>' + esc(copy.network) + '</th>' +
      '<th>' + esc(copy.clearability) + '</th></tr></thead>' +
      '<tbody id="localDataInventoryBody"><tr><td colspan="7" class="table-hint">' +
      esc(copy.loading) + '</td></tr></tbody></table></div>' +
      '<p id="localDataExclusions" class="table-hint"></p>' +
      '<div class="local-data-heading"><h4>' + esc(copy.actions) + '</h4></div>' +
      '<div class="local-data-actions" role="group" aria-label="' + esc(copy.actions) + '">' +
      '<button class="btn-secondary btn-small" type="button" data-action="runLocalDataAction" data-action-arg="rebuild-claude-index">' + esc(copy.rebuildClaudeIndex) + '</button>' +
      '<button class="btn-secondary btn-small" type="button" data-action="runLocalDataAction" data-action-arg="rebuild-codex-index">' + esc(copy.rebuildIndex) + '</button>' +
      '<button class="btn-secondary btn-small" type="button" data-action="runLocalDataAction" data-action-arg="rebuild-antigravity-index">' + esc(copy.rebuildAntigravityIndex) + '</button>' +
      '<label class="local-data-scope-label" for="localDataQuotaScope">' + esc(copy.quotaScope) + '</label>' +
      '<select id="localDataQuotaScope" aria-label="' + esc(copy.quotaScope) + '"></select>' +
      '<button class="btn-secondary btn-small" type="button" data-action="runLocalDataAction" data-action-arg="clear-quota-history">' + esc(copy.clearQuota) + '</button>' +
      '<button class="btn-secondary btn-small" type="button" data-action="runLocalDataAction" data-action-arg="clear-advice-data">' + esc(copy.clearAdvice) + '</button>' +
      '<button class="btn-secondary btn-small" type="button" data-action="runLocalDataAction" data-action-arg="reset-ui-state">' + esc(copy.resetUi) + '</button>' +
      '<button class="btn-secondary btn-small" type="button" data-action="runLocalDataAction" data-action-arg="reset-sharing-preferences">' + esc(copy.resetSharing) + '</button>' +
      '<button class="btn-secondary btn-small" type="button" data-action="runLocalDataAction" data-action-arg="clear-byok-secret">' + esc(copy.clearByok) + '</button>' +
      '<button class="btn-secondary btn-small local-data-danger" type="button" data-action="runLocalDataAction" data-action-arg="clear-all-derived-data">' + esc(copy.clearAll) + '</button>' +
      '</div><p id="localDataActionStatus" class="table-hint" role="status" aria-live="polite"></p>' +
      '</section>'
    );
  }

export function renderQuotaFormatSettingRow(this: WebviewHost, it: SettingView): string {
    const esc = (value: string): string => this.escapeHtml(value);
    const copy = I18n.t.popup;
    const tr = I18n.settingText(it.key);
    const label = tr.label ?? it.label;
    const detailedHelp = tr.help ?? it.help ?? '';
    const id = 'set_statusBarQuotaFormat';
    const presetId = `${id}_preset`;
    const raw = String(it.value);
    const selected = raw === '' || raw === FIVE_HOUR_QUOTA_STATUS_TEMPLATE ||
      raw === WEEKLY_QUOTA_STATUS_TEMPLATE ? raw : 'custom';
    const option = (value: string, text: string): string =>
      '<option value="' + esc(value) + '"' + (selected === value ? ' selected' : '') +
      '>' + esc(text) + '</option>';
    const options = option('', copy.quotaFormatBuiltIn) +
      option(FIVE_HOUR_QUOTA_STATUS_TEMPLATE, copy.quotaFormatFiveHour) +
      option(WEEKLY_QUOTA_STATUS_TEMPLATE, copy.quotaFormatWeekly) +
      option('custom', copy.quotaFormatCustom);
    const custom = selected === 'custom';
    return '<div class="set-row"' + settingRowAttributes(this, it) + '><div class="set-label"><label for="' + presetId + '">' +
      esc(label) + '</label><div class="set-help">' + esc(copy.quotaFormatShortHelp) + '</div>' +
      renderSettingReset(this, it, label) + '</div>' +
      '<div class="set-control quota-format-control settings-format-control"><select id="' + presetId + '"' +
      ' data-default-template="' + esc(CUSTOM_QUOTA_STATUS_TEMPLATE) + '"' +
      ' data-change="setQuotaFormatPreset">' + options + '</select>' +
      '<div id="' + id + '_custom" class="quota-format-custom"' + (custom ? '' : ' hidden') + '>' +
      '<input type="text" id="' + id + '" value="' + esc(custom ? raw : '') + '"' +
      ' maxlength="' + (it.maxLength ?? 120) + '"' +
      ' aria-label="' + esc(label + ' — ' + copy.quotaFormatCustom) + '"' +
      ' aria-describedby="' + id + '_help ' + id + '_error"' +
      ' data-change="setQuotaFormatCustom">' + renderTemplateChips(this, 'claude') +
      '<div id="' + id + '_help" class="set-help">' + esc(detailedHelp) + '</div>' +
      '</div>' + renderTemplatePreview(this, 'claude', raw) + '</div></div>';
  }

export function renderSettingRow(this: WebviewHost, it: SettingView): string {
    if (it.key === 'statusBarQuotaFormat') {
      return this.renderQuotaFormatSettingRow(it);
    }
    const esc = (s: string): string => this.escapeHtml(s);
    const tr = I18n.settingText(it.key);
    const label = tr.label ?? it.label;
    const help = tr.help !== undefined ? tr.help : it.help;
    const id = 'set_' + it.key.replace(/[^a-zA-Z0-9]/g, '_');
    const helpId = (it.optIn || tr.options) && help ? id + '_help' : '';
    const onCh = (type: string): string =>
      it.key === 'codex.statusBarUsageFormat' ? ' data-change="setCodexUsageFormat"' :
      ` data-change="setSetting" data-setting-key="${it.key}" data-setting-type="${type}"`;
    let control = '';
    if (it.type === 'boolean') {
      control =
        '<label class="set-switch"><input type="checkbox" id="' +
        id +
        '"' +
        (it.value ? ' checked' : '') +
        (helpId ? ' aria-describedby="' + helpId + '"' : '') +
        onCh('boolean') +
        '><span class="set-slider"></span></label>';
    } else if (it.type === 'enum') {
      const cur = String(it.value);
      const option = (v: string, lbl: string): string =>
        '<option value="' + esc(v) + '"' + (cur === v ? ' selected' : '') + '>' + esc(lbl) + '</option>';
      let opts = '';
      // Keep a previously-stored value selectable even if it's not in the list.
      const known = new Set(it.enumValues || []);
      if (cur && !known.has(cur)) {
        opts += option(cur, cur + ' (current)');
      }
      if (it.enumGroups && it.enumGroups.length > 0) {
        // Grouped <optgroup> rendering (e.g. timezone: Common / All zones).
        const groupText = (label: string) => it.key === 'timezone' ? I18n.timezoneOptionText(label) : label;
        opts += it.enumGroups
          .map(
            (g) =>
              '<optgroup label="' + esc(groupText(g.label)) + '">' +
              g.values.map((v, i) => option(v, groupText(g.labels[i] || (v === '' ? '(default)' : v)))).join('') +
              '</optgroup>'
          )
          .join('');
      } else {
        const values = it.enumValues || [];
        const labels = it.enumLabels || [];
        opts += values.map((v, i) => option(v, tr.options?.[v] || labels[i] || (v === '' ? '(default)' : v))).join('');
      }
      control = '<select id="' + id + '"' + (helpId ? ' aria-describedby="' + helpId + '"' : '') +
        onCh('string') + '>' + opts + '</select>';
    } else if (it.type === 'number') {
      control =
        '<input type="number" id="' +
        id +
        '" value="' +
        esc(String(it.value)) +
        '"' +
        (it.min !== undefined ? ' min="' + it.min + '"' : '') +
        (it.max !== undefined ? ' max="' + it.max + '"' : '') +
        (it.step !== undefined ? ' step="' + it.step + '"' : '') +
        onCh('number') +
        '>';
    } else if (it.multiline) {
      const rows = it.key === 'customModelPricing' ? 4 : 2;
      const placeholder = it.key === 'customModelPricing'
        ? ' placeholder="' + esc('{"gemini-3-flash":{"input":0.5,"output":3.0,"cacheRead":0.05}}') + '"'
        : '';
      control =
        (it.key === 'customModelPricing' ? renderPricingEditor(this) : '') +
        '<textarea id="' + id + '" rows="' + rows + '"' + placeholder +
        (it.key === 'customModelPricing' ? ' aria-describedby="' + id + '_error"' : '') +
        onCh('string') + '>' + esc(String(it.value)) + '</textarea>';
    } else {
      control =
        '<input type="' +
        (it.secret ? 'password' : 'text') +
        '" id="' +
        id +
        '" value="' +
        esc(String(it.value)) +
        '"' +
        (it.maxLength !== undefined ? ' maxlength="' + it.maxLength + '"' : '') +
        (it.key === 'codex.statusBarUsageFormat' ? ' data-validation-message="' + esc(help ?? '') + '" aria-describedby="' + id + '_error"' : '') +
        (it.secret
          ? ' autocomplete="new-password" placeholder="' + (it.configured ? '••••••••' : '') + '"'
          : '') +
        onCh('string') +
        '>';
      if (it.key === 'codex.statusBarUsageFormat') {
        control += renderTemplateChips(this, 'codex') + renderTemplatePreview(this, 'codex', String(it.value));
      }
    }
    const helpHtml = help
      ? '<div class="set-help"' + (helpId ? ' id="' + helpId + '"' : '') + '>' + esc(help) + '</div>'
      : '';
    const validationHtml = it.key === 'customModelPricing'
      ? '<div id="' + id + '_error" class="set-help settings-ux-error" role="alert" aria-live="polite" hidden></div>'
      : '';
    return (
      '<div class="set-row"' + settingRowAttributes(this, it) + '><div class="set-label"><label for="' +
      id +
      '">' +
      esc(label) +
      '</label>' +
      helpHtml +
      validationHtml + renderSettingReset(this, it, label) +
      '</div><div class="set-control' +
      (it.key === 'customModelPricing' ? ' settings-priced-control' :
        it.key === 'codex.statusBarUsageFormat' ? ' settings-format-control' : '') + '">' +
      control +
      '</div></div>'
    );
  }
