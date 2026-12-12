import * as vscode from 'vscode';
import {achievementTitleWithoutRank} from '../../achievementTitles';
import {achievementUiIcon} from '../../achievementUiIcons';
import {compactAchievementLevelNotes,achievementCurrentValue} from '../../achievementDetailPresentation';
import { I18n, achievementCopyFor, achievementAppearanceCopyFor, achievementEffortCopyFor, achievementRecordStatusCopyFor, achievementEvidenceHintCopyFor } from '../../i18n';
import {CODEX_ACHIEVEMENT_EFFORTS,EFFORT_STATISTICS_PRICEBOOK_VERSION,EFFORT_STATISTICS_REFERENCE_DATE} from '../../achievementEffortStatistics';
import {EFFORT_PROCESSED,EFFORT_OUTPUT,EFFORT_ROOTS} from '../../achievementCollaboration';
import { achievementConditionFor } from '../../achievementConditions';
import { achievementUnitFor } from '../../achievementUnit';
import {API_ACHIEVEMENT_DEFINITIONS, isAchievementMoneyId} from '../../achievementMoneyCatalog';
import {achievementMoneyCopyFor} from '../../achievementMoneyCopy';
import { achievementRuleVersion, isRollingSevenDayAchievement } from '../../achievementRuleVersions';
import {achievementRollingCopyFor} from '../../achievementRollingCopy';
import {
  ACHIEVEMENT_SERIES,
  AchievementGroup,
  AchievementId,
  AchievementResult,
} from '../../achievements';
import { highestEarnedAchievements, selectShareAchievements } from '../../achievementShare';
import { getAchievementMoneyPricebook } from '../../achievementMoney';
import { ACHIEVEMENT_IMAGE_FILES, achievementImageDataUrl, renderAchievementWebviewIcon } from '../../achievementIcons';
import { formatAchievementCompact, formatAchievementInteger } from '../../achievementFormat';
import { nextAchievementStage } from '../../achievementStages';
import { ACHIEVEMENT_GALLERY, achievementGalleryKey } from '../../achievementGallery';
import { selectAchievementOverview, retainAchievementOverview, projectAchievementRecords, modelRainbowNextEligibility } from '../../achievementOverview';
import {
  achievementEvidenceDomain,
  AchievementEvidenceState,
} from '../../achievementEvidence';
import { AchievementRecord } from '../../achievementRecordStore';
import {
  SAFE_EXPLORATION_FEATURES,
} from '../../achievementActivity';
import {
  SharingTemplate,
} from '../../sharingCommandIntent';
import * as path from 'path';
import {
  resolveTimeZone,
} from '../../dateKeys';
import type { WebviewHost } from '../types';
import { combinedHeatmapUiCopy } from '../sharingCopy';

export function achievementCalibrationStatus(host: WebviewHost): string {
    const copy = I18n.achievementManagement;
    if (host.achievementCalibrationPending) return copy.recalibrating;
    if (host.achievementCalibrationFailed) return copy.recalibrationFailed;
    if (host.achievementCalibrationPartial) return copy.recalibratedPartial;
    return host.achievementCalibrationCompleted ? copy.recalibrated : '';
}

export function renderAchievementEffortStatistics(this: WebviewHost, tierInput: number): string {
    if (!this.setting<boolean>('enableAchievements',true)) return '';
    const locale = I18n.getCurrentLanguage(), copy = achievementEffortCopyFor(locale);
    const badge = achievementCopyFor(locale);
    const unavailable = (reason: string) => '<p class="achievement-proof-status">' + this.escapeHtml(reason) + '</p>';
    if (this.revokedAchievementEvidence.has('codex')) return unavailable(badge.evidenceStale);
    const data = (this.acceptedCodexAchievement?.signals ?? this.codexAchievementSignals).effortStatistics;
    if (!data || data.pricingVersion !== EFFORT_STATISTICS_PRICEBOOK_VERSION ||
        data.referenceDate !== EFFORT_STATISTICS_REFERENCE_DATE || !Array.isArray(data.rows) || data.rows.length !== 6 ||
        data.rows.some((row,index) => row.effort !== CODEX_ACHIEVEMENT_EFFORTS[index] ||
          [row.processed,row.output,row.qualifyingRoots,row.pricedTokens,row.unpricedTokens].some(value =>
            !Number.isSafeInteger(value) || value < 0) || row.output > row.processed ||
          row.pricedTokens + row.unpricedTokens !== row.processed ||
          !Number.isFinite(row.pricingCoverage) || row.pricingCoverage < 0 || row.pricingCoverage > 1)) {
      return unavailable(this.codexLoading ? badge.evidenceLoading : badge.evidenceEffort);
    }
    const tier = Number.isInteger(tierInput) && tierInput >= 0 && tierInput < 3 ? tierInput : 0;
    const targets = [EFFORT_PROCESSED[tier],EFFORT_OUTPUT[tier],EFFORT_ROOTS[tier]];
    const labels = [copy.processed,copy.output,copy.tasks];
    const compact = (value:number) => formatAchievementCompact(value,I18n.getLocale());
    const rows = data.rows.map(row => {
      const values = [row.processed,row.output,row.qualifyingRoots];
      const joint = Math.floor(Math.min(1,...values.map((value,index) => value / targets[index]))*100);
      const lower = row.status === 'overflow' ? '≥' : '';
      const metrics = values.map((value,index) => {
        const full = labels[index] + ': ' + lower + formatAchievementInteger(value,I18n.getLocale()) + ' / ' +
          formatAchievementInteger(targets[index],I18n.getLocale());
        return '<div class="achievement-effort-metric"><span>' + this.escapeHtml(labels[index]) + '</span><strong title="' +
          this.escapeHtml(full) + '">' + this.escapeHtml(lower + compact(value) + ' / ' + compact(targets[index])) + '</strong>' +
          '<progress data-effort-progress="' + ['processed','output','tasks'][index] + '" max="' + targets[index] +
          '" value="' + Math.min(targets[index],value) + '" aria-label="' + this.escapeHtml(full) + '"></progress></div>';
      }).join('');
      const available = row.valid && (row.status === 'complete' || row.status === 'partial') &&
        row.microUsd !== null && Number.isSafeInteger(row.microUsd) && row.microUsd >= 0;
      const amount = available ? (row.amountPositive && row.microUsd! < 1_000_000 ? '<$1' :
        (row.boundState === 'lower-bound' ? '≥' : '') + '$' +
          formatAchievementInteger(Math.floor(row.microUsd! / 1_000_000),I18n.getLocale()))
        : row.status === 'empty' ? copy.empty : copy.unpriced;
      return '<article data-effort-statistics-row="' + row.effort + '"><h6>' + row.effort +
        '</h6><span data-effort-joint-progress="' + joint + '">' + this.escapeHtml(copy.joint + ': ' + joint + '%') +
        '</span>' + metrics + '<p data-effort-money="' + this.escapeHtml(row.status) + '">' +
        this.escapeHtml(copy.money + ': ' + amount) + '</p><p>' + this.escapeHtml(copy.coverage + ': ' +
          Math.floor(row.pricingCoverage*100) + '%') + '</p></article>';
    }).join('');
    return '<section class="achievement-effort-statistics"><h5>' + this.escapeHtml(copy.title) + '</h5><p>' +
      this.escapeHtml(copy.criteria + ': ' + badge.levels[tier]) + '</p><div class="achievement-effort-rows">' + rows +
      '</div><button class="btn-secondary btn-small achievement-reference-link" data-achievement-reference data-action="openAchievementReference">'+
      achievementUiIcon('info')+this.escapeHtml(achievementMoneyCopyFor(locale).reference)+'</button><p>' +
      this.escapeHtml(copy.note) + '</p></section>';
  }

