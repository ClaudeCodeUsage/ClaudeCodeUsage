import { compareSessionRows, isSessionSort, matchesSessionDrilldown, sanitizeSessionDrilldown } from '../../sessionDrilldown';
import { createSettingsUx } from './settingsUx';
import { attachAnnualReview } from './annualReview';
import { rasterizeSvgToPng } from './svgPng';
import { attachSessionDrawer } from './sessionDrawer';
import { resolveDashboardRoute, isWorkspaceTab } from '../../dashboardNavigation';
import { dayKeyInRange, normalizeGlobalTimeRange, resolveGlobalTimeRange } from '../../globalTimeRange';
import { isValidCodexUsageFormat } from '../../codexStatus';
import { acquireDashboardVsCodeApi, readDashboardBootstrap } from './bootstrap';
import { attachDashboardDelegation } from './delegation';

const __boot = readDashboardBootstrap();
const __chartLabels = __boot.chartLabels;
const vscode = acquireDashboardVsCodeApi();
const settingsUx = createSettingsUx((message) => vscode.postMessage(message), setSetting);
const resetAnnualReview = attachAnnualReview(__boot.documentId, vscode);
const sessionDrawer = attachSessionDrawer({
  documentId: __boot.documentId,
  postMessage: (message) => vscode.postMessage(message),
  locale: __boot.locale,
  timeZone: __boot.tz,
  copy: __boot.sessionDrawerCopy,
});

function __escHtml(v) { return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
var __ccuDocumentId = __boot.documentId;
const __adviceCopy = __boot.adviceCopy;
const __dashboardFeedbackCopy = __boot.dashboardFeedbackCopy;
const __shareCardDefaults = __boot.shareCardDefaults;

function ccuVerifyRequestDestination(message) {
  try {
    var url = new URL(message.endpoint);
    return (url.protocol === 'https:' || url.protocol === 'http:') &&
      !url.username && !url.password && !url.search && !url.hash &&
      (message.apiFormat === 'openai' || message.apiFormat === 'anthropic') &&
      typeof message.model === 'string' && message.model.length > 0 && message.model.length <= 256 &&
      JSON.parse(message.body).model === message.model;
  } catch (error) { return false; }
}

function ccuRequestDestinationText(message) {
  return __dashboardFeedbackCopy.destination + ': ' + message.endpoint + ' · ' +
    __dashboardFeedbackCopy.protocol + ': ' + message.apiFormat + ' · ' +
    __dashboardFeedbackCopy.model + ': ' + message.model;
}
const __achievementDismissLabel = __boot.achievementDismissLabel;
const __achievementCopy = __boot.achievementCopy;
const __achievementAppearanceCopy = __boot.achievementAppearanceCopy;
const __achievementNoticesEnabled = __boot.achievementNoticesEnabled;
const __achievementArtworkBaseUri = typeof __boot.achievementArtworkBaseUri === 'string' ? __boot.achievementArtworkBaseUri : '';
let __uiStateMirror = __boot.uiStateMirror;
const __requestedActiveTab = __boot.requestedActiveTab;
let __ccuTimeRange = normalizeGlobalTimeRange(__boot.globalTimeRange) || 'today';
let __ccuWorkspaceTab = isWorkspaceTab(__boot.workspaceTab) ? __boot.workspaceTab : 'projects';
let __claudeLast30HoursByDay = __boot.claudeLast30HoursByDay;

function ccuReadUiState() {
  try {
    var state = vscode.getState();
    if (state && typeof state === 'object') { return state; }
  } catch (e) {}
  return __uiStateMirror ? Object.assign({}, __uiStateMirror) : {};
}
function ccuSaveUiState(state) {
  try { vscode.setState(state); } catch (e) {}
}
function ccuWriteUiState(key, value) {
  var state = ccuReadUiState();
  state[key] = value;
  ccuSaveUiState(state);
}
function ccuCurrentDashboardTab() {
  if (ccuProviderName() === 'compare') { return 'all'; }
  var active = document.querySelector('[data-dashboard-tab].active');
  return active ? active.dataset.dashboardTab : null;
}
function ccuCollectPrivacySafeMirror() {
  var state = ccuReadUiState();
  var mirror = {
    provider: ccuProviderName(),
    activeTab: ccuCurrentDashboardTab()
  };
  mirror.timeRange = __ccuTimeRange;
  mirror.workspaceTab = __ccuWorkspaceTab;
  const sessionDrilldown = ccuSafeSessionDrilldowns(state.sessionDrilldown);
  if (Object.keys(sessionDrilldown).length) mirror.sessionDrilldown = sessionDrilldown;
  if (state.sessionFilters && typeof state.sessionFilters === 'object') {
    var filters = state.sessionFilters;
    var model = filters.model;
    mirror.sessionFilters = {
      mode: filters.mode, role: filters.role, signal: filters.signal,
      compact: filters.compact,
      sort: isSessionSort(filters.sort) ? filters.sort : undefined,
      hasSubagents: typeof filters.hasSubagents === 'boolean' ? filters.hasSubagents : undefined,
      model: typeof model === 'string' && /^(?:all|sonnet|opus|haiku|(?:(?:anthropic|openai|google)\/)?(?:claude|gpt|gemini|agy|o[134])[-.][a-z0-9._:+-]{1,120})$/.test(model)
        ? model : undefined
    };
  }
  if (Array.isArray(state.openDetails)) { mirror.openDetails = state.openDetails.slice(0, 64); }
  if (state.scrollPositions && typeof state.scrollPositions === 'object') {
    mirror.scrollPositions = state.scrollPositions;
  }
  if (typeof state.selectedMetric === 'string') { mirror.selectedMetric = state.selectedMetric; }
  if (typeof state.selectedMetricChart === 'string') { mirror.selectedMetricChart = state.selectedMetricChart; }
  return mirror;
}
var __ccuLastUiStateMirror = '';
function ccuSyncUiStateToHost() {
  if (!ccuCurrentDashboardTab()) { return; }
  try {
    var state = ccuCollectPrivacySafeMirror();
    var serialized = JSON.stringify(state);
    if (serialized === __ccuLastUiStateMirror) { return; }
    __ccuLastUiStateMirror = serialized;
    vscode.postMessage({ command: 'syncUiState', documentId: __ccuDocumentId, state: state });
  } catch (e) {}
}
async function ccuVerifyCanonicalPreview(body, sha256, utf8Bytes) {
  if (
    typeof body !== 'string' ||
    typeof sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(sha256) ||
    !Number.isInteger(utf8Bytes) ||
    utf8Bytes < 0
  ) { return false; }
  try {
    var encoded = new TextEncoder().encode(body);
    if (encoded.byteLength !== utf8Bytes || !globalThis.crypto || !globalThis.crypto.subtle) {
      return false;
    }
    var digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    var hex = Array.prototype.map.call(new Uint8Array(digest), function(byte) {
      return byte.toString(16).padStart(2, '0');
    }).join('');
    return hex === sha256;
  } catch (e) {
    return false;
  }
}
var advicePreviewValidationGeneration = {};
var optimizerPreviewValidationGeneration = 0;
function adviceCancelPendingPreviewValidation(provider) {
  if (provider !== 'claude' && provider !== 'codex') { return 0; }
  var generation = (advicePreviewValidationGeneration[provider] || 0) + 1;
  advicePreviewValidationGeneration[provider] = generation;
  return generation;
}
function adviceInvalidateAndClearPreview(provider) {
  adviceCancelPendingPreviewValidation(provider);
  adviceClearPreview(provider);
}
function adviceInvalidateAllPreviews() {
  adviceInvalidateAndClearPreview('claude');
  adviceInvalidateAndClearPreview('codex');
}
function ccuProviderName() {
  var selected = document.querySelector('.provider-tab[aria-selected="true"]');
  return selected ? (selected.getAttribute('data-provider') || selected.id.replace('provider-tab-', '')) : 'claude';
}
// Continue to read old disclosure, sorting, and scroll keys for the mapped views.
function ccuUiRouteKey(tab) {
  if (tab === 'overview') {
    if (__ccuTimeRange === 'today') return 'today';
    if (__ccuTimeRange === '30d') return 'month';
    if (__ccuTimeRange === 'all') return 'all';
  }
  if (tab === 'workspaces') return __ccuWorkspaceTab;
  if (tab === 'insights') return 'content';
  return tab;
}
function ccuElementStateKey(element, kind) {
  var tab = element && element.closest ? element.closest('.tab-content') : null;
  var root = tab || document;
  var elements = Array.prototype.slice.call(root.querySelectorAll(kind === 'table' ? 'table' : '.daily-breakdown, .hourly-breakdown'));
  return ccuProviderName() + ':' + (tab ? ccuUiRouteKey(tab.id) : 'page') + ':' + kind + ':' + Math.max(0, elements.indexOf(element));
}

var __ccuProjectScrollPending = {};
var __ccuProjectScrollTimer = 0;
function flushProjectScrollPositions() {
  if(__ccuProjectScrollTimer){clearTimeout(__ccuProjectScrollTimer);__ccuProjectScrollTimer=0;}
  var pending=__ccuProjectScrollPending;__ccuProjectScrollPending={};
  document.querySelectorAll('[data-project-matrix]').forEach(function(root){
    var provider=root.getAttribute('data-project-matrix'),scope=root.getAttribute('data-project-filter-scope');
    var entries=Object.keys(pending).map(function(k){return pending[k];}).filter(function(row){return row.provider===provider&&row.scope===scope;});
    if(!entries.length)return;
    var state=ccuProjectMatrixState(root),changed=false;
    entries.forEach(function(row){if(state.scrolls[row.key]!==row.left){state.scrolls[row.key]=row.left;changed=true;}});
    if(changed)ccuSaveProjectMatrixState(root,state);
  });
}
window.addEventListener('pagehide',flushProjectScrollPositions);
document.addEventListener('visibilitychange',function(){if(document.visibilityState==='hidden')flushProjectScrollPositions();});
function ccuProjectScrollState(saved) {
  var positions = {};
  if (!saved || typeof saved !== 'object') return positions;
  Object.keys(saved).filter(function(key){return /^(30|90):(day|week|month):(heatmap|trend)$/.test(key);}).slice(0,12).forEach(function(key){
    var value=saved[key];if(typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1000000)positions[key]=value;
  });
  return positions;
}
function ccuProjectScrollerKey(scroller) {
  var range=scroller.closest('[data-project-matrix-range-panel]'),scale=scroller.closest('[data-project-scale-panel]');
  return range&&scale ? range.getAttribute('data-project-matrix-range-panel')+':'+scale.getAttribute('data-project-scale-panel')+':'+scroller.getAttribute('data-project-scroll-kind') : '';
}
function ccuRestoreProjectScrollers(root,state) {
  root.querySelectorAll('[data-project-scroll-kind]').forEach(function(scroller){
    if(!scroller.clientWidth)return;
    var key=ccuProjectScrollerKey(scroller),maximum=Math.max(0,scroller.scrollWidth-scroller.clientWidth);
    var pending=__ccuProjectScrollPending[root.getAttribute('data-project-matrix')+'|'+key];
    var saved=pending&&pending.scope===root.getAttribute('data-project-filter-scope')?pending.left:state.scrolls[key],left=typeof saved==='number'?Math.min(maximum,saved):maximum;
    if(Math.abs(scroller.scrollLeft-left)<1)return;
    scroller.__ccuExpectedProjectScroll=left;scroller.scrollLeft=left;
  });
}
function ccuProjectMatrixState(root) {
  var provider = root ? root.getAttribute('data-project-matrix') : '';
  var all = ccuReadUiState().projectUsageMatrix || {};
  var saved = provider && all[provider] ? all[provider] : {};
  return {
    range: saved.range === '90' ? '90' : '30',
    view: ['trend','area'].indexOf(saved.view)>=0 ? saved.view : 'heatmap',
    expanded: saved.expanded === true,
    scrolls: ccuProjectScrollState(saved.scrolls),
    scale: ['day','week','month'].indexOf(saved.scale) >= 0 ? saved.scale : 'day',
    filters: Array.isArray(saved.filters) ? saved.filters.slice(0,200) : null,
    filterScope: saved.filterScope || '',
    selection: typeof saved.selection === 'string' && /^[a-z0-9:-]{1,128}$/.test(saved.selection) ? saved.selection : ''
  };
}
function ccuSaveProjectMatrixState(root, state) {
  var provider = root ? root.getAttribute('data-project-matrix') : '';
  if (provider !== 'claude' && provider !== 'codex') { return; }
  var all = ccuReadUiState().projectUsageMatrix || {};
  state.filterScope = root.getAttribute('data-project-filter-scope') || '';
  all[provider] = {
    range: state.range,
    view: state.view,
    expanded: state.expanded === true, scrolls: state.scrolls, scale: state.scale, filters: state.filters, filterScope: state.filterScope, selection: state.selection
  };
  ccuWriteUiState('projectUsageMatrix', all);
}
function ccuApplyProjectMatrixState(root, state) {
  if (!root) { return; }
  root.querySelectorAll('[data-project-matrix-range]').forEach(function(button) {
    var selected = button.getAttribute('data-project-matrix-range') === state.range;
    button.classList.toggle('active', selected);
    button.setAttribute('aria-pressed', selected ? 'true' : 'false');
  });
  root.querySelectorAll('[data-project-summary-range]').forEach(function(summary){
    summary.hidden=summary.getAttribute('data-project-summary-range')!==state.range||summary.getAttribute('data-project-summary-scale')!==state.scale;
  });
  root.querySelectorAll('[data-project-matrix-view]').forEach(function(button) {
    var selected = button.getAttribute('data-project-matrix-view') === state.view;
    button.classList.toggle('active', selected);
    button.setAttribute('aria-pressed', selected ? 'true' : 'false');
  });
  root.querySelectorAll('[data-project-matrix-range-panel]').forEach(function(panel) {
    panel.hidden = panel.getAttribute('data-project-matrix-range-panel') !== state.range;
    panel.querySelectorAll('[data-project-matrix-heatmap]').forEach(function(view) {
      view.hidden = state.view !== 'heatmap';
    });
    panel.querySelectorAll('[data-project-matrix-trend]').forEach(function(view) {
      view.hidden = state.view !== 'trend' && state.view !== 'area';
    });
  });
  root.querySelectorAll('[data-project-area-mode]').forEach(function(n){n.hidden=state.view!=='area';});
  root.querySelectorAll('[data-project-bars-mode]').forEach(function(n){n.hidden=state.view!=='trend';});
  root.querySelectorAll('[data-project-scale-panel]').forEach(function(panel) { panel.hidden = panel.getAttribute('data-project-scale-panel') !== state.scale; });
  var scaleControl = root.querySelector('[data-project-scale]'); if (scaleControl) scaleControl.value = state.scale;
  ccuRestoreProjectScrollers(root,state);
  var detail = root.querySelector('[data-project-selection]');
  root.dataset.hasSelection = state.selection ? '1' : '';
  var selectedCell = null;
  if (state.selection) {
    if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
      selectedCell = root.querySelector('[data-project-selection-key="' + CSS.escape(state.selection) + '"]');
    } else {
      selectedCell = Array.prototype.find.call(root.querySelectorAll('[data-project-selection-key]'), function(n){return n.getAttribute('data-project-selection-key')===state.selection;});
    }
  }
  if (detail) detail.textContent = selectedCell ? (selectedCell.getAttribute('aria-label') || selectedCell.getAttribute('title')) : '';
  root.querySelectorAll('[data-project-matrix-extra]').forEach(function(row) {
    row.hidden = !state.expanded;
  });
  var expand = root.querySelector('[data-project-matrix-expand]');
  if (expand) {
    expand.setAttribute('aria-expanded', state.expanded ? 'true' : 'false');
    expand.textContent = state.expanded
      ? (expand.getAttribute('data-show-less') || '')
      : (expand.getAttribute('data-show-more') || '');
  }
}
// Host markup is authoritative, including after date changes and a fresh document.
// Only the scoped selection travels in VS Code state. No paths or session IDs.
let historyJumpDay;
function ccuFocusHistory(target) {
  __ccuUiReady = true;
  if (!target.isConnected || !target.getClientRects().length) return;
  target.focus({ preventScroll: true });
  const block = target.matches('[data-history-day]') ? 'center' : target.matches('[data-project-history]') ? 'start' : 'nearest';
  target.scrollIntoView({ block, inline: 'nearest' });
}

function ccuRestoreProjectHistory(scope) {
  sessionDrawer.reconcileHistory();
  const jumpDay = historyJumpDay;
  historyJumpDay = undefined;
  const root = scope || document;
  if (!root.querySelector('[data-history-pick]')) return;
  const section = root.querySelector('[data-project-history]');
  const previous = ccuReadUiState().projectHistory;
  const state = section ? JSON.parse(section.dataset.historyState) : undefined;
  ccuWriteUiState('projectHistory', state);
  if (!section) {
    if (previous && scope) return document.getElementById('ph-' + previous.project) || document.getElementById('ph-pick');
    return;
  }
  const row = document.getElementById('ph-' + state.project)?.closest('tr');
  if (row && !section.closest('.ph-row')) {
    const detail = document.createElement('tr');
    detail.className = 'ph-row';
    detail.setAttribute('data-sort-child', '');
    if (row.classList.contains('project-child-row')) {
      detail.classList.add('project-child-row');
      detail.dataset.group = row.dataset.group;
      if (row.style.display === 'none') toggleProjectGroup(row.dataset.group);
    }
    const cell = detail.insertCell();
    cell.colSpan = row.cells.length;
    cell.appendChild(section);
    row.after(detail);
    row.closest('.daily-table-container')?.classList.add('ph-container');
  }
  if (!section.getClientRects().length) return;
  const expanded = section.querySelector('[data-history-day][aria-expanded="true"]');
  const jump = section.querySelector('#ph-target');
  if (state.day && (!scope || jumpDay === state.day || previous?.day !== state.day)) return expanded || jump || section;
  if (previous?.project !== state.project || previous?.codex !== state.codex || (!scope && __requestedActiveTab === 'workspaces')) {
    return section;
  }
  if (previous?.day !== state.day) {
    return expanded || document.getElementById('ph-day-' + previous.day) || section.querySelector('[data-history-day]') || section;
  }
  if (previous?.offset !== state.offset) return section.querySelector('[data-drawer-history]') || expanded;
  if (previous?.showAll !== state.showAll) return section.querySelector('[data-history-mode][aria-pressed="true"]');
  if (previous?.page !== state.page) return section.querySelector('[data-history-day]') || section;
}

document.addEventListener('keydown', function(event) {
  if (event.key !== 'Enter' || event.isComposing || event.target.id !== 'ph-target') return;
  event.preventDefault();
  event.target.closest('[data-project-history]')?.querySelector('[data-history-go]')?.click();
});

document.addEventListener('click', function(event) {
  const button = event.target.closest?.('button');
  if (!button) return;
  const data = button.dataset;
  const section = button.closest('[data-project-history]');
  if (data.historyPick === undefined && data.historyProject === undefined && !section) return;
  const message = { command: 'setProjectHistory', documentId: __ccuDocumentId, provider: ccuProviderName() };
  if (data.historyPick !== undefined) message.action = 'pick';
  else if (data.historyCodex !== undefined) message.action = 'codex';
  else if (data.historyProject) {
    message.state = button.getAttribute('aria-expanded') === 'true' ? null : { project: data.historyProject };
  } else if (data.historyClose !== undefined) message.state = null;
  else if (data.historyAll !== undefined) { ccuSetTimeRange('all'); return; }
  else {
    const state = JSON.parse(section.dataset.historyState);
    if (data.historyLatest || data.historyGo !== undefined) {
      const input = section.querySelector('#ph-target');
      if (!data.historyLatest && !input.reportValidity()) return;
      const day = data.historyLatest || input.value;
      if (day === state.day && state.showAll && !state.offset) {
        ccuFocusHistory(document.getElementById('ph-day-' + day) || input);
        return;
      }
      historyJumpDay = day;
      state.day = day;
      state.showAll = true;
      delete state.offset;
    } else if (data.historyDay) {
      state.day = state.day === data.historyDay ? undefined : data.historyDay;
      delete state.offset;
    } else if (data.historyPage !== undefined) {
      state.page = Number(data.historyPage);
      delete state.day;
      delete state.offset;
    } else if (data.historyOffset !== undefined) state.offset = Number(data.historyOffset);
    else if (data.historyToggle !== undefined) {
      state.showAll = !state.showAll;
      if (!section.querySelector('[data-history-milestone]')) {
        delete state.day;
        delete state.offset;
        delete state.page;
      }
    }
    else return;
    message.state = state;
  }
  vscode.postMessage(message);
});

function restoreProjectMatrixState(scope) {
  var root = scope || document;
  var matrices = [];
  if (root.matches && root.matches('[data-project-matrix]')) { matrices.push(root); }
  root.querySelectorAll('[data-project-matrix]').forEach(function(matrix) { matrices.push(matrix); });
  matrices.forEach(function(matrix) {
    var state = ccuProjectMatrixState(matrix);
    ccuApplyProjectMatrixState(matrix, state);
    var scope = matrix.getAttribute('data-project-filter-scope');
    if ((state.filterScope && state.filterScope !== scope) || matrix.getAttribute('data-project-filter-normalized') === 'true') {
      state.filters=null;state.selection='';state.scrolls={};state.filterScope=scope;ccuSaveProjectMatrixState(matrix,state);ccuApplyProjectMatrixState(matrix,state);
      var status=matrix.querySelector('[data-project-selection]');if(status)status.textContent=matrix.getAttribute('data-project-reset-label') || '';
    }
    if (state.filterScope === scope && Array.isArray(state.filters)) {
      var rendered = Array.prototype.filter.call(matrix.querySelectorAll('[data-project-filter]'), function(n){return n.checked;}).map(function(n){return n.getAttribute('data-project-filter');}).sort();
      var available = Array.prototype.map.call(matrix.querySelectorAll('[data-project-filter]'),function(n){return n.getAttribute('data-project-filter');});
      if (state.filters.some(function(h){return available.indexOf(h)<0;})) {state.filters=null;state.selection='';ccuSaveProjectMatrixState(matrix,state);vscode.postMessage({command:'projectChartFilter',documentId:__ccuDocumentId,provider:matrix.getAttribute('data-project-matrix'),scope:scope,handles:[],all:true});}
      else if (JSON.stringify(rendered) !== JSON.stringify(state.filters.slice().sort())) {
        vscode.postMessage({ command:'projectChartFilter', documentId:__ccuDocumentId, provider:matrix.getAttribute('data-project-matrix'), scope:scope, handles:state.filters });
      }
    }

  });
}
document.addEventListener('scroll',function(event){
  var scroller=event.target;if(!scroller.matches||!scroller.matches('[data-project-scroll-kind]'))return;
  var root=scroller.closest('[data-project-matrix]');if(!root||!scroller.clientWidth)return;
  var expected=scroller.__ccuExpectedProjectScroll;
  if(typeof expected==='number'&&Math.abs(scroller.scrollLeft-expected)<1)return;
  delete scroller.__ccuExpectedProjectScroll;
  var state=ccuProjectMatrixState(root),key=ccuProjectScrollerKey(scroller);
  var left=Math.max(0,Math.min(1000000,scroller.scrollLeft));
  if(!key||state.scrolls[key]===left)return;
  var provider=root.getAttribute('data-project-matrix');
  __ccuProjectScrollPending[provider+'|'+key]={provider:provider,scope:root.getAttribute('data-project-filter-scope'),key:key,left:left};
  if(__ccuProjectScrollTimer)clearTimeout(__ccuProjectScrollTimer);
  __ccuProjectScrollTimer=setTimeout(flushProjectScrollPositions,180);
},true);
document.addEventListener('click', function(event) {
  const target = event.target;
  const viewControl = target.closest?.('[data-project-matrix-range],[data-project-matrix-view],[data-project-matrix-expand]');
  const matrix = viewControl?.closest('[data-project-matrix]');
  if (matrix) {
    event.preventDefault();
    const state = ccuProjectMatrixState(matrix);
    const range = viewControl.getAttribute('data-project-matrix-range');
    const view = viewControl.getAttribute('data-project-matrix-view');
    if (range === '30' || range === '90') state.range = range;
    if (view === 'heatmap' || view === 'trend' || view === 'area') state.view = view;
    if (viewControl.hasAttribute('data-project-matrix-expand')) state.expanded = !state.expanded;
    ccuApplyProjectMatrixState(matrix, state);
    ccuSaveProjectMatrixState(matrix, state);
  }

  const filterControl = target.closest?.('[data-project-filter-all],[data-project-filter-none],[data-project-inspect]');
  const root = filterControl?.closest('[data-project-matrix]');
  if (!root) return;
  if (filterControl.hasAttribute('data-project-inspect')) {
    const state = ccuProjectMatrixState(root);
    state.selection = filterControl.getAttribute('data-project-selection-key') || '';
    ccuSaveProjectMatrixState(root, state);
    ccuApplyProjectMatrixState(root, state);
    return;
  }
  const all = filterControl.hasAttribute('data-project-filter-all');
  root.querySelectorAll('[data-project-filter]').forEach(input => { input.checked = all; });
  ccuProjectFilterSend(root, all);
});

document.addEventListener('change', function(event) {
  var control = event.target, root = control.closest ? control.closest('[data-project-matrix]') : null;
  if (!root) return;
  var state = ccuProjectMatrixState(root);
  if (control.hasAttribute('data-project-scale')) {state.scale=control.value;ccuSaveProjectMatrixState(root,state);ccuApplyProjectMatrixState(root,state);}
  if (control.hasAttribute('data-project-filter')) ccuProjectFilterSend(root, false);
});
function ccuProjectFilterSend(root, all) {
  var state=ccuProjectMatrixState(root), scope=root.getAttribute('data-project-filter-scope');
  var handles=Array.prototype.filter.call(root.querySelectorAll('[data-project-filter]'),function(n){return n.checked;}).map(function(n){return n.getAttribute('data-project-filter');});
  state.filters=all?null:handles;state.filterScope=scope;ccuSaveProjectMatrixState(root,state);
  vscode.postMessage({command:'projectChartFilter',documentId:__ccuDocumentId,provider:root.getAttribute('data-project-matrix'),scope:scope,handles:handles,all:all});
}

document.addEventListener('keydown', function(event){if((event.key==='Enter'||event.key===' ')&&event.target.matches('[data-project-inspect]')){event.preventDefault();event.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));}});
document.addEventListener('mouseover', function(event) {
  var t = event.target;
  if (!t || !t.closest) { return; }
  var legendItem = t.closest('[data-project-legend-series]');
  if (legendItem) {
    var trend = legendItem.closest('[data-project-matrix-trend]');
    if (trend) { trend.setAttribute('data-hovered-series', legendItem.getAttribute('data-project-legend-series') || ''); }
  }
  var inspectBtn = t.closest('[data-project-inspect]');
  if (inspectBtn) {
    var matrix = inspectBtn.closest('[data-project-matrix]');
    if (matrix && matrix.dataset.hasSelection !== '1') {
      var detail = matrix.querySelector('[data-project-selection]');
      if (detail) { detail.textContent = inspectBtn.getAttribute('aria-label') || inspectBtn.getAttribute('title') || ''; }
    }
  }
});
document.addEventListener('mouseout', function(event) {
  var t = event.target;
  if (!t || !t.closest) { return; }
  var legendItem = t.closest('[data-project-legend-series]');
  if (legendItem && (!event.relatedTarget || !legendItem.contains(event.relatedTarget))) {
    var trend = legendItem.closest('[data-project-matrix-trend]');
    if (trend) { trend.removeAttribute('data-hovered-series'); }
  }
  var inspectBtn = t.closest('[data-project-inspect]');
  if (inspectBtn && (!event.relatedTarget || !inspectBtn.contains(event.relatedTarget))) {
    var matrix = inspectBtn.closest('[data-project-matrix]');
    if (matrix && matrix.dataset.hasSelection !== '1') {
      var detail = matrix.querySelector('[data-project-selection]');
      if (detail) { detail.textContent = ''; }
    }
  }
});

function adviceRoot(provider) {
  if (provider === 'optimizer') {
    return document.querySelector('.action-card[data-advice-provider="optimizer"]');
  }
  return document.querySelector('.advice-effectiveness-body[data-advice-provider="' + provider + '"]');
}
function adviceConsentElements(provider) {
  var root = adviceRoot(provider);
  return {
    root: root,
    aggregate: root ? root.querySelector('[data-advice-consent-kind="aggregate"]') : null,
    prompt: root ? root.querySelector('[data-advice-consent-kind="prompt"]') : null,
    previewButton: root ? root.querySelector('[data-advice-action="preview"]') : null,
    sendButton: root ? root.querySelector('[data-advice-action="send"]') : null,
    preview: root ? root.querySelector('[data-advice-preview]') : null,
    consentStatus: root ? root.querySelector('[data-advice-consent-status]') : null,
  };
}
function adviceSyncConsentControls(provider) {
  var elements = adviceConsentElements(provider);
  if (!elements.root || !elements.aggregate || !elements.prompt) { return; }
  var promptAvailable = elements.prompt.getAttribute('data-prompt-available') === 'true';
  elements.prompt.disabled = elements.aggregate.disabled || !elements.aggregate.checked || !promptAvailable;
  if (elements.prompt.disabled) { elements.prompt.checked = false; }
  if (elements.previewButton) {
    elements.previewButton.disabled = elements.aggregate.disabled || !elements.aggregate.checked;
  }
}
function adviceClearPreview(provider) {
  var elements = adviceConsentElements(provider);
  if (!elements.preview) { return; }
  elements.preview.hidden = true;
  elements.preview.open = false;
  elements.preview.removeAttribute('data-snapshot-id');
  ['data-preview-endpoint', 'data-preview-api-format', 'data-preview-model'].forEach(function(attribute) {
    elements.preview.removeAttribute(attribute);
  });
  if (elements.sendButton) {
    elements.sendButton.disabled = true;
    elements.sendButton.textContent = __adviceCopy.sendPreparedRequest;
  }
  var body = elements.preview.querySelector('[data-advice-preview-body]');
  var digest = elements.preview.querySelector('[data-advice-preview-digest]');
  var mode = elements.preview.querySelector('[data-advice-preview-mode]');
  var contentType = elements.preview.querySelector('[data-advice-preview-content-type]');
  var bytes = elements.preview.querySelector('[data-advice-preview-bytes]');
  var count = elements.preview.querySelector('[data-advice-preview-count]');
  var destination = elements.preview.querySelector('[data-advice-preview-destination]');
  if (body) { body.textContent = ''; }
  if (digest) { digest.textContent = ''; }
  if (mode) { mode.textContent = ''; }
  if (contentType) { contentType.textContent = ''; }
  if (bytes) { bytes.textContent = ''; }
  if (count) { count.textContent = ''; }
  if (destination) { destination.textContent = ''; }
}
function adviceSetConsentPending(provider, pending) {
  var elements = adviceConsentElements(provider);
  if (elements.aggregate) { elements.aggregate.disabled = !!pending; }
  if (elements.prompt) { elements.prompt.disabled = !!pending; }
  if (elements.previewButton) { elements.previewButton.disabled = true; }
  if (!pending) { adviceSyncConsentControls(provider); }
}
function restoreAdviceEffectivenessState() {
  document.querySelectorAll('.advice-effectiveness-body[data-advice-provider]').forEach(function(root) {
    var provider = root.getAttribute('data-advice-provider');
    if (provider) { adviceSyncConsentControls(provider); }
  });
}

