import { I18n } from '../../i18n';
import type { UsageExportDataset, UsageExportFormat } from '../../usageExport';
import type { WebviewHost } from '../types';

export function renderExportButtons(
  host: Pick<WebviewHost, 'escapeHtml'>,
  dataset: UsageExportDataset,
): string {
  const nav = I18n.t.dashboardNavigation;
  const esc = (value: string): string => host.escapeHtml(value);
  // Hourly and monthly charts still export daily rows. Table filters only affect the display.
  const scope = dataset === 'daily' ? nav.exportByDay : dataset === 'sessions' ? nav.exportAllSessionsInRange : '';
  const button = (format: UsageExportFormat, label: string) =>
    '<button type="button" class="btn-secondary btn-small" data-action="exportUsageData" data-export-dataset="' +
    dataset + '" data-export-format="' + format + '" aria-label="' + esc(label) + '">' +
    (scope ? format.toUpperCase() : '⬇ ' + esc(label)) + '</button>';
  const formats = button('csv', nav.exportCsv) + button('json', nav.exportJson);
  return '<div class="export-action-group" role="group" aria-label="' +
    esc(scope || nav.exportCsv + ' / ' + nav.exportJson) + '">' +
    (scope ? '<span class="export-scope">' + esc(scope) + '</span><span class="export-formats">' + formats + '</span>' : formats) +
    '</div>';
}