export function achievementWebviewIconSrc(this: WebviewHost, id: AchievementId): string {
    const webview = this.panel?.webview;
    if (webview?.asWebviewUri && this.context.extensionPath) {
      // Derive from context.extensionPath rather than __dirname so symlinked
      // extension roots (e.g. /tmp -> /private/tmp or custom symlinks) match
      // VS Code's default localResourceRoots under context.extensionUri.
      const assetPath = path.join(this.context.extensionPath, 'assets', 'achievements', ACHIEVEMENT_IMAGE_FILES[id]);
      try {
        const uri = webview.asWebviewUri(vscode.Uri.file(assetPath));
        if (uri) return uri.toString();
      } catch {
        // Fall through to inline data URL when achievement resource URIs are unavailable.
      }
    }
    return achievementImageDataUrl(id);
  }

export function renderAchievementData(this: WebviewHost): string {
    const copy = achievementCopyFor(I18n.getLocale());
    const appearance = achievementAppearanceCopyFor(I18n.getLocale());
    const moneyCopy = achievementMoneyCopyFor(I18n.getLocale());
    const rollingCopy = achievementRollingCopyFor(I18n.getLocale());
    const compact = (value: number): string => formatAchievementCompact(value, I18n.getLocale());
    const integer = (value: number): string => formatAchievementInteger(value, I18n.getLocale());
    const moneyValue = (id:AchievementId,value:number):string => {
      const rule=API_ACHIEVEMENT_DEFINITIONS.find(row=>row.id===id);
      const positive=rule && this.achievementMoneyFacts[rule.group]?.coverage[rule.scope].amountPositive;
      return value<1_000_000 && (value>0 || value===0 && positive===true) ? '<$1' : '$'+integer(Math.floor(value/1_000_000));
    };
    const compactValue = (id:AchievementId,value:number):string => isAchievementMoneyId(id) ? moneyValue(id,value) : tokenDisplayUnits.has(unitFor(id)) ? compact(value) : integer(value);
    const integerValue = (id:AchievementId,value:number):string => isAchievementMoneyId(id) ? moneyValue(id,value) : integer(value);
    const results = this.achievementResults(),management=I18n.achievementManagement;
    const recordState = !this.setting<boolean>('enableAchievements',true) ? 'disabled' :
      this.clearingAchievements ? 'changed' : this.achievementRecordLoadFailed ? 'unavailable' :
      this.achievementRecordRepository && !this.achievementRecordState ? 'loading' : undefined;
    if (recordState) {
      const status=achievementRecordStatusCopyFor(I18n.getLocale());
      return '<section class="achievement-collection" data-achievement-record-state="'+recordState+'" aria-label="'+
        this.escapeHtml(copy.heading)+'"><div class="achievement-intro"><h2>'+this.escapeHtml(copy.heading)+
        '</h2><p class="achievement-record-status" role="'+(recordState==='unavailable'?'alert':'status')+'"'+(recordState==='loading'?' aria-busy="true"':'')+'>'+
        this.escapeHtml(status[recordState])+'</p><div class="achievement-actions"><button class="btn-secondary btn-small achievement-action" data-action="openAchievementSettings">'+achievementUiIcon('settings')+
        this.escapeHtml(copy.settingsTitle)+'</button></div></div></section>';
    }
    const cumulativeLowerBound = this.codexAchievementVolume().lowerBound;
    const evidenceFor = (result:AchievementResult):AchievementEvidenceState => {
      if (this.achievementCalendarLowerBounds.has(result.id)) return 'ready';
      const base=this.achievementEvidenceStates?.[achievementEvidenceDomain(result)] ?? 'ready';
      if (base==='stale') return base;
      if(result.id.startsWith('weekly-volume-')&&this.achievementCalendarCache?.value.rollingSevenDayPeak===undefined)return 'pending';
      const rule=API_ACHIEVEMENT_DEFINITIONS.find(row=>row.id===result.id);
      const quality=rule ? this.achievementMoneyFacts[rule.group]?.coverage[rule.scope] : undefined;
      return rule && !['complete','partial','empty'].includes(quality?.status ?? '') ? 'pending' : base;
    };
    const loading = { claude: this.isLoading, codex: this.codexLoading, antigravity: this.antigravityLoading };
    const combinedLoading = (Object.keys(loading) as (keyof typeof loading)[])
      .some(provider => this.providerAvailability[provider] && loading[provider]);
    const missingProgressReason = (result: AchievementResult, state: AchievementEvidenceState, unpriced: boolean) => {
      if (state === 'ready') return '';
      if (state === 'stale') return copy.evidenceStale;
      if (unpriced) return moneyCopy.unpriced;
      const group = result.group;
      if (group === 'combined' ? combinedLoading : group !== 'plugin' && loading[group]) return copy.evidenceLoading;
      if (isRollingSevenDayAchievement(result.id)) return rollingCopy.pending;
      if (isAchievementMoneyId(result.id)) return copy.evidenceMoney;
      const domain = achievementEvidenceDomain(result);
      if (domain.includes('calendar')) return copy.evidenceCalendar;
      if (domain === 'hours') return copy.evidenceHours;
      if (domain === 'codex-lineage') return copy.evidenceLineage;
      return copy.evidenceSource;
    };
    const unitFor = (id: AchievementId): string => achievementUnitFor(id,copy.units,moneyCopy.unit);
    const tokenDisplayUnits = new Set([copy.units.tokens,copy.units.outputTokens,copy.units.codexCachedTokens,copy.units.cacheReadTokens,copy.units.cacheCreationTokens,copy.units.weeklyAverage]);
    const faceUnitFor = (id:AchievementId):string => {
      if(isAchievementMoneyId(id))return 'USD';
      const unit=unitFor(id),short=I18n.visualization;
      if(tokenDisplayUnits.has(unit))return 'Token';
      if(unit===copy.units.qualifiedDays||unit===copy.units.sharedDays)return copy.units.days;
      if(unit===copy.units.hours)return short.compactOutputHours;
      if(unit===copy.units.weeks)return short.compactWeeks;
      if(unit===copy.units.features)return short.compactFeatures;
      if(unit===copy.units.settings)return short.compactSettings;
      if(unit===copy.units.threeFamilyDay||unit===copy.units.nightPeak||unit===copy.units.exports||unit===copy.units.feedback)return short.compactConditions;
      if(unit===copy.units.relay)return copy.units.outputSessions;
      return unit;
    };
    const byId = new Map(results.map((result) => [result.id, result]));
    const tierOrder = ['bronze', 'silver', 'gold', 'platinum', 'legendary'];
    const isEarned = (result: AchievementResult): boolean => result.unlocked || this.achievementGrants.has(result.id);
    const presentation = ACHIEVEMENT_GALLERY.filter(entry => entry.levelIds.every(id => byId.has(id)))
      .map(({ key, levelIds, milestoneIds }) => {
      const result = byId.get(levelIds[0])!;
      const milestones = milestoneIds.map(id => byId.get(id)).filter((entry): entry is AchievementResult => !!entry);
      const series = levelIds.length > 1 ? key : undefined;
      const tiers = series ? levelIds.map(id => byId.get(id)!) : undefined;
      if (!tiers) return { key, milestones, result, nextResult: result, series: undefined, tiers: undefined, tierCount: 0, earnedTiers: 0,
        earnedLevels: [] as boolean[], nextTierIndex: 0, hasNextTier: false, tier: '' };
      const earnedLevels = tiers.map(isEarned);
      const earnedTiers = earnedLevels.filter(Boolean).length;
      const highestEarnedIndex = earnedLevels.lastIndexOf(true);
      const nextTierIndex = Math.min(highestEarnedIndex + 1, tiers.length - 1);
      return {
        key, milestones,
        result: highestEarnedIndex >= 0 ? tiers[highestEarnedIndex] : milestones.find(isEarned) ?? tiers[0],
        nextResult: tiers[nextTierIndex],
        series, tiers, tierCount: tiers.length, earnedTiers, earnedLevels, nextTierIndex,
        hasNextTier: highestEarnedIndex < tiers.length - 1,
        tier: highestEarnedIndex < 0 && milestones.some(isEarned) ? '' : tierOrder[Math.max(0, highestEarnedIndex)],
      };
    }).map(entry => {
      // A saved rank and the current measurement are independent in both views.
      const { nextResult, earnedTiers, tierCount, tier } = entry;
      const earned = earnedTiers > 0 || isEarned(entry.result) || entry.milestones.some(isEarned);
      const evidenceState = evidenceFor(nextResult);
      const monetary = API_ACHIEVEMENT_DEFINITIONS.find(row => row.id === nextResult.id);
      const moneyProof = monetary ? this.achievementMoneyFacts[monetary.group] : undefined;
      const quality = monetary ? moneyProof?.coverage[monetary.scope] : undefined;
      const reason = missingProgressReason(nextResult, evidenceState, quality?.status === 'unpriced');
      const rank = earnedTiers > 0 ? copy.levels[tierOrder.indexOf(tier)] : earned ? copy.milestone : copy.locked;
      const retained = earned && evidenceState !== 'ready';
      const levelName = retained ? rank + ' · ' + (tierCount > 0 && earnedTiers === tierCount ? copy.complete : copy.earned) : rank;
      const proofLabel = retained ? management.currentValue + ' · ' + reason : reason;
      return { ...entry, earned, evidenceState, monetary, moneyProof, quality, levelName, proofLabel };
    });
    const themeName = (key: string, result: AchievementResult): string => {
      let name = key === 'active-day-streak' ? copy.streakTheme :
        key === 'dual-provider-days' ? copy.sharedDaysTheme :
        key === 'tri-provider-days' ? copy.triSharedDaysTheme : copy.titles[result.id];
      if (ACHIEVEMENT_SERIES[key]) {
        for (const level of copy.levels) {
          const base=achievementTitleWithoutRank(name,level);
          if (base!==name) {name=base;break;}
        }
      }
      return name;
    };
    const pinControl = (pin: string, pinned: boolean, id: string, fallback: string, name: string): string => {
      const label = (pinned ? copy.unpinBadge : copy.pinBadge) + ': ' + name;
      return '<button id="' + id + '" class="achievement-pin achievement-pin-icon" data-achievement-pin="' + pin +
        '" data-achievement-generation="' + this.achievementRecordState!.generation + '" aria-pressed="' + pinned +
        '" aria-label="' + this.escapeHtml(label) + '" title="' + this.escapeHtml(label) +
        '" aria-describedby="achievementPinStatus" data-refresh-focus-fallback="' + fallback +
        ' tab-achievements" data-action="requestAchievementPin"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
        '<path d="M8 3h8l-1 6 4 4v2h-6v6l-1 1-1-1v-6H5v-2l4-4z"/></svg></button>';
    };
    const card = ({ key, milestones, result, nextResult, series, tiers, tierCount, earnedTiers, earnedLevels, nextTierIndex,
      hasNextTier, tier, earned, evidenceState, monetary, moneyProof, quality, levelName, proofLabel }: typeof presentation[number]): string => {
      const proofReady = evidenceState === 'ready';
      const peakWindow=key==='weekly-volume'?this.achievementCalendarCache?.value.rollingSevenDayWindow:
        monetary?.scope==='completedRollingSevenDayPeak'?moneyProof?.rollingSevenDayWindow:undefined;
      const peakWindowLabel=proofReady&&peakWindow?'<small class="achievement-window">'+
        this.escapeHtml(rollingCopy.window+': '+peakWindow.startDay+' – '+peakWindow.endDay+' ('+resolveTimeZone(I18n.getTimezone())+')')+'</small>':'';
      const domain=achievementEvidenceDomain(nextResult);
      const proofHintKind=evidenceState==='stale' ? 'stale' : monetary ? 'money' :
        domain.includes('calendar') ? 'calendar' : domain==='codex-lineage' ? 'lineage' : 'index';
      const proofHint=achievementEvidenceHintCopyFor(I18n.getLocale())[proofHintKind];
      // A retained award controls the earned rank, never the current numeric
      // subtotal after retention/source changes. Keep those facts separate.
      const fullRank=series?!hasNextTier:isEarned(result);
      const current=achievementCurrentValue(nextResult,proofReady);
      const progress = Math.min(nextResult.target, nextResult.progress);
      const formatted = fullRank&&current!==undefined?compactValue(nextResult.id,current):
        compactValue(nextResult.id,progress) + ' / ' + compactValue(nextResult.id,nextResult.target);
      const exactProgress = fullRank&&current!==undefined?integerValue(nextResult.id,current):
        integerValue(nextResult.id,progress) + ' / ' + integerValue(nextResult.id,nextResult.target);
      const cumulativeVolume = ['hundred-million-club',
        'billion-token-club', 'ten-billion-token-club', 'hundred-billion-token-club', 'trillion-token-club']
        .includes(result.id);
      const baseName = themeName(key, result);
      const bound = proofReady && (monetary ? !moneyValue(nextResult.id,progress).startsWith('<') &&
        (quality?.status==='partial' || (moneyProof?.coverage.excludedFiles ?? 0)>0) :
        this.achievementCalendarLowerBounds.has(nextResult.id) ||
        cumulativeLowerBound && (cumulativeVolume || result.group === 'codex')) ? '≥' : '';
      const iconSrc = this.achievementWebviewIconSrc(result.id);
      const seriesAttrs = series
        ? ' data-achievement-series="' + series + '" data-achievement-tier="' + tier + '"'
        : '';
      const tierMarkers = series
        ? '<div class="achievement-tier-markers" aria-hidden="true">' +
          ['I', 'II', 'III', 'IV', 'V'].slice(0, tierCount).map((marker, index) =>
            '<span class="achievement-tier-marker' + (earnedLevels[index] ? ' complete' : '') +
            (index === nextTierIndex && hasNextTier ? ' next' : '') + '">' + marker + '</span>')
            .join('') + '</div>' : '';
      const allResults = [...(tiers ?? [result]), ...milestones];
      const savedPins = (this.achievementRecordState?.pins ?? []).filter(pin => achievementGalleryKey(pin) === key);
      const canPin = this.achievementRecordState?.records.some(row => allResults.some(entry => entry.id === row.id)) === true;
      // Existing milestone pins stay exact saved keys, including individually removable duplicates.
      const pinKey = this.achievementRecordState?.records.some(row => (tiers ?? [result]).some(entry => entry.id === row.id))
        ? key : milestones.find(entry => this.achievementRecordState?.records.some(row => row.id === entry.id))?.id ?? key;
      const pinButtons = (savedPins.length ? savedPins : canPin ? [pinKey] : []).map(pin => {
        const pinned = savedPins.includes(pin);
        const ids = ACHIEVEMENT_SERIES[pin];
        const name = copy.titles[(ids ? ids[0] : pin) as AchievementId];
        return pinControl(pin, pinned, 'achievement-pin-' + pin, 'achievement-summary-' + key, name);
      }).join('');
      const next = series ? hasNextTier : !earned;
      const stage = series && next ? nextAchievementStage(series, nextResult.progress, nextResult.target, proofReady) : undefined;
      const faceProgress = proofReady && next
        ? '<span class="achievement-current-progress" title="' + this.escapeHtml(copy.nextTarget + ': ' + bound +
          exactProgress + ' ' + unitFor(result.id)) + '">' + this.escapeHtml(bound + compactValue(nextResult.id,progress)) + '</span>' +
          '<span class="achievement-stage-target" title="' + this.escapeHtml(copy.nextTarget + ': ' + integerValue(nextResult.id,nextResult.target) + ' ' + unitFor(result.id)) + '"> / ' + this.escapeHtml(compactValue(nextResult.id,nextResult.target) + ' ' + faceUnitFor(result.id)) + '</span>'
        : !proofReady ? this.escapeHtml(proofLabel) : !series && earned ? this.escapeHtml(I18n.visualization.completed) : fullRank && current !== undefined
          ? '<span class="achievement-current-value" title="' + this.escapeHtml(management.currentValue + ': ' + bound + exactProgress + ' ' + unitFor(nextResult.id)) + '">' +
            this.escapeHtml(management.currentValue + ': ' + bound + formatted + ' ' + faceUnitFor(result.id)) + '</span><span> · ' + this.escapeHtml(copy.complete) + '</span>'
          : this.escapeHtml(next ? copy.milestone : copy.complete);
      const levelEntries=tiers??[result];
      const notes=compactAchievementLevelNotes(levelEntries.map(entry=>achievementConditionFor(I18n.getLocale(),entry.id)));
      const commonUnit=levelEntries.every(entry=>unitFor(entry.id)===unitFor(levelEntries[0].id))?unitFor(levelEntries[0].id):undefined;
      const dated=(entry:AchievementResult):string=>{
        if(!isEarned(entry))return proofReady&&next&&entry.id===nextResult.id?
          '<small class="achievement-level-status" data-level-status="next">'+this.escapeHtml(copy.locked)+'</small>':'';
        const record=this.achievementRecordState?.records.find(row=>row.id===entry.id);
        const proof=this.achievementHistoryAnnotations[entry.id];
        const retainedCalendar=this.retainedCalendarAchievement(entry.id);
        const usable=evidenceFor(entry)==='ready'&&proof&&proof.ruleVersion===achievementRuleVersion(entry.id)&&
          (!isAchievementMoneyId(entry.id)||!record?.referencePricebook||record.referencePricebook===proof.pricebookVersion);
        const verifiedLabel=usable?management.verifiedDay+': '+proof.day+' ('+proof.timeZone+')'+
          (proof.windowStartDay&&proof.windowEndDay?' · '+rollingCopy.window+': '+proof.windowStartDay+' – '+proof.windowEndDay:'')+
          (record?.recordedDay?' · '+management.firstRecorded+': '+record.recordedDay+' ('+(record.timeZone??'')+')':''):'';
        const shown=usable?'<small class="achievement-level-date" data-date-source="retained-logs" data-date-scope="'+proof.scope+'" title="'+
          this.escapeHtml(verifiedLabel)+'"><time datetime="'+proof.day+'" aria-label="'+this.escapeHtml(verifiedLabel)+'">'+proof.day+'</time>'+
          (proof.windowStartDay&&proof.windowEndDay?' · '+this.escapeHtml(proof.windowStartDay+' – '+proof.windowEndDay):'')+'</small>':'';
        const recorded=record?.recordedDay?'<small class="achievement-level-date achievement-level-date-recorded" data-date-source="first-recorded">'+
          this.escapeHtml(management.firstRecorded)+': <time datetime="'+record.recordedDay+'" title="'+
          this.escapeHtml(record.timeZone??'')+'">'+record.recordedDay+'</time></small>':'';
        return '<small class="achievement-level-status" data-level-status="earned">'+this.escapeHtml(copy.earned)+'</small>'+
          (shown||recorded?(retainedCalendar?shown+recorded:shown||recorded):'<small class="achievement-level-date" data-date-source="unknown" title="'+
            this.escapeHtml(management.dateUnavailable)+'" aria-label="'+this.escapeHtml(management.unknownDay+'. '+management.dateUnavailable)+'">'+
            this.escapeHtml(management.unknownDay)+'</small>')+
          (retainedCalendar?'<small class="achievement-retained-rule" data-award-rule-version="1">'+this.escapeHtml(rollingCopy.legacy)+'</small>':'');
      };
      const sharedDetails='<p class="achievement-common-conditions">'+this.escapeHtml(management.sharedConditions+': '+
        [commonUnit,notes.shared].filter(Boolean).join(' · '))+'</p>';
      const levelRules = levelEntries.map((entry, index) => {
        const metadata=dated(entry);
        return '<li data-achievement-level="' + entry.id + '"><strong class="achievement-level-name" data-rank="'+
          (series?tierOrder[index]:'milestone')+'">' +
          this.escapeHtml(series ? copy.levels[index] : copy.milestone) + '</strong><span class="achievement-level-value">' +
          this.escapeHtml(compactValue(entry.id,entry.target) + (commonUnit?'':' '+unitFor(entry.id))) + '</span>' +
          (notes.perLevel[index] ? '<small>' + this.escapeHtml(notes.perLevel[index]!) + '</small>' : '') +
          (metadata?'<div class="achievement-level-meta">'+metadata+'</div>':'')+'</li>';
      }).join('');
      const milestoneRules = milestones.length ? '<h5>' + this.escapeHtml(copy.milestone) +
        '</h5><ul class="achievement-level-rules achievement-milestones">' + milestones.map(entry => {
          const metadata=dated(entry);
          const src = this.achievementWebviewIconSrc(entry.id);
          return '<li data-achievement-milestone="' + entry.id + '" data-achievement-level="' + entry.id + '">' +
            renderAchievementWebviewIcon(entry.id, src, isEarned(entry) ? 'earned' : 'locked', undefined, 'detail') + '<strong>' + this.escapeHtml(copy.titles[entry.id]) +
            '</strong><span>' + this.escapeHtml(compact(entry.target) + ' ' + unitFor(entry.id)) + '</span>'+
            (metadata?'<div class="achievement-level-meta">'+metadata+'</div>':'')+'</li>';
        }).join('') + '</ul>' : '';
      // Saved allowlisted facts only. A historical grant or queued action cannot
      // reconstruct individual steps or pretend a cancelled export succeeded.
      const journey = key === 'safe-feature-explorer' ? '<h5>' + this.escapeHtml(copy.featureJourney) +
        '</h5><ol class="achievement-feature-journey">' + SAFE_EXPLORATION_FEATURES.map((feature, index) => {
          const recorded = this.achievementActivity.features.includes(feature);
          return '<li data-achievement-step="' + feature + '" data-complete="' + recorded +
            '"><span class="achievement-step-marker" aria-hidden="true">' + (recorded ? '✓' : '○') +
            '</span><span>' + this.escapeHtml(copy.journeySteps[index]) + '</span><small>' +
            this.escapeHtml(recorded ? copy.stepRecorded : copy.stepUnrecorded) + '</small></li>';
        }).join('') + '</ol>' : '';
      const statistics = this.achievementStatisticsSection(key);
      const monetaryDetails = monetary ? '<p class="table-hint achievement-money-scope">' +
        this.escapeHtml(moneyCopy[monetary.scope==='cumulative' ? 'total' : monetary.scope==='completedRollingSevenDayPeak' ? 'week' : monetary.group==='claude' || monetary.group==='antigravity' ? 'session' : 'task']) +
        '</p>' +
        (quality?.pricingCoverage === undefined ? '' : '<p class="table-hint achievement-money-coverage">' +
          this.escapeHtml(moneyCopy.coverage.replace('{percent}',integer(Math.floor(quality.pricingCoverage*100)))) + '</p>') +
        '<button id="achievement-reference-'+key+'" class="btn-secondary btn-small achievement-reference-link" data-achievement-reference data-action="openAchievementReference">'+
          achievementUiIcon('info')+this.escapeHtml(moneyCopy.reference)+'</button>' : '';
      const statisticsButton = statistics ? '<button id="achievement-statistics-' + key +
        '" class="btn-secondary btn-small" data-achievement-statistics="' + key +
        '" data-statistics-section="' + statistics + '" data-action="openAchievementStatistics">' +
        this.escapeHtml(statistics === 'models' ? copy.viewCurrentModels : copy.viewCurrentTokens) + '</button>' : '';
      return '<article class="achievement-card ' + (earned ? 'earned' : 'locked') +
        '"' + (savedPins.length > 1 ? ' data-achievement-multiple-pins="true"' : '') + seriesAttrs + ' data-achievement-group="' + result.group + '" data-achievement-key="' + key + '" data-achievement-earned="' + earned +
        '" data-achievement-next="' + (next && proofReady) + '" data-achievement-proof="' + evidenceState +
        '" data-achievement-id="' + result.id + '">' +
        (pinButtons ? '<div class="achievement-card-pins">' + pinButtons + '</div>' : '') +
        '<details class="achievement-disclosure" data-persist="achievement:' + key + '"' +
        ' data-persist-aliases="' + allResults.map(entry => 'achievement:' + entry.id).join(' ') + '">' +
        '<summary id="achievement-summary-' + key + '" aria-label="' + this.escapeHtml(baseName + ' · ' + levelName + ' · ' +
          (proofReady ? bound + formatted + ' ' + unitFor(result.id) : proofLabel) +
          (series ? ' · ' + earnedTiers + '/' + tierCount : '')) + '">' +
        '<span class="achievement-emblem" aria-hidden="true">' +
        renderAchievementWebviewIcon(result.id, iconSrc, earned ? 'earned' : 'locked', undefined, 'gallery') + '</span>' +
        '<h4>' + this.escapeHtml(baseName) + '</h4>' +
        (earned ? '<span class="achievement-rank">' + this.escapeHtml(levelName) + '</span>' : '') +
        (this.retainedCalendarAchievement(result.id) ? '<span class="achievement-legacy-rule">' + this.escapeHtml(rollingCopy.legacyShort) + '</span>' : '') +
        '<span class="achievement-next-target">' + faceProgress + peakWindowLabel + '</span>' +
        (proofReady && next ? '<span class="achievement-progress-track" aria-hidden="true"><span style="width:' +
          Math.min(100, Math.max(0, progress / nextResult.target * 100)) + '%"></span></span>' : '') + '</summary>' +
        '<div class="achievement-card-detail">' + tierMarkers + '<p class="table-hint">' + this.escapeHtml(copy.groups[result.group]) + '</p>' +
        (stage === undefined ? '' : '<p class="table-hint achievement-intermediate-stage" title="' + this.escapeHtml(copy.nextStage + ': ' + integerValue(nextResult.id,stage) + ' ' + unitFor(result.id)) + '">' + this.escapeHtml(copy.nextStage + ': ' + integerValue(nextResult.id,stage) + ' ' + unitFor(result.id)) + '</p>') +
        (proofReady ?
        '<label class="achievement-progress-label" for="achievement-progress-' + result.id +
        '" title="' + this.escapeHtml(bound + exactProgress + ' ' + unitFor(result.id)) + '">' +
        this.escapeHtml((fullRank?management.currentValue+': ':series && earnedTiers > 0 && hasNextTier ? copy.nextTarget + ': ' : '') + bound +
          formatted + ' ' + unitFor(result.id)) + '</label>' +
        '<progress id="achievement-progress-' + result.id + '" max="' + nextResult.target +
        '" value="' + progress + '" aria-valuetext="' + this.escapeHtml(bound + exactProgress +
          ' ' + unitFor(result.id)) + '"></progress>' :
          '<p class="achievement-proof-status">' + this.escapeHtml(proofLabel) + '</p><p class="achievement-proof-note" data-proof-explanation="'+proofHintKind+'">' +
            achievementUiIcon('info') + this.escapeHtml(proofHint) + '</p>') +
        '<h5>' + this.escapeHtml(copy.allLevels) + '</h5>' +
        sharedDetails+'<ol class="achievement-level-rules">' + levelRules + '</ol>' + milestoneRules + journey + monetaryDetails +
        (key === 'effort-breadth' ? this.renderAchievementEffortStatistics(nextTierIndex) : '') +
        statisticsButton + '</div></details></article>';
    };
    const groups: AchievementGroup[] = ['claude', 'codex', 'antigravity', 'combined', 'plugin'];
    const visibleGroups = groups.filter(group => group === 'combined' || group === 'plugin' || this.providerAvailability[group]);
    const visibleResult = (result: AchievementResult): boolean => visibleGroups.includes(result.group) &&
      this.achievementGroupOrComboVisible(result.id, result.group);
    const visibleCards = presentation.filter(entry => visibleResult(entry.result));
    const overviewRows = visibleCards.map(entry => ({
      key: entry.key, group: entry.result.group,
      earnedLevel: entry.series ? entry.earnedLevels.lastIndexOf(true) + 1 : 1,
      earned: entry.earned,
      next: entry.series ? entry.hasNextTier : !(entry.result.unlocked || this.achievementGrants.has(entry.result.id)),
      progress: entry.nextResult.progress, target: entry.nextResult.target,
      proof: entry.evidenceState,
      nextEligible: entry.key === 'model-rainbow'
        ? modelRainbowNextEligibility(entry.nextResult.target, this.providerAvailability) : undefined,
    }));
    const pins = this.achievementRecordState?.pins ?? [];
    const currentPin = (key: string): boolean => this.achievementRecordState?.records.some(row =>
      row.id === key || ACHIEVEMENT_SERIES[key]?.includes(row.id)) === true;
    const legacyPins = pins.filter(key => !currentPin(key) && this.achievementRecordState?.legacyRecords?.some(row =>
      row.id === key || ACHIEVEMENT_SERIES[key]?.includes(row.id)));
    const hiddenPins = pins.filter(key => !legacyPins.includes(key) &&
      !visibleCards.some(entry => entry.key === achievementGalleryKey(key)));
    const hiddenPinSection = hiddenPins.length ? '<details class="achievement-record-history" data-persist="achievement:hidden-pins"><summary id="achievement-hidden-pins-summary">' +
      '<span id="achievement-hidden-pins-label">' + this.escapeHtml(copy.hiddenPins) + ' · ' + integer(hiddenPins.length) + '</span></summary><ul class="achievement-hidden-pins">' +
      hiddenPins.map(key => {
        const ids = ACHIEVEMENT_SERIES[key] ?? [key];
        const id = [...ids].reverse().find(id => this.achievementRecordState!.records.some(record => record.id === id)) ?? ids[0];
        return '<li><span>' + this.escapeHtml(copy.titles[id as AchievementId]) + '</span><button id="achievement-unpin-' + key +
          '" class="achievement-pin" data-achievement-pin="' + key + '" data-achievement-generation="' + this.achievementRecordState!.generation +
          '" aria-pressed="true" aria-describedby="achievementPinStatus" data-refresh-focus-fallback="achievement-hidden-pins-summary tab-achievements" data-action="requestAchievementPin">' +
          this.escapeHtml(copy.unpinBadge) + '</button></li>';
      }).join('') + '</ul></details>' : '';
    const mode = this.achievementRecordState?.showcaseMode ?? (pins.length ? 'manual' : 'automatic');
    const pinsSignature = JSON.stringify([pins, mode, this.achievementRecordState?.pinRevision]);
    if (!this.achievementOverviewSelection || this.achievementOverviewProvider !== this.currentProvider) {
      this.achievementOverviewSelection = selectAchievementOverview(overviewRows, this.currentProvider, pins, mode);
      this.achievementOverviewProvider = this.currentProvider;
    } else if (this.achievementOverviewPinsSignature !== pinsSignature) {
      this.achievementOverviewSelection.badges = selectAchievementOverview(overviewRows, this.currentProvider, pins, mode).badges;
    }
    this.achievementOverviewPinsSignature = pinsSignature;
    const overview = retainAchievementOverview(this.achievementOverviewSelection, overviewRows);
    const overviewSection = (kind: 'badges' | 'next', heading: string): string => {
      if (!overview[kind].length) return '';
      return '<section class="achievement-overview" data-achievement-overview="' + kind + '"><h3>' + achievementUiIcon(kind==='badges'?'medal':'target')+
        this.escapeHtml(heading) + '</h3><div class="achievement-overview-grid">' + overview[kind].map(key => {
          const entry = visibleCards.find(entry => entry.key === key)!;
          const state = overviewRows.find(row => row.key === key)!;
          const name = themeName(key, kind==='next' ? entry.nextResult : entry.result);
          const rank = kind==='next' && entry.series ? copy.nextTarget+' · '+copy.levels[entry.nextTierIndex] : entry.levelName;
          const { proofLabel, monetary, moneyProof } = entry;
          const moneyLowerBound=monetary && !moneyValue(entry.nextResult.id,state.progress).startsWith('<') &&
            (moneyProof?.coverage[monetary.scope].status==='partial' || (moneyProof?.coverage.excludedFiles ?? 0)>0);
          const progress = (state.proof === 'ready' ?
            (monetary ? moneyLowerBound ? '≥' : '' : this.achievementCalendarLowerBounds.has(entry.nextResult.id) ||
              cumulativeLowerBound && (entry.series === 'cumulative-volume' || entry.result.group === 'codex') ? '≥' : '') +
            compactValue(entry.nextResult.id,state.progress) + ' / ' + compactValue(entry.nextResult.id,state.target) : proofLabel);
          const displayId = kind === 'next' ? entry.nextResult.id : entry.result.id;
          const iconSrc = this.achievementWebviewIconSrc(displayId);
          const selectedPin = pins.find(pin => achievementGalleryKey(pin) === key);
          const pinKey = selectedPin ?? (currentPin(key) ? key : entry.milestones.find(row => currentPin(row.id))?.id);
          return '<div class="achievement-overview-item">' + (kind === 'badges' && pinKey ?
            pinControl(pinKey, !!selectedPin, 'achievement-overview-pin-' + key, 'achievement-summary-' + key, name) : '') +
            '<button class="achievement-overview-badge" data-achievement-open="' + key +
            '" data-overview-rank="' + (kind==='next' && entry.series ? tierOrder[entry.nextTierIndex] : entry.tier) + '" data-action="openAchievementDetail"' +
            ' aria-label="' + this.escapeHtml(copy.viewBadge + ': ' + name + ' · ' + rank +
              (kind === 'next' ? ' · ' + progress + ' ' + unitFor(entry.result.id) :
                state.proof === 'ready' ? '' : ' · ' + proofLabel)) + '">' +
            renderAchievementWebviewIcon(displayId, iconSrc, kind === 'next' ? 'target' : 'earned', undefined, 'overview') + '<span class="achievement-overview-name">' +
            this.escapeHtml(name) + '</span><span class="achievement-overview-rank">' + this.escapeHtml(rank) + '</span>' +
            (kind === 'badges' && this.retainedCalendarAchievement(displayId) ? '<span class="achievement-legacy-rule">' + this.escapeHtml(rollingCopy.legacyShort) + '</span>' : '') +
            (kind === 'next' ? '<span class="achievement-overview-progress">' + this.escapeHtml(progress) + '</span>' :
              state.proof === 'ready' ? '' : '<span class="achievement-overview-progress">' + this.escapeHtml(proofLabel) + '</span>') +
            (kind === 'next' && state.proof === 'ready' ? '<span class="achievement-overview-track" aria-hidden="true"><span style="width:' +
              Math.min(100, Math.max(0, state.progress / state.target * 100)) + '%"></span></span>' : '') +
            '</button></div>';
        }).join('') + '</div></section>';
    };
    const visibleResults = results.filter(visibleResult);
    const records = projectAchievementRecords(this.achievementRecordState?.records ?? [],
      visibleResults.filter(isEarned).map(row => row.id));
    const recordButton = (record: AchievementRecord): string => {
      const key = achievementGalleryKey(record.id)!;
      const iconSrc = this.achievementWebviewIconSrc(record.id);
      const stamp = record.recordedDay === null ? this.escapeHtml(copy.historicalAward)
        : '<time datetime="' + record.recordedDay + '" title="' + this.escapeHtml(record.timeZone ?? '') + '">' +
          this.escapeHtml(copy.recordedDay + ': ' + record.recordedDay) + '</time>';
      const spokenStamp = record.recordedDay === null ? copy.historicalAward
        : copy.recordedDay + ': ' + record.recordedDay + ' (' + record.timeZone + ')';
      return '<button class="achievement-record-badge" data-achievement-record="' + record.id +
        '" data-achievement-open="' + key + '" data-action="openAchievementDetail"' +
        ' aria-label="' + this.escapeHtml(copy.viewBadge + ': ' + copy.titles[record.id] + ' · ' + spokenStamp) + '">' +
        renderAchievementWebviewIcon(record.id, iconSrc, 'earned', undefined, 'record') + '<span class="achievement-record-name">' +
        this.escapeHtml(copy.titles[record.id]) + '</span><small>' + stamp + '</small>' +
        (this.retainedCalendarAchievement(record.id) ? '<span class="achievement-legacy-rule">' + this.escapeHtml(rollingCopy.legacyShort) + '</span>' : '') + '</button>';
    };
    const recentSection = records.recent.length ? '<section class="achievement-overview" data-achievement-overview="recent"><h3>' +
      this.escapeHtml(copy.recentAwards) + '</h3><div class="achievement-recent-grid">' +
      records.recent.map(recordButton).join('') + '</div></section>' : '';
    const unread = this.unreadAchievementPacket(visibleResults.filter(isEarned).map(row => row.id));
    const unreadSection = unread ? '<details class="achievement-record-history" data-persist="achievement:unread"><summary id="achievement-unread-summary">' +
      this.escapeHtml(copy.unreadAwards.replace('{count}', I18n.formatNumber(unread.batch.total))) + '</summary>' +
      '<p class="table-hint">' + this.escapeHtml(copy.unreadGroup.replace('{count}', I18n.formatNumber(unread.batch.records.length))) +
      '</p><div class="achievement-recent-grid">' + unread.batch.records.map(recordButton).join('') + '</div>' +
      '<button id="achievement-unread-read" class="btn-secondary btn-small" data-achievement-summary="' + unread.id +
      '" data-refresh-focus-fallback="achievement-unread-summary tab-achievements" data-action="requestAchievementSummaryRead">' +
      this.escapeHtml(copy.readGroup) + '</button></details>' : '';
    const historySection = records.history.length ? '<details class="achievement-record-history" data-persist="achievement:records"><summary>' +
      this.escapeHtml(copy.recordHistory) + '</summary><ul class="achievement-records-list">' +
      records.history.map(record => '<li>' + recordButton(record) + '</li>').join('') + '</ul></details>' : '';
    const pinName = (key: string): string => copy.titles[(ACHIEVEMENT_SERIES[key]?.[0] ?? key) as AchievementId];
    const legacySection = this.achievementRecordState?.legacyRecords?.length ?
      '<details class="achievement-record-history" data-persist="achievement:legacy"><summary>' +
      this.escapeHtml(appearance.legacyRules) + ' · ' + integer(this.achievementRecordState.legacyRecords.length) +
      '</summary><p class="table-hint">' + this.escapeHtml(appearance.recalibratedHint) + '</p><ul class="achievement-records-list">' +
      this.achievementRecordState.legacyRecords.map(row => '<li><span>' + this.escapeHtml(copy.titles[row.id]) +
        '</span><small>' + this.escapeHtml(row.recordedDay === null ? copy.historicalAward : copy.recordedDay + ': ' + row.recordedDay) +
        '</small></li>').join('') + '</ul>' + (legacyPins.length ? '<h4>' + this.escapeHtml(appearance.legacyPins) +
      '</h4><ul class="achievement-hidden-pins">' + legacyPins.map(key => '<li><span>' + this.escapeHtml(pinName(key)) +
        '</span>' + pinControl(key, true, 'achievement-legacy-unpin-' + key, 'achievementShowcaseEditor', pinName(key)) + '</li>').join('') +
      '</ul>' : '') + '</details>' : '';
    const showcaseEditor = this.achievementRecordState ?
      '<details id="achievementShowcaseEditor" data-persist="achievement:showcase" data-generation="' +
      this.achievementRecordState.generation + '" data-revision="' + (this.achievementRecordState.pinRevision ?? 0) +
      '"><summary id="achievementShowcaseEditorSummary">' + achievementUiIcon('display') + this.escapeHtml(appearance.editShowcase) + '</summary><div class="achievement-actions">' +
      (['automatic','manual'] as const).map(value => '<button class="btn-secondary btn-small" data-showcase-mode="' + value +
        '" aria-pressed="' + (mode === value) + '" data-action="requestAchievementShowcaseMode">' +
        this.escapeHtml(appearance[value]) + '</button>').join('') + '</div><p id="achievementSelectedCount">' +
      this.escapeHtml(appearance.selectedCount.replace('{count}', integer(pins.length))) + '</p>' +
      '<ol id="achievementSelectedPins" class="achievement-selected-pins">' + pins.map((key, index) =>
        '<li data-pin-key="' + key + '"><span>' + this.escapeHtml(pinName(key)) + '</span>' +
        '<button id="achievement-move-up-' + key + '" class="btn-secondary btn-small" data-pin-move="up" data-action="requestAchievementPinMove"' +
        ' data-refresh-focus-fallback="achievement-move-down-' + key + ' achievementShowcaseEditorSummary"' +
        (index === 0 ? ' disabled' : '') + ' aria-label="' + this.escapeHtml(appearance.moveUp + ': ' + pinName(key)) + '">' +
        this.escapeHtml(appearance.moveUp) + '</button><button id="achievement-move-down-' + key + '" class="btn-secondary btn-small" data-pin-move="down"' +
        ' data-refresh-focus-fallback="achievement-move-up-' + key + ' achievementShowcaseEditorSummary"' +
        ' data-action="requestAchievementPinMove"' + (index === pins.length - 1 ? ' disabled' : '') + ' aria-label="' +
        this.escapeHtml(appearance.moveDown + ': ' + pinName(key)) + '">' + this.escapeHtml(appearance.moveDown) + '</button>' +
        pinControl(key,true,'achievement-edit-unpin-' + key,'achievementShowcaseEditorSummary',pinName(key)) + '</li>').join('') +
      '</ol><label for="achievementPinSearch">' + this.escapeHtml(copy.filterLabel) + '</label> ' +
      '<input id="achievementPinSearch" type="search" data-input="filterAchievementPinChoices">' +
      '<div class="achievement-pin-choices">' + visibleCards.filter(entry => currentPin(entry.key) || entry.milestones.some(row => currentPin(row.id)))
      .map(entry => {
        const key = currentPin(entry.key) ? entry.key : entry.milestones.find(row => currentPin(row.id))!.id;
        const selected = pins.includes(key);
        const name = themeName(entry.key, entry.result);
        return '<label data-pin-search="' + this.escapeHtml(name.toLocaleLowerCase()) + '"><input id="achievement-choice-' + key + '" type="checkbox"' +
          ' data-achievement-pin="' + key + '" data-achievement-generation="' + this.achievementRecordState!.generation +
          '" aria-pressed="' + selected + '"' + (selected ? ' checked' : '') +
          ' data-change="requestAchievementPin"><span>' + this.escapeHtml(name) + '</span></label>';
      }).join('') + '</div></details>' : '';
    const filterToolbar = '<div class="achievement-filter-toolbar"><div class="achievement-filter-control"><label for="achievementFilter">' + achievementUiIcon('filter') + this.escapeHtml(copy.filterLabel) +
      '</label><select id="achievementFilter" data-change="filterAchievements">' +
      '<option value="all">' + this.escapeHtml(copy.filterAll) + '</option><option value="next">' +
      this.escapeHtml(copy.filterNext) + '</option><option value="earned">' + this.escapeHtml(copy.filterEarned) +
      '</option></select></div><div class="achievement-filter-control"><label for="achievementSize">' + achievementUiIcon('size') + this.escapeHtml(appearance.sizeLabel) +
      '</label><select id="achievementSize" data-change="setAchievementSize">' +
      (['small','medium','large'] as const).map(value => '<option value="' + value + '"' +
        (value === 'medium' ? ' selected' : '') + '>' + this.escapeHtml(appearance[value]) + '</option>').join('') +
      '</select></div><span id="achievementShownCount" role="status"></span>'+
      '<div class="achievement-batch-actions"><button id="achievementExpandAll" class="btn-secondary btn-small achievement-action" data-action="setAchievementDisclosures" data-action-arg="true">'+
      achievementUiIcon('expand')+this.escapeHtml(management.expandAll)+'</button>'+
      '<button id="achievementCollapseAll" class="btn-secondary btn-small achievement-action" data-action="setAchievementDisclosures" data-action-arg="false">'+
      achievementUiIcon('collapse')+this.escapeHtml(management.collapseAll)+'</button></div></div>';
    const earnedCount = visibleResults.filter(isEarned).length;
    const seriesCount = overviewRows.filter(entry => entry.earned).length;
    const countLabel = (template: string, earned: number, total: number): string =>
      template.replace('{earned}', integer(earned)).replace('{total}', integer(total));
    const paginatedCodexGroups = this.codexView?.coverage.identity.paginatedSessionGroups ?? 0;
    const codexPaginatedHtml = paginatedCodexGroups > 0
      ? '<p class="achievement-codex-paginated-note">' +
          this.escapeHtml(copy.codexPaginatedNote) + ' · ' + I18n.formatNumber(paginatedCodexGroups) + '</p>'
      : '';
    const antigravityEvidenceHtml = (this.providerAvailability.antigravityData || Boolean(this.antigravityView))
      ? '<p class="achievement-antigravity-note">' + this.escapeHtml(copy.antigravityEvidenceNote) + '</p>'
      : '';
    return '<section class="achievement-collection" data-achievement-size="medium" aria-label="' + this.escapeHtml(copy.heading) + '">' +
      '<div class="achievement-intro"><h2><span class="achievement-heading-icon">' + achievementUiIcon('medal') + '</span>' + this.escapeHtml(copy.heading) + '</h2>' +
      '<details class="achievement-evidence-note" data-persist="achievement:evidence"><summary>' +
      achievementUiIcon('info') + this.escapeHtml(copy.evidenceTitle) + '</summary><p>' +
      this.escapeHtml((cumulativeLowerBound || this.achievementCalendarLowerBounds.size > 0 ||
        this.achievementMoneyFacts.codex?.coverage.completedRollingSevenDayPeak?.scopeLowerBound
        ? copy.lowerBoundNote + ' ' : '') + copy.lowerBoundDetails) +
      '</p>' + codexPaginatedHtml + antigravityEvidenceHtml + '<p class="achievement-date-note"><strong>'+this.escapeHtml(management.verifiedDay)+': </strong>'+this.escapeHtml(management.dateNote)+'</p>'+this.renderAchievementMoneyReferences()+'</details>' +
      '<p class="achievement-count">' +
      '<span>' + this.escapeHtml(countLabel(copy.seriesCount, seriesCount, visibleCards.length)) + '</span> · ' +
      '<span>' + this.escapeHtml(countLabel(copy.levelCount, earnedCount, visibleResults.length)) + '</span></p>' +
      '<div class="achievement-actions">' +
      (this.setting<boolean>('enableShareCard', true)
        ? '<button class="btn-secondary btn-small achievement-action achievement-action-share" data-action="openAchievementShare">' + achievementUiIcon('share') +
          this.escapeHtml(copy.shareTitle) + '</button>' : '') +
      '<button class="btn-secondary btn-small achievement-action" data-action="openAchievementSettings">' + achievementUiIcon('settings') +
        this.escapeHtml(copy.settingsTitle) + '</button>'+
      '<button id="achievementRecalibrate" class="btn-secondary btn-small achievement-action" data-action="requestAchievementCalibration"'+
        (this.achievementCalibrationPending?' disabled aria-busy="true"':'')+'>'+achievementUiIcon('recalibrate')+
        this.escapeHtml(management.recalibrate)+'</button></div></div>'+
      '<p id="achievementCalibrationStatus" class="table-hint" role="status">'+this.escapeHtml(achievementCalibrationStatus(this))+'</p>'+
      '<p id="achievementPinStatus" class="table-hint" role="status"></p>' +
      '<p id="achievementUnreadStatus" class="table-hint" role="status"></p>' +
      showcaseEditor + '<div class="achievement-showcase">' + overviewSection('badges', copy.myBadges) +
      overviewSection('next', copy.nextGoals) + '</div>' + hiddenPinSection + legacySection + unreadSection + recentSection + historySection +
      '<h3 id="achievementGalleryHeading" class="achievement-gallery-heading">' + this.escapeHtml(copy.galleryTitle) + '</h3>' + filterToolbar +
      '<p id="achievementFilterEmpty" class="table-hint" hidden>' + this.escapeHtml(copy.filterEmpty) + '</p>' +
      '<section class="achievement-group" aria-labelledby="achievementGalleryHeading"><div class="achievement-grid">' +
      visibleCards.map(card).join('') + '</div></section>'  + '</section>';
  }