// Keep expanded <details data-persist> open across auto-refresh re-renders — a
// data refresh shouldn't collapse something you're reading. Only a tab switch
// resets to the default (see clearPersistedDetails in showTab).
function savePersistedDetails() {
  try {
    var st = ccuReadUiState();
    var prev = Array.isArray(st.openDetails) ? st.openDetails : [];
    var mounted = new Set();
    var mountedOpen = [];
    document.querySelectorAll('details[data-persist]').forEach(function(d){
      var key = d.getAttribute('data-persist');
      if (!key) { return; }
      mounted.add(key);
      (d.getAttribute('data-persist-aliases') || '').split(' ').forEach(function(alias) {
        if (alias) { mounted.add(alias); }
      });
      if (d.open) { mountedOpen.push(key); }
    });
    var next = prev.filter(function(key) { return !mounted.has(key); }).concat(mountedOpen);
    if (next.length === prev.length && next.every(function(k, i) { return k === prev[i]; })) { return; }
    st.openDetails = next;
    ccuSaveUiState(st);
  } catch (e) {}
}
function restorePersistedDetails() {
  try {
    var st = ccuReadUiState();
    var open = st.openDetails || [];
    if (!open.length) { return; }
    document.querySelectorAll('details[data-persist]').forEach(function(d){
      var aliases = (d.getAttribute('data-persist-aliases') || '').split(' ');
      if (open.indexOf(d.getAttribute('data-persist')) !== -1 ||
          aliases.some(function(key) { return key && open.indexOf(key) !== -1; })) { d.open = true; }
    });
  } catch (e) {}
}
function clearPersistedDetails() {
  try {
    var st = ccuReadUiState();
    st.openDetails = [];
    st.claudeDrilldownDetails = {};
    st.codexHourlyDetails = {};
    st.hourlyChartSelections = {};
    ccuSaveUiState(st);
    document.querySelectorAll('[data-hourly-overview]').forEach(function(container) {
      clearHourlyOverviewSelection(container, false);
    });
  } catch (e) {}
}
// 'toggle' doesn't bubble — listen in the capture phase.
document.addEventListener('toggle', function(e){
  if (e.target && e.target.matches && e.target.matches('details[data-persist]')) {
    if (e.target.dataset.persist === 'achievement:effort-breadth') {
      e.target.closest('.achievement-card').classList.toggle('achievement-statistics-expanded',e.target.open);
    }
    savePersistedDetails();
  }
}, true);

function ccuSharingCommandPending() {
  return !!__sharingTemplateCommand;
}
function ccuUpdateRangeControls() {
  const selected = typeof __ccuTimeRange === 'string' ? __ccuTimeRange : 'custom';
  const customTitle = typeof __ccuTimeRange === 'object'
    ? __ccuTimeRange.startDate + ' – ' + __ccuTimeRange.endDate
    : '';
  const applied = document.getElementById('applied-custom-range');
  if (applied) applied.textContent = customTitle;
  document.querySelectorAll('[data-time-range]').forEach(function(button) {
    button.setAttribute('aria-pressed', String(button.dataset.timeRange === selected));
    if (button.dataset.timeRange === 'custom') {
      if (customTitle) button.title = customTitle;
      else button.removeAttribute('title');
    }
  });
}
function ccuSaveNavigationState(tab) {
  const state = ccuReadUiState();
  state.provider = ccuProviderName();
  state.activeTab = tab;
  state.timeRange = __ccuTimeRange;
  state.workspaceTab = __ccuWorkspaceTab;
  ccuSaveUiState(state);
  try {
    localStorage.setItem('ccu.activeTab', tab);
    localStorage.setItem('ccu.timeRange', JSON.stringify(__ccuTimeRange));
  } catch (e) {}
}
function ccuSetCustomRangeOpen(open) {
  const form = document.getElementById('custom-range-form');
  if (!form) return;
  form.hidden = !open;
  document.querySelector('[data-time-range="custom"]')?.setAttribute('aria-expanded', String(open));
  if (open) {
    const bounds = resolveGlobalTimeRange(__ccuTimeRange, __tz || 'UTC');
    // All Time has no lower bound. Never invent a date for the first log.
    form.elements.startDate.value = bounds.startDayKey ?? '';
    form.elements.endDate.value = bounds.endDayKey;
    form.elements.startDate.focus();
  } else {
    ccuSetCustomRangeError(form, false);
  }
}
function ccuSetCustomRangeError(form, invalid) {
  const error = form.querySelector('#custom-range-error');
  const fields = [form.elements.startDate, form.elements.endDate];
  const missing = fields.some(field => !field.value);
  error.textContent = !invalid ? '' : missing ? error.dataset.missingDates : error.dataset.validationMessage;
  for (const field of fields) {
    if (invalid && (!missing || !field.value)) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
  }
}
function ccuApplyTimeRange(range) {
  if (JSON.stringify(__ccuTimeRange) === JSON.stringify(range)) return false;
  if (ccuCurrentDashboardTab() === 'overview') clearPersistedDetails();
  ccuWriteUiState('achievementStatisticsReturn', undefined);
  __ccuPendingStatisticsFocus = null;
  restoreAchievementStatisticsReturn();
  __ccuTimeRange = range;
  ccuUpdateRangeControls();
  return true;
}
function ccuSetTimeRange(range) {
  if (!ccuApplyTimeRange(range)) return;
  ccuSaveNavigationState(ccuCurrentDashboardTab());
  vscode.postMessage({ command: 'setTimeRange', timeRange: range, tab: ccuCurrentDashboardTab(), documentId: __ccuDocumentId });
}
document.addEventListener('click', function(event) {
  const target = event.target;
  const rangeButton = target.closest?.('[data-time-range]');
  if (rangeButton) {
    const value = rangeButton.dataset.timeRange;
    if (value === 'custom') {
      const form = document.getElementById('custom-range-form');
      if (form) ccuSetCustomRangeOpen(form.hidden);
    } else {
      const range = normalizeGlobalTimeRange(value);
      if (range) {
        ccuSetCustomRangeOpen(false);
        ccuSetTimeRange(range);
      }
    }
  }
  const workspaceButton = target.closest?.('[data-workspace-tab]');
  if (workspaceButton && isWorkspaceTab(workspaceButton.dataset.workspaceTab)) {
    __ccuWorkspaceTab = workspaceButton.dataset.workspaceTab;
    workspaceButton.parentElement.querySelectorAll('[data-workspace-tab]').forEach(function(button) {
      button.setAttribute('aria-pressed', String(button === workspaceButton));
    });
    ccuSaveNavigationState('workspaces');
    vscode.postMessage({ command: 'setWorkspaceTab', workspaceTab: __ccuWorkspaceTab, tab: 'workspaces', documentId: __ccuDocumentId });
  }
});
document.addEventListener('submit', function(event) {
  const form = event.target;
  if (form.id !== 'custom-range-form') return;
  event.preventDefault();
  const range = normalizeGlobalTimeRange({ kind: 'custom', startDate: form.elements.startDate.value, endDate: form.elements.endDate.value });
  if (!range) {
    ccuSetCustomRangeError(form, true);
    (form.elements.startDate.value && !form.elements.endDate.value ? form.elements.endDate : form.elements.startDate).focus();
    return;
  }
  ccuSetCustomRangeOpen(false);
  document.querySelector('[data-time-range="custom"]')?.focus();
  ccuSetTimeRange(range);
});
document.addEventListener('input', function(event) {
  const form = event.target.closest?.('#custom-range-form');
  if (form) ccuSetCustomRangeError(form, false);
});
document.addEventListener('reset', function(event) {
  if (event.target.id !== 'custom-range-form') return;
  event.preventDefault();
  ccuSetCustomRangeOpen(false);
  document.querySelector('[data-time-range="custom"]')?.focus();
});
document.addEventListener('keydown', function(event) {
  if (event.key !== 'Escape') return;
  const form = event.target.closest?.('#custom-range-form');
  if (!form || form.hidden) return;
  event.preventDefault();
  form.reset();
});

function restoreActiveTab() {
  const provider = ccuProviderName();
  const state = ccuReadUiState();
  let tab = ccuSharingCommandPending() ? 'overview' : __requestedActiveTab;
  if (!tab && state.provider === provider) tab = state.activeTab;
  if (!tab && !state.provider) {
    try { tab = state.activeTab || localStorage.getItem('ccu.activeTab'); } catch (e) {}
  }
  const route = resolveDashboardRoute(tab);
  if (!__requestedActiveTab && !ccuSharingCommandPending()) {
    let range = normalizeGlobalTimeRange(state.timeRange);
    if (!range) {
      try { range = normalizeGlobalTimeRange(JSON.parse(localStorage.getItem('ccu.timeRange'))); } catch (e) {}
    }
    __ccuTimeRange = (provider === 'compare' ? undefined : route?.timeRange) || range || __ccuTimeRange;
    if (provider === 'claude') {
      __ccuWorkspaceTab = route?.subTab || (isWorkspaceTab(state.workspaceTab) ? state.workspaceTab : __ccuWorkspaceTab);
    }
  }
  if (provider !== 'compare' && route && document.getElementById('tab-' + route.tab)) showTab(route.tab, true);
  ccuUpdateRangeControls();
  const activeTab = ccuCurrentDashboardTab();
  if (activeTab) ccuSaveNavigationState(activeTab);
}
var __ccuUiReady = false;
function restoreUi() {
  restoreActiveTab();
  restoreSessionFilter();
  syncClaudeQuotaPaceDedup();
  restorePersistedDetails();
  restoreAchievementFilter();
  restoreClaudeDrilldownDetails();
  restoreCodexHourlyDetails();
  restoreAdviceEffectivenessState();
  restoreSessionDetails();
  restoreTableSorts();
  ccuRestoreSessionSort();
  restoreChartMetrics();
  initializeChartDrilldowns();
  initializeHourlyOverviewSelections();
  restoreHourlyOverviewSelections();
  initializeStatusRegions();
  restoreSharingTemplate();
  restoreAchievementShareSelection();
  restoreCombinedHeatmapConfig();
  restoreShareCardDraft();
  restoreProjectMatrixState();
  const historyFocus = ccuRestoreProjectHistory();
  requestLocalDataInventoryForVisibleSettings();
  settingsUx.restore();
  ccuInitializeHeatmapDrilldowns();
  if (ccuSharingCommandPending() && document.getElementById('sharingTemplate')) {
    __ccuUiReady = true;
    focusSharingTemplate();
  } else if (historyFocus) {
    ccuFocusHistory(historyFocus);
  } else {
    restoreScrollPosition();
  }
  restoreAchievementReturnFocus();
  var readyProvider = ccuProviderName();
  var activeTab = ccuCurrentDashboardTab() || 'overview';
  var activePanel = document.getElementById(activeTab);
  var ready = { command: 'localDataClientReady', provider: readyProvider, activeTab: activeTab,
    timeRange: __ccuTimeRange, workspaceTab: __ccuWorkspaceTab, documentId: __ccuDocumentId };
  if (activePanel && activePanel.getAttribute('data-panel-hydrated') === 'false') { ready.needsHydration = true; }
  __ccuLastUiStateMirror = JSON.stringify(ccuCollectPrivacySafeMirror());
  vscode.postMessage(ready);
}

/* __INJECT_DASHBOARD_REFRESH_CLIENT__ */
/* __INJECT_CHART_ACCESSIBILITY_CLIENT__ */
function ccuScrollStateKey() {
  return ccuProviderName() + ':' + ccuUiRouteKey(ccuCurrentDashboardTab() || 'overview');
}
function saveScrollPosition() {
  if (!__ccuUiReady) { return; }
  var positions = ccuReadUiState().scrollPositions || {};
  var key = ccuScrollStateKey();
  var y = window.scrollY;
  // Chromium may deliver one final scroll event after the debounce fires.
  // Do not make pagehide or visibilitychange rewrite an identical position;
  // setState is synchronous host work and duplicate writes make long Codex
  // pages feel less responsive without preserving any additional state.
  if (positions[key] === y) { return; }
  positions[key] = y;
  ccuWriteUiState('scrollPositions', positions);
}
function restoreScrollPosition() {
  var panel = document.getElementById(ccuCurrentDashboardTab());
  if (panel && panel.getAttribute('data-panel-hydrated') === 'false') { return; }
  var key = ccuScrollStateKey();
  var positions = ccuReadUiState().scrollPositions || {};
  var y = positions[key];
  if (y === undefined && key === 'compare:all') { y = positions['compare:today']; }
  if (typeof y !== 'number') { __ccuUiReady = true; return; }
  requestAnimationFrame(function() {
    requestAnimationFrame(function() {
      if (key !== ccuScrollStateKey()) { return; }
      window.scrollTo(0, y);
      __ccuUiReady = true;
    });
  });
}
var __ccuScrollSaveTimer = 0;
var __ccuScrollDirty = false;
function flushScrollPosition() {
  if (__ccuScrollSaveTimer) {
    clearTimeout(__ccuScrollSaveTimer);
    __ccuScrollSaveTimer = 0;
  }
  if (!__ccuUiReady || !__ccuScrollDirty) { return; }
  __ccuScrollDirty = false;
  saveScrollPosition();
}
function scheduleScrollPositionSave() {
  if (!__ccuUiReady) { return; }
  __ccuScrollDirty = true;
  if (__ccuScrollSaveTimer) { clearTimeout(__ccuScrollSaveTimer); }
  __ccuScrollSaveTimer = setTimeout(flushScrollPosition, 180);
}
window.addEventListener('scroll', scheduleScrollPositionSave, { passive: true });
function ccuFlushRestoreState() {
  flushScrollPosition();
  ccuSyncUiStateToHost();
}
window.addEventListener('pagehide', ccuFlushRestoreState);
document.addEventListener('visibilitychange', function() {
  if (document.visibilityState === 'hidden') { ccuFlushRestoreState(); }
});
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', restoreUi);
} else {
  restoreUi();
}

// Locale + timezone baked in at render time so drill-down renders match the
// user's UI language and configured timezone (instead of the hardcoded zh-TW
// that the original used in this script body).
const __locale = __boot.locale;
const __tz = __boot.tz;
const __currencyDisplay = __boot.currencyDisplay;
const __combinedHeatmapCopy = __boot.combinedHeatmapCopy;
const __apiHeatmapCopy = __boot.apiHeatmapCopy;
const __sharingWorkspaceCopy = __boot.sharingWorkspaceCopy;
const __sharingTemplateCommand = __boot.sharingTemplateCommand;
const __localDataCopy = __boot.localDataCopy;
const __dateOpts = (extra) => {
  const opts = Object.assign({}, extra || {});
  if (__tz) opts.timeZone = __tz;
  return opts;
};
// Usage date keys have already been bucketed in the configured timezone. Parse
// their components and format a UTC-noon sentinel so neither the configured
// zone nor the Webview host zone can roll a day/month label backwards.
function ccuFormatUsageDateKey(value, extra, monthly) {
  var raw = String(value || '');
  var match = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(raw);
  if (!match) { return raw; }
  var year = Number(match[1]);
  var month = Number(match[2]);
  var day = Number(match[3] || 1);
  var date = new Date(Date.UTC(year, month - 1, day, 12));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return raw;
  }
  var isMonthly = monthly === true || !match[3];
  var options = isMonthly
    ? { year: 'numeric', month: 'long' }
    : Object.assign({}, extra || {});
  options.timeZone = 'UTC';
  return date.toLocaleDateString(__locale, options);
}
// Define basic functions
function showProvider(provider, tab) {
  var current = ccuCurrentDashboardTab();
  var nextTab = tab || (current === 'all' ? 'overview' : current);
  if (provider !== ccuProviderName()) {
    ccuWriteUiState('achievementStatisticsReturn', undefined);
    var positions = Object.assign({}, ccuReadUiState().scrollPositions || {});
    positions[provider + ':' + ccuUiRouteKey(nextTab || 'overview')] = 0;
    if (provider === 'compare') {
      positions['compare:all'] = 0;
      positions['compare:today'] = 0;
    }
    ccuWriteUiState('scrollPositions', positions);
    __ccuScrollDirty = false;
    window.scrollTo(0, 0);
  }
  vscode.postMessage({ command: 'providerChanged', provider: provider,
    tab: tab || (current === 'all' ? 'overview' : current), timeRange: __ccuTimeRange, workspaceTab: __ccuWorkspaceTab });
}

/* __INJECT_PROVIDER_NAV_CLIENT__ */

function focusSharingTemplate() {
  var selector = document.getElementById('sharingTemplate');
  if (!selector) return;
  selector.focus({ preventScroll: true });
  (selector.closest('.sharing-workspace') || selector).scrollIntoView({ block: 'start' });
}
function focusComparison() {
  var button = document.querySelector('#compare-usage [data-action="focusSharingTemplate"]');
  if (!button) return;
  button.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
function selectSharingTemplate(template, save) {
  if (['combinedHeatmap', 'claudeShareCard', 'claudeHeatmap', 'achievements'].indexOf(template) < 0) { return; }
  var selector = document.getElementById('sharingTemplate');
  var option = selector ? selector.querySelector('option[value="' + template + '"]') : null;
  if (!selector || !option || option.disabled) { return; }
  selector.value = template;
  document.querySelectorAll('[data-sharing-presentation]').forEach(function(presentation) {
    presentation.hidden = presentation.getAttribute('data-sharing-presentation') !== template;
  });
  if (save) {
    try { localStorage.setItem('ccu.sharing.template', template); } catch (e) {}
    vscode.postMessage({ command: 'sharingTemplateChanged', template: template });
  }
  if (template === 'achievements') {
    var achPreview = document.getElementById('achievementSharePreview');
    if (achPreview && !achPreview.dataset.previewId && achPreview.getAttribute('aria-busy') !== 'true') {
      var achIds = selectedAchievementShareIds();
      if (achIds.length > 0) { requestAchievementShare('restoreAchievementShare', achIds); }
    }
  }
}
function selectedAchievementShareIds(changed) {
  var choices = Array.from(document.querySelectorAll('.achievement-share-choice'));
  var checked = choices.filter(function(input) { return input.checked; });
  if (checked.length > 9 && changed && changed.checked) {
    changed.checked = false;
    checked = checked.filter(function(input) { return input !== changed; });
  }
  checked.slice(9).forEach(function(input) { input.checked = false; });
  checked = checked.slice(0, 9);
  choices.forEach(function(input) { input.disabled = checked.length >= 9 && !input.checked; });
  var count = document.getElementById('achievementShareCount');
  if (count) { count.textContent = checked.length + '/9'; }
  var limit = document.getElementById('achievementShareLimit');
  if (limit) { limit.textContent = checked.length === 9 ? __achievementCopy.shareLimit : ''; }
  return checked.map(function(input) { return input.value; });
}
var __achievementShareRequest = 0;
var __achievementShareClientId = globalThis.crypto.randomUUID();
var __achievementShareRequestedIds = [];
var __achievementExportPreviewId = '';
var __achievementSelectionChanged = false;
function requestAchievementShare(command, ids) {
  __achievementShareRequestedIds = ids.slice();
  var preview = document.getElementById('achievementSharePreview');
  var exportButton = document.getElementById('achievementShareExportBtn');
  var status = document.getElementById('achievementShareStatus');
  if (preview) {
    preview.dataset.previewId = '';
    preview.setAttribute('aria-busy', ids.length ? 'true' : 'false');
    if (!ids.length) {
      preview.textContent = document.querySelector('.achievement-share-choice')
        ? __achievementCopy.shareSelect : __achievementCopy.shareEmpty;
    }
  }
  if (exportButton) { exportButton.disabled = true; }
  if (status) { status.textContent = ids.length ? __achievementCopy.sharePending : ''; }
  vscode.postMessage({ command: command, ids: ids, requestId: ++__achievementShareRequest, clientId: __achievementShareClientId });
}
function previewAchievementShare(changed) {
  __achievementSelectionChanged = false;
  var ids = selectedAchievementShareIds(changed);
  try { localStorage.setItem('ccu.sharing.achievementBadges', JSON.stringify(ids)); } catch (e) {}
  requestAchievementShare('previewAchievementShare', ids);
}
function exportAchievementShare() {
  var preview = document.getElementById('achievementSharePreview');
  var button = document.getElementById('achievementShareExportBtn');
  if (!preview || !preview.dataset.previewId || !button || button.disabled || __achievementExportPreviewId) { return; }
  __achievementExportPreviewId = preview.dataset.previewId;
  button.disabled = true;
  var status = document.getElementById('achievementShareStatus');
  if (status) { status.textContent = __achievementCopy.shareSaving; }
  vscode.postMessage({ command: 'exportAchievementShare', ids: selectedAchievementShareIds(), previewId: preview.dataset.previewId });
}
function filterAchievements(value, save) {
  var selector = document.getElementById('achievementFilter');
  if (!selector) { return; }
  var filter = ['all', 'next', 'earned'].indexOf(value) >= 0 ? value : 'all';
  selector.value = filter;
  var shown = 0;
  document.querySelectorAll('.achievement-card').forEach(function(card) {
    card.hidden = filter === 'earned' ? card.dataset.achievementEarned !== 'true' :
      filter === 'next' ? card.dataset.achievementNext !== 'true' : false;
    if (!card.hidden) { shown++; }
  });
  document.querySelectorAll('.achievement-group').forEach(function(group) {
    group.hidden = !Array.from(group.querySelectorAll('.achievement-card')).some(function(card) { return !card.hidden; });
  });
  var empty = document.getElementById('achievementFilterEmpty');
  if (empty) { empty.hidden = shown > 0; }
  var count = document.getElementById('achievementShownCount');
  if (count) { count.textContent = __achievementCopy.shownCount.replace('{count}', shown.toLocaleString()); }
  if (save) { ccuWriteUiState('achievementFilter', filter); }
}
function restoreAchievementFilter() {
  filterAchievements(ccuReadUiState().achievementFilter, false);
  setAchievementSize(ccuReadUiState().achievementSize, false);
  var pinSearch = document.getElementById('achievementPinSearch');
  if (pinSearch) { pinSearch.value = ccuReadUiState().achievementPinSearch || ''; filterAchievementPinChoices(pinSearch.value, false); }
  restoreAchievementStatisticsReturn();
}
function setAchievementSize(value, save) {
  var size = ['small', 'medium', 'large'].includes(value) ? value : 'medium';
  var collection = document.querySelector('.achievement-collection');
  if (!collection) { return; }
  var anchor = save && Array.from(collection.querySelectorAll('.achievement-card')).find(function(card) {
    var rect = card.getBoundingClientRect(); return !card.hidden && rect.bottom > 0 && rect.top < innerHeight;
  });
  var before = anchor ? anchor.getBoundingClientRect().top : 0;
  collection.dataset.achievementSize = size;
  var selector = document.getElementById('achievementSize');
  if (selector) { selector.value = size; }
  if (save) { ccuWriteUiState('achievementSize', size); }
  if (anchor) { window.scrollBy(0, anchor.getBoundingClientRect().top - before); }
}
function filterAchievementPinChoices(query, save) {
  var value = typeof query === 'string' ? query.slice(0, 120) : '';
  document.querySelectorAll('[data-pin-search]').forEach(function(label) {
    label.hidden = !label.dataset.pinSearch.includes(value.toLocaleLowerCase());
  });
  if (save !== false) { ccuWriteUiState('achievementPinSearch', value); }
}
var __ccuPendingStatisticsFocus = null;
var __ccuPendingStatisticsReturnKey = '';
var __ccuPendingFocusId = '';
var __ccuPendingShareTemplate = '';

function ccuAchievementStatisticsSectionFromAllTab(key) {
  var back = document.getElementById('achievement-statistics-back');
  if (!back) { return null; }
  var raw = back.getAttribute('data-statistics-sections');
  if (!raw) { return null; }
  try {
    var map = JSON.parse(raw);
    if (map && typeof map === 'object' && Object.prototype.hasOwnProperty.call(map, key)) {
      var value = map[key];
      return value === 'models' || value === 'tokens' ? value : null;
    }
  } catch (e) {}
  return null;
}

function achievementStatisticsEntry(intent) {
  if (!intent || (intent.provider !== 'claude' && intent.provider !== 'codex') ||
      intent.provider !== ccuProviderName() || typeof intent.key !== 'string' ||
      !/^[a-z][a-z0-9-]{0,63}$/.test(intent.key)) { return null; }
  var button = document.getElementById('achievement-statistics-' + intent.key);
  var section = null;
  if (button && button.dataset.achievementStatistics === intent.key && button.closest('#achievements')) {
    section = button.dataset.statisticsSection;
  } else {
    var achPanel = document.getElementById('achievements');
    if (achPanel && achPanel.getAttribute('data-panel-hydrated') === 'false') {
      section = ccuAchievementStatisticsSectionFromAllTab(intent.key);
    } else {
      return null;
    }
  }
  var target = section === 'models' ? document.querySelector('#overview .model-breakdown h3')
    : section === 'tokens' ? document.querySelector('#overview .usage-summary .summary-grid') : null;
  return target ? { button: button, target: target, section: section } : null;
}
function restoreAchievementStatisticsReturn() {
  var back = document.getElementById('achievement-statistics-back');
  if (!back) { return; }
  var entry = achievementStatisticsEntry(ccuReadUiState().achievementStatisticsReturn);
  document.querySelectorAll('#overview [id="achievement-statistics-target"]').forEach(function(target) {
    if (entry && target === entry.target) { return; }
    target.removeAttribute('id'); target.removeAttribute('tabindex');
    target.removeAttribute('data-refresh-focus-fallback');
  });
  back.hidden = !entry;
  if (entry) {
    entry.target.id = 'achievement-statistics-target';
    entry.target.tabIndex = -1;
    entry.target.dataset.refreshFocusFallback = 'tab-overview';
  }
}
function openAchievementStatistics(button) {
  var key = button && button.dataset.achievementStatistics;
  var section = button && button.dataset.statisticsSection;
  if (!button || typeof key !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(key) ||
      !button.closest('#achievements') || (section !== 'models' && section !== 'tokens')) { return; }
  var provider = ccuProviderName();
  if (provider !== 'claude' && provider !== 'codex') { return; }
  var intent = { key: key, provider: provider };
  var allPanel = document.getElementById('overview');
  var allHydrated = __ccuTimeRange === 'all' && allPanel && allPanel.getAttribute('data-panel-hydrated') !== 'false';
  if (allHydrated) {
    var entry = achievementStatisticsEntry(intent);
    if (!entry || entry.button !== button) { return; }
    flushScrollPosition(); saveScrollPosition(); savePersistedDetails();
    ccuWriteUiState('achievementStatisticsReturn', intent);
    showTab('all', false, true);
    restoreAchievementStatisticsReturn();
    entry.target.focus({ preventScroll: true }); entry.target.scrollIntoView({ block: 'center' });
    return;
  }
  flushScrollPosition(); saveScrollPosition(); savePersistedDetails();
  ccuWriteUiState('achievementStatisticsReturn', intent);
  __ccuPendingStatisticsFocus = intent;
  showTab('all', false, true);
  // If hydration ran synchronously (e.g., harness XHR), apply immediately if not already applied.
  if (__ccuPendingStatisticsFocus) {
    ccuApplyPostHydrationActions('overview');
  }
}
function backFromAchievementStatistics() {
  var intent = ccuReadUiState().achievementStatisticsReturn;
  var entry = achievementStatisticsEntry(intent);
  if (!entry) { restoreAchievementStatisticsReturn(); return; }
  flushScrollPosition(); saveScrollPosition();
  var achPanel = document.getElementById('achievements');
  var achHydrated = achPanel && achPanel.getAttribute('data-panel-hydrated') !== 'false';
  if (achHydrated && entry.button) {
    showTab('achievements', false, true);
    ccuWriteUiState('achievementStatisticsReturn', undefined);
    restoreAchievementStatisticsReturn(); restorePersistedDetails();
    entry.button.focus({ preventScroll: true }); restoreScrollPosition();
    return;
  }
  __ccuPendingStatisticsReturnKey = intent.key;
  ccuWriteUiState('achievementStatisticsReturn', undefined);
  showTab('achievements', false, true);
  if (__ccuPendingStatisticsReturnKey) {
    ccuApplyPostHydrationActions('achievements');
  }
}
function ccuApplyPostHydrationActions(tab) {
  var panelEl = document.getElementById(tab);
  if (!panelEl || panelEl.getAttribute('data-panel-hydrated') === 'false') {
    return false;
  }
  var handled = false;
  if (tab === 'overview' && __ccuPendingStatisticsFocus) {
    var intent = __ccuPendingStatisticsFocus;
    __ccuPendingStatisticsFocus = null;
    restoreAchievementStatisticsReturn();
    var target = document.getElementById('achievement-statistics-target');
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'center' });
      handled = true;
    }
  }
  if (tab === 'achievements' && __ccuPendingStatisticsReturnKey) {
    var key = __ccuPendingStatisticsReturnKey;
    __ccuPendingStatisticsReturnKey = '';
    restorePersistedDetails();
    var returnBtn = document.getElementById('achievement-statistics-' + key);
    if (returnBtn) {
      returnBtn.focus({ preventScroll: true });
      restoreScrollPosition();
      handled = true;
    }
  }
  if (tab === 'settings' && __ccuPendingFocusId) {
    var focusEl = document.getElementById(__ccuPendingFocusId);
    __ccuPendingFocusId = '';
    if (focusEl) {
      focusEl.focus();
      focusEl.scrollIntoView({ block: 'center' });
      handled = true;
    }
  }
  if (tab === 'overview' && __ccuPendingShareTemplate) {
    var tpl = __ccuPendingShareTemplate;
    __ccuPendingShareTemplate = '';
    selectSharingTemplate(tpl, true);
  }
  return handled;
}
function openAchievementReference(button) {
  var root = button && button.closest('.achievement-collection');
  var reference = root && root.querySelector('#achievementMoneyReference');
  var disclosure = reference && reference.closest('details');
  if (!reference || !disclosure) { return; }
  disclosure.open = true;
  savePersistedDetails();
  reference.focus({ preventScroll: true });
  reference.scrollIntoView({ block: 'center' });
}
function openAchievementDetail(key) {
  var card = Array.from(document.querySelectorAll('.achievement-card')).find(function(card) {
    var detail = card.querySelector('details');
    return card.dataset.achievementKey === key || (detail &&
      (detail.dataset.persistAliases || '').split(' ').includes('achievement:' + key));
  });
  if (!card) { return; }
  filterAchievements('all', true);
  var detail = card.querySelector('details');
  var summary = detail && detail.querySelector('summary');
  if (!detail || !summary) { return; }
  detail.open = true;
  summary.focus({ preventScroll: true });
  card.scrollIntoView({ block: 'center' });
}
var __achievementShowcaseBusy = false;
function setAchievementShowcaseBusy(busy) {
  __achievementShowcaseBusy = busy;
  document.querySelectorAll('[data-achievement-pin], [data-showcase-mode], [data-pin-move]').forEach(function(control) {
    if (busy) {
      if (control.dataset.pinWasDisabled === undefined) { control.dataset.pinWasDisabled = String(control.disabled); }
      control.setAttribute('aria-disabled', 'true');
      // Native disabling blurs the active control, destroying its refresh
      // anchor/fallback. Keep just that control focusable; the busy gate blocks
      // every request and checkbox handler restores its confirmed value.
      control.disabled = control.dataset.pinWasDisabled === 'true' || control !== document.activeElement;
    }
    else if (control.dataset.pinWasDisabled !== undefined) {
      control.disabled = control.dataset.pinWasDisabled === 'true'; delete control.dataset.pinWasDisabled;
      control.removeAttribute('aria-disabled');
    }
  });
}
function placeAchievementPinStatus(control) {
  var status = document.getElementById('achievementPinStatus');
  var owner = control && control.closest('[data-pin-key], .achievement-card, .achievement-overview-item, .achievement-hidden-pins li, .achievement-pin-choices');
  if (!owner && control) { owner = control.closest('#achievementShowcaseEditor .achievement-actions'); }
  if (status && owner) { owner.appendChild(status); }
  if (status) { status.textContent = ''; }
}
function requestAchievementPin(button) {
  if (!button || !button.dataset) { return; }
  if (button.type === 'checkbox') { button.checked = button.getAttribute('aria-pressed') === 'true'; }
  if (__achievementShowcaseBusy) { return; }
  var generation = Number(button.dataset.achievementGeneration);
  if (!Number.isSafeInteger(generation) || generation < 1) { return; }
  placeAchievementPinStatus(button);
  setAchievementShowcaseBusy(true);
  vscode.postMessage({ command: 'setAchievementPinned', key: button.dataset.achievementPin,
    selected: button.getAttribute('aria-pressed') !== 'true', generation: generation, documentId: __ccuDocumentId });
}
function requestAchievementShowcase(action, fields) {
  var editor = document.getElementById('achievementShowcaseEditor');
  if (!editor || __achievementShowcaseBusy) { return; }
  var generation = Number(editor.dataset.generation), revision = Number(editor.dataset.revision);
  if (!Number.isSafeInteger(generation) || generation < 1 || !Number.isSafeInteger(revision) || revision < 0) { return; }
  setAchievementShowcaseBusy(true);
  vscode.postMessage(Object.assign({ command: 'editAchievementShowcase', action: action,
    generation: generation, revision: revision, documentId: __ccuDocumentId }, fields));
}
function requestAchievementShowcaseMode(button) {
  if (button && ['automatic', 'manual'].includes(button.dataset.showcaseMode)) {
    if (__achievementShowcaseBusy) { return; }
    placeAchievementPinStatus(button);
    requestAchievementShowcase('mode', { mode: button.dataset.showcaseMode });
  }
}
function requestAchievementPinMove(button) {
  var row = button && button.closest('[data-pin-key]');
  var list = document.getElementById('achievementSelectedPins');
  if (!row || !list) { return; }
  var keys = Array.from(list.children).map(function(item) { return item.dataset.pinKey; });
  var index = keys.indexOf(row.dataset.pinKey), next = index + (button.dataset.pinMove === 'up' ? -1 : 1);
  if (index < 0 || next < 0 || next >= keys.length) { return; }
  if (__achievementShowcaseBusy) { return; }
  placeAchievementPinStatus(button);
  var swap = keys[index]; keys[index] = keys[next]; keys[next] = swap;
  requestAchievementShowcase('reorder', { keys: keys });
}

