import { I18n } from '../../i18n';
import type { UsageExportDataset } from '../../usageExport';
import type { WebviewHost } from '../types';

export function renderExportButtons(
  host: Pick<WebviewHost, 'escapeHtml'>,
  dataset: UsageExportDataset,
): string {
  const nav = I18n.t.dashboardNavigation;
  const esc = (value: string): string => host.escapeHtml(value);
  return '<div class="export-action-group" role="group" aria-label="' +
    esc(nav.exportCsv + ' / ' + nav.exportJson) + '">' +
    '<button type="button" class="btn-secondary btn-small" data-action="exportUsageData" data-export-dataset="' +
    dataset + '" data-export-format="csv">⬇ ' + esc(nav.exportCsv) + '</button>' +
    '<button type="button" class="btn-secondary btn-small" data-action="exportUsageData" data-export-dataset="' +
    dataset + '" data-export-format="json">⬇ ' + esc(nav.exportJson) + '</button>' +
    '</div>';
}