export function renderAchievementMoneyReferences(this: WebviewHost): string {
    const copy=achievementMoneyCopyFor(I18n.getLocale()),names=achievementCopyFor(I18n.getLocale());
    const history:string[]=[],current:string[]=[];
    for(const provider of ['claude','codex','antigravity'] as const){
      if(!this.providerAvailability[provider])continue;
      const facts=this.achievementMoneyFacts[provider];
      const backend=provider==='antigravity'?'google':provider==='codex'?'openai':facts?.backend==='aws-bedrock-in-region'||
        (!facts?.backend&&this.setting<string>('pricingBackend','anthropic')==='aws-bedrock-in-region')
        ?'aws-bedrock-in-region':'anthropic';
      const book=getAchievementMoneyPricebook(backend);
      const version=facts?.pricebookVersion??book.version;
      const providerName=names.groups[provider];
      current.push('<div data-reference-provider="'+provider+'"><dt>'+this.escapeHtml(providerName)+
        '</dt><dd><code>'+this.escapeHtml(version)+'</code>'+(version===book.version?
        ' <time datetime="'+book.referenceDate+'">'+book.referenceDate+'</time>':'')+'</dd></div>');
      const prior=new Map<string,string[]>();
      for(const row of this.achievementRecordState?.records??[]){
        if(!isAchievementMoneyId(row.id)||!row.id.startsWith(provider+'-')||!row.referencePricebook||row.referencePricebook===version)continue;
        const titles=prior.get(row.referencePricebook)??[];titles.push(names.titles[row.id]);prior.set(row.referencePricebook,titles);
      }
      for(const [basis,titles]of prior)history.push('<li data-earned-reference><strong>'+this.escapeHtml(providerName)+
        '</strong><code>'+this.escapeHtml(basis)+'</code><span>'+this.escapeHtml(titles.join(' / '))+'</span></li>');
    }
    if(!current.length)return '';
    return '<section id="achievementMoneyReference" class="achievement-money-references" tabindex="-1" aria-labelledby="achievementMoneyReferenceHeading">'+
      '<h3 id="achievementMoneyReferenceHeading">'+this.escapeHtml(copy.reference)+'</h3><p>'+this.escapeHtml(copy.note)+
      '</p><dl class="achievement-reference-list">'+current.join('')+'</dl>'+(history.length?
      '<h4>'+this.escapeHtml(copy.earnedReference)+'</h4><ul class="achievement-reference-history">'+history.join('')+'</ul>':'')+'</section>';
  }

