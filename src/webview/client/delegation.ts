/**
 * Declarative event delegation for dashboard controls so the webview runs
 * under strict `script-src ${cspSource}` with zero inline `on*=` attributes.
 */

export interface DashboardDelegationHandlers {
  dismissQuotaWarn(): void;
  refresh(): void;
  openSettings(): void;
  focusSharingTemplate(): void;
  openAnnualReview(): void;
  focusComparison(): void;
  generateCombinedHeatmapPreview(): void;
  exportCombinedHeatmap(): void;
  exportCombinedHeatmapPng(): void;
  copyCombinedHeatmapMarkdown(): void;
  resetCombinedHeatmapPreferences(): void;
  showTab(tab: string): void;
  backFromAchievementStatistics(): void;
  openAchievementReference(el: HTMLElement): void;
  openAchievementSettings(): void;
  requestAchievementPin(el: HTMLElement): void;
  openAchievementStatistics(el: HTMLElement): void;
  openAchievementDetail(key: string): void;
  requestAchievementSummaryRead(el: HTMLElement): void;
  requestAchievementShowcaseMode(el: HTMLElement): void;
  requestAchievementPinMove(el: HTMLElement): void;
  setAchievementDisclosures(el: HTMLElement, open: boolean): void;
  openAchievementShare(): void;
  requestAchievementCalibration(el: HTMLElement): void;
  previewAchievementShare(el?: HTMLElement): void;
  exportAchievementShare(): void;
  backToAchievements(): void;
  resetAllSettings(keys?: string[]): void;
  requestLocalDataInventory(): void;
  runLocalDataAction(action: string): void;
  toggleCodexHourlyDetail(day: string, el: HTMLElement): void;
  toggleMonthlyDetail(month: string): void;
  toggleHourlyDetail(date: string): void;
  toggleClaudeAllTimeHourlyDetail(date: string, el: HTMLElement): void;
  sessionRole(el: HTMLElement): void;
  sessionFilter(el: HTMLElement): void;
  sessionSignal(el: HTMLElement): void;
  toggleSessionDetails(el: HTMLElement): void;
  toggleSessionColumns(el: HTMLElement): void;
  copyWithFeedback(el: HTMLElement, text?: string, stopPropagation?: () => void): void;
  viewConversation(el: HTMLElement): void;
  resumeSession(el: HTMLElement): void;
  deleteSession(el: HTMLElement): void;
  refreshClaudeQuota(): void;
  refreshPricing(): void;
  generateShareCard(): void;
  exportShareCardConfigured(): void;
  exportHeatmap(): void;
  publishHeatmap(): void;
  toggleProjectGroup(groupId: string): void;
  attrSetScope(kind: string): void;
  getAdvice(): void;
  copyOptPrompt(el: HTMLElement): void;
  sendOptimizer(): void;
  runOptimizer(): void;
  exportUsageData(el: HTMLElement): void;
  exportSettingsJson(): void;
  importSettingsJson(): void;
  shareSettingsSetup(): void;
  openExtensionRate(): void;
  openReleaseRecap(): void;
  toggleCombinedCustomAccent(changed: boolean): void;
  combinedHeatmapConfigChanged(): void;
  combinedHeatmapMetricChanged(): void;
  combinedHeatmapAmountsChanged(): void;
  toggleCombinedHeatmapPrivacy(save: boolean): void;
  selectSharingTemplate(value: string, save: boolean): void;
  filterAchievements(value: string, save: boolean): void;
  setAchievementSize(value: string, save: boolean): void;
  setQuotaFormatPreset(el: HTMLSelectElement): void;
  setQuotaFormatCustom(el: HTMLInputElement): void;
  setCodexUsageFormat(el: HTMLInputElement): void;
  setSetting(key: string, value: string | boolean, type: string): void;
  sessionModel(el: HTMLSelectElement): void;
  requestAttribution(): void;
  filterAchievementPinChoices(value: string): void;
}

function closestTarget(target: EventTarget | null, selector: string): HTMLElement | null {
  if (!target) return null;
  const origin = target instanceof Element
    ? target
    : (target as Node).parentElement;
  return (origin?.closest(selector) as HTMLElement | null) ?? null;
}