function requestAchievementSummaryRead(button) {
  if (!button || !/^[0-9a-f]{48}$/.test(button.dataset.achievementSummary || '')) { return; }
  vscode.postMessage({ command: 'achievementSummaryAck', summaryId: button.dataset.achievementSummary,
    documentId: __ccuDocumentId });
}
function openAchievementSettings() {
  var settingsPanel = document.getElementById('settings');
  if (settingsPanel && settingsPanel.getAttribute('data-panel-hydrated') === 'false') {
    __ccuPendingFocusId = 'set_enableAchievements';
  }
  showTab('settings');
  var setting = document.getElementById('set_enableAchievements');
  if (setting) {
    __ccuPendingFocusId = '';
    setting.focus();
    setting.scrollIntoView({ block: 'center' });
  }
}
function setAchievementDisclosures(button, open) {
  var root = button && button.closest('.achievement-collection');
  if (!root || typeof open !== 'boolean') { return; }
  // Only gallery cards, including filtered cards. Evidence/history/settings
  // retain their own disclosure and focus; no host request or grant action.
  root.querySelectorAll('details.achievement-disclosure[data-persist]').forEach(function(details) {
    details.open = open;
  });
  savePersistedDetails();
  button.focus({ preventScroll: true });
}
function requestAchievementCalibration(button) {
  if (!button || button.disabled || !button.closest('.achievement-collection')) { return; }
  button.disabled = true; button.setAttribute('aria-busy', 'true');
  vscode.postMessage({command:'recalibrateAchievements',documentId:__ccuDocumentId});
}
function backToAchievements() {
  try { localStorage.setItem('ccu.activeTab', 'achievements'); } catch (e) {}
  ccuWriteUiState('achievementReturnFocus', true);
  if (document.getElementById('tab-achievements')) { showTab('achievements'); restoreAchievementReturnFocus(); }
  else {
    var origin = ccuReadUiState().achievementShareOrigin;
    if ((origin !== 'claude' && origin !== 'codex' && origin !== 'antigravity') || !document.getElementById('provider-tab-' + origin)) {
      origin = document.getElementById('provider-tab-codex') ? 'codex'
        : document.getElementById('provider-tab-claude') ? 'claude' : 'antigravity';
    }
    showProvider(origin, 'achievements');
  }
}
function restoreAchievementReturnFocus() {
  var filter = document.getElementById('achievementFilter');
  var tab = document.getElementById('tab-achievements');
  if (ccuReadUiState().achievementReturnFocus !== true || !filter || !tab || tab.getAttribute('aria-selected') !== 'true') { return; }
  ccuWriteUiState('achievementReturnFocus', false);
  filter.focus({ preventScroll: true });
}
function openAchievementShare() {
  var origin = document.querySelector('.provider-tab[aria-selected="true"]');
  if (origin && (origin.id === 'provider-tab-claude' || origin.id === 'provider-tab-codex' || origin.id === 'provider-tab-antigravity')) {
    ccuWriteUiState('achievementShareOrigin', origin.id.replace('provider-tab-', ''));
  }
  try { localStorage.setItem('ccu.sharing.template', 'achievements'); } catch (e) {}
  if (document.getElementById('provider-tab-compare')) {
    showProvider('compare', 'all');
  } else {
    var allPanel = document.getElementById('overview');
    if (allPanel && (__ccuTimeRange !== 'all' || allPanel.getAttribute('data-panel-hydrated') === 'false')) {
      __ccuPendingShareTemplate = 'achievements';
    }
    showTab('all');
    if (document.querySelector('[data-sharing-workspace]')) {
      __ccuPendingShareTemplate = '';
      selectSharingTemplate('achievements', true);
    }
  }
}
function restoreAchievementShareSelection() {
  var choices = document.querySelectorAll('.achievement-share-choice');
  if (!choices.length) { return; }
  var stored = null;
  try {
    var raw = localStorage.getItem('ccu.sharing.achievementBadges');
    if (raw !== null) { stored = JSON.parse(raw); }
  } catch (e) {}
  if (!Array.isArray(stored)) {
    var defaultIds = selectedAchievementShareIds();
    var achSection = document.querySelector('[data-sharing-presentation="achievements"]');
    var achPreview = document.getElementById('achievementSharePreview');
    if (achSection && !achSection.hidden && achPreview && !achPreview.dataset.previewId && defaultIds.length > 0) {
      requestAchievementShare('restoreAchievementShare', defaultIds);
    }
    return;
  }
  choices.forEach(function(input) { input.checked = stored.indexOf(input.value) >= 0; });
  var ids = selectedAchievementShareIds();
  __achievementSelectionChanged = stored.some(function(id) { return ids.indexOf(id) < 0; });
  requestAchievementShare('restoreAchievementShare', ids);
  if (__achievementSelectionChanged) {
    var status = document.getElementById('achievementShareStatus');
    if (status) { status.textContent = __achievementCopy.shareSelectionChanged; }
  }
}
function restoreSharingTemplate() {
  var selector = document.getElementById('sharingTemplate');
  if (!selector) { return; }
  var stored = '';
  var commandPending = ccuSharingCommandPending();
  try {
    if (commandPending) {
      stored = __sharingTemplateCommand.template;
      localStorage.setItem('ccu.sharing.template', stored);
    } else {
      stored = localStorage.getItem('ccu.sharing.template') || '';
    }
  } catch (e) {
    if (commandPending) { stored = __sharingTemplateCommand.template; }
  }
  var option = stored ? selector.querySelector('option[value="' + stored + '"]') : null;
  var initial = selector.value;
  var resolved = option && !option.disabled ? stored : selector.value;
  selectSharingTemplate(resolved, false);
  if (!commandPending && resolved !== initial) {
    vscode.postMessage({ command: 'sharingTemplateChanged', template: resolved });
  }
  if (commandPending) {
    vscode.postMessage({
      command: 'sharingTemplateCommandAck',
      revision: __sharingTemplateCommand.revision
    });
  }
}
function selectDefaultSharingTemplate() {
  var selector = document.getElementById('sharingTemplate');
  if (!selector) { return; }
  var combined = selector.querySelector('option[value="combinedHeatmap"]');
  selectSharingTemplate(combined && !combined.disabled ? 'combinedHeatmap' : 'claudeShareCard', false);
}

function scReadConfig() {
  var rangeEl = document.getElementById('scRange');
  var scopeEl = document.getElementById('scScope');
  var sections = {};
  var boxes = document.querySelectorAll('.sc-sec');
  for (var i = 0; i < boxes.length; i++) {
    sections[boxes[i].getAttribute('data-sec')] = boxes[i].checked;
  }
  var fullEl = document.getElementById('scFull');
  var themeEl = document.getElementById('scTheme');
  return {
    range: rangeEl ? rangeEl.value : 'last30',
    scope: scopeEl ? scopeEl.value : 'all',
    theme: themeEl ? themeEl.value : 'claudeCream',
    fullNumbers: fullEl ? fullEl.checked : false,
    sections: sections
  };
}
// Project paths and session IDs are valid in-memory selector values, but they
// must not become durable UI preferences. Keep the full draft only for the
// lifetime of this Webview and persist the non-identifying controls.
var __ccuShareCardDraft = null;
var __ccuShareCardRequest = 0;
var __ccuShareCardPending = false;
function scConfigKey(cfg) {
  var sections = {};
  Object.keys(__shareCardDefaults).sort().forEach(function(key) {
    sections[key] = typeof cfg.sections[key] === 'boolean' ? cfg.sections[key] : __shareCardDefaults[key];
  });
  return JSON.stringify({ range: cfg.range, scope: cfg.scope, theme: cfg.theme, fullNumbers: cfg.fullNumbers, sections: sections });
}
function scSyncPreviewStatus() {
  var prev = document.getElementById('scPreview');
  var status = document.getElementById('scPreviewStatus');
  var button = document.getElementById('scExportBtn');
  var dirty = __ccuShareCardPending || !prev || !prev.getAttribute('data-preview-id') ||
    prev.getAttribute('data-config-key') !== scConfigKey(scReadConfig());
  if (button) { button.disabled = dirty; }
  if (status) {
    status.hidden = !dirty || Boolean(prev?.querySelector('[role="alert"]'));
    status.textContent = __ccuShareCardPending ? __sharingWorkspaceCopy.generating : __dashboardFeedbackCopy.previewDirty;
  }
  return !dirty;
}
function scPersistentDraftConfig(cfg) {
  return {
    range: cfg && cfg.range,
    scope: 'all',
    theme: cfg && cfg.theme,
    fullNumbers: !!(cfg && cfg.fullNumbers),
    sections: cfg && cfg.sections
  };
}
function scWritePersistentDraft(cfg) {
  try {
    localStorage.setItem(
      'ccu.sharing.shareCardDraft',
      JSON.stringify(scPersistentDraftConfig(cfg))
    );
  } catch (e) {}
}
function scSaveDraft() {
  __ccuShareCardDraft = scReadConfig();
  scWritePersistentDraft(__ccuShareCardDraft);
  scSyncPreviewStatus();
}
function scSetSelectValue(id, value) {
  var select = document.getElementById(id);
  if (!select || typeof value !== 'string') { return; }
  for (var i = 0; i < select.options.length; i++) {
    if (select.options[i].value === value) { select.value = value; return; }
  }
}
function restoreShareCardDraft() {
  var controls = document.querySelector('.claude-share-card-presentation .sc-config');
  if (!controls) { return; }
  controls.addEventListener('change', scSaveDraft);
  try {
    var cfg = __ccuShareCardDraft;
    if (!cfg) {
      var raw = localStorage.getItem('ccu.sharing.shareCardDraft');
      if (!raw || raw.length > 4096) { scSyncPreviewStatus(); return; }
      cfg = JSON.parse(raw);
      // Migrate older drafts that persisted a raw project path or session ID.
      __ccuShareCardDraft = cfg;
      scWritePersistentDraft(cfg);
    }
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) { return; }
    scSetSelectValue('scRange', cfg.range);
    scSetSelectValue('scScope', cfg.scope);
    scSetSelectValue('scTheme', cfg.theme);
    var full = document.getElementById('scFull');
    if (full && typeof cfg.fullNumbers === 'boolean') { full.checked = cfg.fullNumbers; }
    if (cfg.sections && typeof cfg.sections === 'object' && !Array.isArray(cfg.sections)) {
      controls.querySelectorAll('.sc-sec').forEach(function(box) {
        var key = box.getAttribute('data-sec');
        if (key && typeof cfg.sections[key] === 'boolean') { box.checked = cfg.sections[key]; }
      });
    }
  } catch (e) {}
  scSyncPreviewStatus();
}
function scApplyDefaultControls() {
  scSetSelectValue('scRange', 'last30');
  scSetSelectValue('scScope', 'all');
  scSetSelectValue('scTheme', 'claudeClassic');
  var full = document.getElementById('scFull');
  if (full) { full.checked = false; }
  var optional = { messages: true, projectName: true };
  document.querySelectorAll('.claude-share-card-presentation .sc-sec').forEach(function(box) {
    box.checked = !optional[box.getAttribute('data-sec')];
  });
}
function generateShareCard() {
  var cfg = scReadConfig();
  scSaveDraft();
  document.querySelector('#scPreview [role="alert"]')?.remove();
  __ccuShareCardPending = true;
  scSyncPreviewStatus();
  vscode.postMessage({ command: 'buildShareCard', requestId: ++__ccuShareCardRequest, range: cfg.range, scope: cfg.scope, theme: cfg.theme, fullNumbers: cfg.fullNumbers, sections: cfg.sections });
}
function exportShareCardConfigured() {
  var cfg = scReadConfig();
  scSaveDraft();
  if (!scSyncPreviewStatus()) { return; }
  var prev = document.getElementById('scPreview');
  vscode.postMessage({ command: 'exportShareCard', previewId: prev.getAttribute('data-preview-id'), range: cfg.range, scope: cfg.scope, theme: cfg.theme, fullNumbers: cfg.fullNumbers, sections: cfg.sections });
}
function exportHeatmap() {
  vscode.postMessage({ command: 'exportHeatmap' });
}
function publishHeatmap() {
  vscode.postMessage({ command: 'publishHeatmap' });
}
function combinedHeatmapReadConfig() {
  var title = document.getElementById('combinedHeatmapTitle');
  var range = document.getElementById('combinedHeatmapRange');
  var intensityMode = document.getElementById('combinedHeatmapIntensityMode');
  var privacy = document.getElementById('combinedHeatmapPrivacy');
  var palette = document.querySelector('input[name="combinedHeatmapPalette"]:checked');
  var customAccent = document.getElementById('combinedHeatmapCustomAccent');
  var provider = document.getElementById('combinedHeatmapProvider');
  var metric = document.getElementById('combinedHeatmapMetric');
  var amounts = document.getElementById('combinedHeatmapShowAmounts');
  var presentation = document.getElementById('combinedHeatmapPresentation');
  var attribution = document.getElementById('combinedHeatmapShowAttribution');
  var showAmounts = !!(amounts && amounts.checked && metric && metric.value === 'apiEquivalent');
  return {
    title: title ? title.value : __combinedHeatmapCopy.defaultTitle,
    range: range ? range.value : 'year',
    intensityMode: intensityMode ? intensityMode.value : 'quantile',
    privacyPreview: privacy ? privacy.checked : true,
    palette: palette ? palette.value : 'academicViolet',
    customAccent: customAccent ? customAccent.value : '#4f2f87',
    provider: provider ? provider.value : 'both',
    metric: showAmounts ? 'apiEquivalent' : 'tokens', showAmounts: showAmounts,
    presentation: showAmounts && presentation && presentation.value === 'compact' ? 'compact' : 'standard',
    showAttribution: attribution ? attribution.checked : true
  };
}
function combinedHeatmapSaveConfig(config) {
  try {
    localStorage.setItem('ccu.combinedHeatmap.title', config.title);
    localStorage.setItem('ccu.combinedHeatmap.range', config.range);
    localStorage.setItem('ccu.combinedHeatmap.intensityMode', config.intensityMode);
    localStorage.setItem('ccu.combinedHeatmap.privacyPreview', config.privacyPreview ? 'true' : 'false');
    localStorage.setItem('ccu.combinedHeatmap.palette', config.palette);
    localStorage.setItem('ccu.combinedHeatmap.customAccent', config.customAccent);
    localStorage.setItem('ccu.combinedHeatmap.provider', config.provider);
    localStorage.setItem('ccu.combinedHeatmap.metric', config.metric);
    localStorage.setItem('ccu.combinedHeatmap.showAmounts', config.showAmounts ? 'true' : 'false');
    var presentation = document.getElementById('combinedHeatmapPresentation');
    localStorage.setItem('ccu.combinedHeatmap.presentation', presentation && presentation.value === 'compact' ? 'compact' : 'standard');
    localStorage.setItem('ccu.combinedHeatmap.showAttribution', config.showAttribution !== false ? 'true' : 'false');
  } catch (e) {}
}
function toggleCombinedCustomAccent(changed) {
  var config = combinedHeatmapReadConfig();
  var customAccent = document.getElementById('combinedHeatmapCustomAccent');
  if (customAccent) { customAccent.disabled = config.palette !== 'custom'; }
  if (changed === true) { combinedHeatmapConfigChanged(); }
}
var __apiHeatmapRequestId = 0;
var __apiHeatmapPendingConfigKey = '';
var __apiHeatmapExportPreviewId = '';
function combinedHeatmapConfigKey(config) {
  return JSON.stringify([config.title,config.range,config.intensityMode,config.palette,config.customAccent,
    config.provider,config.metric,config.showAmounts,config.presentation,config.showAttribution !== false]);
}
function combinedHeatmapSetExportState() {
  var preview = document.getElementById('combinedHeatmapPreview');
  var valid = preview && preview.dataset.previewId && preview.dataset.configKey === combinedHeatmapConfigKey(combinedHeatmapReadConfig());
  ['combinedHeatmapExport','combinedHeatmapExportPng','combinedHeatmapCopy'].forEach(function(id) {
    var button = document.getElementById(id);
    if (button) { button.disabled = !valid || !!__apiHeatmapExportPreviewId; }
  });
}
function combinedHeatmapRetire(notify, clear) {
  var preview = document.getElementById('combinedHeatmapPreview');
  var markdown = document.getElementById('combinedHeatmapMarkdown');
  if (preview) {
    preview.dataset.previewId = ''; preview.dataset.configKey = '';
    preview.setAttribute('aria-busy','false');
    if (clear !== false) { preview.innerHTML = ''; }
  }
  if (markdown) { markdown.value = ''; }
  __apiHeatmapPendingConfigKey = '';
  __apiHeatmapRequestId += 1;
  combinedHeatmapSetExportState();
  if (notify) { vscode.postMessage({command:'retireCombinedHeatmapPreview',requestId:__apiHeatmapRequestId,documentId:__ccuDocumentId}); }
}
function combinedHeatmapUpdateDisclosure() {
  var config = combinedHeatmapReadConfig();
  var disclosure = document.getElementById('combinedHeatmapAmountDisclosure');
  var includes = document.getElementById('combinedHeatmapPrivacyIncludes');
  var presentation = document.getElementById('combinedHeatmapPresentation');
  var intensity = document.getElementById('combinedHeatmapIntensityMode');
  var compactDisclosure = document.getElementById('combinedHeatmapCompactDisclosure');
  if (presentation) { presentation.disabled = !config.showAmounts; }
  if (intensity) {
    intensity.disabled = config.presentation === 'compact';
    if (config.presentation === 'compact') { intensity.setAttribute('aria-describedby','combinedHeatmapCompactDisclosure'); }
    else { intensity.removeAttribute('aria-describedby'); }
  }
  if (compactDisclosure) { compactDisclosure.hidden = config.presentation !== 'compact'; }
  if (disclosure) { disclosure.hidden = !config.showAmounts; }
  if (includes) {
    includes.hidden = config.showAmounts;
    includes.textContent = '✓ ' + ((config.provider === 'all' && includes.dataset.tokenCopyAll) || includes.dataset.tokenCopy);
  }
}
function combinedHeatmapConfigChanged() {
  var titleEl = document.getElementById('combinedHeatmapTitle');
  var providerEl = document.getElementById('combinedHeatmapProvider');
  if (titleEl && providerEl && __combinedHeatmapCopy.allProvidersTitle) {
    var trimmedTitle = titleEl.value.trim();
    if (trimmedTitle === __combinedHeatmapCopy.defaultTitle || trimmedTitle === __combinedHeatmapCopy.allProvidersTitle) {
      titleEl.value = providerEl.value === 'all' ? __combinedHeatmapCopy.allProvidersTitle : __combinedHeatmapCopy.defaultTitle;
    }
  }
  var config = combinedHeatmapReadConfig();
  combinedHeatmapSaveConfig(config);
  combinedHeatmapRetire(true, true);
  combinedHeatmapUpdateDisclosure();
  var status = document.getElementById('combinedHeatmapStatus');
  if (status) { status.textContent = __apiHeatmapCopy.stale; }
}
function combinedHeatmapMetricChanged() {
  var metric = document.getElementById('combinedHeatmapMetric');
  var amounts = document.getElementById('combinedHeatmapShowAmounts');
  if (amounts && metric) { amounts.checked = metric.value === 'apiEquivalent'; }
  combinedHeatmapConfigChanged();
}
function combinedHeatmapAmountsChanged() {
  var metric = document.getElementById('combinedHeatmapMetric');
  var amounts = document.getElementById('combinedHeatmapShowAmounts');
  if (metric && amounts) { metric.value = amounts.checked ? 'apiEquivalent' : 'tokens'; }
  combinedHeatmapConfigChanged();
}
function toggleCombinedHeatmapPrivacy(save) {
  var config = combinedHeatmapReadConfig();
  var preview = document.getElementById('combinedHeatmapPrivacyPreview');
  if (preview) { preview.hidden = !config.privacyPreview; }
  if (save) { combinedHeatmapSaveConfig(config); }
}
function restoreCombinedHeatmapConfig() {
  var title = document.getElementById('combinedHeatmapTitle');
  var range = document.getElementById('combinedHeatmapRange');
  var intensityMode = document.getElementById('combinedHeatmapIntensityMode');
  var privacy = document.getElementById('combinedHeatmapPrivacy');
  var customAccent = document.getElementById('combinedHeatmapCustomAccent');
  var provider = document.getElementById('combinedHeatmapProvider');
  var metric = document.getElementById('combinedHeatmapMetric');
  var amounts = document.getElementById('combinedHeatmapShowAmounts');
  var presentation = document.getElementById('combinedHeatmapPresentation');
  var attribution = document.getElementById('combinedHeatmapShowAttribution');
  if (!title || !range || !intensityMode || !privacy || !customAccent) { return; }
  var changed = false;
  try {
    var storedTitle = localStorage.getItem('ccu.combinedHeatmap.title');
    var storedRange = localStorage.getItem('ccu.combinedHeatmap.range');
    var storedIntensityMode = localStorage.getItem('ccu.combinedHeatmap.intensityMode');
    var storedPrivacy = localStorage.getItem('ccu.combinedHeatmap.privacyPreview');
    var storedPalette = localStorage.getItem('ccu.combinedHeatmap.palette');
    var storedAccent = localStorage.getItem('ccu.combinedHeatmap.customAccent');
    var storedProvider = localStorage.getItem('ccu.combinedHeatmap.provider');
    var storedMetric = localStorage.getItem('ccu.combinedHeatmap.metric');
    var storedAmounts = localStorage.getItem('ccu.combinedHeatmap.showAmounts');
    var storedPresentation = localStorage.getItem('ccu.combinedHeatmap.presentation');
    var storedAttribution = localStorage.getItem('ccu.combinedHeatmap.showAttribution');
    if (presentation && storedPresentation === 'compact') { presentation.value = 'compact'; }
    if (attribution && storedAttribution === 'false') { attribution.checked = false; changed = true; }
    var sourceAvailable = true;
    if (provider && ['all','claude','codex','both','antigravity'].includes(storedProvider)) {
      var option = Array.from(provider.options).find(function(option) { return option.value === storedProvider; });
      sourceAvailable = !!option && !option.disabled;
      if (sourceAvailable) { provider.value = storedProvider; changed = changed || storedProvider !== provider.dataset.defaultValue; }
    }
    if (metric && amounts) {
      amounts.checked = sourceAvailable && storedMetric === 'apiEquivalent' && storedAmounts === 'true';
      metric.value = amounts.checked ? 'apiEquivalent' : 'tokens';
      changed = changed || amounts.checked;
    }
    if (storedTitle) { title.value = storedTitle; changed = changed || storedTitle !== title.getAttribute('data-default-value'); }
    if (storedRange === '30d' || storedRange === '90d' || storedRange === 'year') {
      range.value = storedRange;
      changed = changed || storedRange !== range.getAttribute('data-default-value');
    }
    if (storedIntensityMode === 'quantile' || storedIntensityMode === 'logarithmic' || storedIntensityMode === 'linear') {
      intensityMode.value = storedIntensityMode;
      changed = changed || storedIntensityMode !== intensityMode.getAttribute('data-default-value');
    }
    if (storedPrivacy === 'false') { privacy.checked = false; }
    if (['academicViolet', 'claudeOrange', 'codexBlue', 'githubGreen', 'custom'].indexOf(storedPalette) >= 0) {
      var paletteInput = document.querySelector('input[name="combinedHeatmapPalette"][value="' + storedPalette + '"]');
      if (paletteInput) { paletteInput.checked = true; }
      changed = changed || storedPalette !== 'academicViolet';
    }
    if (storedAccent && /^#[0-9a-fA-F]{6}$/.test(storedAccent)) {
      customAccent.value = storedAccent;
      changed = changed || storedAccent.toLowerCase() !== '#4f2f87';
    }
  } catch (e) {}
  toggleCombinedCustomAccent();
  toggleCombinedHeatmapPrivacy(false);
  combinedHeatmapUpdateDisclosure();
  if (changed) { generateCombinedHeatmapPreview(); }
  else {
    var preview = document.getElementById('combinedHeatmapPreview');
    if (preview && preview.dataset.previewId) { preview.dataset.configKey = combinedHeatmapConfigKey(combinedHeatmapReadConfig()); }
    combinedHeatmapSetExportState();
  }
}
function generateCombinedHeatmapPreview(save) {
  var config = combinedHeatmapReadConfig();
  if (save !== false) { combinedHeatmapSaveConfig(config); }
  combinedHeatmapRetire(true, true);
  __apiHeatmapPendingConfigKey = combinedHeatmapConfigKey(config);
  __apiHeatmapRequestId += 1;
  var preview = document.getElementById('combinedHeatmapPreview');
  if (preview) { preview.setAttribute('aria-busy','true'); }
  var status = document.getElementById('combinedHeatmapStatus');
  if (status) { status.textContent = __combinedHeatmapCopy.updatePreview + '…'; }
  vscode.postMessage(Object.assign({command:'previewCombinedHeatmap',requestId:__apiHeatmapRequestId,documentId:__ccuDocumentId},config));
}
function exportCombinedHeatmap() {
  var config = combinedHeatmapReadConfig();
  var preview = document.getElementById('combinedHeatmapPreview');
  if (!preview || !preview.dataset.previewId || __apiHeatmapExportPreviewId ||
      preview.dataset.configKey !== combinedHeatmapConfigKey(config)) { return; }
  combinedHeatmapSaveConfig(config);
  __apiHeatmapExportPreviewId = preview.dataset.previewId;
  combinedHeatmapSetExportState();
  vscode.postMessage(Object.assign({command:'exportCombinedHeatmap',previewId:preview.dataset.previewId,documentId:__ccuDocumentId},config));
}
function exportCombinedHeatmapPng() {
  var config = combinedHeatmapReadConfig();
  var preview = document.getElementById('combinedHeatmapPreview');
  var svgEl = preview && preview.querySelector('svg');
  if (!preview || !svgEl || !preview.dataset.previewId || __apiHeatmapExportPreviewId ||
      preview.dataset.configKey !== combinedHeatmapConfigKey(config)) { return; }
  combinedHeatmapSaveConfig(config);
  var pid = preview.dataset.previewId;
  __apiHeatmapExportPreviewId = pid;
  combinedHeatmapSetExportState();
  rasterizeSvgToPng(svgEl.outerHTML, 2).then(function(rendered) {
    vscode.postMessage(Object.assign({
      command: 'exportCombinedHeatmapPng',
      previewId: pid,
      documentId: __ccuDocumentId,
      pngBase64: rendered.base64,
    }, config));
  }).catch(function() {
    __apiHeatmapExportPreviewId = '';
    combinedHeatmapSetExportState();
  });
}
function copyCombinedHeatmapMarkdown() {
  var config = combinedHeatmapReadConfig();
  var preview = document.getElementById('combinedHeatmapPreview');
  if (!preview || !preview.dataset.previewId || preview.dataset.configKey !== combinedHeatmapConfigKey(config)) { return; }
  combinedHeatmapSaveConfig(config);
  vscode.postMessage(Object.assign({command:'copyCombinedHeatmapMarkdown',previewId:preview.dataset.previewId,documentId:__ccuDocumentId},config));
}
function resetCombinedHeatmapPreferences() {
  __ccuDirectSharingResetPending = true;
  var status = document.getElementById('combinedHeatmapStatus');
  if (status) { status.textContent = __combinedHeatmapCopy.resetSharing + '…'; }
  runLocalDataAction('reset-sharing-preferences');
}
var __ccuRefreshBusyTimer = null;
function ccuSetRefreshButtonBusy(busy) {
  if (__ccuRefreshBusyTimer) {
    clearTimeout(__ccuRefreshBusyTimer);
    __ccuRefreshBusyTimer = null;
  }
  var button = document.getElementById('refreshNowBtn');
  if (button) {
    button.classList.toggle('is-refreshing', !!busy);
    button.disabled = !!busy;
    button.setAttribute('aria-busy', busy ? 'true' : 'false');
  }
  if (busy) {
    __ccuRefreshBusyTimer = setTimeout(function() {
      ccuSetRefreshButtonBusy(false);
    }, 15000);
  }
}