export function renderAchievementSharePresentation(this: WebviewHost, selected: SharingTemplate): string {
    const copy = achievementCopyFor(I18n.getLocale());
    const workspaceCopy = combinedHeatmapUiCopy(I18n.getLocale());
    const results = highestEarnedAchievements(this.earnedAchievements());
    const chosen = selectShareAchievements(results, this.achievementShareSelection);
    const accepted = selected === 'achievements' ? this.acceptedAchievementPreview.read(chosen, I18n.getLocale()) : undefined;
    const preview = accepted?.svg ?? '';
    const iconSrc = (id: AchievementId): string => this.achievementWebviewIconSrc(id);
    const choices = results.map((result) => {
      const series=Object.values(ACHIEVEMENT_SERIES).find(ids=>ids.includes(result.id));
      const rank=series?copy.levels[series.indexOf(result.id)]:copy.milestone;
      const title=achievementTitleWithoutRank(copy.titles[result.id],rank);
      return '<label class="sc-check achievement-share-option"><input type="checkbox" class="achievement-share-choice" value="' +
        result.id + '" aria-label="'+this.escapeHtml(copy.titles[result.id])+'"'+(chosen.includes(result.id) ? ' checked' : '') +
        ' data-change="previewAchievementShare">' +
        renderAchievementWebviewIcon(result.id, iconSrc(result.id), 'earned', 'achievement-share-choice-icon', 'selection') +
        '<span class="achievement-share-option-text"><span class="achievement-share-option-name">'+
        this.escapeHtml(title)+'</span><small>'+this.escapeHtml(rank)+'</small>'+
        (this.retainedCalendarAchievement(result.id)?'<small data-award-rule-version="1">'+this.escapeHtml(achievementRollingCopyFor(I18n.getLocale()).legacyShort)+'</small>':'')+'</span></label>';
    }).join('');
    return '<section class="sharing-presentation achievement-share-presentation" data-sharing-presentation="achievements"' +
      (selected === 'achievements' ? '' : ' hidden') + ' aria-labelledby="achievementShareHeading">' +
      '<h3 id="achievementShareHeading" class="sharing-presentation-title">' + this.escapeHtml(copy.shareTitle) + '</h3>' +
      '<p class="sharing-presentation-description">' + this.escapeHtml(copy.shareIntro) + '</p>' +
      '<div class="sharing-controls-panel"><fieldset class="sc-checks achievement-share-options"><legend>' + this.escapeHtml(copy.shareChoose) +
      ' <span id="achievementShareCount" aria-live="polite">' + chosen.length + '/9</span></legend>' + choices +
      '</fieldset><p id="achievementShareLimit" class="table-hint" role="status"></p>' +
      '</div>' +
      '<div class="combined-preview-toolbar"><strong>' + this.escapeHtml(workspaceCopy.previewLabel) + '</strong></div>' +
      '<div id="achievementSharePreview" class="sharing-artifact-preview achievement-share-preview" role="region" tabindex="0" aria-label="' +
      this.escapeHtml(copy.shareTitle) + '" data-preview-id="' + this.escapeHtml(accepted?.previewId ?? '') + '">' +
      (preview || '<p class="table-hint">' + this.escapeHtml(results.length ? copy.shareSelect : copy.shareEmpty) + '</p>') + '</div>' +
      '<div class="sharing-controls-panel">' +
      '<p id="achievementShareStatus" class="table-hint" role="status"></p><div class="share-actions">' +
      '<button class="btn-primary btn-small" data-action="previewAchievementShare"' + (results.length ? '' : ' disabled') + '>' +
      this.escapeHtml(workspaceCopy.updatePreview) + '</button>' +
      '<button id="achievementShareExportBtn" class="btn-secondary btn-small" data-action="exportAchievementShare"' + (preview ? '' : ' disabled') + '>' +
      this.escapeHtml(workspaceCopy.exportSvg) + '</button>' +
      '<button id="achievementShareBack" class="btn-secondary btn-small" data-action="backToAchievements">' +
      this.escapeHtml(copy.shareBack) + '</button></div></div></section>';
  }
