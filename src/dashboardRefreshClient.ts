/**
 * Root-independent client controller for replacing provider dashboard data
 * without reloading the complete Webview document. The surrounding Webview
 * script owns the render-specific restore functions referenced here.
 */
export function getDashboardRefreshClientScript(): string {
  return `
var __ccuLastDashboardPatchRevision = 0;
var __ccuLastHydrationPatchRevision = 0;
var __ccuLastDocumentPatchRevision = 0;
var __ccuRefreshIdentityAttributes = [
  'aria-controls',
  'data-persist',
  'data-session-id',
  'data-dashboard-tab',
  'data-time-range',
  'data-date',
  'data-hour',
  'data-group',
  'data-sortkey',
  'data-metric',
  'data-project-matrix-range',
  'data-project-matrix-view',
  'data-project-filter',
  'data-project-selection-key',
  'name'
];
var __ccuFocusableSelector = 'a[href],button,input,select,textarea,summary,[tabindex]';
var __ccuRefreshScrollerKinds = [
  ['dashboard-tabs', '.tabs'],
  ['chart', '.hc-scroll'],
  ['table', '.daily-table-container'],
  ['project-heatmap', '.project-matrix-scroll'],
  ['project-trend', '.project-matrix-trend-scroll'],
  ['local-data-table', '.local-data-table-wrap'],
  ['heatmap', '.heatmap-svg'],
  ['share-preview', '.share-preview'],
  ['achievement-share-preview', '.achievement-share-preview'],
  ['advice-preview', '.advice-payload-preview pre']
];
var __ccuRefreshScrollerSelector = __ccuRefreshScrollerKinds
  .map(function(entry) { return entry[1]; })
  .join(',');
var __ccuRefreshScrollLandmarkAttributes = [
  'data-project-matrix',
  'data-project-filter-scope',
  'data-project-matrix-range-panel',
  'data-project-scale-panel',
  'data-project-matrix-heatmap',
  'data-project-matrix-trend',
  'data-codex-time-series',
  'data-codex-last30-daily',
  'data-claude-last30-daily',
  'data-last30-daily',
  'data-codex-alltime-daily',
  'data-codex-today-hourly',
  'data-hourly-overview',
  'data-advice-provider',
  'data-date',
  'data-month'
];

function ccuRefreshScope(element, panel) {
  var tab = element && element.closest ? element.closest('.tab-content[id]') : null;
  return tab || panel;
}

function ccuRefreshDescriptor(element, panel, allowOwner) {
  if (!element || !panel || !panel.contains(element) || !element.tagName) { return null; }
  if (element.id && element.id.length <= 256) {
    return { kind: 'id', value: element.id };
  }
  var scope = ccuRefreshScope(element, panel);
  var tag = element.tagName.toLowerCase();
  for (var i = 0; i < __ccuRefreshIdentityAttributes.length; i += 1) {
    var attribute = __ccuRefreshIdentityAttributes[i];
    var value = element.getAttribute(attribute);
    if (value === null || value.length > 512) { continue; }
    var matches = Array.prototype.filter.call(scope.getElementsByTagName(tag), function(candidate) {
      return candidate.getAttribute(attribute) === value;
    });
    return {
      kind: 'attribute',
      scopeId: scope.id || 'provider-panel',
      tag: tag,
      attribute: attribute,
      value: value,
      occurrence: Math.max(0, matches.indexOf(element))
    };
  }
  if (allowOwner !== false) {
    var owner = element.parentElement;
    while (owner && owner !== panel) {
      var ownerDescriptor = ccuRefreshDescriptor(owner, panel, false);
      if (ownerDescriptor) {
        var descendants = Array.prototype.slice.call(owner.querySelectorAll(__ccuFocusableSelector));
        var descendantIndex = descendants.indexOf(element);
        if (descendantIndex >= 0) {
          return { kind: 'descendant', owner: ownerDescriptor, focusIndex: descendantIndex };
        }
      }
      owner = owner.parentElement;
    }
  }
  var focusables = Array.prototype.slice.call(scope.querySelectorAll(__ccuFocusableSelector));
  var focusIndex = focusables.indexOf(element);
  return focusIndex < 0 ? null : {
    kind: 'focus-index',
    scopeId: scope.id || 'provider-panel',
    focusIndex: focusIndex
  };
}

function ccuResolveRefreshDescriptor(descriptor, panel) {
  if (!descriptor || !panel) { return null; }
  if (descriptor.kind === 'id') {
    var byId = document.getElementById(descriptor.value);
    return byId && panel.contains(byId) ? byId : null;
  }
  if (descriptor.kind === 'descendant') {
    var owner = ccuResolveRefreshDescriptor(descriptor.owner, panel);
    if (!owner) { return null; }
    return owner.querySelectorAll(__ccuFocusableSelector)[descriptor.focusIndex] || null;
  }
  var scope = descriptor.scopeId === 'provider-panel'
    ? panel
    : document.getElementById(descriptor.scopeId);
  if (!scope || !panel.contains(scope)) { return null; }
  if (descriptor.kind === 'focus-index') {
    return scope.querySelectorAll(__ccuFocusableSelector)[descriptor.focusIndex] || null;
  }
  if (descriptor.kind !== 'attribute') { return null; }
  var matches = Array.prototype.filter.call(scope.getElementsByTagName(descriptor.tag), function(candidate) {
    return candidate.getAttribute(descriptor.attribute) === descriptor.value;
  });
  return matches[descriptor.occurrence] || null;
}

function ccuRefreshSafeScrollLandmark(attribute, value) {
  if (attribute === 'data-project-matrix') {
    return value === 'claude' || value === 'codex' ? value : '';
  }
  if (attribute === 'data-project-filter-scope') { return /^[a-f0-9]{32}$/.test(value) ? value : ''; }
  if (attribute === 'data-project-matrix-range-panel') {
    return value === '30' || value === '90' ? value : '';
  }
  if (attribute === 'data-project-scale-panel') { return ['day','week','month'].indexOf(value) >= 0 ? value : ''; }
  if (attribute === 'data-advice-provider') {
    return value === 'claude' || value === 'codex' || value === 'optimizer' ? value : '';
  }
  if (attribute === 'data-date') {
    return /^\\d{4}-\\d{2}-\\d{2}$/.test(value) ? value : '';
  }
  if (attribute === 'data-month') {
    return /^\\d{4}-\\d{2}$/.test(value) ? value : '';
  }
  return value === '' ? 'present' : '';
}

function ccuRefreshScrollerBaseKey(element, panel) {
  if (!element || !element.matches) { return ''; }
  var scope = ccuRefreshScope(element, panel);
  var allowedScopeIds = [
    'overview', 'sessions', 'workspaces', 'insights', 'achievements', 'settings'
  ];
  var scopeId = scope !== panel && allowedScopeIds.indexOf(scope.id) !== -1
    ? scope.id
    : 'provider-panel';
  var kind = '';
  for (var i = 0; i < __ccuRefreshScrollerKinds.length; i += 1) {
    if (element.matches(__ccuRefreshScrollerKinds[i][1])) {
      kind = __ccuRefreshScrollerKinds[i][0];
      break;
    }
  }
  if (!kind) { return ''; }
  var landmarks = [];
  var owner = element;
  while (owner && owner !== scope.parentElement) {
    for (var j = 0; j < __ccuRefreshScrollLandmarkAttributes.length; j += 1) {
      var attribute = __ccuRefreshScrollLandmarkAttributes[j];
      if (!owner.hasAttribute(attribute)) { continue; }
      var safeValue = ccuRefreshSafeScrollLandmark(attribute, owner.getAttribute(attribute) || '');
      if (safeValue) { landmarks.push(attribute + '=' + safeValue); }
    }
    if (owner === scope) { break; }
    owner = owner.parentElement;
  }
  return scopeId + '|' + kind + '|' + landmarks.join('/');
}

function ccuRefreshScrollerEntries(panel) {
  var occurrences = {};
  var entries = [];
  Array.prototype.forEach.call(
    panel.querySelectorAll(__ccuRefreshScrollerSelector),
    function(scroller) {
      var baseKey = ccuRefreshScrollerBaseKey(scroller, panel);
      if (!baseKey) { return; }
      var occurrence = occurrences[baseKey] || 0;
      occurrences[baseKey] = occurrence + 1;
      entries.push({ scroller: scroller, key: baseKey + '|' + occurrence });
    },
  );
  return entries;
}

function ccuCaptureLocalScrollPositions(panel) {
  var positions = [];
  ccuRefreshScrollerEntries(panel).forEach(function(entry) {
    var scroller = entry.scroller;
    if (!(scroller.scrollLeft > 0) && !(scroller.scrollTop > 0)) { return; }
    positions.push({
      key: entry.key,
      scrollLeft: scroller.scrollLeft,
      scrollTop: scroller.scrollTop
    });
  });
  return positions;
}

function ccuRestoreLocalScrollPositions(positions, panel) {
  if (!positions || positions.length === 0) { return; }
  var saved = {};
  positions.forEach(function(position) {
    if (
      position &&
      typeof position.key === 'string' &&
      typeof position.scrollLeft === 'number' &&
      typeof position.scrollTop === 'number'
    ) {
      saved[position.key] = {
        scrollLeft: position.scrollLeft,
        scrollTop: position.scrollTop
      };
    }
  });
  ccuRefreshScrollerEntries(panel).forEach(function(entry) {
    if (Object.prototype.hasOwnProperty.call(saved, entry.key)) {
      entry.scroller.scrollLeft = saved[entry.key].scrollLeft;
      entry.scroller.scrollTop = saved[entry.key].scrollTop;
    }
  });
}

function ccuCaptureAdvicePreviews(panel) {
  var previews = [];
  panel.querySelectorAll('.advice-payload-preview[data-advice-preview]').forEach(function(preview) {
    var provider = preview.getAttribute('data-advice-preview');
    var snapshotId = preview.getAttribute('data-snapshot-id');
    var body = preview.querySelector('[data-advice-preview-body]');
    if (
      (provider !== 'claude' && provider !== 'codex') ||
      !snapshotId ||
      !/^snapshot-[a-f0-9]{24}$/.test(snapshotId) ||
      !body ||
      body.textContent.length > 16 * 1024 * 1024
    ) { return; }
    var elements = adviceConsentElements(provider);
    previews.push({
      provider: provider,
      snapshotId: snapshotId,
      hidden: preview.hidden,
      open: preview.open,
      body: body.textContent,
      digest: (preview.querySelector('[data-advice-preview-digest]') || {}).textContent || '',
      mode: (preview.querySelector('[data-advice-preview-mode]') || {}).textContent || '',
      contentType: (preview.querySelector('[data-advice-preview-content-type]') || {}).textContent || '',
      bytes: (preview.querySelector('[data-advice-preview-bytes]') || {}).textContent || '',
      count: (preview.querySelector('[data-advice-preview-count]') || {}).textContent || '',
      endpoint: preview.getAttribute('data-preview-endpoint'),
      apiFormat: preview.getAttribute('data-preview-api-format'),
      model: preview.getAttribute('data-preview-model'),
      sendDisabled: elements.sendButton ? elements.sendButton.disabled : true,
      sendText: elements.sendButton ? elements.sendButton.textContent : '',
      statusText: elements.consentStatus ? elements.consentStatus.textContent : ''
    });
  });
  return previews;
}

function ccuValidatedAdviceSnapshotIds(value) {
  var active = {};
  if (!value || Object.prototype.toString.call(value) !== '[object Object]') {
    return active;
  }
  ['claude', 'codex'].forEach(function(provider) {
    var snapshotId = value[provider];
    if (typeof snapshotId === 'string' && /^snapshot-[a-f0-9]{24}$/.test(snapshotId)) {
      active[provider] = snapshotId;
    }
  });
  return active;
}

function ccuDiscardCapturedAdvicePreview(saved) {
  if (!saved || typeof saved !== 'object') { return; }
  saved.body = '';
  saved.digest = '';
  saved.mode = '';
  saved.contentType = '';
  saved.bytes = '';
  saved.count = '';
  saved.endpoint = '';
  saved.apiFormat = '';
  saved.model = '';
  saved.sendText = '';
  saved.statusText = '';
}

function ccuRestoreAdvicePreviews(previews, adviceSnapshotIds) {
  var active = ccuValidatedAdviceSnapshotIds(adviceSnapshotIds);
  (previews || []).forEach(function(saved) {
    if (
      !saved ||
      (saved.provider !== 'claude' && saved.provider !== 'codex') ||
      typeof saved.snapshotId !== 'string' ||
      !/^snapshot-[a-f0-9]{24}$/.test(saved.snapshotId) ||
      active[saved.provider] !== saved.snapshotId ||
      !ccuVerifyRequestDestination(saved)
    ) {
      ccuDiscardCapturedAdvicePreview(saved);
      return;
    }
    var elements = adviceConsentElements(saved.provider);
    if (!elements.preview) { return; }
    var preview = elements.preview;
    var setText = function(selector, value) {
      var target = preview.querySelector(selector);
      if (target && typeof value === 'string') { target.textContent = value; }
    };
    setText('[data-advice-preview-body]', saved.body);
    setText('[data-advice-preview-digest]', saved.digest);
    setText('[data-advice-preview-mode]', saved.mode);
    setText('[data-advice-preview-content-type]', saved.contentType);
    setText('[data-advice-preview-bytes]', saved.bytes);
    setText('[data-advice-preview-count]', saved.count);
    setText('[data-advice-preview-destination]', ccuRequestDestinationText(saved));
    preview.setAttribute('data-snapshot-id', saved.snapshotId);
    preview.setAttribute('data-preview-endpoint', saved.endpoint);
    preview.setAttribute('data-preview-api-format', saved.apiFormat);
    preview.setAttribute('data-preview-model', saved.model);
    preview.hidden = saved.hidden === true;
    preview.open = saved.open === true;
    if (elements.sendButton) {
      elements.sendButton.disabled = saved.sendDisabled !== false;
      if (typeof saved.sendText === 'string') { elements.sendButton.textContent = saved.sendText; }
    }
    if (elements.consentStatus && typeof saved.statusText === 'string') {
      elements.consentStatus.textContent = saved.statusText;
    }
  });
}

function ccuCaptureRefreshAnchor(panel, focusedDescriptor) {
  var focused = focusedDescriptor ? ccuResolveRefreshDescriptor(focusedDescriptor, panel) : null;
  if (focused) {
    var focusedRect = focused.getBoundingClientRect();
    if (focusedRect.height > 0 && focusedRect.bottom > 0 && focusedRect.top < window.innerHeight) {
      return { descriptor: focusedDescriptor, top: focusedRect.top };
    }
  }
  var activePanel = panel.querySelector('.tab-content.active') || panel;
  var selector = '[id],[aria-controls],[data-persist],[data-date],[data-hour],[data-group]';
  var best = null;
  Array.prototype.forEach.call(activePanel.querySelectorAll(selector), function(candidate) {
    var rect = candidate.getBoundingClientRect();
    if (rect.height <= 0 || rect.bottom <= 0 || rect.top >= window.innerHeight) { return; }
    var score = Math.abs(rect.top);
    if (best && score >= best.score) { return; }
    var descriptor = ccuRefreshDescriptor(candidate, panel, false);
    if (!descriptor) { return; }
    best = { descriptor: descriptor, top: rect.top, score: score };
  });
  return best ? { descriptor: best.descriptor, top: best.top } : null;
}

function ccuCaptureTransientControl(element, panel) {
  if (!element || !element.matches || !element.matches('input,select,textarea')) { return null; }
  // Consent is durable host-owned state. Preserving a focused checkbox value
  // across a patch could visually revive permission that the host just revoked.
  if (element.matches('[data-advice-consent-kind]')) { return null; }
  var descriptor = ccuRefreshDescriptor(element, panel, true);
  if (!descriptor) { return null; }
  var state = { descriptor: descriptor, value: element.value };
  if (element.matches('input[type="checkbox"],input[type="radio"]')) {
    state.checked = element.checked;
  }
  if (typeof element.selectionStart === 'number' && typeof element.selectionEnd === 'number') {
    state.selectionStart = element.selectionStart;
    state.selectionEnd = element.selectionEnd;
    state.selectionDirection = element.selectionDirection;
  }
  return state;
}

function ccuCaptureRefreshContext(panel) {
  var focused = document.activeElement && panel.contains(document.activeElement)
    ? document.activeElement
    : null;
  var focus = ccuRefreshDescriptor(focused, panel, true);
  // A deliberately removed control may nominate at most two existing focus targets.
  // These are transient DOM descriptors, never client state or host commands.
  var focusFallbacks = focused && focused.getAttribute ?
    (focused.getAttribute('data-refresh-focus-fallback') || '').split(' ').slice(0, 2).map(function(id) {
      if (!id || id.length > 256) { return null; }
      var target = document.getElementById(id);
      if (!target || !panel.contains(target) || !target.matches(__ccuFocusableSelector)) { return null; }
      return { descriptor: { kind: 'id', value: id }, top: target.getBoundingClientRect().top };
    }).filter(Boolean) : [];
  var controls = [];
  var seen = [];
  [focused, document.getElementById('optDraft'), document.getElementById('optResolve'),
    document.getElementById('optDistil'), document.getElementById('optAesthetic')]
    .forEach(function(element) {
      if (!element || seen.indexOf(element) !== -1 || !panel.contains(element)) { return; }
      seen.push(element);
      var captured = ccuCaptureTransientControl(element, panel);
      if (captured) { controls.push(captured); }
    });
  return {
    focus: focus,
    focusFallbacks: focusFallbacks,
    anchor: ccuCaptureRefreshAnchor(panel, focus),
    controls: controls,
    advicePreviews: ccuCaptureAdvicePreviews(panel),
    localScrollPositions: ccuCaptureLocalScrollPositions(panel),
    scrollY: window.scrollY
  };
}

function ccuRestoreTransientControls(context, panel) {
  (context.controls || []).forEach(function(saved) {
    var control = ccuResolveRefreshDescriptor(saved.descriptor, panel);
    if (!control || !control.matches || !control.matches('input,select,textarea')) { return; }
    control.value = saved.value;
    if (typeof saved.checked === 'boolean') { control.checked = saved.checked; }
    if (
      typeof saved.selectionStart === 'number' &&
      typeof saved.selectionEnd === 'number' &&
      typeof control.setSelectionRange === 'function'
    ) {
      try { control.setSelectionRange(saved.selectionStart, saved.selectionEnd, saved.selectionDirection); } catch (e) {}
    }
  });
}

function ccuResolveRefreshFocus(descriptor, panel) {
  var target = ccuResolveRefreshDescriptor(descriptor, panel);
  // A surviving ID is not a usable focus target when the confirmed patch
  // disables it (for example Up after moving a pin to the first position).
  if (!target || target.disabled === true ||
      (target.matches && target.matches(':disabled'))) { return null; }
  return target;
}
function ccuRestoreRefreshPosition(context, panel, isHydration) {
  if (isHydration) {
    if (typeof restoreScrollPosition === 'function') restoreScrollPosition();
    else __ccuUiReady = true;
    return;
  }
  requestAnimationFrame(function() {
    requestAnimationFrame(function() {
      var anchor = context.anchor
        ? ccuResolveRefreshDescriptor(context.anchor.descriptor, panel)
        : null;
      var fallback = (context.focusFallbacks || []).find(function(saved) {
        return !!ccuResolveRefreshFocus(saved.descriptor, panel);
      });
      var anchorTop = context.anchor ? context.anchor.top : 0;
      if (!anchor && fallback) {
        anchor = ccuResolveRefreshDescriptor(fallback.descriptor, panel);
        anchorTop = fallback.top;
      }
      if (anchor) {
        window.scrollBy(0, anchor.getBoundingClientRect().top - anchorTop);
      } else {
        window.scrollTo(0, context.scrollY);
      }
      ccuRestoreLocalScrollPositions(context.localScrollPositions, panel);
      var focused = ccuResolveRefreshFocus(context.focus, panel) ||
        (fallback ? ccuResolveRefreshFocus(fallback.descriptor, panel) : null);
      if (focused && typeof focused.focus === 'function') {
        try { focused.focus({ preventScroll: true }); } catch (e) { focused.focus(); }
      }
      ccuRestoreLocalScrollPositions(context.localScrollPositions, panel);
      if (anchor) {
        window.scrollBy(0, anchor.getBoundingClientRect().top - anchorTop);
      }
      __ccuUiReady = true;
    });
  });
}

function ccuRestoreDashboardUiAfterPatch(context, panel, tab, adviceSnapshotIds, isHydration) {
  if (ccuProviderName() !== 'compare') {
    if (!isHydration) {
      try { localStorage.setItem('ccu.activeTab', tab); } catch (e) {}
      if (typeof ccuReadUiState === 'function' && typeof ccuWriteUiState === 'function' && ccuReadUiState().activeTab !== tab) {
        ccuWriteUiState('activeTab', tab);
      }
    }
    showTab(tab, true);
  }
  restoreSessionFilter();
  if (typeof syncClaudeQuotaPaceDedup === 'function') {
    syncClaudeQuotaPaceDedup();
  }
  restorePersistedDetails();
  restoreAchievementFilter();
  restoreClaudeDrilldownDetails();
  restoreCodexHourlyDetails();
  restoreSessionDetails();
  restoreTableSorts(panel);
  if (typeof ccuRestoreSessionSort === 'function') ccuRestoreSessionSort();
  restoreChartMetrics(panel);
  initializeChartDrilldowns(panel);
  initializeHourlyOverviewSelections(panel);
  restoreHourlyOverviewSelections(panel);
  initializeStatusRegions(panel);
  restoreCombinedHeatmapConfig();
  restoreShareCardDraft();
  restoreProjectMatrixState(panel);
  var historyFocus = typeof ccuRestoreProjectHistory === 'function' ? ccuRestoreProjectHistory(panel) : null;
  ccuRestoreTransientControls(context, panel);
  if (typeof settingsUx !== 'undefined') settingsUx.restore();
  if (typeof ccuRestorePortabilityStatus === 'function') ccuRestorePortabilityStatus();
  if (typeof ccuInitializeHeatmapDrilldowns === 'function') ccuInitializeHeatmapDrilldowns();
  scSyncPreviewStatus();
  // Display hydration is not a deliberate preview or export action. Reapply
  // saved choices against the newly earned badges and recalculate capacity.
  restoreSharingTemplate();
  restoreAchievementShareSelection();
  restoreAchievementReturnFocus();
  restoreAdviceEffectivenessState();
  ccuRestoreAdvicePreviews(context.advicePreviews, adviceSnapshotIds);
  formatOptSettings();
  requestLocalDataInventoryForVisibleSettings();
  var handledPostHydration = typeof ccuApplyPostHydrationActions === 'function'
    ? ccuApplyPostHydrationActions(tab)
    : false;
  if (handledPostHydration) __ccuUiReady = true;
  else if (historyFocus && typeof ccuFocusHistory === 'function') ccuFocusHistory(historyFocus);
  else ccuRestoreRefreshPosition(context, panel, isHydration);
}

function ccuApplyDashboardDataPatch(message) {
  var revision = message && message.revision;
  if (!Number.isSafeInteger(revision) || revision <= 0) { return false; }
  var isActivePanel = message.mode === 'active-panel';
  var isHydration = isActivePanel && message.hydration === true;
  // The host uses one sequence for both lanes. The browser fixture uses
  // separate sequences to inject synthetic live and hydration messages.
  if (message.documentId !== undefined) {
    if (message.documentId !== __ccuDocumentId) { return false; }
    if (revision <= __ccuLastDocumentPatchRevision) {
      vscode.postMessage({ command: 'dashboardDataPatchAck', revision: revision, ok: true });
      return true;
    }
  } else if (isHydration) {
    if (revision <= __ccuLastHydrationPatchRevision) {
      vscode.postMessage({ command: 'dashboardDataPatchAck', revision: revision, ok: true });
      return true;
    }
  } else if (revision <= __ccuLastDashboardPatchRevision) {
    vscode.postMessage({ command: 'dashboardDataPatchAck', revision: revision, ok: true });
    return true;
  }
  var panel = document.getElementById('provider-panel');
  if (message.mode === 'compare-range') {
    var oldUsage = panel && panel.querySelector('#compare-usage');
    var replacement = document.createElement('template');
    if (oldUsage && message.provider === 'compare' && ccuProviderName() === 'compare' &&
        message.tab === 'all' && typeof message.html === 'string' &&
        message.html.length <= 32 * 1024 * 1024 && !/<script(?:\\s|>)/i.test(message.html)) {
      replacement.innerHTML = message.html.trim();
    }
    var nextUsage = replacement.content.firstElementChild;
    var ok = !!(nextUsage && nextUsage.id === 'compare-usage' && replacement.content.childElementCount === 1);
    if (ok) {
      oldUsage.replaceWith(nextUsage);
      if (message.documentId !== undefined) __ccuLastDocumentPatchRevision = revision;
      else __ccuLastDashboardPatchRevision = revision;
    }
    vscode.postMessage({ command: 'dashboardDataPatchAck', revision: revision, ok: ok });
    return ok;
  }
  var allowedTabs = ['overview', 'sessions', 'workspaces', 'insights', 'achievements', 'settings'];
  var incomingTab = message.tab ?? message.activeTab;
  var route = message.provider === 'compare' || allowedTabs.indexOf(incomingTab) !== -1
    ? undefined
    : resolveDashboardRoute(incomingTab);
  var patchTab = route && !route.subTab ? route.tab : incomingTab;
  var targetPanel = isActivePanel && typeof patchTab === 'string' &&
    (message.panelId === incomingTab || message.panelId === patchTab)
    ? document.getElementById(patchTab)
    : null;
  var bannerValid = !isActivePanel ||
    message.quotaBannerHtml === undefined ||
    (typeof message.quotaBannerHtml === 'string' &&
      message.quotaBannerHtml.length <= 1024 * 1024 &&
      !/<script(?:\\s|>)/i.test(message.quotaBannerHtml));
  var valid = panel &&
    (message.provider === 'claude' ||
      message.provider === 'codex' ||
      message.provider === 'antigravity' ||
      message.provider === 'compare') &&
    message.provider === ccuProviderName() &&
    (message.provider === 'compare'
      ? (!isActivePanel && patchTab === 'all')
      : allowedTabs.indexOf(patchTab) !== -1) &&
    (!isActivePanel || (targetPanel && panel.contains(targetPanel))) &&
    bannerValid &&
    typeof message.html === 'string' &&
    message.html.length <= 32 * 1024 * 1024 &&
    !/<script(?:\\s|>)/i.test(message.html) &&
    message.claudeLast30HoursByDay &&
    Object.prototype.toString.call(message.claudeLast30HoursByDay) === '[object Object]';
  if (!valid) {
    vscode.postMessage({ command: 'dashboardDataPatchAck', revision: revision, ok: false });
    return false;
  }
  try {
    var selectedPanel = isActivePanel && panel.querySelector('.tab-content.active');
    var isEmptyHydration = isHydration && selectedPanel === targetPanel && !targetPanel.innerHTML;
    var context = isEmptyHydration
      ? { controls: [], advicePreviews: [], localScrollPositions: [], scrollY: window.scrollY }
      : ccuCaptureRefreshContext(panel);
    if (__ccuScrollSaveTimer) {
      clearTimeout(__ccuScrollSaveTimer);
      __ccuScrollSaveTimer = 0;
    }
    __ccuScrollDirty = false;
    __ccuUiReady = false;
    var timeRange = message.activeTimeRange === undefined
      ? route?.timeRange
      : normalizeGlobalTimeRange(message.activeTimeRange) ?? route?.timeRange;
    if (timeRange) ccuApplyTimeRange(timeRange);
    if (isActivePanel) {
      targetPanel.innerHTML = message.html;
      targetPanel.setAttribute('data-panel-hydrated', 'true');
      if (typeof message.quotaBannerHtml === 'string') {
        var bannerHost = document.getElementById('ccu-quota-banner');
        if (bannerHost && panel.contains(bannerHost) && bannerHost.innerHTML !== message.quotaBannerHtml) {
          bannerHost.innerHTML = message.quotaBannerHtml;
        }
      }
      if (message.invalidateOtherTabs === true) {
        panel.querySelectorAll('.tab-content').forEach(function(other) {
          if (other !== targetPanel) {
            other.setAttribute('data-panel-hydrated', 'false');
            // Keep a late refresh from destroying the newly selected view
            // and its focused control before the follow-up patch arrives.
            if (other !== selectedPanel) other.innerHTML = '';
          }
        });
      }
      if (
        patchTab === 'overview' ||
        Object.keys(message.claudeLast30HoursByDay).length > 0
      ) {
        __claudeLast30HoursByDay = message.claudeLast30HoursByDay;
      }
    } else {
      // A full provider refresh must not discard a partially edited date or
      // an open validation message. Normal active-panel patches leave it intact.
      var rangeControls = message.provider !== 'compare' && document.getElementById('dashboard-time-range');
      panel.innerHTML = message.html;
      if (rangeControls) {
        document.getElementById('dashboard-time-range')?.replaceChildren(...rangeControls.childNodes);
      }
      __claudeLast30HoursByDay = message.claudeLast30HoursByDay;
    }
    if (message.documentId !== undefined) {
      __ccuLastDocumentPatchRevision = revision;
    } else if (isHydration) {
      __ccuLastHydrationPatchRevision = revision;
    } else {
      __ccuLastDashboardPatchRevision = revision;
    }
    var selectedTab = selectedPanel ? selectedPanel.id : patchTab;
    if (timeRange) ccuSaveNavigationState(selectedTab);
    ccuRestoreDashboardUiAfterPatch(context, panel, selectedTab, message.adviceSnapshotIds, isEmptyHydration);
    // A slow refresh may invalidate the tab selected after its request.
    // Keep the user's selection and request the missing content.
    if (selectedPanel && selectedPanel.getAttribute('data-panel-hydrated') === 'false') {
      vscode.postMessage({ command: 'hydrateTabPanel', tab: selectedTab, documentId: __ccuDocumentId });
    }
    if (typeof ccuSetRefreshButtonBusy === 'function') {
      ccuSetRefreshButtonBusy(false);
    }
    vscode.postMessage({ command: 'dashboardDataPatchAck', revision: revision, ok: true });
    return true;
  } catch (e) {
    __ccuUiReady = true;
    vscode.postMessage({ command: 'dashboardDataPatchAck', revision: revision, ok: false });
    return false;
  }
}

// A full provider-panel swap during wheel/trackpad motion forces layout on the
// scrolling frame. Keep the newest patch in memory until the burst quiets;
// the cap ensures a long continuous gesture cannot starve live data forever.
var __ccuLastScrollEventAt = -Infinity;
var __ccuScrollPatchPending = null;
var __ccuScrollPatchQuietTimer = 0;
var __ccuScrollPatchMaxTimer = 0;
function ccuFlushScrollPatch() {
  if (__ccuScrollPatchQuietTimer) { clearTimeout(__ccuScrollPatchQuietTimer); }
  if (__ccuScrollPatchMaxTimer) { clearTimeout(__ccuScrollPatchMaxTimer); }
  __ccuScrollPatchQuietTimer = 0;
  __ccuScrollPatchMaxTimer = 0;
  var latest = __ccuScrollPatchPending;
  __ccuScrollPatchPending = null;
  if (latest) { ccuApplyDashboardDataPatch(latest); }
}
function ccuScheduleScrollPatchQuiet() {
  if (__ccuScrollPatchQuietTimer) { clearTimeout(__ccuScrollPatchQuietTimer); }
  __ccuScrollPatchQuietTimer = setTimeout(ccuFlushScrollPatch, 120);
}
window.addEventListener('scroll', function() {
  __ccuLastScrollEventAt = performance.now();
  if (__ccuScrollPatchPending) { ccuScheduleScrollPatchQuiet(); }
}, { passive: true });
function ccuQueueDashboardDataPatch(message) {
  if (message && message.documentId !== undefined && message.documentId !== __ccuDocumentId) { return; }
  if (message && message.mode === 'active-panel' && message.hydration === true) {
    ccuApplyDashboardDataPatch(message);
    return;
  }
  if (!__ccuScrollPatchPending && performance.now() - __ccuLastScrollEventAt >= 120) {
    ccuApplyDashboardDataPatch(message);
    return;
  }
  __ccuScrollPatchPending = message;
  ccuScheduleScrollPatchQuiet();
  if (!__ccuScrollPatchMaxTimer) {
    __ccuScrollPatchMaxTimer = setTimeout(ccuFlushScrollPatch, 500);
  }
}
`;
}