function refresh() {
  ccuSetRefreshButtonBusy(true);
  vscode.postMessage({ command: 'refresh' });
}

function openSettings() {
  vscode.postMessage({ command: 'openSettings' });
}

function refreshPricing() {
  vscode.postMessage({ command: 'refreshPricing' });
}

function refreshClaudeQuota() {
  var btn = document.querySelector('[data-refresh-claude-quota]');
  if (btn) {
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    setTimeout(function() {
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
    }, 4000);
  }
  vscode.postMessage({ command: 'refreshClaudeQuota' });
}

function getAdvice() {
  vscode.postMessage({ command: 'getAdvice' });
}

const codexUsageFormatValidator = isValidCodexUsageFormat;
function setCodexUsageFormat(input) {
  const valid = codexUsageFormatValidator(input.value);
  input.setCustomValidity(valid ? '' : input.dataset.validationMessage);
  if (!valid) { input.reportValidity(); return; }
  setSetting('codex.statusBarUsageFormat', input.value, 'string');
}

function setSetting(key, value, type) {
  if (key === 'showAchievementNotices' && value === false) { ccuDismissAchievementNotice(); }
  if (type === 'number') {
    var n = Number(value);
    if (!isFinite(n)) { return; }
    value = n;
  }
  if (!settingsUx.acceptSetting(key, value)) return;
  vscode.postMessage({ command: 'updateSetting', key: key, value: value });
}

function setQuotaFormatPreset(select) {
  var input = document.getElementById('set_statusBarQuotaFormat');
  var custom = document.getElementById('set_statusBarQuotaFormat_custom');
  if (!input || !custom) { return; }
  var isCustom = select.value === 'custom';
  custom.hidden = !isCustom;
  if (isCustom) {
    if (!input.value) { input.value = select.dataset.defaultTemplate || ''; }
    setSetting('statusBarQuotaFormat', input.value, 'string');
    input.focus();
  } else {
    setSetting('statusBarQuotaFormat', select.value, 'string');
  }
}

function setQuotaFormatCustom(input) {
  var preset = document.getElementById('set_statusBarQuotaFormat_preset');
  // Leaving the input can fire its change event after a preset was selected.
  // Do not let a stale custom draft overwrite that deliberate choice.
  if (preset && preset.value === 'custom') {
    setSetting('statusBarQuotaFormat', input.value, 'string');
  }
}

function resetAllSettings(keys) {
  settingsUx.clearDrafts();
  vscode.postMessage({ command: 'resetAllSettings', keys: Array.isArray(keys) ? keys : undefined });
}

var __ccuUiPreferenceKeys = [
  'ccu.activeTab',
  'ccu.timeRange',
  'ccu.sessionFilter',
  'ccu.sessionRange',
  'ccu.sessionRole',
  'ccu.sessionSignal',
  'ccu.sessionColsCompact',
  'ccu.sessionModel'
];
var __ccuSharingPreferenceKeys = [
  'ccu.sharing.template',
  'ccu.sharing.achievementBadges',
  'ccu.sharing.shareCardDraft',
  'ccu.annualReview.prefs',
  'ccu.combinedHeatmap.title',
  'ccu.combinedHeatmap.range',
  'ccu.combinedHeatmap.intensityMode',
  'ccu.combinedHeatmap.privacyPreview',
  'ccu.combinedHeatmap.palette',
  'ccu.combinedHeatmap.customAccent',
  'ccu.combinedHeatmap.provider',
  'ccu.combinedHeatmap.metric',
  'ccu.combinedHeatmap.showAmounts',
  'ccu.combinedHeatmap.presentation',
  'ccu.combinedHeatmap.showAttribution'
];
function ccuCountPresentStorageKeys(storage, keys) {
  var count = 0;
  try {
    keys.forEach(function(key) {
      if (storage.getItem(key) !== null) { count += 1; }
    });
  } catch (e) {}
  return count;
}

function ccuCountPresentLocalStorageKeys(keys) {
  try { return ccuCountPresentStorageKeys(localStorage, keys); } catch (e) { return 0; }
}

function ccuLocalDataClientSummary() {
  var state = ccuReadUiState();
  return {
    uiPreferenceKeys: ccuCountPresentLocalStorageKeys(__ccuUiPreferenceKeys),
    webviewStateFields: state && typeof state === 'object' ? Object.keys(state).length : 0,
    sharingPreferenceKeys: ccuCountPresentLocalStorageKeys(__ccuSharingPreferenceKeys)
  };
}

function requestLocalDataInventory() {
  if (!document.getElementById('localDataInventoryBody')) { return; }
  vscode.postMessage({
    command: 'requestLocalDataInventory',
    clientSummary: ccuLocalDataClientSummary()
  });
}

function requestLocalDataInventoryForVisibleSettings() {
  var settings = document.getElementById('settings');
  if (settings && !settings.hidden && settings.classList.contains('active')) {
    requestLocalDataInventory();
  }
}

function runLocalDataAction(action) {
  var status = document.getElementById('localDataActionStatus');
  if (status) { status.textContent = '…'; }
  var scope = document.getElementById('localDataQuotaScope');
  vscode.postMessage({
    command: 'runLocalDataAction',
    action: action,
    quotaScopeToken: action === 'clear-quota-history' && scope ? scope.value : undefined
  });
}

function ccuResetStorageKeys(storage, keys) {
  try {
    keys.forEach(function(key) { storage.removeItem(key); });
    return keys.every(function(key) { return storage.getItem(key) === null; });
  } catch (e) {
    return false;
  }
}

function ccuResetLocalStorageKeys(keys) {
  try { return ccuResetStorageKeys(localStorage, keys); } catch (e) { return false; }
}

var __ccuDirectSharingResetPending = false;

function ccuApplyDefaultSharingControls() {
  var title = document.getElementById('combinedHeatmapTitle');
  var range = document.getElementById('combinedHeatmapRange');
  var intensityMode = document.getElementById('combinedHeatmapIntensityMode');
  var privacy = document.getElementById('combinedHeatmapPrivacy');
  var customAccent = document.getElementById('combinedHeatmapCustomAccent');
  var provider = document.getElementById('combinedHeatmapProvider');
  var metric = document.getElementById('combinedHeatmapMetric');
  var amounts = document.getElementById('combinedHeatmapShowAmounts');
  var presentation = document.getElementById('combinedHeatmapPresentation');
  var attribution = document.getElementById('combinedHeatmapShowAttribution');
  if (provider) { provider.value = provider.dataset.defaultValue; }
  if (title) { title.value = (provider && provider.value === 'all' && __combinedHeatmapCopy.allProvidersTitle) ? __combinedHeatmapCopy.allProvidersTitle : __combinedHeatmapCopy.defaultTitle; }
  if (range) { range.value = 'year'; }
  if (intensityMode) { intensityMode.value = 'quantile'; }
  if (privacy) { privacy.checked = true; }
  var defaultPalette = document.querySelector('input[name="combinedHeatmapPalette"][value="academicViolet"]');
  if (defaultPalette) { defaultPalette.checked = true; }
  if (customAccent) { customAccent.value = '#4f2f87'; }
  if (metric) { metric.value = 'tokens'; }
  if (amounts) { amounts.checked = false; }
  if (presentation) { presentation.value = 'standard'; }
  if (attribution) { attribution.checked = true; }
  selectDefaultSharingTemplate();
  scApplyDefaultControls();
  toggleCombinedCustomAccent();
  toggleCombinedHeatmapPrivacy(false);
  combinedHeatmapUpdateDisclosure();
  generateCombinedHeatmapPreview(false);
}

function ccuApplyLocalDataClientAction(action) {
  var ok = true;
  if (action === 'reset-sharing-preferences' || action === 'reset-ui-state' || action === 'clear-all-client-state') {
    resetAnnualReview();
  }
  if (action === 'reset-ui-state' || action === 'clear-all-client-state') {
    ok = ccuResetLocalStorageKeys(__ccuUiPreferenceKeys) && ok;
    try {
      __uiStateMirror = null;
      __ccuSessionQuery = '';
      __ccuSessionFilterLabels.clear();
      settingsUx.clearDrafts();
      vscode.setState({});
      __ccuLastUiStateMirror = JSON.stringify(ccuCollectPrivacySafeMirror());
      var state = vscode.getState();
      ok = (state === undefined || state === null || Object.keys(state).length === 0) && ok;
    } catch (e) {
      ok = false;
    }
  }
  if (action === 'reset-sharing-preferences' || action === 'clear-all-client-state') {
    var sharingStorageReset = ccuResetLocalStorageKeys(__ccuSharingPreferenceKeys);
    ok = sharingStorageReset && ok;
    if (sharingStorageReset) {
      ccuApplyDefaultSharingControls();
      var sharingMasterSwitch = document.getElementById('set_enableShareCard');
      if (sharingMasterSwitch && sharingMasterSwitch.type === 'checkbox') {
        // Host-side reset has already restored this sole visible switch to its
        // catalog default. Reflect that immediately without posting a new write.
        sharingMasterSwitch.checked = true;
      }
    }
  }
  return ok;
}

function ccuLocalDataFormatSizeCount(row) {
  var parts = [];
  if (typeof row.approximateBytes === 'number' && isFinite(row.approximateBytes)) {
    parts.push(new Intl.NumberFormat(__locale).format(row.approximateBytes) + ' ' + __localDataCopy.bytes);
  }
  if (typeof row.itemCount === 'number' && isFinite(row.itemCount)) {
    parts.push(new Intl.NumberFormat(__locale).format(row.itemCount) + ' ' + __localDataCopy.items);
  }
  return parts.length ? parts.join(' · ') : '—';
}

function ccuLocalDataFormatDate(value) {
  if (typeof value !== 'number' || !isFinite(value) || value < 0) { return '—'; }
  try {
    return new Intl.DateTimeFormat(__locale, __dateOpts({
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit'
    })).format(new Date(value));
  } catch (e) { return '—'; }
}

function ccuRenderLocalDataInventory(inventory) {
  var body = document.getElementById('localDataInventoryBody');
  var exclusions = document.getElementById('localDataExclusions');
  var select = document.getElementById('localDataQuotaScope');
  if (!body || !inventory || inventory.schemaVersion !== 1 || !Array.isArray(inventory.rows)) { return false; }
  while (body.firstChild) { body.removeChild(body.firstChild); }
  inventory.rows.forEach(function(row) {
    var tr = document.createElement('tr');
    var values = [
      row.category,
      row.locationClass,
      row.schema,
      ccuLocalDataFormatSizeCount(row),
      ccuLocalDataFormatDate(row.oldestAt) + ' / ' + ccuLocalDataFormatDate(row.newestAt),
      row.networkInteraction,
      row.clearability
    ];
    values.forEach(function(value) {
      var td = document.createElement('td');
      td.textContent = typeof value === 'string' ? value : '—';
      tr.appendChild(td);
    });
    body.appendChild(tr);
  });
  if (exclusions) {
    exclusions.textContent = __localDataCopy.sourceExclusions + ' ' +
      (Array.isArray(inventory.exclusions) ? inventory.exclusions.join(' · ') : '');
  }
  if (select) {
    while (select.firstChild) { select.removeChild(select.firstChild); }
    (Array.isArray(inventory.quotaScopes) ? inventory.quotaScopes : []).forEach(function(scope) {
      if (!scope || typeof scope.token !== 'string' || typeof scope.label !== 'string') { return; }
      var option = document.createElement('option');
      option.value = scope.token;
      option.textContent = scope.label;
      select.appendChild(option);
    });
  }
  return true;
}

function runOptimizer() {
  var ta = document.getElementById('optDraft');
  var btn = document.getElementById('optRunBtn');
  if (!ta || !ta.value.trim()) { return; }
  var err = document.getElementById('optError');
  var res = document.getElementById('optResult');
  var preview = document.getElementById('optPreview');
  if (err) { err.style.display = 'none'; }
  if (res) { res.style.display = 'none'; }
  if (preview) { preview.style.display = 'none'; preview.removeAttribute('data-snapshot-id'); }
  if (btn) {
    btn.disabled = true;
    btn.textContent = btn.getAttribute('data-running') || '…';
  }
  vscode.postMessage({
    command: 'optimizePrompt',
    draft: ta.value,
    resolve: !!(document.getElementById('optResolve') || {}).checked,
    distil: !!(document.getElementById('optDistil') || {}).checked,
    aesthetic: !!(document.getElementById('optAesthetic') || {}).checked,
  });
}

async function showOptimizerPreview(msg) {
  var validationGeneration = ++optimizerPreviewValidationGeneration;
  var btn = document.getElementById('optRunBtn');
  if (btn) {
    btn.disabled = false;
    btn.textContent = btn.getAttribute('data-run') || __adviceCopy.previewPayload;
  }
  var err = document.getElementById('optError');
  var preview = document.getElementById('optPreview');
  var body = document.getElementById('optPreviewBody');
  var digest = document.getElementById('optPreviewDigest');
  var bytes = document.getElementById('optPreviewBytes');
  var send = document.getElementById('optSendBtn');
  if (preview) { preview.style.display = 'none'; preview.removeAttribute('data-snapshot-id'); }
  if (send) { send.disabled = true; send.textContent = __adviceCopy.sendPreparedRequest; }
  if (!msg.ok) {
    if (err && msg.error) { err.textContent = msg.error; err.style.display = ''; }
    return;
  }
  var valid =
    msg.ok === true &&
    /^optimizer-[a-f0-9]{24}$/.test(msg.snapshotId || '') &&
    typeof msg.body === 'string' &&
    typeof msg.sha256 === 'string' && /^[a-f0-9]{64}$/.test(msg.sha256) &&
    Number.isInteger(msg.utf8Bytes) && msg.utf8Bytes >= 0 &&
    msg.contentType === 'application/json' &&
    msg.dataMode === 'user-draft-only';
  valid = valid && ccuVerifyRequestDestination(msg);
  if (valid) {
    valid = await (window.ccuVerifyCanonicalPreview || ccuVerifyCanonicalPreview)(msg.body, msg.sha256, msg.utf8Bytes);
  }
  if (validationGeneration !== optimizerPreviewValidationGeneration) { return; }
  if (!preview || !valid) {
    if (preview) { preview.style.display = 'none'; preview.removeAttribute('data-snapshot-id'); }
    if (send) { send.disabled = true; send.textContent = __adviceCopy.sendPreparedRequest; }
    if (err) {
      err.textContent = __adviceCopy.strictOutputRejected;
      err.style.display = '';
    }
    return;
  }
  if (err) { err.style.display = 'none'; }
  preview.setAttribute('data-snapshot-id', msg.snapshotId);
  preview.style.display = '';
  preview.open = true;
  if (body) { body.textContent = msg.body; }
  if (digest) { digest.textContent = 'SHA-256 ' + msg.sha256; }
  if (bytes) { bytes.textContent = __adviceCopy.payloadBytes.replace('{bytes}', String(msg.utf8Bytes)); }
  var destination = document.getElementById('optPreviewDestination');
  if (destination) { destination.textContent = ccuRequestDestinationText(msg); }
  if (send) { send.disabled = false; send.textContent = __adviceCopy.sendPreparedRequest; }
}

function sendOptimizer() {
  var preview = document.getElementById('optPreview');
  var send = document.getElementById('optSendBtn');
  var draft = document.getElementById('optDraft');
  var snapshotId = preview ? preview.getAttribute('data-snapshot-id') : '';
  if (!draft || !/^optimizer-[a-f0-9]{24}$/.test(snapshotId || '')) { return; }
  if (send) { send.disabled = true; send.textContent = __adviceCopy.sendingPreparedRequest; }
  vscode.postMessage({
    command: 'sendOptimizerRequest',
    snapshotId: snapshotId,
    draft: draft.value,
  });
}

function showOptimizeResult(msg) {
  var btn = document.getElementById('optRunBtn');
  if (btn) {
    btn.disabled = false;
    btn.textContent = btn.getAttribute('data-run') || 'Optimize';
  }
  var err = document.getElementById('optError');
  var res = document.getElementById('optResult');
  var preview = document.getElementById('optPreview');
  if (preview) { preview.style.display = 'none'; preview.removeAttribute('data-snapshot-id'); }
  if (msg.error) {
    if (err) { err.textContent = msg.error; err.style.display = ''; }
    return;
  }
  var validFeedbackTarget =
    typeof msg.adviceId === 'string' && /^advice-optimizer-[a-f0-9]{24}$/.test(msg.adviceId) &&
    msg.recommendationId === 'recommendation-optimizer-result-v1';
  if (!validFeedbackTarget) {
    if (err) {
      err.textContent = __adviceCopy.strictOutputRejected;
      err.style.display = '';
    }
    return;
  }
  var promptEl = document.getElementById('optPrompt');
  var settingsEl = document.getElementById('optSettings');
  if (promptEl) { promptEl.textContent = msg.prompt || ''; }
  if (settingsEl) {
    settingsEl.setAttribute('data-raw', msg.settings || '');
    formatOptSettings();
  }
  if (res) { res.style.display = ''; }
  var feedback = document.getElementById('optFeedback');
  if (feedback) {
    feedback.querySelectorAll('[data-advice-action="feedback"]').forEach(function(button) {
      button.setAttribute('data-advice-id', msg.adviceId);
      button.disabled = false;
      button.setAttribute('aria-pressed', 'false');
      button.classList.remove('is-selected');
      var marker = button.querySelector('[aria-hidden="true"]');
      if (marker) { marker.textContent = '○'; }
    });
    var feedbackStatus = feedback.querySelector('[data-advice-feedback-status]');
    if (feedbackStatus) { feedbackStatus.textContent = ''; }
    feedback.style.display = '';
  }
}

function copyOptPrompt(btn) {
  var promptEl = document.getElementById('optPrompt');
  if (!promptEl) { return; }
  var text = promptEl.textContent || '';
  var lbl = btn ? btn.querySelector('.opt-copy-lbl') : null;
  var done = function() {
    if (!btn) { return; }
    btn.classList.add('copied');
    if (lbl) { lbl.textContent = btn.getAttribute('data-copied') || 'Copied'; }
    setTimeout(function() {
      btn.classList.remove('copied');
      if (lbl) { lbl.textContent = btn.getAttribute('data-copy') || 'Copy'; }
    }, 1500);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done, function() {});
  } else {
    promptEl.focus();
  }
}