export function attachDashboardDelegation(handlers: DashboardDelegationHandlers): void {
  document.addEventListener('click', (event) => {
    const el = closestTarget(event.target, '[data-action]');
    if (!el) return;
    if ((el as HTMLButtonElement).disabled) return;
    const action = el.dataset.action;
    const arg = el.dataset.actionArg ?? '';
    switch (action) {
      case 'dismissQuotaWarn':
        handlers.dismissQuotaWarn();
        break;
      case 'refresh':
        handlers.refresh();
        break;
      case 'openSettings':
        handlers.openSettings();
        break;
      case 'focusSharingTemplate':
        handlers.focusSharingTemplate();
        break;
      case 'openAnnualReview':
        handlers.openAnnualReview();
        break;
      case 'focusComparison':
        handlers.focusComparison();
        break;
      case 'generateCombinedHeatmapPreview':
        handlers.generateCombinedHeatmapPreview();
        break;
      case 'exportCombinedHeatmap':
        handlers.exportCombinedHeatmap();
        break;
      case 'exportCombinedHeatmapPng':
        handlers.exportCombinedHeatmapPng();
        break;
      case 'copyCombinedHeatmapMarkdown':
        handlers.copyCombinedHeatmapMarkdown();
        break;
      case 'resetCombinedHeatmapPreferences':
        handlers.resetCombinedHeatmapPreferences();
        break;
      case 'showTab':
        if (arg) handlers.showTab(arg);
        break;
      case 'backFromAchievementStatistics':
        handlers.backFromAchievementStatistics();
        break;
      case 'openAchievementReference':
        handlers.openAchievementReference(el);
        break;
      case 'openAchievementSettings':
        handlers.openAchievementSettings();
        break;
      case 'requestAchievementPin':
        handlers.requestAchievementPin(el);
        break;
      case 'openAchievementStatistics':
        handlers.openAchievementStatistics(el);
        break;
      case 'openAchievementDetail':
        if (el.dataset.achievementOpen) {
          handlers.openAchievementDetail(el.dataset.achievementOpen);
        }
        break;
      case 'requestAchievementSummaryRead':
        handlers.requestAchievementSummaryRead(el);
        break;
      case 'requestAchievementShowcaseMode':
        handlers.requestAchievementShowcaseMode(el);
        break;
      case 'requestAchievementPinMove':
        handlers.requestAchievementPinMove(el);
        break;
      case 'setAchievementDisclosures':
        handlers.setAchievementDisclosures(el, arg === 'true');
        break;
      case 'openAchievementShare':
        handlers.openAchievementShare();
        break;
      case 'requestAchievementCalibration':
        handlers.requestAchievementCalibration(el);
        break;
      case 'previewAchievementShare':
        handlers.previewAchievementShare();
        break;
      case 'exportAchievementShare':
        handlers.exportAchievementShare();
        break;
      case 'backToAchievements':
        handlers.backToAchievements();
        break;
      case 'resetAllSettings': {
        let keys: string[] | undefined;
        if (el.dataset.resetKeys) {
          try {
            const parsed = JSON.parse(el.dataset.resetKeys);
            if (Array.isArray(parsed)) keys = parsed;
          } catch {
            keys = undefined;
          }
        }
        handlers.resetAllSettings(keys);
        break;
      }
      case 'requestLocalDataInventory':
        handlers.requestLocalDataInventory();
        break;
      case 'runLocalDataAction':
        if (arg) handlers.runLocalDataAction(arg);
        break;
      case 'toggleCodexHourlyDetail':
        if (arg) handlers.toggleCodexHourlyDetail(arg, el);
        break;
      case 'toggleMonthlyDetail':
        if (arg) handlers.toggleMonthlyDetail(arg);
        break;
      case 'toggleHourlyDetail':
        if (arg) handlers.toggleHourlyDetail(arg);
        break;
      case 'toggleClaudeAllTimeHourlyDetail':
        if (arg) handlers.toggleClaudeAllTimeHourlyDetail(arg, el);
        break;
      case 'sessionRole':
        handlers.sessionRole(el);
        break;
      case 'sessionFilter':
        handlers.sessionFilter(el);
        break;
      case 'sessionSignal':
        handlers.sessionSignal(el);
        break;
      case 'toggleSessionDetails':
        handlers.toggleSessionDetails(el);
        break;
      case 'toggleSessionColumns':
        handlers.toggleSessionColumns(el);
        break;
      case 'copySession':
        handlers.copyWithFeedback(el, el.dataset.sessionId);
        break;
      case 'viewConversation':
        handlers.viewConversation(el);
        break;
      case 'resumeSession':
        handlers.resumeSession(el);
        break;
      case 'deleteSession':
        handlers.deleteSession(el);
        break;
      case 'refreshClaudeQuota':
        handlers.refreshClaudeQuota();
        break;
      case 'refreshPricing':
        handlers.refreshPricing();
        break;
      case 'generateShareCard':
        handlers.generateShareCard();
        break;
      case 'exportShareCardConfigured':
        handlers.exportShareCardConfigured();
        break;
      case 'exportHeatmap':
        handlers.exportHeatmap();
        break;
      case 'publishHeatmap':
        handlers.publishHeatmap();
        break;
      case 'copyPath':
        handlers.copyWithFeedback(el, el.dataset.path, () => event.stopPropagation());
        break;
      case 'toggleProjectGroup':
        if (arg) handlers.toggleProjectGroup(arg);
        break;
      case 'attrSetScope':
        if (arg) handlers.attrSetScope(arg);
        break;
      case 'getAdvice':
        handlers.getAdvice();
        break;
      case 'copyOptPrompt':
        handlers.copyOptPrompt(el);
        break;
      case 'sendOptimizer':
        handlers.sendOptimizer();
        break;
      case 'runOptimizer':
        handlers.runOptimizer();
        break;
      case 'exportUsageData':
        handlers.exportUsageData(el);
        break;
      case 'exportSettingsJson':
        handlers.exportSettingsJson();
        break;
      case 'importSettingsJson':
        handlers.importSettingsJson();
        break;
      case 'shareSettingsSetup':
        handlers.shareSettingsSetup();
        break;
      case 'openExtensionRate':
        handlers.openExtensionRate();
        break;
      case 'openReleaseRecap':
        handlers.openReleaseRecap();
        break;
      default:
        break;
    }
  });

  document.addEventListener('change', (event) => {
    const el = closestTarget(event.target, '[data-change]');
    if (!el) return;
    const action = el.dataset.change;
    switch (action) {
      case 'toggleCombinedCustomAccent':
        handlers.toggleCombinedCustomAccent(true);
        break;
      case 'combinedHeatmapConfigChanged':
        handlers.combinedHeatmapConfigChanged();
        break;
      case 'combinedHeatmapMetricChanged':
        handlers.combinedHeatmapMetricChanged();
        break;
      case 'combinedHeatmapAmountsChanged':
        handlers.combinedHeatmapAmountsChanged();
        break;
      case 'toggleCombinedHeatmapPrivacy':
        handlers.toggleCombinedHeatmapPrivacy(true);
        break;
      case 'selectSharingTemplate':
        handlers.selectSharingTemplate((el as HTMLSelectElement).value, true);
        break;
      case 'requestAchievementPin':
        handlers.requestAchievementPin(el);
        break;
      case 'filterAchievements':
        handlers.filterAchievements((el as HTMLSelectElement).value, true);
        break;
      case 'setAchievementSize':
        handlers.setAchievementSize((el as HTMLSelectElement).value, true);
        break;
      case 'previewAchievementShare':
        handlers.previewAchievementShare(el);
        break;
      case 'setQuotaFormatPreset':
        handlers.setQuotaFormatPreset(el as HTMLSelectElement);
        break;
      case 'setQuotaFormatCustom':
        handlers.setQuotaFormatCustom(el as HTMLInputElement);
        break;
      case 'setCodexUsageFormat':
        handlers.setCodexUsageFormat(el as HTMLInputElement);
        break;
      case 'setSetting': {
        const key = el.dataset.settingKey;
        const type = el.dataset.settingType ?? 'string';
        if (key) {
          const val = type === 'boolean'
            ? (el as HTMLInputElement).checked
            : (el as HTMLInputElement | HTMLSelectElement).value;
          handlers.setSetting(key, val, type);
        }
        break;
      }
      case 'sessionModel':
        handlers.sessionModel(el as HTMLSelectElement);
        break;
      case 'requestAttribution':
        handlers.requestAttribution();
        break;
      default:
        break;
    }
  });

  document.addEventListener('input', (event) => {
    const el = closestTarget(event.target, 'input[data-input], textarea[data-input], select[data-input]');
    if (!el) return;
    const action = el.dataset.input;
    switch (action) {
      case 'combinedHeatmapConfigChanged':
        handlers.combinedHeatmapConfigChanged();
        break;
      case 'filterAchievementPinChoices':
        handlers.filterAchievementPinChoices((el as HTMLInputElement).value);
        break;
      case 'clearCustomValidity':
        if (typeof (el as HTMLInputElement).setCustomValidity === 'function') {
          (el as HTMLInputElement).setCustomValidity('');
        }
        break;
      default:
        break;
    }
  });
}
