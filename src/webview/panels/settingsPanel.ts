import { I18n, HEATMAP_ARTIFACT_TRANSLATIONS, achievementCopyFor, achievementAppearanceCopyFor, achievementEffortCopyFor, weeklyQuotaPaceCopy, achievementRecordStatusCopyFor, achievementEvidenceHintCopyFor } from '../../i18n';
import {
  SETTINGS,
  SettingsStore,
  SettingProvider,
  SettingView,
  settingAppliesToProvider,
} from '../../settings';
import {
  CUSTOM_QUOTA_STATUS_TEMPLATE,
  FIVE_HOUR_QUOTA_STATUS_TEMPLATE,
  WEEKLY_QUOTA_STATUS_TEMPLATE,
  formatMonthlyReset,
  formatResetCell,
  formatSharePercent,
} from '../../quotaFormat';
import type { WebviewHost } from '../types';
import { localDataUiCopy } from '../sharingCopy';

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
    let html = '<div class="settings-panel">';
    html += '<p class="table-hint">' + t.settingsIntro + '</p>';
    html +=
      '<div class="settings-toolbar">' +
      '<button class="btn-secondary btn-small" data-action="resetAllSettings" data-reset-keys="' +
      this.escapeHtml(JSON.stringify(visible.filter((setting) => !setting.secret && setting.storage !== 'secret').map((setting) => setting.key))) +
      '">' +
      t.settingsResetAll +
      '</button><span class="table-hint">' + this.escapeHtml(I18n.dashboardFeedback.resetPreservesKey) + '</span></div>';
    for (const g of groups) {
      const items = visible.filter((s) => s.group === g.key);
      if (items.length === 0) {
        continue;
      }
      html += '<div class="settings-group"><h3>' + this.escapeHtml(g.label) + '</h3>';
      for (const it of items) {
        html += this.renderSettingRow(it);
      }
      html += '</div>';
    }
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
    return '<div class="set-row"><div class="set-label"><label for="' + presetId + '">' +
      esc(label) + '</label><div class="set-help">' + esc(copy.quotaFormatShortHelp) + '</div></div>' +
      '<div class="set-control quota-format-control"><select id="' + presetId + '"' +
      ' data-default-template="' + esc(CUSTOM_QUOTA_STATUS_TEMPLATE) + '"' +
      ' data-change="setQuotaFormatPreset">' + options + '</select>' +
      '<div id="' + id + '_custom" class="quota-format-custom"' + (custom ? '' : ' hidden') + '>' +
      '<input type="text" id="' + id + '" value="' + esc(custom ? raw : '') + '"' +
      ' maxlength="' + (it.maxLength ?? 120) + '"' +
      ' aria-label="' + esc(label + ' — ' + copy.quotaFormatCustom) + '"' +
      ' aria-describedby="' + id + '_help"' +
      ' data-change="setQuotaFormatCustom">' +
      '<div id="' + id + '_help" class="set-help">' + esc(detailedHelp) + '</div>' +
      '</div></div></div>';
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
    const helpId = it.optIn && help ? id + '_help' : '';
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
        opts += it.enumGroups
          .map(
            (g) =>
              '<optgroup label="' + esc(g.label) + '">' +
              g.values.map((v, i) => option(v, g.labels[i] || (v === '' ? '(default)' : v))).join('') +
              '</optgroup>'
          )
          .join('');
      } else {
        const values = it.enumValues || [];
        const labels = it.enumLabels || [];
        opts += values.map((v, i) => option(v, labels[i] || (v === '' ? '(default)' : v))).join('');
      }
      control = '<select id="' + id + '"' + onCh('string') + '>' + opts + '</select>';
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
        '<textarea id="' + id + '" rows="' + rows + '"' + placeholder + onCh('string') + '>' +
        esc(String(it.value)) + '</textarea>';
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
        (it.key === 'codex.statusBarUsageFormat' ? ' data-validation-message="' + esc(help ?? '') + '" data-input="clearCustomValidity"' : '') +
        (it.secret
          ? ' autocomplete="new-password" placeholder="' + (it.configured ? '••••••••' : '') + '"'
          : '') +
        onCh('string') +
        '>';
    }
    const helpHtml = help
      ? '<div class="set-help"' + (helpId ? ' id="' + helpId + '"' : '') + '>' + esc(help) + '</div>'
      : '';
    const validationHtml = it.key === 'customModelPricing'
      ? '<div id="' + id + '_error" class="set-help" role="alert" aria-live="polite" hidden></div>'
      : '';
    return (
      '<div class="set-row"><div class="set-label"><label for="' +
      id +
      '">' +
      esc(label) +
      '</label>' +
      helpHtml +
      validationHtml +
      '</div><div class="set-control">' +
      control +
      '</div></div>'
    );
  }