// Render the optimiser's "Recommended run settings" with the key value of each
// line (high / on / opus …) highlighted as a chip. Parses "Label: value — reason"
// from the raw text stashed in data-raw (so re-runs don't double-format).
function optEscHtml(s) {
  return (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function formatOptSettings() {
  var el = document.getElementById('optSettings');
  if (!el) { return; }
  var raw = el.getAttribute('data-raw');
  if (raw === null) { raw = el.textContent || ''; el.setAttribute('data-raw', raw); }
  var lines = raw.split('\n').filter(function(l) { return l.trim() !== ''; });
  if (!lines.length) { el.innerHTML = ''; return; }
  el.innerHTML = lines.map(function(line) {
    var clean = line.replace(/^[\s\-*•]+/, '');
    var m = clean.match(/^([^:：]{1,28})[:：]\s*([^\s—()（]+)\s*[—-]?\s*(.*)$/);
    if (m) {
      var rest = m[3] && m[3].trim() ? '<span class="opt-set-rest">' + optEscHtml(m[3].trim()) + '</span>' : '';
      return '<div class="opt-set-row"><span class="opt-set-key">' + optEscHtml(m[1].trim()) +
        '</span><span class="opt-set-val">' + optEscHtml(m[2].trim()) + '</span>' + rest + '</div>';
    }
    return '<div class="opt-set-row">' + optEscHtml(clean) + '</div>';
  }).join('');
}

function dismissQuotaWarn() {
  vscode.postMessage({ command: 'dismissQuotaWarn' });
}

// Session row actions.
const copyFeedback = new WeakMap();
function copyWithFeedback(btn, text, stopPropagation) {
  stopPropagation?.();
  if (!text || !navigator.clipboard?.writeText) return;
  navigator.clipboard.writeText(text).then(() => {
    const previous = copyFeedback.get(btn);
    clearTimeout(previous?.timer);
    const original = previous?.original ?? btn.textContent;
    btn.classList.add('copied');
    btn.textContent = '✓';
    const timer = setTimeout(() => {
      btn.classList.remove('copied');
      btn.textContent = original;
      copyFeedback.delete(btn);
    }, 1200);
    copyFeedback.set(btn, { original, timer });
  }, () => {});
}

function resumeSession(btn) {
  if (!btn) { return; }
  var id = btn.getAttribute('data-session-id') || '';
  if (!id) { return; }
  vscode.postMessage({
    command: 'resumeSession',
    sessionId: id,
    cwd: btn.getAttribute('data-cwd') || ''
  });
}

function deleteSession(btn) {
  if (!btn) { return; }
  var id = btn.getAttribute('data-session-id') || '';
  if (!id) { return; }
  // The host shows a modal confirm before anything is removed.
  vscode.postMessage({
    command: 'deleteSession',
    sessionId: id,
    title: btn.getAttribute('data-title') || ''
  });
}

function viewConversation(btn) {
  if (!btn) { return; }
  var id = btn.getAttribute('data-session-id') || '';
  if (!id) { return; }
  // Host reads the .jsonl, parses it, and opens a read-only viewer panel.
  vscode.postMessage({
    command: 'viewConversation',
    sessionId: id,
    title: btn.getAttribute('data-title') || ''
  });
}

function ccuSessState() {
  var pb = document.querySelector('.sess-filter[data-group="project"] .sess-filter-btn.active');
  var roleBtn = document.querySelector('.sess-filter[data-group="role"] .sess-filter-btn.active');
  var sigBtn = document.querySelector('.sess-filter[data-group="signal"] .sess-filter-btn.active');
  var ms = document.querySelector('.sess-model-select');
  return {
    project: pb ? pb.getAttribute('data-mode') : 'all',
    role: roleBtn ? roleBtn.getAttribute('data-role') : 'all',
    signal: sigBtn ? sigBtn.getAttribute('data-signal') : 'all',
    model: ms ? ms.value : 'all'
  };
}
function ccuUpdateSessionFilterState(patch) {
  var state = ccuReadUiState();
  state.sessionFilters = Object.assign({}, state.sessionFilters, patch);
  ccuSaveUiState(state);
}
function toggleSessionColumns(btn) {
  var list = document.getElementById('sessionList');
  if (!list || !btn) { return; }
  var compact = !list.classList.contains('session-cols-compact');
  list.classList.toggle('session-cols-compact', compact);
  btn.classList.toggle('active', compact);
  btn.setAttribute('aria-pressed', compact ? 'true' : 'false');
  var nextLabel = compact ? btn.getAttribute('data-label-all') : btn.getAttribute('data-label-compact');
  if (nextLabel) { btn.textContent = nextLabel; }
  try { localStorage.setItem('ccu.sessionColsCompact', compact ? '1' : '0'); } catch (e) {}
  ccuUpdateSessionFilterState({ compact: compact });
}
function syncClaudeQuotaPaceDedup() {
  var pace = document.getElementById('weeklyQuotaPace');
  var card = document.querySelector('[data-claude-quota-card]');
  if (!card) { return; }
  var hasActive = !!(pace && !pace.hidden &&
    pace.querySelector('[data-quota-pace-status="ready"], [data-quota-pace-status="insufficient-sample"]'));
  card.querySelectorAll('[data-claude-quota-layer="weekly_all"], [data-claude-quota-layer="weekly_scoped"]').forEach(function(el) {
    el.hidden = hasActive;
  });
  var note = card.querySelector('[data-claude-quota-pace-note]');
  if (note) { note.hidden = !hasActive; }
  if (hasActive) { card.setAttribute('data-pace-dedup', 'true'); } else { card.removeAttribute('data-pace-dedup'); }
}
function toggleSessionDetails(btn) {
  if (!btn) { return; }
  var row = btn.closest('tr');
  var detail = row ? row.nextElementSibling : null;
  if (!detail || !detail.hasAttribute('data-session-detail')) { return; }
  var expanded = btn.getAttribute('aria-expanded') === 'true';
  btn.setAttribute('aria-expanded', expanded ? 'false' : 'true');
  btn.textContent = expanded ? '▶' : '▼';
  detail.setAttribute('data-expanded', expanded ? 'false' : 'true');
  detail.style.display = expanded ? 'none' : 'table-row';
  saveSessionDetails();
}
function saveSessionDetails() {
  var all = ccuReadUiState().sessionDetails || {};
  all[ccuProviderName()] = Array.prototype.slice.call(document.querySelectorAll('[data-session-detail][data-expanded="true"]'))
    .map(function(row) { return row.id; }).filter(Boolean);
  ccuWriteUiState('sessionDetails', all);
}
function restoreSessionDetails() {
  var all = ccuReadUiState().sessionDetails || {};
  var open = all[ccuProviderName()] || [];
  open.forEach(function(id) {
    var detail = document.getElementById(id);
    var btn = document.querySelector('[data-session-detail-toggle][aria-controls="' + id + '"]');
    var row = btn ? btn.closest('tr') : null;
    if (!detail || !btn) { return; }
    btn.setAttribute('aria-expanded', 'true');
    btn.textContent = '▼';
    detail.setAttribute('data-expanded', 'true');
    detail.style.display = row && row.style.display === 'none' ? 'none' : 'table-row';
  });
}
const __ccuSessionProviders = ['claude', 'codex', 'antigravity'];
const __ccuSessionKinds = ['date', 'model', 'project', 'branch', 'effort'];
const __ccuSessionRowMeta = new WeakMap();
const __ccuSessionFilterLabels = new Map();
let __ccuSessionQuery = '';

function ccuSafeSessionDrilldowns(value) {
  const result = {};
  for (const provider of __ccuSessionProviders) {
    const filters = sanitizeSessionDrilldown(value?.[provider]);
    if (Object.keys(filters).length) result[provider] = filters;
  }
  return result;
}
function ccuSessionRowMetadata(row) {
  if (!__ccuSessionRowMeta.has(row)) {
    let meta;
    try { meta = JSON.parse(row.dataset.sessionMeta || 'null'); } catch (e) {}
    __ccuSessionRowMeta.set(row, meta);
  }
  return __ccuSessionRowMeta.get(row);
}
function ccuSetSessionDrilldown(kind, key, label, provider = ccuProviderName()) {
  if (!__ccuSessionProviders.includes(provider) || !__ccuSessionKinds.includes(kind)) return;
  if (!sanitizeSessionDrilldown({ [kind]: key })[kind]) return;
  const state = ccuReadUiState();
  const filters = ccuSafeSessionDrilldowns(state.sessionDrilldown);
  filters[provider] = { ...filters[provider], [kind]: key };
  // Inferred names can change or be disabled. Resolve them from the current rows.
  if (provider !== 'antigravity' || kind !== 'project') __ccuSessionFilterLabels.set(provider + ':' + key, label);
  ccuWriteUiState('sessionDrilldown', filters);
  const needsAllTime = kind === 'date' && __ccuTimeRange !== 'all' &&
    !dayKeyInRange(key, resolveGlobalTimeRange(__ccuTimeRange, __tz || 'UTC'));
  const widened = needsAllTime ? ccuApplyTimeRange('all') : false;
  if (widened) {
    const navState = ccuReadUiState();
    navState.timeRange = 'all';
    ccuSaveUiState(navState);
    try { localStorage.setItem('ccu.timeRange', JSON.stringify('all')); } catch (e) {}
  }
  ccuSyncUiStateToHost();
  if (provider !== ccuProviderName()) showProvider(provider, 'sessions');
  else {
    showTab('sessions');
    applySessionFilters();
    if (widened) {
      ccuSaveNavigationState('sessions');
      vscode.postMessage({ command: 'setTimeRange', timeRange: 'all', tab: 'sessions', documentId: __ccuDocumentId });
    }
  }
}
function ccuSubagentFilterChange(checked) {
  // Claude used to expose this same condition as a second signal button.
  // Retire its preference only on an explicit change, not on a profile switch.
  const signal = ccuReadUiState().sessionFilters?.signal || ccuGetLocalUiPreference('ccu.sessionSignal');
  if (ccuProviderName() === 'claude' && signal === 'subagent') {
    ccuResetLocalStorageKeys(['ccu.sessionSignal']);
    return { hasSubagents: checked, signal: 'all' };
  }
  return { hasSubagents: checked };
}
function ccuClearSessionFilters(kind) {
  const provider = ccuProviderName();
  const state = ccuReadUiState();
  const filters = ccuSafeSessionDrilldowns(state.sessionDrilldown);
  if (kind) {
    if (filters[provider]) delete filters[provider][kind];
  } else {
    delete filters[provider];
    __ccuSessionQuery = '';
    const searchInput = document.querySelector('[data-session-search]');
    if (searchInput) searchInput.value = '';
    const subagentsInput = document.querySelector('[data-session-subagents]');
    if (subagentsInput) subagentsInput.checked = false;
    // Only reset controls present for this provider. Keep sort, columns and the dashboard range.
    const session = { ...state.sessionFilters, ...ccuSubagentFilterChange(false) };
    const keys = [];
    for (const [field, key] of [['mode', 'ccu.sessionFilter'], ['role', 'ccu.sessionRole'], ['signal', 'ccu.sessionSignal']]) {
      const all = document.querySelector('.sess-filter-btn[data-' + field + '="all"]');
      if (!all) continue;
      ccuSetActive(all);
      session[field] = 'all';
      keys.push(key);
    }
    const model = document.querySelector('.sess-model-select');
    if (model) {
      model.value = session.model = 'all';
      keys.push('ccu.sessionModel');
    }
    ccuResetLocalStorageKeys(keys);
    state.sessionFilters = session;
  }
  state.sessionDrilldown = filters;
  ccuSaveUiState(state);
  ccuSyncUiStateToHost();
  applySessionFilters();
  (document.querySelector('[data-session-remove-filter]') || document.querySelector('[data-session-search]'))?.focus();
}
function ccuRenderSessionPills(filters, rows, otherFiltersActive) {
  const target = document.querySelector('[data-session-pills]');
  if (!target) return;
  const provider = ccuProviderName();
  const copy = __boot.sessionUxCopy;
  const pills = __ccuSessionKinds.filter((kind) => filters[kind]).map((kind) => {
    const key = filters[kind];
    let label = kind === 'date' ? key : __ccuSessionFilterLabels.get(provider + ':' + key);
    if (!label) {
      for (const row of rows) {
        label = ccuSessionRowMetadata(row)?.[kind + 'Labels']?.[key];
        if (label) break;
      }
    }
    return [kind, label ? copy[kind] + ': ' + label : copy[kind]];
  });
  const clearBtn = document.querySelector('[data-session-clear]');
  if (clearBtn) clearBtn.hidden = pills.length === 0 && !otherFiltersActive;
  const signature = JSON.stringify(pills);
  if (target.dataset.pillSignature === signature) return;
  target.dataset.pillSignature = signature;
  target.replaceChildren(...pills.map(([kind, text]) => {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'session-filter-pill';
    pill.dataset.sessionRemoveFilter = kind;
    pill.setAttribute('aria-label', copy.removeFilter.replace('{filter}', () => text));
    pill.textContent = text + ' ×';
    return pill;
  }));
}
function ccuSortSessions(sort) {
  const table = document.querySelector('#sessionList table');
  const body = table?.tBodies[0];
  if (!body) return;
  const groups = ccuTableRowGroups(body);
  const keyed = groups.map((group) => ({ group, meta: ccuSessionRowMetadata(group.lead) }));
  if (!keyed.every((entry) => entry.meta)) return;
  keyed.sort((a, b) => compareSessionRows(a.meta, b.meta, sort));
  const fragment = document.createDocumentFragment();
  keyed.forEach(({ group }) => group.rows.forEach((row) => fragment.appendChild(row)));
  body.appendChild(fragment);
  table.querySelectorAll('th.sortable').forEach((header) => {
    header.removeAttribute('data-sortdir');
    header.classList.remove('sorted-asc', 'sorted-desc');
    header.setAttribute('aria-sort', 'none');
  });
}
function ccuRestoreSessionSort() {
  const saved = ccuReadUiState().sessionFilters?.sort;
  if (isSessionSort(saved)) ccuSortSessions(saved);
}
function ccuInitializeHeatmapDrilldowns() {
  for (const preview of document.querySelectorAll('#combinedHeatmapPreview, #claudeHeatmapPreview')) {
    for (const cell of preview.querySelectorAll('svg rect')) {
      const title = cell.querySelector('title')?.textContent || '';
      const date = cell.getAttribute('data-heatmap-day') || /^(\d{4}-\d{2}-\d{2}) · /.exec(title)?.[1];
      if (!date) continue;
      cell.setAttribute('data-session-drilldown', 'date');
      cell.setAttribute('data-drilldown-key', date);
      cell.setAttribute('data-drilldown-label', date);
    }
    if (preview.querySelector('[data-session-drilldown]') && !preview.querySelector('[data-heatmap-keyboard]')) {
      // Export SVG semantics and native tooltips remain intact. The live preview
      // region supplies a single keyboard entry point for the date grid.
      const instructions = document.createElement('span');
      instructions.className = 'sr-only';
      instructions.id = preview.id + '-keyboard';
      instructions.dataset.heatmapKeyboard = '';
      instructions.textContent = __boot.sessionUxCopy.heatmapKeyboard;
      const status = document.createElement('span');
      status.className = 'sr-only';
      status.dataset.heatmapSelectionStatus = '';
      status.setAttribute('aria-live', 'polite');
      preview.setAttribute('aria-describedby', instructions.id);
      preview.append(instructions, status);
    }
  }
}
function ccuActivateSessionDrilldown(trigger) {
  let provider = ccuProviderName();
  if (provider === 'compare') {
    const selected = trigger.dataset.drilldownProvider
      || (trigger.closest('#claudeHeatmapPreview') ? 'claude'
        : trigger.closest('svg[data-provider]')?.getAttribute('data-provider')
          || document.getElementById('combinedHeatmapProvider')?.value);
    provider = __ccuSessionProviders.includes(selected) ? selected
      : __ccuSessionProviders.find((name) => document.getElementById('provider-tab-' + name));
  }
  if (provider) ccuSetSessionDrilldown(trigger.dataset.sessionDrilldown, trigger.dataset.drilldownKey,
    trigger.dataset.drilldownLabel, provider);
}
document.addEventListener('click', (event) => {
  const trigger = event.target.closest?.('[data-session-drilldown]');
  if (trigger) {
    event.preventDefault();
    ccuActivateSessionDrilldown(trigger);
  } else if (event.target.closest?.('[data-session-clear]')) {
    ccuClearSessionFilters();
  } else {
    const remove = event.target.closest?.('[data-session-remove-filter]');
    if (remove) ccuClearSessionFilters(remove.dataset.sessionRemoveFilter);
  }
});
document.addEventListener('keydown', (event) => {
  const preview = event.target;
  if (preview.id !== 'combinedHeatmapPreview' && preview.id !== 'claudeHeatmapPreview') return;
  const cells = Array.from(preview.querySelectorAll('svg rect[data-session-drilldown]'));
  if (!cells.length) return;
  const selected = preview.querySelector('[data-heatmap-keyboard-selected]');
  let index = selected ? cells.indexOf(selected) : cells.length - 1;
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    ccuActivateSessionDrilldown(cells[index]);
    return;
  }
  if (event.key === 'Home') index = 0;
  else if (event.key === 'End') index = cells.length - 1;
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    index = Math.max(0, Math.min(cells.length - 1, index + (event.key === 'ArrowRight' ? 1 : -1)));
  } else return;
  event.preventDefault();
  selected?.removeAttribute('data-heatmap-keyboard-selected');
  const cell = cells[index];
  cell.setAttribute('data-heatmap-keyboard-selected', '');
  cell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const status = preview.querySelector('[data-heatmap-selection-status]');
  if (status) status.textContent = cell.querySelector('title')?.textContent || cell.getAttribute('data-drilldown-key');
});
document.addEventListener('input', (event) => {
  if (!event.target.matches?.('[data-session-search]')) return;
  __ccuSessionQuery = event.target.value;
  applySessionFilters();
});
document.addEventListener('change', (event) => {
  const target = event.target;
  if (target.matches?.('[data-session-subagents]')) {
    ccuUpdateSessionFilterState(ccuSubagentFilterChange(target.checked));
    applySessionFilters();
  }
  if (target.matches?.('[data-session-sort]') && isSessionSort(target.value)) {
    const table = document.querySelector('#sessionList table');
    const sorts = ccuReadUiState().tableSorts || {};
    if (table) delete sorts[ccuElementStateKey(table, 'table')];
    ccuWriteUiState('tableSorts', sorts);
    ccuUpdateSessionFilterState({ sort: target.value });
    ccuSortSessions(target.value);
  }
});
function applySessionFilters() {
  var list = document.getElementById('sessionList');
  const rows = Array.from(list?.querySelectorAll('tr.sort-row') || []);
  const filters = sanitizeSessionDrilldown(ccuReadUiState().sessionDrilldown?.[ccuProviderName()]);
  if (filters.project && list?.hasAttribute('data-unattributed-only') &&
      !rows.some(row => ccuSessionRowMetadata(row)?.projectLabels?.[filters.project])) {
    delete filters.project;
    const drilldowns = ccuSafeSessionDrilldowns(ccuReadUiState().sessionDrilldown);
    drilldowns.antigravity = filters;
    ccuWriteUiState('sessionDrilldown', drilldowns);
    ccuSyncUiStateToHost();
  }
  const hasSubagents = document.querySelector('[data-session-subagents]')?.checked === true;
  const st = ccuSessState();
  const needsMetadata = hasSubagents || !!__ccuSessionQuery || Object.keys(filters).length > 0;
  const otherFiltersActive = hasSubagents || !!__ccuSessionQuery || Object.values(st).some(value => value !== 'all');
  ccuRenderSessionPills(filters, rows, otherFiltersActive);
  let count = 0;
  rows.forEach(function(tr) {
    var okProject = st.project === 'all' || !tr.classList.contains('session-foreign');
    var okRole = !st.role || st.role === 'all' || (tr.getAttribute('data-sort-role') || '') === st.role;
    var okSignal = !st.signal || st.signal === 'all' ||
      (st.signal === 'compact' && tr.getAttribute('data-has-compact') === '1');
    var okModel = st.model === 'all' || (tr.getAttribute('data-models') || '').split('|').indexOf(st.model) !== -1;
    let visible = okProject && okRole && okSignal && okModel;
    if (visible && needsMetadata) {
      const meta = ccuSessionRowMetadata(tr);
      visible = !meta || matchesSessionDrilldown(meta, filters, __ccuSessionQuery, hasSubagents);
    }
    if (visible) count++;
    tr.style.display = visible ? '' : 'none';
    var detail = tr.nextElementSibling;
    if (detail && detail.hasAttribute('data-session-detail')) {
      detail.style.display = visible && detail.getAttribute('data-expanded') === 'true' ? 'table-row' : 'none';
    }
  });
  const countLabel = document.querySelector('[data-session-result-count]');
  if (countLabel) {
    if (!applySessionFilters._fmt || applySessionFilters._locale !== __boot.locale) {
      applySessionFilters._locale = __boot.locale;
      applySessionFilters._fmt = new Intl.NumberFormat(__boot.locale);
    }
    const localeNumbers = applySessionFilters._fmt;
    const tally = countLabel.dataset.resultTemplate
      .replace('{count}', localeNumbers.format(count)).replace('{total}', localeNumbers.format(rows.length));
    if (countLabel.textContent !== tally) countLabel.textContent = tally;
  }
}
// One handler per filter group; all persist and re-apply the combined filter.
function ccuSetActive(btn) {
  var group = btn.parentNode;
  if (!group) { return; }
  group.querySelectorAll('.sess-filter-btn').forEach(function(b) { b.classList.remove('active'); });
  btn.classList.add('active');
}
function sessionFilter(btn) {
  if (!btn) { return; }
  ccuSetActive(btn);
  var val = btn.getAttribute('data-mode');
  try { localStorage.setItem('ccu.sessionFilter', val); } catch (e) {}
  ccuUpdateSessionFilterState({ mode: val });
  applySessionFilters();
}
function sessionRole(btn) {
  if (!btn) { return; }
  ccuSetActive(btn);
  var val = btn.getAttribute('data-role');
  try { localStorage.setItem('ccu.sessionRole', val); } catch (e) {}
  ccuUpdateSessionFilterState({ role: val });
  applySessionFilters();
}
function sessionSignal(btn) {
  if (!btn) { return; }
  ccuSetActive(btn);
  var val = btn.getAttribute('data-signal');
  try { localStorage.setItem('ccu.sessionSignal', val); } catch (e) {}
  ccuUpdateSessionFilterState({ signal: val, hasSubagents: document.querySelector('[data-session-subagents]').checked });
  applySessionFilters();
}
function sessionModel(sel) {
  if (!sel) { return; }
  try { localStorage.setItem('ccu.sessionModel', sel.value); } catch (e) {}
  ccuUpdateSessionFilterState({ model: sel.value });
  applySessionFilters();
}
function ccuGetLocalUiPreference(key) {
  try { return localStorage.getItem(key); } catch (e) { return null; }
}
function restoreSessionFilterButton(attribute, value) {
  if (typeof value !== 'string') { return; }
  var button = Array.from(document.querySelectorAll('.sess-filter-btn[' + attribute + ']'))
    .find(function(item) { return item.getAttribute(attribute) === value; });
  if (button) { ccuSetActive(button); }
}
function restoreSessionFilter() {
  try {
    var state = ccuReadUiState();
    var savedFilters = state.sessionFilters || {};
    const search = document.querySelector('[data-session-search]');
    if (search) search.value = __ccuSessionQuery;
    const subagents = document.querySelector('[data-session-subagents]');
    const signal = savedFilters.signal || ccuGetLocalUiPreference('ccu.sessionSignal');
    if (subagents) subagents.checked = savedFilters.hasSubagents === true ||
      (subagents.dataset.signal === 'subagent' && signal === 'subagent');
    const sort = document.querySelector('[data-session-sort]');
    if (sort && isSessionSort(savedFilters.sort)) sort.value = savedFilters.sort;
    restoreSessionFilterButton('data-mode', savedFilters.mode || ccuGetLocalUiPreference('ccu.sessionFilter'));
    restoreSessionFilterButton('data-role', savedFilters.role || ccuGetLocalUiPreference('ccu.sessionRole'));
    restoreSessionFilterButton('data-signal', signal);
    var colsPref = typeof savedFilters.compact === 'boolean'
      ? (savedFilters.compact ? '1' : '0') : ccuGetLocalUiPreference('ccu.sessionColsCompact');
    var list = document.getElementById('sessionList');
    var colBtn = document.querySelector('[data-session-cols-toggle]');
    if (list && colBtn) {
      var wantCompact = colsPref === '1' || (colsPref === null && typeof window !== 'undefined' && window.innerWidth <= 1100);
      list.classList.toggle('session-cols-compact', wantCompact);
      colBtn.classList.toggle('active', wantCompact);
      colBtn.setAttribute('aria-pressed', wantCompact ? 'true' : 'false');
      var lbl = wantCompact ? colBtn.getAttribute('data-label-all') : colBtn.getAttribute('data-label-compact');
      if (lbl) { colBtn.textContent = lbl; }
    }
    var model = savedFilters.model || ccuGetLocalUiPreference('ccu.sessionModel') || null;
    if (model) {
      var ms = document.querySelector('.sess-model-select');
      if (ms) {
        for (var i = 0; i < ms.options.length; i++) {
          if (ms.options[i].value === model) { ms.value = model; break; }
        }
      }
    }
  } catch (e) {}
  applySessionFilters();
}

function attrSetScope(kind) {
  document.querySelectorAll('.attr-tab').forEach(function(b) {
    b.classList.toggle('active', b.getAttribute('data-kind') === kind);
  });
  var sessSel = document.getElementById('attrTargetSession');
  var projSel = document.getElementById('attrTargetProject');
  if (sessSel) { sessSel.style.display = kind === 'session' ? '' : 'none'; }
  if (projSel) { projSel.style.display = kind === 'project' ? '' : 'none'; }
  requestAttribution();
}

function requestAttribution() {
  var active = document.querySelector('.attr-tab.active');
  if (!active) { return; }
  var kind = active.getAttribute('data-kind');
  var scope = { kind: kind };
  if (kind === 'session') {
    var sessSel = document.getElementById('attrTargetSession');
    if (!sessSel || !sessSel.value) { return; }
    scope.sessionId = sessSel.value;
  } else if (kind === 'project') {
    var projSel = document.getElementById('attrTargetProject');
    if (!projSel || !projSel.value) { return; }
    scope.projectPath = projSel.value;
  }
  vscode.postMessage({ command: 'getAttribution', scope: scope });
}

function toggleProjectGroup(groupId) {
  var groupRow = document.querySelector('.project-group-row[data-group="' + groupId + '"]');
  var childRows = document.querySelectorAll('.project-child-row[data-group="' + groupId + '"]');
  var toggle = groupRow ? groupRow.querySelector('.group-toggle') : null;
  var expanded = toggle && toggle.classList.contains('expanded');
  childRows.forEach(function(r) {
    r.style.display = expanded ? 'none' : 'table-row';
  });
  if (toggle) {
    toggle.classList.toggle('expanded', !expanded);
    toggle.setAttribute('aria-expanded', expanded ? 'false' : 'true');
  }
}

// Sort a table by a column key. Rows with class "sort-child" travel with the
// preceding "sort-row" (used for expandable project groups).
function ccuTableRowGroups(tbody) {
  var allRows = Array.prototype.slice.call(tbody.children);

  var units = [];
  var current = null;
  allRows.forEach(function(row) {
    if ((row.classList.contains('sort-child') || row.hasAttribute('data-sort-child')) && current) {
      current.rows.push(row);
    } else {
      current = { lead: row, rows: [row] };
      units.push(current);
    }
  });

  return units;
}
function sortTable(table, key, th, restoring) {
  var tbody = table.querySelector('tbody');
  if (!tbody) { return; }
  var units = ccuTableRowGroups(tbody);
  // First click on a column sorts descending; clicking again flips direction.
  var ascending = th.getAttribute('data-sortdir') === 'desc';

  table.querySelectorAll('th.sortable').forEach(function(h) {
    h.removeAttribute('data-sortdir');
    h.classList.remove('sorted-asc', 'sorted-desc');
    h.setAttribute('aria-sort', 'none');
  });
  th.setAttribute('data-sortdir', ascending ? 'asc' : 'desc');
  th.classList.add(ascending ? 'sorted-asc' : 'sorted-desc');
  th.setAttribute('aria-sort', ascending ? 'ascending' : 'descending');

  var keyed = units.map(function(u) {
    var v = u.lead.getAttribute('data-sort-' + key);
    if (v === null) { v = ''; }
    var n = v === '' ? NaN : parseFloat(v);
    return { unit: u, str: String(v), num: n, isNum: v !== '' && !isNaN(n) };
  });
  keyed.sort(function(a, b) {
    var cmp = a.isNum && b.isNum ? a.num - b.num : a.str.localeCompare(b.str);
    return ascending ? cmp : -cmp;
  });

  var fragment = document.createDocumentFragment();
  keyed.forEach(function(item) {
    item.unit.rows.forEach(function(r) { fragment.appendChild(r); });
  });
  tbody.appendChild(fragment);

  if (!restoring) {
    if (table.closest('#sessionList')) {
      const sort = document.querySelector('[data-session-sort]');
      var candidate = key === 'time' && !ascending ? 'recent'
        : key === 'cost' ? (ascending ? 'cost-low' : 'cost-high')
        : (key === 'processed' || key === 'tokens') ? (ascending ? 'tokens-low' : 'tokens-high')
        : undefined;
      var mappedSort = candidate && sort && Array.from(sort.options).some(function(o) { return o.value === candidate; })
        ? candidate
        : undefined;
      ccuUpdateSessionFilterState({ sort: mappedSort });
      if (sort) sort.value = mappedSort || '';
    }
    var sorts = ccuReadUiState().tableSorts || {};
    sorts[ccuElementStateKey(table, 'table')] = { key: key, direction: ascending ? 'asc' : 'desc' };
    ccuWriteUiState('tableSorts', sorts);
  }
}
function initializeSortableHeaders(root) {
  var scope = root || document;
  scope.querySelectorAll('th.sortable').forEach(function(header) {
    header.setAttribute('tabindex', '0');
    if (!header.hasAttribute('aria-sort')) { header.setAttribute('aria-sort', 'none'); }
  });
}
function restoreTableSorts(root) {
  var scope = root || document;
  initializeSortableHeaders(scope);
  var sorts = ccuReadUiState().tableSorts || {};
  if (!Object.keys(sorts).length) return;
  scope.querySelectorAll('table.sortable-table').forEach(function(table) {
    var saved = sorts[ccuElementStateKey(table, 'table')];
    if (!saved) { return; }
    var th = table.querySelector('th.sortable[data-sortkey="' + saved.key + '"]');
    if (!th) { return; }
    th.setAttribute('data-sortdir', saved.direction === 'asc' ? 'desc' : 'asc');
    sortTable(table, saved.key, th, true);
  });
}

function showTab(tabName, restoring, preserveAchievementDetails) {
  const route = resolveDashboardRoute(tabName);
  if (!route) return;
  tabName = route.tab;
  const selectedTab = document.getElementById('tab-' + tabName);
  const selectedContent = document.getElementById(tabName);
  if (!selectedTab || !selectedContent) {
    if (!restoring && tabName === 'settings') {
      vscode.postMessage({ command: 'openTab', tab: 'settings', documentId: __ccuDocumentId });
    }
    return;
  }

  const rangeChanged = route.timeRange && route.timeRange !== __ccuTimeRange;
  const workspaceChanged = route.subTab && route.subTab !== __ccuWorkspaceTab && ccuProviderName() === 'claude';
  if (rangeChanged) {
    __ccuTimeRange = route.timeRange;
    ccuSetCustomRangeOpen(false);
    ccuUpdateRangeControls();
  }
  if (workspaceChanged) __ccuWorkspaceTab = route.subTab;
  if (!restoring && !rangeChanged && !workspaceChanged && selectedContent.classList.contains('active')) return;
  if (rangeChanged || workspaceChanged) selectedContent.setAttribute('data-panel-hydrated', 'false');
  if (!restoring && tabName !== 'settings') __ccuPortabilityStatus = null;

  if (!restoring) {
    flushScrollPosition();
    saveScrollPosition();
  }
  document.querySelectorAll('.tabs [role="tab"]').forEach(function(tab) {
    const selected = tab === selectedTab;
    tab.classList.toggle('active', selected);
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected || (tabName === 'settings' && tab.id === 'tab-overview') ? 0 : -1;
  });
  const timeRange = document.getElementById('dashboard-time-range');
  if (timeRange) timeRange.hidden = tabName === 'settings' || tabName === 'achievements';
  const settings = document.getElementById('tab-settings');
  if (settings) {
    settings.classList.toggle('active', tabName === 'settings');
    settings.setAttribute('aria-pressed', String(tabName === 'settings'));
  }
  document.querySelectorAll('.tab-content').forEach(function(panel) {
    const selected = panel === selectedContent;
    panel.classList.toggle('active', selected);
    panel.hidden = !selected;
  });
  if (tabName === 'workspaces') {
    selectedContent.querySelectorAll('[data-project-matrix]').forEach(function(root) {
      ccuApplyProjectMatrixState(root, ccuProjectMatrixState(root));
    });
  }
  if (restoring) return;
  if (!preserveAchievementDetails) {
    clearPersistedDetails();
    ccuWriteUiState('achievementStatisticsReturn', undefined);
    restoreAchievementStatisticsReturn();
  }
  ccuSaveNavigationState(tabName);
  const needsHydration = selectedContent.getAttribute('data-panel-hydrated') === 'false';
  if (needsHydration && !selectedContent.innerHTML.trim()) {
    selectedContent.innerHTML = '<div class="loading" role="status"><div class="spinner"></div></div>';
  }
  vscode.postMessage({ command: 'tabChanged', tab: tabName, needsHydration,
    timeRange: __ccuTimeRange, workspaceTab: __ccuWorkspaceTab, documentId: __ccuDocumentId });
  if (!needsHydration) {
    var savedPositions = ccuReadUiState().scrollPositions || {};
    var savedY = savedPositions[ccuScrollStateKey()];
    window.scrollTo(0, typeof savedY === 'number' ? savedY : 0);
  }
  if (tabName === 'settings' && !needsHydration) requestLocalDataInventory();
}

// The dashboard views use the same roving-tabindex keyboard contract as the
// provider selector. A single-line scroll strip keeps the focused destination
// visible at narrow widths without turning translated labels vertical.
document.addEventListener('keydown', function(event) {
  var tab = event.target && event.target.closest
    ? event.target.closest('.tabs [role="tab"][data-dashboard-tab]')
    : null;
  if (!tab || ['ArrowLeft', 'ArrowRight', 'Home', 'End'].indexOf(event.key) === -1) { return; }
  var tablist = tab.closest('.tabs[role="tablist"]');
  if (!tablist) { return; }
  var items = Array.prototype.slice.call(
    tablist.querySelectorAll('[role="tab"][data-dashboard-tab]'),
  );
  var index = items.indexOf(tab);
  if (index === -1 || items.length === 0) { return; }
  if (event.key === 'Home') { index = 0; }
  else if (event.key === 'End') { index = items.length - 1; }
  else { index = (index + (event.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length; }
  event.preventDefault();
  var next = items[index];
  next.focus();
  if (next.scrollIntoView) { next.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  showTab(next.getAttribute('data-dashboard-tab'));
});

function claudeDrilldownStateKey(detailRow, kind) {
  const tab = detailRow && detailRow.closest ? detailRow.closest('.tab-content') : null;
  return ccuProviderName() + ':' + (tab ? ccuUiRouteKey(tab.id) : kind) + ':' + kind;
}

function persistClaudeDrilldown(detailRow, kind, date) {
  if (!detailRow) { return; }
  const details = ccuReadUiState().claudeDrilldownDetails || {};
  const key = claudeDrilldownStateKey(detailRow, kind);
  if (date) { details[key] = date; } else { delete details[key]; }
  ccuWriteUiState('claudeDrilldownDetails', details);
}

function restoreClaudeDrilldownDetails() {
  try {
    const saved = ccuReadUiState().claudeDrilldownDetails || {};
    document.querySelectorAll('.hourly-detail-row:not([data-codex-hourly-detail-row])').forEach(function(row) {
      const date = row.getAttribute('data-date');
      if (date && saved[claudeDrilldownStateKey(row, 'hourly')] === date) {
        toggleHourlyDetail(date, true);
      }
    });
    document.querySelectorAll('.monthly-detail-row').forEach(function(row) {
      const date = row.getAttribute('data-date');
      if (date && saved[claudeDrilldownStateKey(row, 'monthly')] === date) {
        toggleMonthlyDetail(date, true);
      }
    });
    restoreClaudeAllTimeHourlyDetails(document);
  } catch (e) {}
}

function restoreClaudeAllTimeHourlyDetails(root) {
  try {
    const scope = root || document;
    const saved = ccuReadUiState().claudeDrilldownDetails || {};
    scope.querySelectorAll('[data-claude-alltime-hourly-detail-row]').forEach(function(row) {
      const date = row.getAttribute('data-date');
      if (date && saved[claudeDrilldownStateKey(row, 'hourly')] === date) {
        toggleClaudeAllTimeHourlyDetail(date, row, true);
      }
    });
  } catch (e) {}
}

function installMaterializedClaudeHourlyDetail(container, date) {
  if (!container || !Object.prototype.hasOwnProperty.call(__claudeLast30HoursByDay, date)) {
    return false;
  }
  container.innerHTML = renderHourlyData(__claudeLast30HoursByDay[date], date);
  container.dataset.loaded = 'true';
  restoreChartMetrics(container);
  initializeChartDrilldowns(container);
  initializeStatusRegions(container);
  return true;
}

function toggleHourlyDetail(date, restoring) {
  try {
    const detailRow = document.querySelector('.hourly-detail-row[data-date="' + date + '"]');
    const button = document.querySelector('.daily-row[data-date="' + date + '"] .detail-button');
    const container = document.getElementById('hourly-detail-' + date);
    const chartBar = document.querySelector(
      '.tab-content.active .hc-col[data-date="' + date + '"] .chart-bar.clickable, ' +
      '.tab-content.active .chart-bar-container[data-date="' + date + '"] .chart-bar.clickable',
    );

    if (detailRow && button && container) {
      const isExpanded = detailRow.style.display !== 'none' && detailRow.style.display !== '';

      if (!isExpanded) {
        // First, close all other expanded details
        closeAllHourlyDetails();

        // Show detail for this date
        detailRow.style.display = 'table-row';
        button.classList.add('expanded');
        setChartDrilldownExpanded('hourly-detail-' + date, true);

        // Update chart bar selection state
        if (chartBar) {
          chartBar.classList.add('selected');
        }
        persistClaudeDrilldown(detailRow, 'hourly', date);

        // Materialize from the bounded rolling-hour DTO already embedded in
        // this Webview. Expanding a day must never ask the host to regroup all
        // loaded Claude records or touch JSONL.
        if (!container.dataset.loaded) {
          installMaterializedClaudeHourlyDetail(container, date);
        }

        // Scroll the newly-revealed detail into view — clicking a bar at the
        // top of the tab otherwise expands a detail far down the table that
        // the user never notices.
        if (!restoring) {
          try { detailRow.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
        }
      } else {
        // Hide detail
        detailRow.style.display = 'none';
        button.classList.remove('expanded');
        setChartDrilldownExpanded('hourly-detail-' + date, false);

        // Update chart bar selection state
        if (chartBar) {
          chartBar.classList.remove('selected');
        }
        persistClaudeDrilldown(detailRow, 'hourly', '');
      }

    } else {
      console.error("Could not find required elements for date:", date);
    }
  } catch (error) {
    console.error("Error in toggleHourlyDetail:", error);
  }
}

function claudeAllTimeHourlyElements(date, source) {
  const sourceScope = source && source.closest
    ? source.closest('[data-claude-alltime-daily]')
    : null;
  const searchScope = sourceScope || document.querySelector('#overview [data-claude-alltime-daily]');
  if (!searchScope) { return {}; }
  const detailRow = searchScope.querySelector(
    '[data-claude-alltime-hourly-detail-row][data-date="' + date + '"]',
  );
  return {
    detailRow: detailRow,
    button: searchScope.querySelector(
      '[data-claude-alltime-hourly-toggle][data-date="' + date + '"]',
    ),
    container: detailRow
      ? detailRow.querySelector('.hourly-detail-container[id]')
      : null,
    chartBar: searchScope.querySelector(
      '.hc-col[data-date="' + date + '"] .chart-bar.clickable',
    ),
  };
}

function toggleClaudeAllTimeHourlyDetail(date, source, restoring) {
  try {
    const elements = claudeAllTimeHourlyElements(date, source);
    const detailRow = elements.detailRow;
    const button = elements.button;
    const container = elements.container;
    const chartBar = elements.chartBar;
    if (!detailRow || !button || !container) { return; }
    const isExpanded = detailRow.style.display !== 'none' && detailRow.style.display !== '';
    if (!isExpanded) {
      closeAllHourlyDetails();
      detailRow.style.display = 'table-row';
      button.classList.add('expanded');
      setChartDrilldownExpanded('claude-alltime-hourly-detail-' + date, true);
      if (chartBar) { chartBar.classList.add('selected'); }
      persistClaudeDrilldown(detailRow, 'hourly', date);
      if (!container.dataset.loaded) {
        installMaterializedClaudeHourlyDetail(container, date);
      }
      if (!restoring) {
        try { detailRow.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
      }
    } else {
      detailRow.style.display = 'none';
      button.classList.remove('expanded');
      setChartDrilldownExpanded('claude-alltime-hourly-detail-' + date, false);
      if (chartBar) { chartBar.classList.remove('selected'); }
      persistClaudeDrilldown(detailRow, 'hourly', '');
    }
  } catch (error) {
    console.error('Error in toggleClaudeAllTimeHourlyDetail:', error);
  }
}

function codexHourlyDetailElements(date, source) {
  const sourceScope = source && source.closest
    ? source.closest('[data-codex-alltime-daily], [data-codex-last30-daily]')
    : null;
  const activeTab = document.querySelector('.tab-content.active');
  const searchScope = sourceScope || activeTab || document;
  const detailRow = searchScope.querySelector(
    '[data-codex-hourly-detail-row][data-date="' + date + '"]',
  );
  const scope = sourceScope || (detailRow && detailRow.closest
    ? detailRow.closest('[data-codex-alltime-daily], [data-codex-last30-daily], .tab-content')
    : searchScope);
  const container = detailRow
    ? detailRow.querySelector('.hourly-detail-container[id]')
    : null;
  return {
    detailRow: detailRow,
    button: scope ? scope.querySelector('[data-codex-hourly-toggle][data-date="' + date + '"]') : null,
    chartBar: scope ? scope.querySelector('.hc-col[data-date="' + date + '"] .chart-bar') : null,
    scope: scope,
    controls: container ? container.id : '',
  };
}

function codexHourlyDetailStateKey(detailRow) {
  const tab = detailRow && detailRow.closest ? detailRow.closest('.tab-content') : null;
  return 'codex:' + (tab ? ccuUiRouteKey(tab.id) : 'month');
}

function persistCodexHourlyDetail(detailRow, date) {
  if (!detailRow) { return; }
  const details = ccuReadUiState().codexHourlyDetails || {};
  const key = codexHourlyDetailStateKey(detailRow);
  if (date) { details[key] = date; } else { delete details[key]; }
  ccuWriteUiState('codexHourlyDetails', details);
}

function closeAllCodexHourlyDetails(scope) {
  const root = scope || document;
  root.querySelectorAll('[data-codex-hourly-detail-row]').forEach(function(row) {
    row.style.display = 'none';
  });
  root.querySelectorAll('[data-codex-hourly-toggle]').forEach(function(button) {
    button.classList.remove('expanded');
    button.setAttribute('aria-expanded', 'false');
  });
  root.querySelectorAll('.chart-bar.selected').forEach(function(bar) {
    bar.classList.remove('selected');
  });
  root.querySelectorAll(
    '[aria-controls^="codex-hourly-detail-"], [aria-controls^="codex-alltime-hourly-detail-"]',
  ).forEach(function(control) {
    control.setAttribute('aria-expanded', 'false');
  });
}

function setCodexHourlyDetail(date, expanded, restoring, source) {
  const elements = codexHourlyDetailElements(date, source);
  if (!elements.detailRow || !elements.button || !elements.controls) { return false; }
  if (expanded) {
    closeAllCodexHourlyDetails(elements.scope);
    elements.detailRow.style.display = 'table-row';
    elements.button.classList.add('expanded');
    elements.button.setAttribute('aria-expanded', 'true');
    setChartDrilldownExpanded(elements.controls, true);
    if (elements.chartBar) { elements.chartBar.classList.add('selected'); }
    persistCodexHourlyDetail(elements.detailRow, date);
    if (!restoring) {
      try { elements.detailRow.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
    }
  } else {
    elements.detailRow.style.display = 'none';
    elements.button.classList.remove('expanded');
    elements.button.setAttribute('aria-expanded', 'false');
    setChartDrilldownExpanded(elements.controls, false);
    if (elements.chartBar) { elements.chartBar.classList.remove('selected'); }
    persistCodexHourlyDetail(elements.detailRow, '');
  }
  return true;
}

function toggleCodexHourlyDetail(date, source) {
  try {
    const elements = codexHourlyDetailElements(date, source);
    if (!elements.detailRow || !elements.button) { return; }
    setCodexHourlyDetail(
      date,
      elements.button.getAttribute('aria-expanded') !== 'true',
      false,
      source,
    );
  } catch (error) {
    console.error('Error in toggleCodexHourlyDetail:', error);
  }
}

function restoreCodexHourlyDetails() {
  try {
    const saved = ccuReadUiState().codexHourlyDetails || {};
    document.querySelectorAll('[data-codex-hourly-detail-row]').forEach(function(row) {
      const date = row.getAttribute('data-date');
      if (date && saved[codexHourlyDetailStateKey(row)] === date) {
        setCodexHourlyDetail(date, true, true, row);
      }
    });
  } catch (e) {}
}

function closeAllHourlyDetails() {
  // Close all expanded detail rows
  const allDetailRows = document.querySelectorAll('.hourly-detail-row');
  const allButtons = document.querySelectorAll('.detail-button.expanded');
  const allChartBars = document.querySelectorAll('.chart-bar.selected');

  allDetailRows.forEach(function(row) {
    row.style.display = 'none';
  });

  allButtons.forEach(function(btn) {
    btn.classList.remove('expanded');
    btn.setAttribute('aria-expanded', 'false');
  });

  allChartBars.forEach(function(bar) {
    bar.classList.remove('selected');
  });
  document.querySelectorAll('[aria-controls^="hourly-detail-"]').forEach(function(control) {
    control.setAttribute('aria-expanded', 'false');
  });
  document.querySelectorAll('[aria-controls^="claude-alltime-hourly-detail-"]').forEach(function(control) {
    control.setAttribute('aria-expanded', 'false');
  });

}

function toggleMonthlyDetail(monthDate, restoring) {
  try {
    const detailRow = document.querySelector('.monthly-detail-row[data-date="' + monthDate + '"]');
    const button = document.querySelector('.daily-row[data-date="' + monthDate + '"] .detail-button');
    const container = document.getElementById('monthly-detail-' + monthDate);
    const chartBar = document.querySelector(
      '.tab-content.active .hc-col[data-date="' + monthDate + '"] .chart-bar.clickable, ' +
      '.tab-content.active .chart-bar-container[data-date="' + monthDate + '"] .chart-bar.clickable',
    );

    if (detailRow && button && container) {
      const isExpanded = detailRow.style.display !== 'none' && detailRow.style.display !== '';

      if (!isExpanded) {
        // First, close all other expanded details
        closeAllMonthlyDetails();

        // Show detail for this month
        detailRow.style.display = 'table-row';
        button.classList.add('expanded');
        setChartDrilldownExpanded('monthly-detail-' + monthDate, true);

        // Update chart bar selection state
        if (chartBar) {
          chartBar.classList.add('selected');
        }
        persistClaudeDrilldown(detailRow, 'monthly', monthDate);

        // Request monthly data if not loaded
        if (container.dataset.loaded !== 'true' && container.dataset.loaded !== 'pending') {
          container.dataset.loaded = 'pending';
          vscode.postMessage({ command: 'getDailyData', month: monthDate, provider: ccuProviderName() });
          setTimeout(function() {
            if (container.dataset.loaded === 'pending') { delete container.dataset.loaded; }
          }, 12000);
        }

        // Scroll the newly-revealed detail into view (see toggleHourlyDetail).
        if (!restoring) {
          try { detailRow.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
        }
      } else {
        // Hide detail
        detailRow.style.display = 'none';
        button.classList.remove('expanded');
        setChartDrilldownExpanded('monthly-detail-' + monthDate, false);

        // Update chart bar selection state
        if (chartBar) {
          chartBar.classList.remove('selected');
        }
        persistClaudeDrilldown(detailRow, 'monthly', '');
      }

    } else {
      console.error("Could not find required elements for month:", monthDate);
    }
  } catch (error) {
    console.error("Error in toggleMonthlyDetail:", error);
  }
}

function closeAllMonthlyDetails() {
  // Close all expanded monthly detail rows
  const allDetailRows = document.querySelectorAll('.monthly-detail-row');
  const allButtons = document.querySelectorAll('[aria-controls^="monthly-detail-"].detail-button.expanded');
  const allChartBars = document.querySelectorAll('[aria-controls^="monthly-detail-"].chart-bar.selected');

  allDetailRows.forEach(function(row) {
    row.style.display = 'none';
  });

  allButtons.forEach(function(btn) {
    btn.classList.remove('expanded');
    btn.setAttribute('aria-expanded', 'false');
  });

  allChartBars.forEach(function(bar) {
    bar.classList.remove('selected');
  });
  document.querySelectorAll('[aria-controls^="monthly-detail-"]').forEach(function(control) {
    control.setAttribute('aria-expanded', 'false');
  });

}

function updateHourlyChart(date, metric) {
  const container = document.getElementById('hourly-detail-' + date);
  if (!container) return;

  // Update active tab
  const tabs = container.querySelectorAll('.chart-tab');
  tabs.forEach(function(tab) {
    if (tab.dataset.metric === metric) {
      tab.classList.add('active');
    } else {
      tab.classList.remove('active');
    }
  });

  // Re-render chart
  const chartContainer = document.getElementById('hourly-chart-' + date);
  const hourlyData = window['hourlyData_' + date];
  if (hourlyData && chartContainer) {
    chartContainer.innerHTML = renderHourlyChart(hourlyData, metric);
  }
}

// Sync chart bar selection state
function syncChartBarSelection(date, isSelected) {
  const chartBar = document.querySelector('.chart-bar-container[data-date="' + date + '"] .chart-bar');
  if (chartBar) {
    if (isSelected) {
      chartBar.classList.add('selected');
    } else {
      chartBar.classList.remove('selected');
    }
  }
}

// Make functions available globally
window.refresh = refresh;
window.openSettings = openSettings;
window.refreshPricing = refreshPricing;
window.refreshClaudeQuota = refreshClaudeQuota;
window.getAdvice = getAdvice;
window.sendOptimizer = sendOptimizer;
window.toggleProjectGroup = toggleProjectGroup;
window.sortTable = sortTable;
window.dismissQuotaWarn = dismissQuotaWarn;
window.toggleSessionDetails = toggleSessionDetails;
window.attrSetScope = attrSetScope;
window.requestAttribution = requestAttribution;
window.showTab = showTab;
window.toggleHourlyDetail = toggleHourlyDetail;
window.toggleMonthlyDetail = toggleMonthlyDetail;
window.updateHourlyChart = updateHourlyChart;
window.syncChartBarSelection = syncChartBarSelection;
window.closeAllHourlyDetails = closeAllHourlyDetails;
window.closeAllMonthlyDetails = closeAllMonthlyDetails;

document.addEventListener('change', function(event) {
  var input = event.target && event.target.closest
    ? event.target.closest('[data-advice-consent-kind][data-provider]')
    : null;
  if (!input) { return; }
  var provider = input.getAttribute('data-provider');
  if (provider !== 'claude' && provider !== 'codex' && provider !== 'optimizer') { return; }
  var elements = adviceConsentElements(provider);
  if (!elements.aggregate || !elements.prompt) { return; }
  if (!elements.aggregate.checked) { elements.prompt.checked = false; }
  adviceSyncConsentControls(provider);
  adviceInvalidateAndClearPreview(provider);
  vscode.postMessage({ command: 'discardAdviceSnapshot', provider: provider });
  adviceSetConsentPending(provider, true);
  vscode.postMessage({
    command: 'updateAdviceConsent',
    provider: provider,
    aggregateConsent: elements.aggregate.checked ? 'explicit' : 'not-granted',
    promptSampleConsent: elements.prompt.checked ? 'explicit' : 'not-granted',
  });
});

document.addEventListener('input', function(event) {
  var target = event.target;
  if (!target || target.id !== 'optDraft') { return; }
  var preview = document.getElementById('optPreview');
  if (preview && preview.getAttribute('data-snapshot-id')) {
    preview.style.display = 'none';
    preview.removeAttribute('data-snapshot-id');
    vscode.postMessage({ command: 'discardOptimizerRequest' });
  }
});

document.addEventListener('click', function(event) {
  var action = event.target && event.target.closest
    ? event.target.closest('[data-advice-action][data-provider]')
    : null;
  if (!action) { return; }
  var provider = action.getAttribute('data-provider');
  if (provider !== 'claude' && provider !== 'codex' && provider !== 'optimizer') { return; }
  if (action.getAttribute('data-advice-action') === 'preview') {
    event.preventDefault();
    var elements = adviceConsentElements(provider);
    if (!elements.aggregate || !elements.prompt || !elements.aggregate.checked) { return; }
    adviceCancelPendingPreviewValidation(provider);
    action.disabled = true;
    if (elements.consentStatus) { elements.consentStatus.textContent = ''; }
    vscode.postMessage({
      command: 'prepareAdviceSnapshot',
      provider: provider,
      aggregateConsent: 'explicit',
      promptSampleConsent: elements.prompt.checked ? 'explicit' : 'not-granted',
    });
    return;
  }
  if (action.getAttribute('data-advice-action') === 'send') {
    event.preventDefault();
    var sendElements = adviceConsentElements(provider);
    var snapshotId = sendElements.preview
      ? sendElements.preview.getAttribute('data-snapshot-id')
      : null;
    if (!snapshotId || !/^snapshot-[a-f0-9]{24}$/.test(snapshotId)) { return; }
    action.disabled = true;
    action.textContent = __adviceCopy.sendingPreparedRequest;
    if (sendElements.consentStatus) {
      sendElements.consentStatus.textContent = __adviceCopy.sendingPreparedRequest;
    }
    vscode.postMessage({
      command: 'sendAdviceSnapshot',
      provider: provider,
      snapshotId: snapshotId,
    });
    return;
  }
  if (action.getAttribute('data-advice-action') === 'feedback') {
    event.preventDefault();
    var root = adviceRoot(provider);
    if (!root) { return; }
    var recommendationId = action.getAttribute('data-recommendation-id');
    root.querySelectorAll('[data-advice-action="feedback"]').forEach(function(button) {
      if (button.getAttribute('data-recommendation-id') !== recommendationId) { return; }
      button.disabled = true;
    });
    root.querySelectorAll('[data-advice-feedback-status]').forEach(function(status) {
      if (
        status.getAttribute('data-advice-id') === action.getAttribute('data-advice-id') &&
        status.getAttribute('data-recommendation-id') === recommendationId
      ) {
        status.textContent = '';
      }
    });
    vscode.postMessage({
      command: 'recordAdviceFeedback',
      provider: provider,
      adviceId: action.getAttribute('data-advice-id'),
      recommendationId: recommendationId,
      kind: action.getAttribute('data-feedback-kind'),
    });
    return;
  }
  if (action.getAttribute('data-advice-action') === 'snooze') {
    event.preventDefault();
    action.disabled = true;
    vscode.postMessage({
      command: 'snoozeAdvice',
      provider: provider,
      adviceId: action.getAttribute('data-advice-id'),
      recommendationId: action.getAttribute('data-recommendation-id'),
      mode: action.getAttribute('data-snooze-mode') === 'resume' ? 'resume' : 'snooze',
    });
    return;
  }
  if (action.getAttribute('data-advice-action') === 'clear') {
    event.preventDefault();
    action.disabled = true;
    adviceInvalidateAllPreviews();
    vscode.postMessage({ command: 'clearAdviceLocalData' });
  }
});

var __achievementNoticeTimer = null;
function ccuDismissAchievementNotice() {
  if (__achievementNoticeTimer) clearTimeout(__achievementNoticeTimer);
  __achievementNoticeTimer = null;
  var notice = document.getElementById('ccuAchievementUnlockNotice');
  if (notice) notice.remove();
}
function ccuShowAchievementNotice(message) {
  var preference = document.getElementById('set_showAchievementNotices');
  if (!__achievementNoticesEnabled || (preference && !preference.checked)) return;
  if (document.hidden || !document.hasFocus()) return;
  var previous = document.getElementById('ccuAchievementUnlockNotice');
  if (previous) previous.remove();
  if (__achievementNoticeTimer) clearTimeout(__achievementNoticeTimer);
  if (typeof message.text !== 'string' || message.text.length > 240) return;
  var root = document.createElement('div');
  root.id = 'ccuAchievementUnlockNotice';
  root.className = 'achievement-unlock-notice';
  root.setAttribute('role', 'status');
  root.setAttribute('aria-live', 'polite');
  if (typeof message.iconFile === 'string' &&
      /^[a-z0-9-]+\.png$/.test(message.iconFile)) {
    var galleryIcon = document.querySelector('img[data-achievement-artwork="' + message.iconFile + '"]');
    var resolvedSrc = '';
    if (galleryIcon && galleryIcon.src) {
      resolvedSrc = galleryIcon.src;
    } else if (
      typeof message.iconSrc === 'string' &&
      (message.iconSrc.indexOf('data:image/png;base64,') === 0 ||
        (__achievementArtworkBaseUri && message.iconSrc.indexOf(__achievementArtworkBaseUri) === 0))
    ) {
      resolvedSrc = message.iconSrc;
    } else if (__achievementArtworkBaseUri) {
      resolvedSrc = __achievementArtworkBaseUri + message.iconFile;
    }
    if (resolvedSrc) {
      var icon = document.createElement('img');
      icon.src = resolvedSrc;
      icon.alt = '';
      root.appendChild(icon);
    }
  }
  var label = document.createElement('span');
  label.textContent = message.text;
  root.appendChild(label);
  var close = document.createElement('button');
  close.type = 'button';
  close.setAttribute('aria-label', __achievementDismissLabel);
  close.textContent = '×';
  close.addEventListener('click', ccuDismissAchievementNotice);
  root.appendChild(close);
  document.body.appendChild(root);
  var hovering = false;
  function scheduleDismiss() {
    if (__achievementNoticeTimer) clearTimeout(__achievementNoticeTimer);
    if (hovering || root.contains(document.activeElement)) return;
    __achievementNoticeTimer = setTimeout(function() { root.remove(); }, 6000);
  }
  root.addEventListener('pointerenter', function() { hovering = true; scheduleDismiss(); });
  root.addEventListener('pointerleave', function() { hovering = false; scheduleDismiss(); });
  root.addEventListener('focusin', scheduleDismiss);
  root.addEventListener('focusout', function(event) {
    if (!root.contains(event.relatedTarget) && !hovering) {
      if (__achievementNoticeTimer) clearTimeout(__achievementNoticeTimer);
      __achievementNoticeTimer = setTimeout(function() { root.remove(); }, 6000);
    }
  });
  scheduleDismiss();
  if (typeof message.noticeId === 'string' && /^[a-f0-9]{48}$/.test(message.noticeId)) {
    vscode.postMessage({ command: 'achievementNoticeAck', noticeId: message.noticeId });
  }
}
window.addEventListener('blur', ccuDismissAchievementNotice);
document.addEventListener('visibilitychange', function() { if (document.hidden) ccuDismissAchievementNotice(); });

// Handle messages from extension
window.addEventListener('message', async function(event) {
  const message = event.data;
  if (!message) return;
  if (message.command === 'openTab') {
    showTab(message.tab ?? message.tabName);
    return;
  }

  if (message.command === 'achievementCalibrationState') {
    if (message.documentId !== __ccuDocumentId || typeof message.pending !== 'boolean' || typeof message.failed !== 'boolean') { return; }
    var calibrationButton = document.getElementById('achievementRecalibrate');
    var calibrationStatus = document.getElementById('achievementCalibrationStatus');
    if (calibrationButton) {
      calibrationButton.disabled = message.pending;
      if (message.pending) { calibrationButton.setAttribute('aria-busy', 'true'); }
      else { calibrationButton.removeAttribute('aria-busy'); }
    }
    if (calibrationStatus) { calibrationStatus.textContent = typeof message.text === 'string' && message.text.length <= 1024 ? message.text : ''; }
    return;
  }

  if (message.command === 'weeklyQuotaPace') {
    var pace = document.getElementById('weeklyQuotaPace');
    if (message.documentId === __ccuDocumentId && pace &&
        message.provider === pace.dataset.quotaPaceProvider && typeof message.html === 'string') {
      pace.innerHTML = message.html;
      pace.hidden = message.html.length === 0;
      syncClaudeQuotaPaceDedup();
    }
    return;
  }

  if (message.command === 'achievementUnlockNotice') {
    ccuShowAchievementNotice(message);
    return;
  }
  if (message.command === 'achievementNoticeDismiss') {
    ccuDismissAchievementNotice();
    return;
  }

  if (message.command === 'advicePreviewsInvalidated') {
    adviceInvalidateAllPreviews();
    return;
  }

  if (message.command === 'dashboardDataPatch') {
    ccuSetRefreshButtonBusy(false);
    ccuQueueDashboardDataPatch(message);
    return;
  }
  if (message.command === 'achievementPinResult' &&
      (message.documentId === undefined || message.documentId === __ccuDocumentId) &&
      typeof message.key === 'string' && Array.from(document.querySelectorAll('[data-achievement-pin]')).some(function(button) {
        return button.dataset.achievementPin === message.key;
      })) {
    setAchievementShowcaseBusy(false);
    var pinStatus = document.getElementById('achievementPinStatus');
    if (pinStatus) { pinStatus.textContent = message.ok === true ? '' : message.reason === 'limit' ? __achievementCopy.pinLimit :
      message.reason === 'old-writer' ? __achievementAppearanceCopy.oldWriterReload : __achievementCopy.pinFailed; }
    return;
  }
  if (message.command === 'achievementShowcaseResult' && message.documentId === __ccuDocumentId) {
    setAchievementShowcaseBusy(false);
    var status = document.getElementById('achievementPinStatus');
    if (status) { status.textContent = message.ok === true ? '' : message.reason === 'old-writer' ?
      __achievementAppearanceCopy.oldWriterReload : __achievementCopy.pinFailed; }
    return;
  }

  if (message.command === 'achievementSummaryResult' && message.ok === false && message.documentId === __ccuDocumentId) {
    var readButton = document.getElementById('achievement-unread-read');
    var readStatus = document.getElementById('achievementUnreadStatus');
    if (readButton && readStatus && message.summaryId === readButton.dataset.achievementSummary) {
      readStatus.textContent = __achievementCopy.readFailed;
    }
    return;
  }

  if (
    message.command === 'codexIndexProgress' &&
    typeof message.text === 'string' &&
    message.text.length <= 1024
  ) {
    document.querySelectorAll('[data-codex-index-progress-text]').forEach(function(element) {
      element.textContent = message.text;
    });
  }

  if (message.command === 'requestLocalDataInventoryClient') {
    requestLocalDataInventory();
  }

  if (message.command === 'localDataClientAction') {
    var localDataClientActionOk = false;
    try {
      if (message.action === 'clear-all-client-state') {
        adviceInvalidateAllPreviews();
      }
      localDataClientActionOk = ccuApplyLocalDataClientAction(message.action) === true;
    } catch (e) {}
    if (typeof message.requestId === 'string' && message.requestId.length > 0) {
      vscode.postMessage({
        command: 'localDataClientActionAck',
        requestId: message.requestId,
        ok: localDataClientActionOk
      });
    }
    requestLocalDataInventory();
  }

  if (message.command === 'localDataInventoryResult') {
    var inventoryBody = document.getElementById('localDataInventoryBody');
    if (message.ok !== true || !ccuRenderLocalDataInventory(message.inventory)) {
      if (inventoryBody) {
        while (inventoryBody.firstChild) { inventoryBody.removeChild(inventoryBody.firstChild); }
        var unavailableRow = document.createElement('tr');
        var unavailableCell = document.createElement('td');
        unavailableCell.colSpan = 7;
        unavailableCell.className = 'table-hint';
        unavailableCell.textContent = __localDataCopy.unavailable;
        unavailableRow.appendChild(unavailableCell);
        inventoryBody.appendChild(unavailableRow);
      }
    }
  }

  if (message.command === 'localDataActionResult') {
    var localDataResult = message.result || {};
    var localDataStatus = document.getElementById('localDataActionStatus');
    if (localDataResult.clientAction) {
      ccuApplyLocalDataClientAction(localDataResult.clientAction);
    }
    if (localDataStatus) {
      localDataStatus.textContent = typeof localDataResult.message === 'string'
        ? localDataResult.message
        : __localDataCopy.unavailable;
    }
    if (__ccuDirectSharingResetPending) {
      var directSharingResetStatus = document.getElementById('combinedHeatmapStatus');
      if (directSharingResetStatus) {
        directSharingResetStatus.textContent = typeof localDataResult.message === 'string'
          ? localDataResult.message
          : (localDataResult.ok === true
            ? __combinedHeatmapCopy.resetComplete
            : __combinedHeatmapCopy.resetFailed);
      }
      __ccuDirectSharingResetPending = false;
    }
    requestLocalDataInventory();
  }

  if (message.command === 'adviceConsentResult') {
    var consentProvider = message.provider;
    var consentElements = adviceConsentElements(consentProvider);
    if (consentElements.aggregate && consentElements.prompt) {
      if (message.ok === true) {
        consentElements.aggregate.checked = message.aggregateConsent === 'explicit';
        consentElements.prompt.checked =
          consentElements.aggregate.checked && message.promptSampleConsent === 'explicit';
        if (!consentElements.aggregate.checked) {
          adviceInvalidateAndClearPreview(consentProvider);
        }
        adviceSetConsentPending(consentProvider, false);
        if (consentElements.consentStatus) { consentElements.consentStatus.textContent = ''; }
      } else {
        adviceInvalidateAndClearPreview(consentProvider);
        consentElements.aggregate.checked = false;
        consentElements.prompt.checked = false;
        consentElements.aggregate.disabled = true;
        consentElements.prompt.disabled = true;
        if (consentElements.previewButton) { consentElements.previewButton.disabled = true; }
        if (consentElements.consentStatus) {
          consentElements.consentStatus.textContent = __adviceCopy.feedbackSaveFailed;
        }
      }
    }
  }

  if (message.command === 'adviceSnapshotResult') {
    var snapshotProvider = message.provider;
    if (snapshotProvider !== 'claude' && snapshotProvider !== 'codex') { return; }
    var snapshotValidationGeneration = adviceCancelPendingPreviewValidation(snapshotProvider);
    var snapshotElements = adviceConsentElements(snapshotProvider);
    adviceClearPreview(snapshotProvider);
    var validSnapshot =
      message.ok === true &&
      typeof message.snapshotId === 'string' && /^snapshot-[a-f0-9]{24}$/.test(message.snapshotId) &&
      typeof message.body === 'string' &&
      typeof message.sha256 === 'string' && /^[a-f0-9]{64}$/.test(message.sha256) &&
      Number.isInteger(message.utf8Bytes) && message.utf8Bytes >= 0 &&
      Number.isInteger(message.promptSampleCount) && message.promptSampleCount >= 0 &&
      message.contentType === 'application/json' &&
      (message.dataMode === 'aggregates-only' ||
        message.dataMode === 'aggregates-with-personalization' ||
        message.dataMode === 'aggregates-with-prompt-samples');
    validSnapshot = validSnapshot && ccuVerifyRequestDestination(message);
    if (validSnapshot) {
      validSnapshot = await (window.ccuVerifyCanonicalPreview || ccuVerifyCanonicalPreview)(
        message.body,
        message.sha256,
        message.utf8Bytes,
      );
    }
    if (advicePreviewValidationGeneration[snapshotProvider] !== snapshotValidationGeneration) {
      return;
    }
    var currentSnapshotElements = adviceConsentElements(snapshotProvider);
    var currentConsentValid =
      currentSnapshotElements.root === snapshotElements.root &&
      currentSnapshotElements.preview === snapshotElements.preview &&
      currentSnapshotElements.aggregate &&
      !currentSnapshotElements.aggregate.disabled &&
      currentSnapshotElements.aggregate.checked &&
      (message.dataMode === 'aggregates-only' ||
        (currentSnapshotElements.prompt &&
          !currentSnapshotElements.prompt.disabled &&
          currentSnapshotElements.prompt.checked));
    if (!currentConsentValid) {
      adviceClearPreview(snapshotProvider);
      return;
    }
    if (!validSnapshot || !snapshotElements.preview) {
      if (snapshotElements.consentStatus) {
        snapshotElements.consentStatus.textContent = message.reason === 'invalid-endpoint' ? __dashboardFeedbackCopy.invalidEndpoint : __adviceCopy.strictOutputRejected;
      }
    } else {
      var preview = snapshotElements.preview;
      var previewBody = preview.querySelector('[data-advice-preview-body]');
      var previewDigest = preview.querySelector('[data-advice-preview-digest]');
      var previewMode = preview.querySelector('[data-advice-preview-mode]');
      var previewContentType = preview.querySelector('[data-advice-preview-content-type]');
      var previewBytes = preview.querySelector('[data-advice-preview-bytes]');
      var previewCount = preview.querySelector('[data-advice-preview-count]');
      var previewDestination = preview.querySelector('[data-advice-preview-destination]');
      if (previewDestination) { previewDestination.textContent = ccuRequestDestinationText(message); }
      if (previewBody) { previewBody.textContent = message.body; }
      if (previewDigest) { previewDigest.textContent = 'SHA-256 ' + message.sha256; }
      if (previewContentType) { previewContentType.textContent = message.contentType; }
      if (previewMode) {
        previewMode.textContent = message.dataMode === 'aggregates-only'
          ? __adviceCopy.aggregatesOnly
          : message.dataMode === 'aggregates-with-personalization'
            ? __adviceCopy.aggregatesWithPersonalization
            : __adviceCopy.aggregatesWithPromptSamples;
      }
      if (previewBytes) {
        previewBytes.textContent = __adviceCopy.payloadBytes.replace('{bytes}', String(message.utf8Bytes));
      }
      if (previewCount) {
        previewCount.textContent = __adviceCopy.promptSamplesIncluded.replace(
          '{count}',
          String(message.promptSampleCount),
        );
      }
      preview.setAttribute('data-snapshot-id', message.snapshotId);
      preview.setAttribute('data-preview-endpoint', message.endpoint);
      preview.setAttribute('data-preview-api-format', message.apiFormat);
      preview.setAttribute('data-preview-model', message.model);
      preview.hidden = false;
      preview.open = true;
      if (snapshotElements.sendButton) {
        snapshotElements.sendButton.disabled = false;
        snapshotElements.sendButton.textContent = __adviceCopy.sendPreparedRequest;
      }
      if (snapshotElements.consentStatus) {
        snapshotElements.consentStatus.textContent = __adviceCopy.noNetworkTransport;
      }
    }
    adviceSyncConsentControls(snapshotProvider);
  }

  if (message.command === 'adviceSendResult') {
    var sendProvider = message.provider;
    var sendElements = adviceConsentElements(sendProvider);
    if (message.ok === true) {
      if (sendElements.consentStatus) {
        sendElements.consentStatus.textContent = __adviceCopy.sentPreparedRequest;
      }
      adviceInvalidateAndClearPreview(sendProvider);
    } else {
      if (sendElements.sendButton) {
        sendElements.sendButton.disabled = false;
        sendElements.sendButton.textContent = __adviceCopy.sendPreparedRequest;
      }
      if (sendElements.consentStatus) {
        sendElements.consentStatus.textContent = __adviceCopy.strictOutputRejected;
      }
    }
  }

  if (message.command === 'adviceFeedbackResult') {
    var feedbackProvider = message.provider;
    var feedbackRoot = adviceRoot(feedbackProvider);
    if (feedbackRoot) {
      var feedbackStatus = null;
      feedbackRoot.querySelectorAll('[data-advice-feedback-status]').forEach(function(status) {
        if (
          status.getAttribute('data-advice-id') === message.adviceId &&
          status.getAttribute('data-recommendation-id') === message.recommendationId
        ) {
          feedbackStatus = status;
        }
      });
      if (message.ok === true) {
        feedbackRoot.querySelectorAll('[data-advice-action="feedback"]').forEach(function(button) {
          if (
            button.getAttribute('data-advice-id') !== message.adviceId ||
            button.getAttribute('data-recommendation-id') !== message.recommendationId
          ) { return; }
          var kind = button.getAttribute('data-feedback-kind');
          var selected =
            (kind === 'helpful' && message.rating === 'helpful') ||
            (kind === 'not-helpful' && message.rating === 'not-helpful') ||
            (kind === 'applied' && message.applied === 'applied');
          button.disabled = false;
          button.setAttribute('aria-pressed', selected ? 'true' : 'false');
          button.classList.toggle('is-selected', selected);
          var marker = button.querySelector('[aria-hidden="true"]');
          if (marker) { marker.textContent = selected ? '✓' : '○'; }
        });
        if (feedbackStatus) { feedbackStatus.textContent = __adviceCopy.feedbackLocalOnly; }
      } else {
        feedbackRoot.querySelectorAll('[data-advice-action="feedback"]').forEach(function(button) {
          if (
            button.getAttribute('data-advice-id') === message.adviceId &&
            button.getAttribute('data-recommendation-id') === message.recommendationId
          ) {
            button.disabled = false;
          }
        });
        if (feedbackStatus) { feedbackStatus.textContent = __adviceCopy.feedbackSaveFailed; }
      }
    }
  }

  if (message.command === 'adviceSnoozeResult' && message.ok !== true) {
    document.querySelectorAll('[data-advice-action="snooze"]').forEach(function(button) {
      if (
        button.getAttribute('data-advice-id') === message.adviceId &&
        button.getAttribute('data-recommendation-id') === message.recommendationId
      ) {
        button.disabled = false;
      }
    });
  }

  if (message.command === 'adviceClearResult' && message.ok !== true) {
    document.querySelectorAll('[data-advice-action="clear"]').forEach(function(button) {
      button.disabled = false;
    });
  }
  if (message.command === 'adviceClearResult' && message.ok === true) {
    adviceInvalidateAllPreviews();
  }

  if (message.command === 'shareCardResult') {
    if (message.requestId !== __ccuShareCardRequest) { return; }
    __ccuShareCardPending = false;
    const prev = document.getElementById('scPreview');
    if (prev) {
      if (message.error) {
        prev.removeAttribute('data-preview-id');
        prev.removeAttribute('data-config-key');
        var shareCardError = document.createElement('p');
        shareCardError.className = 'table-hint';
        shareCardError.setAttribute('role', 'alert');
        shareCardError.textContent = String(message.error);
        prev.replaceChildren(shareCardError);
      } else {
        prev.innerHTML = message.svg || '';
        prev.setAttribute('data-preview-id', message.previewId || '');
        prev.setAttribute('data-config-key', message.configKey || '');
      }
    }
    scSyncPreviewStatus();
  }

  if (message.command === 'shareCardExportResult' && message.ok !== true) {
    var shareStatus = document.getElementById('scPreviewStatus');
    var shareButton = document.getElementById('scExportBtn');
    if (shareButton) { shareButton.disabled = true; }
    if (shareStatus) { shareStatus.hidden = false; shareStatus.textContent = __dashboardFeedbackCopy.previewDirty; }
  }

  if (message.command === 'dashboardRefreshState' &&
      (message.provider === 'claude' || message.provider === 'codex' || message.provider === 'antigravity')) {
    var prefix = message.provider === 'codex' ? 'Codex · ' : message.provider === 'antigravity' ? 'Antigravity · ' : 'Claude · ';
    document.querySelectorAll('[data-refresh-feedback="' + message.provider + '"]').forEach(function(element) {
      element.textContent = message.text ? prefix + String(message.text) : '';
      element.hidden = !message.text;
    });
    if (typeof ccuSetRefreshButtonBusy === 'function') {
      ccuSetRefreshButtonBusy(false);
    }
  }
  if (message.command === 'settingValidationError' && typeof message.key === 'string') {
    var errId = 'set_' + message.key.replace(/[^a-zA-Z0-9]/g, '_') + '_error';
    var errEl = document.getElementById(errId);
    if (errEl) {
      errEl.textContent = message.message ? String(message.message) : '';
      errEl.hidden = !message.message;
    }
  }
  if (message.command === 'settingsPortabilityStatus') {
    if (message.imported === true && typeof settingsUx !== 'undefined') {
      settingsUx.clearDrafts();
      var pricingEl = document.getElementById('set_customModelPricing');
      if (pricingEl) {
        pricingEl.value = pricingEl.defaultValue;
        settingsUx.restore();
      }
    }
    __ccuPortabilityStatus = message.text
      ? { text: String(message.text), isError: message.isError === true }
      : null;
    var portabilityEl = document.getElementById('settingsPortabilityStatus');
    if (portabilityEl) {
      portabilityEl.textContent = __ccuPortabilityStatus ? __ccuPortabilityStatus.text : '';
      portabilityEl.classList.toggle('settings-ux-error', Boolean(__ccuPortabilityStatus?.isError));
    }
  }
  if (message.command === 'antigravityIndexProgress' && typeof message.text === 'string') {
    document.querySelectorAll('[data-antigravity-index-progress-text]').forEach(function(el) {
      el.textContent = message.text;
    });
  }

  if (message.command === 'achievementShareResult') {
    if (message.clientId !== __achievementShareClientId || message.requestId !== __achievementShareRequest ||
        JSON.stringify(__achievementShareRequestedIds) !== JSON.stringify(selectedAchievementShareIds())) { return; }
    // A grant may become unavailable during an audit. Accept only a subset of
    // the explicit selection, in its original order; never add a new badge.
    var validIds = Array.isArray(message.ids) && message.ids.length <= 9 &&
      message.ids.every(function(id) { return typeof id === 'string'; }) &&
      JSON.stringify(__achievementShareRequestedIds.filter(function(id) { return message.ids.indexOf(id) >= 0; })) === JSON.stringify(message.ids);
    if (validIds && message.error !== true) {
      __achievementSelectionChanged = __achievementSelectionChanged || message.ids.length !== __achievementShareRequestedIds.length;
      document.querySelectorAll('.achievement-share-choice').forEach(function(input) {
        if (message.ids.indexOf(input.value) < 0) { input.checked = false; }
      });
      __achievementShareRequestedIds = selectedAchievementShareIds();
      try { localStorage.setItem('ccu.sharing.achievementBadges', JSON.stringify(__achievementShareRequestedIds)); } catch (e) {}
    }
    var achievementPreview = document.getElementById('achievementSharePreview');
    var achievementStatus = document.getElementById('achievementShareStatus');
    var accepted = validIds && message.error !== true && message.ids.length > 0 && typeof message.svg === 'string' && message.svg.length > 0 &&
      typeof message.previewId === 'string' && message.previewId.length > 0 && message.previewId.length <= 64;
    var failed = message.error === true || !validIds || (message.ids.length > 0 && !accepted);
    if (achievementPreview) {
      achievementPreview.setAttribute('aria-busy', 'false');
      achievementPreview.dataset.previewId = accepted ? message.previewId : '';
      if (accepted) { achievementPreview.innerHTML = message.svg; }
      else { achievementPreview.textContent = failed ? __achievementCopy.shareFailed :
        document.querySelector('.achievement-share-choice') ? __achievementCopy.shareSelect : __achievementCopy.shareEmpty; }
    }
    if (achievementStatus) { achievementStatus.textContent = failed ? __achievementCopy.shareFailed :
      __achievementSelectionChanged ? __achievementCopy.shareSelectionChanged : ''; }
    var achievementExport = document.getElementById('achievementShareExportBtn');
    if (achievementExport) { achievementExport.disabled = !accepted || !!__achievementExportPreviewId; }
  }

  if (message.command === 'achievementShareExportResult' && message.previewId === __achievementExportPreviewId && __achievementExportPreviewId) {
    __achievementExportPreviewId = '';
    var exportPreview = document.getElementById('achievementSharePreview');
    var exportButton = document.getElementById('achievementShareExportBtn');
    var exportStatus = document.getElementById('achievementShareStatus');
    if (exportPreview && exportPreview.dataset.previewId === message.previewId) {
      if (message.stale === true) { exportPreview.dataset.previewId = ''; }
      if (exportStatus) { exportStatus.textContent = message.ok === true ? __achievementCopy.shareSaved :
        message.cancelled === true ? __achievementCopy.shareCancelled : message.stale === true ?
          __achievementCopy.shareStale : __achievementCopy.shareExportFailed; }
    }
    if (exportButton) { exportButton.disabled = !exportPreview || !exportPreview.dataset.previewId ||
      exportPreview.getAttribute('aria-busy') === 'true'; }
  }

  if (message.command === 'combinedHeatmapPreviewRetired' && message.documentId === __ccuDocumentId) {
    combinedHeatmapRetire(false, false);
    var retiredStatus = document.getElementById('combinedHeatmapStatus');
    if (retiredStatus) { retiredStatus.textContent = __apiHeatmapCopy.stale; }
  }

  if (message.command === 'combinedHeatmapResult') {
    if (message.documentId !== __ccuDocumentId || message.requestId !== __apiHeatmapRequestId ||
        __apiHeatmapPendingConfigKey !== combinedHeatmapConfigKey(combinedHeatmapReadConfig())) { return; }
    var combinedPreview = document.getElementById('combinedHeatmapPreview');
    var combinedMarkdown = document.getElementById('combinedHeatmapMarkdown');
    var combinedStatus = document.getElementById('combinedHeatmapStatus');
    var accepted = message.failed !== true && message.hasData === true &&
      typeof message.previewId === 'string' && /^[0-9a-f]{48}$/.test(message.previewId) &&
      typeof message.svg === 'string' && message.svg.length > 0 && message.svg.length <= 1048576;
    if (combinedPreview) {
      combinedPreview.dataset.previewId = accepted ? message.previewId : '';
      combinedPreview.dataset.configKey = accepted ? __apiHeatmapPendingConfigKey : '';
      combinedPreview.setAttribute('aria-busy','false');
    }
    if (message.failed === true) {
      if (combinedPreview) { combinedPreview.textContent = __apiHeatmapCopy.failed; }
      if (combinedMarkdown) { combinedMarkdown.value = ''; }
      if (combinedStatus) { combinedStatus.textContent = __apiHeatmapCopy.failed; }
    } else {
      if (combinedPreview) {
        if (accepted) {
          combinedPreview.innerHTML = message.svg || '';
          ccuInitializeHeatmapDrilldowns();
        } else {
          combinedPreview.textContent = __combinedHeatmapCopy.noData;
        }
      }
      if (combinedMarkdown) { combinedMarkdown.value = accepted && typeof message.markdown === 'string' ? message.markdown : ''; }
      if (combinedStatus) { combinedStatus.textContent = ''; }
    }
    __apiHeatmapPendingConfigKey = '';
    combinedHeatmapSetExportState();
  }

  if (message.command === 'combinedHeatmapExportResult' && message.documentId === __ccuDocumentId &&
      message.previewId === __apiHeatmapExportPreviewId && __apiHeatmapExportPreviewId) {
    __apiHeatmapExportPreviewId = '';
    var exportedPreview = document.getElementById('combinedHeatmapPreview');
    var exportedStatus = document.getElementById('combinedHeatmapStatus');
    if (exportedPreview && exportedPreview.dataset.previewId === message.previewId) {
      if (message.stale === true) { combinedHeatmapRetire(false, true); }
      if (exportedStatus) { exportedStatus.textContent = message.ok === true ? __apiHeatmapCopy.saved :
        message.cancelled === true ? __apiHeatmapCopy.cancelled : message.stale === true ? __apiHeatmapCopy.stale : __apiHeatmapCopy.failed; }
    }
    combinedHeatmapSetExportState();
  }

  if (message.command === 'combinedHeatmapMarkdownCopied' && message.documentId === __ccuDocumentId) {
    var copyStatus = document.getElementById('combinedHeatmapStatus');
    if (copyStatus) {
      copyStatus.textContent = message.ok
        ? __combinedHeatmapCopy.copyMarkdown + ' ✓'
        : message.stale === true ? __apiHeatmapCopy.stale : __apiHeatmapCopy.failed;
    }
  }

  if (message.command === 'dailyDataResponse') {
    const container = document.getElementById('monthly-detail-' + message.month);
    const responseProvider = message.provider === 'codex'
      ? 'codex'
      : message.provider === 'antigravity'
        ? 'antigravity'
        : 'claude';
    if (container && responseProvider === ccuProviderName() &&
        (Array.isArray(message.data) || typeof message.html === 'string')) {
      container.dataset.loaded = 'true';
      container.innerHTML = responseProvider === 'codex' || responseProvider === 'antigravity'
        ? message.html
        : renderDailyData(message.data, message.month);

      restoreChartMetrics(container);
      initializeChartDrilldowns(container);
      restoreCodexHourlyDetails();
      restoreClaudeAllTimeHourlyDetails(container);
      initializeStatusRegions(container);
    }
  }

  if (message.command === 'attributionResponse') {
    const attrPanel = document.getElementById('attrPanel');
    if (attrPanel && typeof message.html === 'string') {
      attrPanel.innerHTML = message.html;
    }
  }

  if (message.command === 'optimizeResult') {
    showOptimizeResult(message);
  }
  if (message.command === 'optimizePreviewResult') {
    showOptimizerPreview(message);
  }
});

// Format any optimiser settings restored into the DOM by a re-render.
formatOptSettings();

function ccuChartStateKey(container) {
  var content = container.querySelector('.chart-content[id]');
  return ccuProviderName() + ':chart:' + (content ? content.id : ccuElementStateKey(container, 'chart'));
}
function saveChartMetric(container, metric) {
  try {
    var st = ccuReadUiState();
    var metrics = st.chartMetrics || {};
    metrics[ccuChartStateKey(container)] = metric;
    st.chartMetrics = metrics;
    st.selectedMetric = metric;
    st.selectedMetricChart = ccuChartStateKey(container);
    ccuSaveUiState(st);
  } catch (e) {}
}
function syncChartMetricState(container) {
  var heading = container.querySelector(':scope > h3, :scope > h4, :scope > .section-header h3');
  container.querySelectorAll(':scope > .chart-tabs').forEach(function(group) {
    group.setAttribute('role', 'group');
    if (heading && heading.textContent) { group.setAttribute('aria-label', heading.textContent.trim()); }
  });
  container.querySelectorAll('.chart-tab[data-metric]').forEach(function(item) {
    item.setAttribute('aria-pressed', item.classList.contains('active') ? 'true' : 'false');
  });
}
function applyChartMetric(container, metric, persist) {
  var tab = container.querySelector('.chart-tab[data-metric="' + metric + '"]');
  if (!tab) { return; }
  container.querySelectorAll('.chart-tab').forEach(function(item) {
    item.classList.remove('active');
    item.setAttribute('aria-pressed', 'false');
  });
  tab.classList.add('active');
  tab.setAttribute('aria-pressed', 'true');
  if (container.classList.contains('hourly-breakdown')) {
    var chartContent = container.querySelector('[id^="hourly-chart-"]');
    if (chartContent) { updateHourlyChart(chartContent.id.replace('hourly-chart-', ''), metric); }
  } else {
    updateMainChart(metric, container);
  }
  initializeHourlyOverviewSelections(container);
  refreshHourlyOverviewSelection(container);
  initializeChartRegions(container);
  if (persist) { saveChartMetric(container, metric); }
}
function restoreChartMetrics(root) {
  var scope = root || document;
  var containers = [];
  if (scope.matches && scope.matches('.daily-breakdown, .hourly-breakdown')) { containers.push(scope); }
  scope.querySelectorAll('.daily-breakdown, .hourly-breakdown').forEach(function(item) { containers.push(item); });
  var state = ccuReadUiState();
  var metrics = state.chartMetrics || {};
  containers.forEach(function(container) {
    var key = ccuChartStateKey(container);
    var metric = metrics[key] || (state.selectedMetricChart === key && state.selectedMetric);
    if (metric) { applyChartMetric(container, metric, false); }
    else { syncChartMetricState(container); }
  });
  initializeChartRegions(scope);
}

function chartDrilldownInfo(element) {
  var holder = element && element.closest
    ? element.closest('[data-date]')
    : null;
  var date = holder ? holder.getAttribute('data-date') : '';
  if (!date) { return null; }
  var kind = element.closest('[data-codex-alltime-daily]')
    ? 'codex-alltime-hourly'
    : element.closest('[data-claude-alltime-daily]')
      ? 'claude-alltime-hourly'
    : element.closest('#allTimeChart')
      ? 'monthly'
      : element.closest('[data-codex-last30-daily]')
        ? 'codex-hourly'
        : 'hourly';
  var prefix = kind === 'monthly'
    ? 'monthly-detail-'
    : kind === 'claude-alltime-hourly'
      ? 'claude-alltime-hourly-detail-'
    : kind === 'codex-alltime-hourly'
      ? 'codex-alltime-hourly-detail-'
      : kind === 'codex-hourly'
      ? 'codex-hourly-detail-'
      : 'hourly-detail-';
  return { date: date, kind: kind, controls: prefix + date };
}
function setChartDrilldownExpanded(controls, expanded) {
  document.querySelectorAll('[aria-controls="' + controls + '"]').forEach(function(control) {
    control.setAttribute('aria-expanded', expanded ? 'true' : 'false');
  });
}
function activateChartDrilldown(element) {
  var info = chartDrilldownInfo(element);
  if (!info) { return; }
  if (info.kind === 'monthly') { toggleMonthlyDetail(info.date); }
  else if (info.kind === 'claude-alltime-hourly') {
    toggleClaudeAllTimeHourlyDetail(info.date, element);
  }
  else if (info.kind === 'codex-hourly' || info.kind === 'codex-alltime-hourly') {
    toggleCodexHourlyDetail(info.date, element);
  }
  else { toggleHourlyDetail(info.date); }
}
function initializeChartDrilldowns(root) {
  var scope = root || document;
  scope.querySelectorAll('.chart-bar.clickable, .hc-col-clickable[data-date]').forEach(function(control) {
    var info = chartDrilldownInfo(control);
    if (!info || !document.getElementById(info.controls)) { return; }
    control.setAttribute('role', 'button');
    control.setAttribute('tabindex', '0');
    control.setAttribute('aria-controls', info.controls);
    var label = control.getAttribute('title') || info.date;
    control.setAttribute('aria-label', label);
    var detail = document.getElementById(info.controls);
    var detailRow = detail && detail.closest ? detail.closest('tr') : null;
    var expanded = !!(detailRow && detailRow.style.display !== 'none' && detailRow.style.display !== '');
    control.setAttribute('aria-expanded', expanded ? 'true' : 'false');
  });
}
function hourlyOverviewSelectionKey(container) {
  return ccuChartStateKey(container) + ':hour-selection';
}
function hourlyOverviewControlHour(control) {
  var holder = control && control.closest ? control.closest('.hc-col[data-hour]') : null;
  return holder ? (holder.getAttribute('data-hour') || '') : '';
}
function hourlyOverviewDisplayHour(hour) {
  return /^[0-9]{2}$/.test(hour) ? hour + ':00' : hour;
}
function hourlyOverviewMetricLabel(container) {
  var active = container.querySelector(':scope > .chart-tabs .chart-tab.active[data-metric]');
  return active && active.textContent ? active.textContent.trim() : '';
}
function hourlyOverviewMetric(container) {
  var active = container.querySelector(':scope > .chart-tabs .chart-tab.active[data-metric]');
  return active ? (active.getAttribute('data-metric') || 'cost') : 'cost';
}
function formattedChartBarValue(control, metric) {
  var value = parseFloat(control.dataset[getDataAttribute(metric)]) || 0;
  return metric === 'cost' &&
    control.dataset.pricedTokens === '0' && control.dataset.hasUsage === 'true'
    ? '—'
    : formatValue(value, metric);
}
function hourlyOverviewSelectionText(container, control) {
  var hour = hourlyOverviewDisplayHour(hourlyOverviewControlHour(control));
  var metric = hourlyOverviewMetricLabel(container);
  // The visible bar-top label intentionally suppresses zeroes. Selection
  // status and accessible names still announce the exact zero value.
  var formatted = formattedChartBarValue(control, hourlyOverviewMetric(container));
  return hour + (metric ? ' · ' + metric : '') + (formatted ? ': ' + formatted : '');
}
function clearHourlyOverviewSelection(container, persist) {
  if (!container) { return; }
  container.querySelectorAll('[data-hour-selection-control]').forEach(function(control) {
    control.classList.remove('selected');
    control.setAttribute('aria-pressed', 'false');
  });
  container.querySelectorAll('.daily-table tbody tr[data-hour]').forEach(function(row) {
    row.classList.remove('chart-selection-row');
  });
  var detail = container.querySelector('[data-hour-selection-detail]');
  if (detail) {
    detail.hidden = true;
    detail.textContent = '';
  }
  if (persist) {
    var selections = ccuReadUiState().hourlyChartSelections || {};
    delete selections[hourlyOverviewSelectionKey(container)];
    ccuWriteUiState('hourlyChartSelections', selections);
  }
}
function setHourlyOverviewSelection(container, hour, persist) {
  if (!container || !hour) { return false; }
  var selected = null;
  container.querySelectorAll('.hc-col[data-hour] > .chart-bar').forEach(function(control) {
    if (hourlyOverviewControlHour(control) === hour) { selected = control; }
  });
  if (!selected) { return false; }
  clearHourlyOverviewSelection(container, false);
  selected.classList.add('selected');
  selected.setAttribute('aria-pressed', 'true');
  var selectedText = hourlyOverviewSelectionText(container, selected);
  selected.setAttribute('aria-label', selectedText);
  container.querySelectorAll('.daily-table tbody tr[data-hour]').forEach(function(row) {
    if (row.getAttribute('data-hour') === hour) { row.classList.add('chart-selection-row'); }
  });
  var detail = container.querySelector('[data-hour-selection-detail]');
  if (detail) {
    detail.textContent = selectedText;
    detail.hidden = false;
  }
  if (persist) {
    var selections = ccuReadUiState().hourlyChartSelections || {};
    selections[hourlyOverviewSelectionKey(container)] = hour;
    ccuWriteUiState('hourlyChartSelections', selections);
  }
  return true;
}
function refreshHourlyOverviewSelection(container) {
  if (!container || !container.matches('[data-hourly-overview]')) { return; }
  var selected = container.querySelector('[data-hour-selection-control][aria-pressed="true"]');
  if (!selected) { return; }
  var hour = hourlyOverviewControlHour(selected);
  if (hour) { setHourlyOverviewSelection(container, hour, false); }
}
function activateHourlyOverviewSelection(control) {
  var container = control && control.closest ? control.closest('[data-hourly-overview]') : null;
  if (!container) { return; }
  var hour = hourlyOverviewControlHour(control);
  if (!hour) { return; }
  if (control.getAttribute('aria-pressed') === 'true') {
    clearHourlyOverviewSelection(container, true);
  } else {
    setHourlyOverviewSelection(container, hour, true);
  }
}
function initializeHourlyOverviewSelections(root) {
  var scope = root || document;
  var containers = [];
  if (scope.matches && scope.matches('[data-hourly-overview]')) { containers.push(scope); }
  scope.querySelectorAll('[data-hourly-overview]').forEach(function(container) { containers.push(container); });
  containers.forEach(function(container) {
    var detail = container.querySelector('[data-hour-selection-detail]');
    if (!detail || !detail.id) { return; }
    container.querySelectorAll('.hc-col[data-hour] > .chart-bar').forEach(function(control) {
      control.setAttribute('data-hour-selection-control', '');
      control.setAttribute('role', 'button');
      control.setAttribute('tabindex', '0');
      control.setAttribute('aria-controls', detail.id);
      if (!control.hasAttribute('aria-pressed')) { control.setAttribute('aria-pressed', 'false'); }
      control.setAttribute('aria-label', hourlyOverviewSelectionText(container, control));
    });
  });
}
function restoreHourlyOverviewSelections(root) {
  var scope = root || document;
  var selections = ccuReadUiState().hourlyChartSelections || {};
  var containers = [];
  if (scope.matches && scope.matches('[data-hourly-overview]')) { containers.push(scope); }
  scope.querySelectorAll('[data-hourly-overview]').forEach(function(container) { containers.push(container); });
  containers.forEach(function(container) {
    var hour = selections[hourlyOverviewSelectionKey(container)];
    if (hour) { setHourlyOverviewSelection(container, hour, false); }
  });
}
function initializeStatusRegions(root) {
  var scope = root || document;
  scope.querySelectorAll('.loading, .no-data, .no-chart-data').forEach(function(region) {
    region.setAttribute('role', 'status');
    region.setAttribute('aria-live', 'polite');
  });
  scope.querySelectorAll('.error').forEach(function(region) {
    region.setAttribute('role', 'alert');
  });
}

// Global event delegation for chart tabs and chart bars
document.addEventListener('click', function(event) {
  // Handle sortable table header clicks
  var sortableTh = event.target.closest ? event.target.closest('th.sortable') : null;
  if (sortableTh) {
    var sortTableEl = sortableTh.closest('table');
    var sortKey = sortableTh.getAttribute('data-sortkey');
    if (sortTableEl && sortKey) {
      sortTable(sortTableEl, sortKey, sortableTh);
    }
    return;
  }

  // Handle chart tab clicks
  var chartTab = event.target.closest ? event.target.closest('.chart-tab[data-metric]') : null;
  if (chartTab) {
    event.preventDefault();
    const metric = chartTab.dataset.metric;

    // Find the container and determine the context
    const container = chartTab.closest('.daily-breakdown, .hourly-breakdown');

    if (container) {
      applyChartMetric(container, metric, true);
    }
  }

  var hourlySelection = event.target.closest
    ? event.target.closest('[data-hour-selection-control]')
    : null;
  if (hourlySelection) {
    event.preventDefault();
    activateHourlyOverviewSelection(hourlySelection);
    return;
  }

  // Handle chart bar clicks - only for clickable charts
  if (event.target.classList.contains('chart-bar') && event.target.classList.contains('clickable')) {
    event.preventDefault();
    activateChartDrilldown(event.target);
  }
});

document.addEventListener('keydown', function(event) {
  var sortableTh = event.target && event.target.closest
    ? event.target.closest('th.sortable')
    : null;
  if (!sortableTh || (event.key !== 'Enter' && event.key !== ' ')) { return; }
  var table = sortableTh.closest('table');
  var key = sortableTh.getAttribute('data-sortkey');
  if (!table || !key) { return; }
  event.preventDefault();
  sortTable(table, key, sortableTh);
});

document.addEventListener('keydown', function(event) {
  var hourlySelection = event.target && event.target.closest
    ? event.target.closest('[data-hour-selection-control]')
    : null;
  if (!hourlySelection || (event.key !== 'Enter' && event.key !== ' ')) { return; }
  event.preventDefault();
  activateHourlyOverviewSelection(hourlySelection);
});

document.addEventListener('keydown', function(event) {
  var control = event.target && event.target.closest
    ? event.target.closest('.chart-bar.clickable[role="button"], .hc-col-clickable[role="button"]')
    : null;
  if (!control || (event.key !== 'Enter' && event.key !== ' ')) { return; }
  event.preventDefault();
  activateChartDrilldown(control);
});

function updateMainChart(metric, container) {
  if (typeof metric !== 'string' ||
      ['cost', 'inputTokens', 'outputTokens', 'cacheCreation', 'cacheRead', 'messages'].indexOf(metric) === -1) {
    return;
  }
  // If container is provided, use it; otherwise find the active tab content
  let targetContainer = container;
  if (!targetContainer) {
    targetContainer = document.querySelector('.tab-content.active');
    if (!targetContainer) {
      console.error("No active tab content found");
      return;
    }
  }

  // Update chart in the target container
  const chartBars = targetContainer.querySelectorAll('.chart-bar');
  if (chartBars.length === 0) {
    return;
  }

  // Calculate max values for the metric
  const values = Array.from(chartBars).map(function(bar) {
    const value = parseFloat(bar.dataset[getDataAttribute(metric)]) || 0;
    return value;
  });

  const maxValue = Math.max(...values);
  const maxHeight = 120;

  // Update each bar
  chartBars.forEach(function(bar, index) {
    const value = parseFloat(bar.dataset[getDataAttribute(metric)]) || 0;
    const height = maxValue > 0 ? (value / maxValue) * maxHeight : 2;

    // Update height
    bar.style.height = height + 'px';

    const hasClickable = bar.classList.contains('clickable');
    const hasSelected = bar.classList.contains('selected');

    // Cost metric on a chart that carries the cost breakdown (daily / monthly)
    // renders a stacked composition; every other case is a single-colour bar.
    const canStack = bar.dataset.costInput !== undefined;
    if (metric === 'cost' && canStack) {
      bar.className = 'chart-bar cost-bar cost-stacked';
      bar.innerHTML = buildCostStack(bar, height);
    } else {
      bar.className = 'chart-bar ' + getBarClass(metric);
      bar.innerHTML = '';
    }
    if (hasClickable) {
      bar.classList.add('clickable');
    }
    if (hasSelected) {
      bar.classList.add('selected');
    }

    // Update tooltip + on-bar value label
    const formattedValue = formattedChartBarValue(bar, metric);
    const container = bar.parentElement;
    const date = container.dataset.date;
    const hour = container.dataset.hour;
    const costHelp = metric === 'cost' ? bar.dataset.costHelp : '';
    const valueWithHelp = costHelp ? formattedValue + ' · ' + costHelp : formattedValue;

    if (hour) {
      // Hourly chart: tooltip shows the value only (the hour is on the x-axis).
      bar.title = valueWithHelp;
    } else if (date) {
      // Claude's all-time month key includes its sentinel first day. The chart
      // scope, not the presence of a day component, determines its label.
      bar.title = ccuFormatUsageDateKey(date, null, !!bar.closest('#allTimeChart')) + ': ' + valueWithHelp;
    }
    // Drill-down bars keep their accessible name synchronized with the
    // currently selected metric; otherwise a keyboard user would continue to
    // hear the initial cost value after switching to tokens or messages.
    if (bar.getAttribute('role') === 'button' && bar.title) {
      bar.setAttribute('aria-label', bar.title);
    }

    const barVal = container.querySelector('.hc-barval');
    if (barVal) {
      barVal.textContent = hour && value === 0 && formattedValue !== '—'
        ? ''
        : formattedValue;
    }
  });

  // Update the main chart's Y-axis reference labels for the new metric.
  // Scope to the wrap that holds the bars we just updated — the same container
  // also holds the token-composition chart's own hc-yaxis, so a container-wide
  // query would find 6 values (not 3) and silently skip the update, leaving
  // the axis stuck on the previous metric's units.
  const firstBar = chartBars[0];
  const wrap = firstBar && firstBar.closest ? firstBar.closest('.hc-wrap') : null;
  const yvals = wrap ? wrap.querySelectorAll('.hc-yaxis .hc-yval') : [];
  if (yvals.length === 3) {
    const hasUsage = Array.from(chartBars).some(function(bar) {
      return bar.dataset.hasUsage === 'true';
    });
    const hasPricedCost = Array.from(chartBars).some(function(bar) {
      return bar.dataset.pricedTokens === undefined || bar.dataset.pricedTokens !== '0';
    });
    const hasDisplayableCost = metric !== 'cost' || hasPricedCost || !hasUsage;
    yvals[0].textContent = hasDisplayableCost ? formatValue(maxValue, metric) : '—';
    yvals[1].textContent = hasDisplayableCost ? formatValue(maxValue / 2, metric) : '—';
    yvals[2].textContent = hasDisplayableCost ? formatValue(0, metric) : '—';
  }
}

function getDataAttribute(metric) {
  const mapping = {
    'cost': 'cost',
    'inputTokens': 'input',
    'outputTokens': 'output',
    'cacheCreation': 'cacheCreation',
    'cacheRead': 'cacheRead',
    'messages': 'messages'
  };
  return mapping[metric] || 'cost';
}

function getBarClass(metric) {
  const mapping = {
    'cost': 'cost-bar',
    'inputTokens': 'input-bar',
    'outputTokens': 'output-bar',
    'cacheCreation': 'cache-creation-bar',
    'cacheRead': 'cache-read-bar',
    'messages': 'messages-bar'
  };
  return mapping[metric] || 'cost-bar';
}

// Rebuild a cost bar's stacked composition (input / cache-read / cache-write /
// output) from its data attributes. Matches the server-side renderMainCostChart
// order and colours; segments are pointer-events:none so drill-down still works.
function buildCostStack(bar, barHeight) {
  const ci = parseFloat(bar.dataset.costInput) || 0;
  const co = parseFloat(bar.dataset.costOutput) || 0;
  const cw = parseFloat(bar.dataset.costCachewrite) || 0;
  const cr = parseFloat(bar.dataset.costCacheread) || 0;
  const total = ci + co + cw + cr;
  function seg(v, cls) {
    const h = total > 0 ? (v / total) * barHeight : 0;
    return '<div class="stack-seg ' + cls + '" style="height: ' + h + 'px;"></div>';
  }
  return seg(ci, 'seg-input') + seg(cr, 'seg-cache-read') + seg(cw, 'seg-cache-creation') + seg(co, 'seg-output');
}

function formatValue(value, metric) {
  if (metric === 'cost') {
    if (!Number.isFinite(value)) { return '—'; }
    var converted = value * __currencyDisplay.unitsPerUsd;
    var separator = /^[A-Z]{3}$/.test(__currencyDisplay.label) ? ' ' : '';
    return (__currencyDisplay.converted ? '≈' : '')
      + __currencyDisplay.label
      + separator
      + converted.toFixed(__currencyDisplay.decimalPlaces);
  } else {
    return value.toLocaleString();
  }
}

// Cache hit rate for a drill-down row: cacheRead / (input + cacheWrite + cacheRead).
function cacheHitPct(d) {
  var den = d.totalInputTokens + d.totalCacheCreationTokens + d.totalCacheReadTokens;
  return den > 0 ? (d.totalCacheReadTokens / den * 100).toFixed(0) + '%' : '-';
}

// Client-side stacked token-composition chart (mirrors the server-rendered
// renderCompositionChart, same CSS classes). Used when a month is expanded to
// show its per-day composition. items: [{ label, data }].
function compositionHtml(items) {
  if (!items || !items.length) { return ''; }
  var maxH = 120;
  var totals = items.map(function(it) {
    var d = it.data;
    return d.totalInputTokens + d.totalOutputTokens + d.totalCacheCreationTokens + d.totalCacheReadTokens;
  });
  var maxTotal = Math.max.apply(null, totals.concat([1]));
  var fmt = function(n) { return n.toLocaleString(__locale); };
  var bars = items.map(function(it, idx) {
    var d = it.data, total = totals[idx], barH = (total / maxTotal) * maxH;
    var seg = function(v, cls, label) {
      var h = total > 0 ? (v / total) * barH : 0;
      return '<div class="stack-seg ' + cls + '" style="height:' + h + 'px;" title="' + label + ': ' + fmt(v) + '"></div>';
    };
    return '<div class="hc-col"><div class="stack-bar" title="' + it.label + ': ' + fmt(total) + '">'
      + seg(d.totalInputTokens, 'seg-input', '' + __escHtml(__chartLabels.inputTokens) + '')
      + seg(d.totalCacheReadTokens, 'seg-cache-read', '' + __escHtml(__chartLabels.cacheRead) + '')
      + seg(d.totalCacheCreationTokens, 'seg-cache-creation', '' + __escHtml(__chartLabels.cacheCreation) + '')
      + seg(d.totalOutputTokens, 'seg-output', '' + __escHtml(__chartLabels.outputTokens) + '')
      + '</div></div>';
  }).join('');
  var xlabels = items.map(function(it) { return '<div class="hc-xlabel">' + it.label + '</div>'; }).join('');
  var dot = function(cls, label) { return '<span class="legend-item"><span class="legend-dot ' + cls + '"></span>' + label + '</span>'; };
  return '<div class="composition-chart"><h4>' + __escHtml(__chartLabels.tokenComposition) + '</h4>'
    + '<div class="stack-legend">'
    + dot('seg-input', '' + __escHtml(__chartLabels.inputTokens) + '') + dot('seg-cache-read', '' + __escHtml(__chartLabels.cacheRead) + '')
    + dot('seg-cache-creation', '' + __escHtml(__chartLabels.cacheCreation) + '') + dot('seg-output', '' + __escHtml(__chartLabels.outputTokens) + '')
    + '</div>'
    + '<div class="hc-wrap"><div class="hc-yaxis">'
    + '<span class="hc-yval">' + fmt(maxTotal) + '</span><span class="hc-yval">' + fmt(Math.round(maxTotal / 2)) + '</span><span class="hc-yval">0</span>'
    + '</div><div class="hc-main"><div class="hc-scroll" tabindex="0"><div class="hc-plot">'
    + '<div class="hc-grid hc-grid-top"></div><div class="hc-grid hc-grid-mid"></div>'
    + '<div class="hc-bars">' + bars + '</div></div>'
    + '<div class="hc-xlabels">' + xlabels + '</div></div></div></div></div>';
}

function renderHourlyData(hourlyData, date) {
  if (!hourlyData || hourlyData.length === 0) {
    return '<div class="no-data">' + __escHtml(__chartLabels.noDataMessage) + '</div>';
  }

  const rowsByHour = new Map();
  hourlyData.forEach(function(item) {
    if (item && /^(?:[01]\d|2[0-3]):00$/.test(item.hour) && !rowsByHour.has(item.hour)) {
      rowsByHour.set(item.hour, item);
    }
  });
  hourlyData = Array.from({ length: 24 }, function(_unused, hour) {
    const label = String(hour).padStart(2, '0') + ':00';
    return rowsByHour.get(label) || {
      hour: label,
      data: {
        totalInputTokens: 0,
        totalOutputTokens: 0,
        totalCacheCreationTokens: 0,
        totalCacheReadTokens: 0,
        totalCost: 0,
        costBreakdown: { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 },
        messageCount: 0
      }
    };
  });

  let html = '<div class="hourly-breakdown" data-claude-materialized-hours="true">';
  html += '<h4>' + ccuFormatUsageDateKey(date) + ' ' + __escHtml(__chartLabels.hourlyBreakdown) + '</h4>';

  html += '<div class="chart-tabs">';
  html += '<button class="chart-tab active" data-metric="cost">' + __escHtml(__chartLabels.cost) + '</button>';
  html += '<button class="chart-tab" data-metric="inputTokens">' + __escHtml(__chartLabels.inputTokens) + '</button>';
  html += '<button class="chart-tab" data-metric="outputTokens">' + __escHtml(__chartLabels.outputTokens) + '</button>';
  html += '<button class="chart-tab" data-metric="cacheCreation">' + __escHtml(__chartLabels.cacheCreation) + '</button>';
  html += '<button class="chart-tab" data-metric="cacheRead">' + __escHtml(__chartLabels.cacheRead) + '</button>';
  html += '<button class="chart-tab" data-metric="messages">' + __escHtml(__chartLabels.messages) + '</button>';
  html += '</div>';

  // hc-wrap is self-contained (own Y-axis + scroll); a fixed-height
  // chart-container wrapper would add a second scrollbar.
  html += '<div class="chart-content" id="hourly-chart-' + date + '">';
  html += renderHourlyChart(hourlyData, 'cost');
  html += '</div>';

  html += '<div class="daily-table-container" tabindex="0"><table class="daily-table"><thead><tr>';
  html += '<th>' + __escHtml(__chartLabels.hour) + '</th>';
  html += '<th>' + __escHtml(__chartLabels.cost) + '</th>';
  html += '<th>' + __escHtml(__chartLabels.inputTokens) + '</th>';
  html += '<th>' + __escHtml(__chartLabels.outputTokens) + '</th>';
  html += '<th>' + __escHtml(__chartLabels.cacheCreation) + '</th>';
  html += '<th>' + __escHtml(__chartLabels.cacheRead) + '</th>';
  html += '<th>' + __escHtml(__chartLabels.cacheHitRate) + '</th>';
  html += '<th>' + __escHtml(__chartLabels.messages) + '</th>';
  html += '</tr></thead><tbody>';

  hourlyData.forEach(function(item) {
    html += '<tr data-hour="' + item.hour + '">';
    html += '<td class="date-cell">' + item.hour + '</td>';
    html += '<td class="cost-cell">' + formatValue(item.data.totalCost, 'cost') + '</td>';
    html += '<td class="number-cell">' + item.data.totalInputTokens.toLocaleString(__locale) + '</td>';
    html += '<td class="number-cell">' + item.data.totalOutputTokens.toLocaleString(__locale) + '</td>';
    html += '<td class="number-cell">' + item.data.totalCacheCreationTokens.toLocaleString(__locale) + '</td>';
    html += '<td class="number-cell">' + item.data.totalCacheReadTokens.toLocaleString(__locale) + '</td>';
    html += '<td class="number-cell">' + cacheHitPct(item.data) + '</td>';
    html += '<td class="number-cell">' + item.data.messageCount.toLocaleString(__locale) + '</td>';
    html += '</tr>';
  });

  html += '</tbody></table></div>';
  window['hourlyData_' + date] = hourlyData;
  html += '</div>';
  return html;
}

function renderDailyData(dailyData, monthDate) {
  if (!dailyData || dailyData.length === 0) {
    return '<div class="no-data">' + __escHtml(__chartLabels.noDataMessage) + '</div>';
  }

  const expandableDays = new Set(dailyData
    .filter(function(item) {
      return Object.prototype.hasOwnProperty.call(__claudeLast30HoursByDay, item.date);
    })
    .map(function(item) { return item.date; }));
  let html = '<div class="daily-breakdown" data-claude-alltime-daily="true">';
  html += '<h4>' + ccuFormatUsageDateKey(monthDate, null, true) + ' ' + __escHtml(__chartLabels.dailyBreakdown) + '</h4>';

  html += '<div class="chart-tabs">';
  html += '<button class="chart-tab active" data-metric="cost">' + __escHtml(__chartLabels.cost) + '</button>';
  html += '<button class="chart-tab" data-metric="inputTokens">' + __escHtml(__chartLabels.inputTokens) + '</button>';
  html += '<button class="chart-tab" data-metric="outputTokens">' + __escHtml(__chartLabels.outputTokens) + '</button>';
  html += '<button class="chart-tab" data-metric="cacheCreation">' + __escHtml(__chartLabels.cacheCreation) + '</button>';
  html += '<button class="chart-tab" data-metric="cacheRead">' + __escHtml(__chartLabels.cacheRead) + '</button>';
  html += '<button class="chart-tab" data-metric="messages">' + __escHtml(__chartLabels.messages) + '</button>';
  html += '</div>';

  // hc-wrap is self-contained (own Y-axis + scroll); no chart-container.
  html += '<div class="chart-content" id="daily-chart-' + monthDate + '">';
  html += renderDailyChart(dailyData, 'cost', expandableDays);
  html += '</div>';

  // Per-day token composition for this month (the drill-down of the all-time
  // monthly composition the user clicked).
  html += compositionHtml(dailyData.map(function(item) {
    return {
      label: ccuFormatUsageDateKey(item.date, { month: 'numeric', day: 'numeric' }),
      data: item.data
    };
  }));

  html += '<div class="daily-table-container" tabindex="0"><table class="daily-table"><thead><tr>';
  html += '<th>' + __escHtml(__chartLabels.date) + '</th>';
  html += '<th>' + __escHtml(__chartLabels.cost) + '</th>';
  html += '<th>' + __escHtml(__chartLabels.inputTokens) + '</th>';
  html += '<th>' + __escHtml(__chartLabels.outputTokens) + '</th>';
  html += '<th>' + __escHtml(__chartLabels.cacheCreation) + '</th>';
  html += '<th>' + __escHtml(__chartLabels.cacheRead) + '</th>';
  html += '<th>' + __escHtml(__chartLabels.cacheHitRate) + '</th>';
  html += '<th>' + __escHtml(__chartLabels.messages) + '</th>';
  html += '<th></th>';
  html += '</tr></thead><tbody>';

  dailyData.forEach(function(item) {
    const formattedDate = ccuFormatUsageDateKey(item.date, { month: 'numeric', day: 'numeric' });

    const canExpand = expandableDays.has(item.date);
    html += '<tr class="daily-row" data-date="' + item.date + '">';
    html += '<td class="date-cell">' + formattedDate + '</td>';
    html += '<td class="cost-cell">' + formatValue(item.data.totalCost, 'cost') + '</td>';
    html += '<td class="number-cell">' + item.data.totalInputTokens.toLocaleString(__locale) + '</td>';
    html += '<td class="number-cell">' + item.data.totalOutputTokens.toLocaleString(__locale) + '</td>';
    html += '<td class="number-cell">' + item.data.totalCacheCreationTokens.toLocaleString(__locale) + '</td>';
    html += '<td class="number-cell">' + item.data.totalCacheReadTokens.toLocaleString(__locale) + '</td>';
    html += '<td class="number-cell">' + cacheHitPct(item.data) + '</td>';
    html += '<td class="number-cell">' + item.data.messageCount.toLocaleString(__locale) + '</td>';
    html += '<td class="detail-cell">';
    if (canExpand) {
      var safeItemDate = __escHtml(item.date);
      html += '<button class="detail-button" data-claude-alltime-hourly-toggle data-date="' + safeItemDate + '" ' +
        'data-action="toggleClaudeAllTimeHourlyDetail" data-action-arg="' + safeItemDate + '" aria-expanded="false" ' +
        'aria-controls="claude-alltime-hourly-detail-' + safeItemDate + '" ' +
        'title="' + __escHtml(__chartLabels.hourlyBreakdown) + '">' +
        '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">' +
        '<path class="expand-icon" d="M1.646 4.646a.5.5 0 0 1 .708 0L8 10.293l5.646-5.647a.5.5 0 0 1 .708.708l-6 6a.5.5 0 0 1-.708 0l-6-6a.5.5 0 0 1 0-.708z"/>' +
        '</svg></button>';
    }
    html += '</td>';
    html += '</tr>';
    if (canExpand) {
      html += '<tr class="hourly-detail-row" data-claude-alltime-hourly-detail-row data-date="' +
        item.date + '" style="display: none;"><td colspan="9">' +
        '<div class="hourly-detail-container" id="claude-alltime-hourly-detail-' + item.date + '">' +
        '<div class="loading-indicator">' + __escHtml(__chartLabels.loading) + '</div></div></td></tr>';
    }
  });

  html += '</tbody></table></div>';
  window['dailyData_' + monthDate] = dailyData;
  html += '</div>';
  return html;
}

// Shared gridded chart for the drill-down details (daily under a month,
// hourly under a day). Matches the server-rendered main charts: a Y-axis,
// two dashed reference lines, and — for the cost metric — stacked
// composition bars (input / cache-read / cache-write / output). Other metrics
// render single-colour bars. Each bar carries the cost breakdown as data
// attributes so the in-place metric switcher (updateMainChart) can rebuild.
function griddedChart(items, metric, opts) {
  if (!items || items.length === 0) {
    return '<div class="no-chart-data" role="status">' + __escHtml(__chartLabels.noData) + '</div>';
  }
  const maxHeight = 120;
  function metricValue(d) {
    switch (metric) {
      case 'inputTokens': return d.totalInputTokens;
      case 'outputTokens': return d.totalOutputTokens;
      case 'cacheCreation': return d.totalCacheCreationTokens;
      case 'cacheRead': return d.totalCacheReadTokens;
      case 'messages': return d.messageCount;
      default: return d.totalCost;
    }
  }
  const values = items.map(function(it) { return metricValue(it.data); });
  const maxValue = Math.max.apply(null, values.concat([0]));

  let bars = '';
  items.forEach(function(it, i) {
    const d = it.data;
    const value = values[i];
    const height = maxValue > 0 ? (value / maxValue) * maxHeight : 0;
    const cb = d.costBreakdown || { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 };
    const keyAttr = opts.keyName === 'hour' ? 'data-hour' : 'data-date';
    const key = opts.keyName === 'hour' ? it.hour : it.date;

    let inner = '';
    let cls = 'chart-bar ' + getBarClass(metric);
    if (metric === 'cost') {
      cls = 'chart-bar cost-bar cost-stacked';
      const total = cb.input + cb.output + cb.cacheWrite + cb.cacheRead;
      function seg(v, c) {
        const h = total > 0 ? (v / total) * height : 0;
        return '<div class="stack-seg ' + c + '" style="height: ' + h + 'px;"></div>';
      }
      inner = seg(cb.input, 'seg-input') + seg(cb.cacheRead, 'seg-cache-read') +
              seg(cb.cacheWrite, 'seg-cache-creation') + seg(cb.output, 'seg-output');
    }
    const clickable = typeof opts.clickable === 'function'
      ? opts.clickable(it)
      : opts.clickable;
    if (clickable) { cls += ' clickable'; }

    const visibleValue = opts.hideZeroLabels && value === 0
      ? ''
      : formatValue(value, metric);
    bars += '<div class="hc-col" ' + keyAttr + '="' + key + '">' +
      '<div class="hc-barval">' + visibleValue + '</div>' +
      '<div class="' + cls + '" style="height: ' + height + 'px;" ' +
      'data-cost="' + d.totalCost + '" data-input="' + d.totalInputTokens + '" data-output="' + d.totalOutputTokens + '" ' +
      'data-cache-creation="' + d.totalCacheCreationTokens + '" data-cache-read="' + d.totalCacheReadTokens + '" data-messages="' + d.messageCount + '" ' +
      'data-cost-input="' + cb.input + '" data-cost-output="' + cb.output + '" data-cost-cachewrite="' + cb.cacheWrite + '" data-cost-cacheread="' + cb.cacheRead + '" ' +
      'title="' + opts.getTitle(it, value) + '">' + inner + '</div>' +
      '</div>';
  });

  const xlabels = items.map(function(it) {
    return '<div class="hc-xlabel">' + opts.getLabel(it) + '</div>';
  }).join('');

  return '<div class="hc-wrap">' +
    '<div class="hc-yaxis">' +
    '<span class="hc-yval">' + formatValue(maxValue, metric) + '</span>' +
    '<span class="hc-yval">' + formatValue(maxValue / 2, metric) + '</span>' +
    '<span class="hc-yval">' + formatValue(0, metric) + '</span>' +
    '</div>' +
    '<div class="hc-main"><div class="hc-scroll" tabindex="0">' +
    '<div class="hc-plot"><div class="hc-grid hc-grid-top"></div><div class="hc-grid hc-grid-mid"></div>' +
    '<div class="hc-bars">' + bars + '</div></div>' +
    '<div class="hc-xlabels">' + xlabels + '</div>' +
    '</div></div></div>';
}

function renderDailyChart(dailyData, metric, expandableDays) {
  // Parse 'YYYY-MM-DD' textually: new Date('YYYY-MM-DD') is interpreted as
  // UTC midnight, so getMonth()/getDate() shift back a day in negative-UTC
  // timezones. String parts are timezone-proof.
  function parts(dateStr) { return dateStr.split('-').map(Number); }
  return griddedChart(dailyData, metric, {
    keyName: 'date',
    clickable: function(it) { return !!(expandableDays && expandableDays.has(it.date)); },
    // Show month/day (not just the day number) so the axis isn't ambiguous.
    getLabel: function(it) { var p = parts(it.date); return p[1] + '/' + p[2]; },
    getTitle: function(it, v) {
      var p = parts(it.date);
      var d = new Date(p[0], p[1] - 1, p[2]); // local-time construction
      return d.toLocaleDateString(__locale) + ': ' + formatValue(v, metric);
    }
  });
}

function renderHourlyChart(hourlyData, metric) {
  return griddedChart(hourlyData, metric, {
    keyName: 'hour',
    clickable: false,
    hideZeroLabels: true,
    getLabel: function(it) { return it.hour; },
    getTitle: function(it, v) { return it.hour + ': ' + formatValue(v, metric); }
  });
}

var __ccuPortabilityStatus = null;
function ccuRestorePortabilityStatus() {
  var el = document.getElementById('settingsPortabilityStatus');
  if (!el || !__ccuPortabilityStatus) { return; }
  el.textContent = __ccuPortabilityStatus.text;
  el.classList.toggle('settings-ux-error', __ccuPortabilityStatus.isError === true);
}
function exportUsageData(el) {
  const dataset = el?.dataset?.exportDataset;
  const format = el?.dataset?.exportFormat;
  if (!dataset || !format) return;
  vscode.postMessage({ command: 'exportUsageData', dataset, format });
}
function exportSettingsJson() {
  __ccuPortabilityStatus = null;
  vscode.postMessage({ command: 'exportSettingsJson' });
}
function importSettingsJson() {
  __ccuPortabilityStatus = null;
  vscode.postMessage({ command: 'importSettingsJson' });
}
function shareSettingsSetup() {
  __ccuPortabilityStatus = null;
  vscode.postMessage({ command: 'shareSettingsSetup' });
}
function openExtensionRate() {
  vscode.postMessage({ command: 'openExtensionRate' });
}
function openReleaseRecap() {
  vscode.postMessage({ command: 'openReleaseRecap' });
}

attachDashboardDelegation({
  dismissQuotaWarn,
  refresh,
  openSettings,
  exportUsageData,
  exportSettingsJson,
  importSettingsJson,
  shareSettingsSetup,
  openExtensionRate,
  openReleaseRecap,
  focusSharingTemplate,
  openAnnualReview: () => vscode.postMessage({ command: 'annualReviewOpen', documentId: __boot.documentId }),
  focusComparison,
  generateCombinedHeatmapPreview,
  exportCombinedHeatmap,
  exportCombinedHeatmapPng,
  copyCombinedHeatmapMarkdown,
  resetCombinedHeatmapPreferences,
  showTab,
  backFromAchievementStatistics,
  openAchievementReference,
  openAchievementSettings,
  requestAchievementPin,
  openAchievementStatistics,
  openAchievementDetail,
  requestAchievementSummaryRead,
  requestAchievementShowcaseMode,
  requestAchievementPinMove,
  setAchievementDisclosures,
  openAchievementShare,
  requestAchievementCalibration,
  previewAchievementShare,
  exportAchievementShare,
  backToAchievements,
  resetAllSettings,
  requestLocalDataInventory,
  runLocalDataAction,
  toggleCodexHourlyDetail,
  toggleMonthlyDetail,
  toggleHourlyDetail,
  toggleClaudeAllTimeHourlyDetail,
  sessionRole,
  sessionFilter,
  sessionSignal,
  toggleSessionDetails,
  toggleSessionColumns,
  copyWithFeedback,
  viewConversation,
  resumeSession,
  deleteSession,
  refreshClaudeQuota,
  refreshPricing,
  generateShareCard,
  exportShareCardConfigured,
  exportHeatmap,
  publishHeatmap,
  toggleProjectGroup,
  attrSetScope,
  getAdvice,
  copyOptPrompt,
  sendOptimizer,
  runOptimizer,
  toggleCombinedCustomAccent,
  combinedHeatmapConfigChanged,
  combinedHeatmapMetricChanged,
  combinedHeatmapAmountsChanged,
  toggleCombinedHeatmapPrivacy,
  selectSharingTemplate,
  filterAchievements,
  setAchievementSize,
  setQuotaFormatPreset,
  setQuotaFormatCustom,
  setCodexUsageFormat,
  setSetting,
  sessionModel,
  requestAttribution,
  filterAchievementPinChoices,
});

// Expose chart, refresh, sharing, and achievement helpers expected by Playwright UI
// tests and programmatic hooks without re-enabling inline event attributes.
Object.assign(window, {
  renderHourlyData,
  renderDailyData,
  previewAchievementShare,
  exportAchievementShare,
  restoreAchievementStatisticsReturn,
  backFromAchievementStatistics,
  openAchievementDetail,
  openAchievementSettings,
  openAchievementShare,
  exportHeatmap,
  publishHeatmap,
  exportCombinedHeatmap,
  exportCombinedHeatmapPng,
  copyCombinedHeatmapMarkdown,
  resetCombinedHeatmapPreferences,
  refresh,
  resetAllSettings,
  requestLocalDataInventory,
  runLocalDataAction,
  showProvider,
  showTab,
  ccuVerifyCanonicalPreview,
  ccuRefreshScrollerEntries,
  ccuRefreshSafeScrollLandmark,
  ccuCaptureRefreshContext,
  ccuRestoreAdvicePreviews,
  ccuApplyLocalDataClientAction,
  ccuApplyDashboardDataPatch,
  ccuWriteUiState,
  ccuReadUiState,
  initializeChartRegions,
});
