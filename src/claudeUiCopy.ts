import type { SupportedLanguage } from './types';

export interface ClaudeDiagnosticsCopy {
  experimentalInsightsTitle: string;
  experimentalInsightsHint: string;
  cacheChurnTitle: string;
  estimateLast30Days: string;
  last30DaysTag: string;
  cacheChurnSub: string;
  idleGaps: string;
  modelSwitches: string;
  cacheChurnTip: string;
  cacheChurnNote: string;
  cacheWarmthByModelTitle: string;
  cacheWarmthByModelSub: string;
  hitShort: string;
  tokensShort: string;
  turnsUnit: string;
  cacheWarmthByModelTip: string;
  cacheWarmthByModelNote: string;
  bigOneShotTitle: string;
  bigOneShotSub: string;
  bigOneShotTip: string;
  bigOneShotNote: string;
  activeHoursTitle: string;
  activeHoursSub: string;
  activeHoursTip: string;
  skillRoiTitle: string;
  skillRoiSub: string;
  outTokensPerUsd: string;
  skillRoiTip: string;
  skillRoiNote: string;
  cacheWarmthTitle: string;
  cacheWarmthIntro: string;
  cacheWarmthBody: string;
  topCostliestTitle: string;
  topCostliestNumericTitle: string;
  topCostliestHint: string;
  topCostliestNumericHint: string;
  promptHiddenHint: string;
  noPromptCaptured: string;
  truncatedLabel: string;
  mainCostDriver: string;
  cacheHitRate: string;
  timeSinceLastTurn: string;
  newConversation: string;
  pastCacheTtlWarn: string;
  likelyCause: string;
  causeModelSwitch: string;
  causeColdIdle: string;
  costSplit: string;
  skillLabel: string;
  driverCacheWrite: string;
  driverOutput: string;
  driverUncachedInput: string;
  driverCacheRead: string;
  writeShort: string;
  readShort: string;
  outShort: string;
  inShort: string;
  causesLabel: string;
  causeBadges: {
    'cold-cache-idle': string;
    'model-switch-flush': string;
    'cache-1h-write': string;
    'post-compact-rebuild': string;
    'heavy-thinking': string;
    'high-effort': string;
    'fast-mode': string;
    'large-output': string;
  };
  exactThinkingLabel: string;
  thinkingEstimatedLabel: string;
  thinkingExactTag: string;
  cacheWriteSplitTitle: string;
  cacheWriteSingleLabel: string;
  cacheWrite5m: string;
  cacheWrite1h: string;
  cacheWriteOnly5m: string;
  cacheWriteOnly1h: string;
  effortDistributionTitle: string;
  effortSingleLabel: string;
  effortOnlyTier: string;
  effortTurns: string;
  costPerMsgLabel: string;
  costPerMsgShort: string;
  costPerMsgTip: string;
  tokensPerMsgLabel: string;
  tokensPerMsgTip: string;
  cacheSavingsLabel: string;
  cacheSavingsTip: string;
  advisorCallsLabel: string;
  fastModeTurnsLabel: string;
  regionalGeoTurnsLabel: string;
  apiDurationLabel: string;
  toolDurationLabel: string;
  linesChangedLabel: string;
  compactionsLabel: string;
  droppedTokensLabel: string;
  telemetryDetails: string;
  subagentTreeTitle: string;
  mainThreadLabel: string;
  subagentCountBadge: string;
  subagentsLabel: string;
  agentTypeLabel: string;
  sessionShareLabel: string;
  subagentTaskLabel: string;
  sessionSignalAll: string;
  sessionSignalSubagent: string;
  sessionSignalCompact: string;
  sessionColsCompact: string;
  sessionColsAll: string;
  externalProxyBadge: string;
  externalEstimatedBadge: string;
  externalCostSummary: string;
}

export interface ClaudeQuotaCopy {
  cardTitle: string;
  refreshQuota: string;
  refreshingQuota: string;
  lastUpdated: string;
  credSourceFile: string;
  credSourceKeychain: string;
  credSourceUnknown: string;
  keychainHint: string;
  fiveHourLayer: string;
  sevenDayLayer: string;
  scopedLayer: string;
  extraUsageLayer: string;
  activeBindingBadge: string;
  extraUsageActive: string;
  extraUsageDisabled: string;
  estCapIn: string;
  resetsInShort: string;
  paceSafeFinish: string;
  paceExhausted: string;
  paceIdle: string;
  burnRateLabel: string;
  rateLimitedWait: string;
  weeklyPaceMergedNote: string;
}

const EN_DIAGNOSTICS: ClaudeDiagnosticsCopy = {
  experimentalInsightsTitle: 'Experimental insights',
  experimentalInsightsHint: 'Estimates computed locally from your JSONL logs — heuristics, not official metrics. No prompts leave your machine.',
  cacheChurnTitle: 'Cache-churn bill',
  estimateLast30Days: 'estimate · last 30 days',
  last30DaysTag: 'last 30 days',
  cacheChurnSub: 'spent re-writing prompt cache that a warm cache would have served cheaply',
  idleGaps: 'idle gaps',
  modelSwitches: 'model switches',
  cacheChurnTip: 'Most of this is recoverable — keep momentum inside the warm cache window and batch same-model work.',
  cacheChurnNote: 'Switching to a cheaper model can still save overall cost; this measures only the cache-miss churn.',
  cacheWarmthByModelTitle: 'Cache warmth by model',
  cacheWarmthByModelSub: 'how long each model keeps your prompt cache warm (bar & number = warm window; hit rate + volume below)',
  hitShort: 'hit',
  tokensShort: 'tok',
  turnsUnit: 'turns',
  cacheWarmthByModelTip: 'A shorter warm window re-writes cache sooner after idle gaps — keep tighter momentum or batch longer pauses away from cold rewrites.',
  cacheWarmthByModelNote: 'Warm window is inferred from idle-gap cache hit rates; "—" means too few gap samples yet.',
  bigOneShotTitle: 'Big one-shot turns',
  bigOneShotSub: 'of your output came from {count} single turns over 4k tokens each (largest ≈ {maxK}k)',
  bigOneShotTip: 'Large one-shot generations cost more and take longer to review. Smaller checkpoints catch wrong turns earlier.',
  bigOneShotNote: 'Some single turns are legitimately large (full file rewrites or docs); treat this as a habit signal, not a verdict.',
  activeHoursTitle: 'Your active hours',
  activeHoursSub: 'your busiest 4-hour window — {pct}% of work happens then (hourly tokens in your timezone)',
  activeHoursTip: 'Protect this window for deep work and keep a task in one warm session while the cache stays hot.',
  skillRoiTitle: 'Skill & plugin ROI',
  skillRoiSub: 'output tokens returned per $ spent while active (bar & number = out tokens / $; cost + turns below)',
  outTokensPerUsd: 'output tokens per $',
  skillRoiTip: 'Low out-tokens/$ often signals large injected context for little output — invoke deliberately when needed.',
  skillRoiNote: 'Counts turns tagged with attributionSkill/Plugin; cost is attributed across active turns as a proxy.',
  cacheWarmthTitle: 'Cache warmth',
  cacheWarmthIntro: 'Measured across {samples} same-model turns — platform TTL can vary, so this reflects observed local behavior.',
  cacheWarmthBody: 'Your prompt cache stays warm for roughly <strong>{est} min</strong> of idle; hit rate drops sharply after ~<strong>{cold} min</strong>.',
  topCostliestTitle: 'Top 10 costliest turns',
  topCostliestNumericTitle: 'Top 10 costliest turns (spend attribution)',
  topCostliestHint: 'Single responses ranked by cost. Expand to inspect cost split, native causes, and triggering prompt.',
  topCostliestNumericHint: 'Single responses ranked by cost with native spend-attribution signals (prompt text hidden unless opt-in is enabled).',
  promptHiddenHint: 'Prompt text hidden (turn on "Show top 10 costliest messages" in Settings to inspect prompt text).',
  noPromptCaptured: '(no prompt captured)',
  truncatedLabel: '… (truncated)',
  mainCostDriver: 'Main cost driver',
  cacheHitRate: 'Cache-hit rate',
  timeSinceLastTurn: 'Time since last turn',
  newConversation: 'New conversation',
  pastCacheTtlWarn: 'past cache TTL',
  likelyCause: 'Likely cache-miss cause',
  causeModelSwitch: 'model switch ({prev} → {next}) flushed cache',
  causeColdIdle: 'idle {gap} — cache went cold',
  costSplit: 'Cost split',
  skillLabel: 'Skill',
  driverCacheWrite: 'cache writes (miss)',
  driverOutput: 'output',
  driverUncachedInput: 'uncached input',
  driverCacheRead: 'cache reads',
  writeShort: 'write',
  readShort: 'read',
  outShort: 'out',
  inShort: 'in',
  causesLabel: 'Attribution signals',
  causeBadges: {
    'cold-cache-idle': 'Cold cache (idle)',
    'model-switch-flush': 'Model switch',
    'cache-1h-write': '1h cache write (2×)',
    'post-compact-rebuild': 'Post-compact rewrite',
    'heavy-thinking': 'Heavy thinking',
    'high-effort': 'High/Max effort',
    'fast-mode': 'Fast mode (2×)',
    'large-output': 'Large output',
  },
  exactThinkingLabel: 'Exact thinking',
  thinkingEstimatedLabel: 'Estimated',
  thinkingExactTag: 'exact',
  cacheWriteSplitTitle: 'Cache write TTL split (5m 1.25× vs 1h 2×)',
  cacheWriteSingleLabel: 'Cache write TTL',
  cacheWrite5m: '5m write (1.25×)',
  cacheWrite1h: '1h write (2×)',
  cacheWriteOnly5m: 'All 5m (1.25×)',
  cacheWriteOnly1h: 'All 1h (2×)',
  effortDistributionTitle: 'Effort distribution & cost',
  effortSingleLabel: 'Effort',
  effortOnlyTier: 'only {tier}',
  effortTurns: 'turns',
  costPerMsgLabel: 'Cost / message',
  costPerMsgShort: 'Cost/msg',
  costPerMsgTip: 'Total cost ÷ messages you sent',
  tokensPerMsgLabel: 'Tokens / message',
  tokensPerMsgTip: 'All tokens (in + out + cache) ÷ messages you sent',
  cacheSavingsLabel: 'Cache savings',
  cacheSavingsTip: 'What cache reads saved vs. paying full input price',
  advisorCallsLabel: 'Advisor calls',
  fastModeTurnsLabel: 'Fast mode',
  regionalGeoTurnsLabel: 'Regional geo',
  apiDurationLabel: 'API wait',
  toolDurationLabel: 'Tool time',
  linesChangedLabel: 'Lines',
  compactionsLabel: 'Compactions',
  droppedTokensLabel: 'dropped',
  telemetryDetails: 'Native telemetry & subagents',
  subagentTreeTitle: 'Parent / subagent tree',
  mainThreadLabel: 'Main thread',
  subagentCountBadge: 'subagents',
  subagentsLabel: 'Subagents',
  agentTypeLabel: 'Agent type',
  sessionShareLabel: 'Share',
  subagentTaskLabel: 'Task',
  sessionSignalAll: 'All',
  sessionSignalSubagent: 'With subagents',
  sessionSignalCompact: 'With compactions',
  sessionColsCompact: 'Compact columns',
  sessionColsAll: 'All columns',
  externalProxyBadge: 'External / proxy',
  externalEstimatedBadge: 'External (est.)',
  externalCostSummary: 'Includes external/proxy estimates: {extCost} ({extPct}%) · Anthropic models: {claudeCost} ({claudePct}%)',
};

const ZH_CN_DIAGNOSTICS: ClaudeDiagnosticsCopy = {
  experimentalInsightsTitle: '实验性洞察',
  experimentalInsightsHint: '基于本地 JSONL 日志计算的启发式估算（非官方指标）。任何提示词都不会离开你的电脑。',
  cacheChurnTitle: '缓存损耗账单',
  estimateLast30Days: '估算 · 近 30 天',
  last30DaysTag: '近 30 天',
  cacheChurnSub: '因缓存失效重新写入所花的费用（若在保温窗口内本可低价命中）',
  idleGaps: '闲置间隔',
  modelSwitches: '切换模型',
  cacheChurnTip: '大部分可省下 — 尽量在缓存保温窗口内连续推进，减少同任务中途频繁切模型。',
  cacheChurnNote: '切换到更便宜的模型仍可能总价更低；这里仅统计切模型导致的缓存重建开销。',
  cacheWarmthByModelTitle: '分模型缓存保温窗口',
  cacheWarmthByModelSub: '各模型保持提示词缓存温热的时长（进度条与右侧分钟数 = 实测保温窗口）',
  hitShort: '命中',
  tokensShort: 'Token',
  turnsUnit: '轮',
  cacheWarmthByModelTip: '保温窗口越短，停顿后越容易触发冷启动重写；尽量将连续步骤集中在活跃窗口内完成。',
  cacheWarmthByModelNote: '根据不同闲置间隔后的缓存命中率反推；“—”表示间隔样本尚不足。',
  bigOneShotTitle: '单轮大输出占比',
  bigOneShotSub: '的输出集中在 {count} 个单轮超过 4k Token 的回复中（最大约 {maxK}k）',
  bigOneShotTip: '单轮超长生成既费钱又难审阅；拆小检查点能更早发现方向偏差。',
  bigOneShotNote: '整文件生成或长文档本就需要大输出；这只是节奏参考信号，而非好坏裁决。',
  activeHoursTitle: '活跃工作时段',
  activeHoursSub: '你最高产的 4 小时窗口 — {pct}% 的工作发生于此（按你配置的时区统计）',
  activeHoursTip: '适合把复杂重任务安排在这个时段连续跑完，缓存最热、返工最少。',
  skillRoiTitle: 'Skill / 插件产出比',
  skillRoiSub: '激活期间每花费 $1 产出的输出 Token（柱条与数字 = 输出 Token/$；下方为花费与轮次）',
  outTokensPerUsd: '每美元输出 Token',
  skillRoiTip: '产出比偏低通常意味着注入了较大上下文；按需精准调用能明显省上下文。',
  skillRoiNote: '仅统计带有 Claude Code 原生 Skill/Plugin 标记（≥2.1）的轮次。',
  cacheWarmthTitle: '缓存保温窗口',
  cacheWarmthIntro: '基于你近期的 {samples} 轮同模型对话统计 — 平台侧 TTL 可能动态波动，此为实测观察值。',
  cacheWarmthBody: '你的提示词缓存在闲置约 <strong>{est} 分钟</strong>内保持温热；超过约 <strong>{cold} 分钟</strong>后命中率明显下降。',
  topCostliestTitle: '最烧钱的 10 轮响应',
  topCostliestNumericTitle: '高花费单轮归因（Top 10）',
  topCostliestHint: '按单轮费用排序。展开查看费用拆分、烧钱归因信号与触发提示词。',
  topCostliestNumericHint: '按单轮费用排序并标注烧钱原因（提示词原文默认隐藏，需在设置中手动开启显示）。',
  promptHiddenHint: '提示词原文已隐藏（在设置中开启“显示最贵 10 条消息”可查看对应提示词）。',
  noPromptCaptured: '（未捕获到提示词）',
  truncatedLabel: '…（已截断）',
  mainCostDriver: '主要成本驱动',
  cacheHitRate: '缓存命中率',
  timeSinceLastTurn: '距上一轮间隔',
  newConversation: '新会话首轮',
  pastCacheTtlWarn: '已超缓存保温期',
  likelyCause: '疑似冷启动原因',
  causeModelSwitch: '模型切换（{prev} → {next}）刷新了缓存',
  causeColdIdle: '闲置 {gap} — 缓存已冷却',
  costSplit: '费用构成',
  skillLabel: '技能',
  driverCacheWrite: '缓存写入（未命中）',
  driverOutput: '输出',
  driverUncachedInput: '未缓存输入',
  driverCacheRead: '缓存读取',
  writeShort: '写入',
  readShort: '读取',
  outShort: '输出',
  inShort: '输入',
  causesLabel: '归因信号',
  causeBadges: {
    'cold-cache-idle': '闲置冷启动',
    'model-switch-flush': '切换模型清缓存',
    'cache-1h-write': '1h 缓存写入 (2×)',
    'post-compact-rebuild': '压缩后重建缓存',
    'heavy-thinking': '高占比思考',
    'high-effort': 'high/max 思考档位',
    'fast-mode': 'Fast 模式 (2×)',
    'large-output': '大输出',
  },
  exactThinkingLabel: '精确思考用量',
  thinkingEstimatedLabel: '估算',
  thinkingExactTag: '精确',
  cacheWriteSplitTitle: '缓存写入 TTL 拆分（5m 1.25× vs 1h 2×）',
  cacheWriteSingleLabel: '缓存写入 TTL',
  cacheWrite5m: '5m 写入 (1.25×)',
  cacheWrite1h: '1h 写入 (2×)',
  cacheWriteOnly5m: '全部 5m (1.25×)',
  cacheWriteOnly1h: '全部 1h (2×)',
  effortDistributionTitle: 'Effort 思考档位分布与成本',
  effortSingleLabel: 'Effort 档位',
  effortOnlyTier: '仅 {tier}',
  effortTurns: '轮',
  costPerMsgLabel: '每条成本',
  costPerMsgShort: '单条成本',
  costPerMsgTip: '总花费 ÷ 消息数',
  tokensPerMsgLabel: '每条 Token',
  tokensPerMsgTip: '全部 Token（输入 + 输出 + 缓存）÷ 消息数',
  cacheSavingsLabel: '缓存节省',
  cacheSavingsTip: '缓存读取相比按全价输入所节省的费用',
  advisorCallsLabel: 'Advisor 协作',
  fastModeTurnsLabel: 'Fast 模式',
  regionalGeoTurnsLabel: '区域推理',
  apiDurationLabel: 'API 等待',
  toolDurationLabel: '本地工具耗时',
  linesChangedLabel: '代码行改动',
  compactionsLabel: '上下文压缩',
  droppedTokensLabel: '已释放',
  telemetryDetails: '原生遥测与子智能体明细',
  subagentTreeTitle: '主会话 / 子智能体树',
  mainThreadLabel: '主对话',
  subagentCountBadge: '个子智能体',
  subagentsLabel: '子智能体',
  agentTypeLabel: '类型',
  sessionShareLabel: '占会话费用',
  subagentTaskLabel: '任务',
  sessionSignalAll: '全部',
  sessionSignalSubagent: '含子智能体',
  sessionSignalCompact: '含压缩',
  sessionColsCompact: '精简列',
  sessionColsAll: '全部列',
  externalProxyBadge: '外部 / 代理',
  externalEstimatedBadge: '外部估算',
  externalCostSummary: '含外部/代理模型估算：{extCost}（{extPct}%）· Anthropic 主力模型：{claudeCost}（{claudePct}%）',
};

const ZH_TW_DIAGNOSTICS: ClaudeDiagnosticsCopy = {
  ...ZH_CN_DIAGNOSTICS,
  experimentalInsightsTitle: '實驗性洞察',
  experimentalInsightsHint: '依據本機 JSONL 日誌計算的啟發式估算（非官方指標）。提示詞不會離開你的裝置。',
  cacheChurnTitle: '快取損耗帳單',
  estimateLast30Days: '估算 · 近 30 天',
  last30DaysTag: '近 30 天',
  cacheChurnSub: '因快取失效重新寫入所耗費的金額（若保持溫熱本可低價命中）',
  idleGaps: '閒置間隔',
  modelSwitches: '切換模型',
  cacheChurnTip: '多數可節省 — 在快取保溫視窗內維持節奏並減少同工作頻繁切換模型。',
  cacheChurnNote: '切換到更低價模型總成本仍可能更省；此處僅計算清快取重建開銷。',
  cacheWarmthByModelTitle: '各模型快取保溫視窗',
  cacheWarmthByModelSub: '各模型維持快取溫熱的時長（條狀與右側分鐘數 = 實測保溫視窗）',
  hitShort: '命中',
  turnsUnit: '輪',
  cacheWarmthByModelTip: '保溫視窗較短的模型停頓後較快重新寫入快取。',
  cacheWarmthByModelNote: '依閒置間隔命中率推估；「—」代表樣本不足。',
  bigOneShotTitle: '大型單輪輸出佔比',
  bigOneShotSub: '的輸出集中在 {count} 輪超過 4k Token 的回覆（最大約 {maxK}k）',
  bigOneShotTip: '單輪大輸出成本較高也較難檢視；適度分段能提早驗證方向。',
  bigOneShotNote: '整份檔案或長文件本就需要大型單輪；僅作習慣訊號參考。',
  activeHoursTitle: '活躍工作時段',
  activeHoursSub: '最忙碌的 4 小時視窗 — {pct}% 的工作發生在此時段（你的時區）',
  activeHoursTip: '適合將高密度開發集中在這段時間完成，讓快取持續溫熱。',
  skillRoiTitle: 'Skill / 外掛產出比',
  skillRoiSub: '啟用期間每花費 $1 產出的輸出 Token',
  outTokensPerUsd: '每美元輸出 Token',
  skillRoiTip: '產出比較低通常代表注入較長上下文；有意識地觸發即可。',
  skillRoiNote: '僅統計帶有原生 Skill/Plugin 標記（≥2.1）的回合。',
  cacheWarmthTitle: '快取保溫視窗',
  cacheWarmthIntro: '依近期 {samples} 輪同模型對話統計 — 平台 TTL 可能浮動，此為本機實測結果。',
  cacheWarmthBody: '你的快取在閒置約 <strong>{est} 分鐘</strong>內保持溫熱；超過約 <strong>{cold} 分鐘</strong>後命中率下降。',
  topCostliestTitle: '最貴 10 輪回應',
  topCostliestNumericTitle: '高費用單輪歸因（Top 10）',
  topCostliestHint: '依單輪費用排序。展開查看費用拆解、原因標籤與觸發提示詞。',
  topCostliestNumericHint: '依單輪費用排序並顯示原因訊號（提示詞內文預設隱藏）。',
  promptHiddenHint: '提示詞內文已隱藏（在設定啟用「顯示最貴 10 則訊息」即可檢視）。',
  noPromptCaptured: '（未擷取提示詞）',
  truncatedLabel: '…（已截斷）',
  mainCostDriver: '主要成本驅動',
  cacheHitRate: '快取命中率',
  timeSinceLastTurn: '距上輪間隔',
  newConversation: '新對話首輪',
  pastCacheTtlWarn: '超過快取保溫期',
  likelyCause: '可能冷啟動原因',
  causeModelSwitch: '切換模型（{prev} → {next}）清空快取',
  causeColdIdle: '閒置 {gap} — 快取已冷卻',
  costSplit: '費用拆分',
  driverCacheWrite: '快取寫入（未命中）',
  driverOutput: '輸出',
  driverUncachedInput: '未快取輸入',
  driverCacheRead: '快取讀取',
  writeShort: '寫入',
  readShort: '讀取',
  outShort: '輸出',
  inShort: '輸入',
  causesLabel: '歸因訊號',
  causeBadges: {
    'cold-cache-idle': '閒置冷啟動',
    'model-switch-flush': '切換模型',
    'cache-1h-write': '1h 快取寫入 (2×)',
    'post-compact-rebuild': '壓縮後重建',
    'heavy-thinking': '高思考佔比',
    'high-effort': 'high/max 檔位',
    'fast-mode': 'Fast 模式 (2×)',
    'large-output': '大輸出',
  },
  exactThinkingLabel: '精確思考用量',
  thinkingEstimatedLabel: '估算',
  thinkingExactTag: '精確',
  cacheWriteSplitTitle: '快取寫入 TTL 拆分（5m 1.25× vs 1h 2×）',
  cacheWriteSingleLabel: '快取寫入 TTL',
  cacheWrite5m: '5m 寫入 (1.25×)',
  cacheWrite1h: '1h 寫入 (2×)',
  cacheWriteOnly5m: '全部 5m (1.25×)',
  cacheWriteOnly1h: '全部 1h (2×)',
  effortDistributionTitle: 'Effort 思考檔位分佈與成本',
  effortSingleLabel: 'Effort 檔位',
  effortOnlyTier: '僅 {tier}',
  effortTurns: '輪',
  costPerMsgLabel: '每則成本',
  costPerMsgShort: '單則成本',
  costPerMsgTip: '總花費 ÷ 訊息數',
  tokensPerMsgLabel: '每則 Token',
  tokensPerMsgTip: '全部 Token（輸入 + 輸出 + 快取）÷ 訊息數',
  cacheSavingsLabel: '快取節省',
  cacheSavingsTip: '快取讀取相較全價輸入所節省的費用',
  advisorCallsLabel: 'Advisor 呼叫',
  fastModeTurnsLabel: 'Fast 模式',
  regionalGeoTurnsLabel: '區域推論',
  apiDurationLabel: 'API 等待',
  toolDurationLabel: '工具耗時',
  linesChangedLabel: '行數變動',
  compactionsLabel: '壓縮次數',
  droppedTokensLabel: '已釋放',
  telemetryDetails: '原生遙測與子代理明細',
  subagentTreeTitle: '主會話 / 子代理樹',
  mainThreadLabel: '主對話',
  subagentCountBadge: '個子代理',
  subagentsLabel: '子代理',
  agentTypeLabel: '類型',
  sessionShareLabel: '佔比',
  subagentTaskLabel: '任務',
  sessionSignalAll: '全部',
  sessionSignalSubagent: '含子代理',
  sessionSignalCompact: '含壓縮',
  sessionColsCompact: '精簡欄',
  sessionColsAll: '全部欄',
  externalProxyBadge: '外部 / 代理',
  externalEstimatedBadge: '外部估算',
  externalCostSummary: '含外部/代理模型估算：{extCost}（{extPct}%）· Anthropic 主力模型：{claudeCost}（{claudePct}%）',
};

const JA_DIAGNOSTICS: ClaudeDiagnosticsCopy = {
  ...EN_DIAGNOSTICS,
  experimentalInsightsTitle: '実験的インサイト',
  experimentalInsightsHint: 'ローカルの JSONL ログから算出された推定値（参考指標）です。プロンプトが外部送信されることはありません。',
  cacheChurnTitle: 'キャッシュ再書込コスト',
  estimateLast30Days: '推定 · 過去 30 日',
  last30DaysTag: '過去 30 日',
  cacheChurnSub: 'キャッシュ切れによる再書き込みに費やされた金額',
  idleGaps: 'アイドル間隔',
  modelSwitches: 'モデル切替',
  cacheWarmthByModelTitle: 'モデル別キャッシュ保温ウィンドウ',
  bigOneShotTitle: '大型単発ターン比率',
  activeHoursTitle: 'アクティブ時間帯',
  skillRoiTitle: 'スキル / プラグイン ROI',
  cacheWarmthTitle: 'キャッシュ保温時間',
  topCostliestTitle: '最も高額な 10 ターン',
  topCostliestNumericTitle: '高額ターン要因分析（Top 10）',
  promptHiddenHint: 'プロンプト本文は非表示です（設定で「最も高価な10件を表示」を有効にすると表示されます）。',
  causesLabel: 'コスト要因',
  causeBadges: {
    'cold-cache-idle': 'アイドル後の冷開始',
    'model-switch-flush': 'モデル切替',
    'cache-1h-write': '1h キャッシュ書込 (2×)',
    'post-compact-rebuild': '圧縮後の再構築',
    'heavy-thinking': '高思考比率',
    'high-effort': 'high/max 推論',
    'fast-mode': 'Fast モード (2×)',
    'large-output': '大量出力',
  },
  exactThinkingLabel: '正確な思考トークン',
  thinkingExactTag: '実測',
  cacheWriteSplitTitle: 'キャッシュ書込 TTL 内訳 (5m 1.25× / 1h 2×)',
  cacheWriteSingleLabel: 'キャッシュ書込 TTL',
  cacheWrite5m: '5m 書込 (1.25×)',
  cacheWrite1h: '1h 書込 (2×)',
  cacheWriteOnly5m: 'すべて 5m (1.25×)',
  cacheWriteOnly1h: 'すべて 1h (2×)',
  effortDistributionTitle: '推論 Effort 分布とコスト',
  effortSingleLabel: '推論 Effort',
  effortOnlyTier: '{tier} のみ',
  costPerMsgLabel: 'コスト / メッセージ',
  costPerMsgShort: 'コスト/件',
  costPerMsgTip: '合計コスト ÷ メッセージ数',
  tokensPerMsgLabel: 'トークン / メッセージ',
  tokensPerMsgTip: '全トークン（入力＋出力＋キャッシュ）÷ メッセージ数',
  cacheSavingsLabel: 'キャッシュ節約',
  cacheSavingsTip: '通常入力単価と比較したキャッシュ読込の節約額',
  apiDurationLabel: 'API 待機',
  toolDurationLabel: 'ツール実行',
  linesChangedLabel: '変更行数',
  compactionsLabel: '圧縮回数',
  telemetryDetails: '詳細テレメトリ・サブエージェント',
  subagentTreeTitle: '親セッション / サブエージェント',
  mainThreadLabel: 'メイン',
  subagentCountBadge: 'サブエージェント',
  subagentsLabel: 'サブエージェント',
  sessionSignalAll: 'すべて',
  sessionSignalSubagent: 'サブエージェントあり',
  sessionSignalCompact: '圧縮あり',
  sessionColsCompact: 'コンパクト列',
  sessionColsAll: 'すべての列',
  externalProxyBadge: '外部 / プロキシ',
  externalEstimatedBadge: '外部推定',
  externalCostSummary: '外部/プロキシモデル推定を含む：{extCost}（{extPct}%）· Anthropic モデル：{claudeCost}（{claudePct}%）',
};

const KO_DIAGNOSTICS: ClaudeDiagnosticsCopy = {
  ...EN_DIAGNOSTICS,
  experimentalInsightsTitle: '실험적 인사이트',
  experimentalInsightsHint: '로컬 JSONL 로그에서 계산된 추정치(참고 지표)입니다. 프롬프트가 외부로 전송되지 않습니다.',
  cacheChurnTitle: '캐시 손실 비용',
  estimateLast30Days: '추정 · 최근 30일',
  last30DaysTag: '최근 30일',
  cacheChurnSub: '캐시 만료/모델 전환으로 다시 쓰는 데 소비된 비용',
  idleGaps: '유휴 간격',
  modelSwitches: '모델 전환',
  cacheWarmthByModelTitle: '모델별 캐시 유지 시간',
  bigOneShotTitle: '대형 단일 응답 비율',
  activeHoursTitle: '주요 활동 시간대',
  skillRoiTitle: '스킬 / 플러그인 ROI',
  cacheWarmthTitle: '캐시 유지 창',
  topCostliestTitle: '가장 비용이 큰 10개 턴',
  topCostliestNumericTitle: '고비용 턴 원인 분석 (Top 10)',
  promptHiddenHint: '프롬프트 본문은 숨겨져 있습니다 (설정에서 옵트인 시 표시).',
  causesLabel: '비용 원인',
  causeBadges: {
    'cold-cache-idle': '유휴 콜드 스타트',
    'model-switch-flush': '모델 전환',
    'cache-1h-write': '1시간 캐시 쓰기 (2×)',
    'post-compact-rebuild': '압축 후 재구축',
    'heavy-thinking': '높은 사고 비중',
    'high-effort': 'high/max 추론 단계',
    'fast-mode': 'Fast 모드 (2×)',
    'large-output': '대량 출력',
  },
  exactThinkingLabel: '정확한 사고 토큰',
  thinkingExactTag: '정확',
  cacheWriteSplitTitle: '캐시 쓰기 TTL 분할 (5m 1.25× / 1h 2×)',
  cacheWriteSingleLabel: '캐시 쓰기 TTL',
  cacheWrite5m: '5분 쓰기 (1.25×)',
  cacheWrite1h: '1시간 쓰기 (2×)',
  cacheWriteOnly5m: '전체 5분 (1.25×)',
  cacheWriteOnly1h: '전체 1시간 (2×)',
  effortDistributionTitle: 'Effort 단계별 분포 및 비용',
  effortSingleLabel: 'Effort 단계',
  effortOnlyTier: '{tier}만',
  costPerMsgLabel: '메시지당 비용',
  costPerMsgShort: '건당 비용',
  costPerMsgTip: '총 비용 ÷ 메시지 수',
  tokensPerMsgLabel: '메시지당 토큰',
  tokensPerMsgTip: '전체 토큰(입력+출력+캐시) ÷ 메시지 수',
  cacheSavingsLabel: '캐시 절감',
  cacheSavingsTip: '전체 입력 단가 대비 캐시 읽기로 절감된 금액',
  apiDurationLabel: 'API 대기',
  toolDurationLabel: '도구 시간',
  linesChangedLabel: '줄 변경',
  compactionsLabel: '압축',
  telemetryDetails: '상세 텔레메트리 및 하위 에이전트',
  subagentTreeTitle: '상위 / 하위 에이전트 트리',
  mainThreadLabel: '메인',
  subagentCountBadge: '하위 에이전트',
  subagentsLabel: '하위 에이전트',
  sessionSignalAll: '전체',
  sessionSignalSubagent: '하위 에이전트 포함',
  sessionSignalCompact: '압축 포함',
  sessionColsCompact: '간략한 열',
  sessionColsAll: '모든 열',
  externalProxyBadge: '외부 / 프록시',
  externalEstimatedBadge: '외부 추정',
  externalCostSummary: '외부/프록시 모델 추정 포함: {extCost} ({extPct}%) · Anthropic 모델: {claudeCost} ({claudePct}%)',
};

const DE_DIAGNOSTICS: ClaudeDiagnosticsCopy = {
  ...EN_DIAGNOSTICS,
  experimentalInsightsTitle: 'Experimentelle Insights',
  experimentalInsightsHint: 'Lokal aus deinen JSONL-Logs geschätzte Heuristiken — keine Prompts verlassen deinen Rechner.',
  cacheChurnTitle: 'Cache-Churn-Kosten',
  estimateLast30Days: 'Schätzung · letzte 30 Tage',
  last30DaysTag: 'letzte 30 Tage',
  idleGaps: 'Pausen',
  modelSwitches: 'Modellwechsel',
  cacheWarmthByModelTitle: 'Cache-Wärme nach Modell',
  bigOneShotTitle: 'Große Einzelantworten',
  activeHoursTitle: 'Aktive Stunden',
  skillRoiTitle: 'Skill- & Plugin-ROI',
  cacheWarmthTitle: 'Cache-Wärme',
  topCostliestTitle: 'Top 10 teuerste Antworten',
  topCostliestNumericTitle: 'Top 10 Kostenursachen',
  promptHiddenHint: 'Prompt-Text ausgeblendet (in den Einstellungen aktivierbar).',
  exactThinkingLabel: 'Exaktes Thinking',
  thinkingExactTag: 'exakt',
  cacheWriteSplitTitle: 'Cache-Write-TTL-Aufteilung (5m 1,25× vs 1h 2×)',
  cacheWriteSingleLabel: 'Cache-Write-TTL',
  cacheWriteOnly5m: 'Nur 5m (1,25×)',
  cacheWriteOnly1h: 'Nur 1h (2×)',
  effortDistributionTitle: 'Effort-Verteilung & Kosten',
  effortSingleLabel: 'Effort',
  effortOnlyTier: 'nur {tier}',
  costPerMsgLabel: 'Kosten / Nachricht',
  costPerMsgShort: 'Kosten/Nachr.',
  costPerMsgTip: 'Gesamtkosten ÷ gesendete Nachrichten',
  tokensPerMsgLabel: 'Tokens / Nachricht',
  tokensPerMsgTip: 'Alle Tokens (Ein + Aus + Cache) ÷ Nachrichten',
  cacheSavingsLabel: 'Cache-Ersparnis',
  cacheSavingsTip: 'Ersparnis durch Cache-Reads gegenüber vollem Eingabepreis',
  apiDurationLabel: 'API-Wartezeit',
  toolDurationLabel: 'Tool-Zeit',
  linesChangedLabel: 'Zeilen',
  compactionsLabel: 'Komprimierungen',
  telemetryDetails: 'Telemetrie & Unteragenten',
  subagentTreeTitle: 'Hauptthread / Unteragenten',
  mainThreadLabel: 'Hauptthread',
  subagentCountBadge: 'Unteragenten',
  subagentsLabel: 'Unteragenten',
  sessionSignalAll: 'Alle',
  sessionSignalSubagent: 'Mit Unteragenten',
  sessionSignalCompact: 'Mit Komprimierung',
  sessionColsCompact: 'Kompakte Spalten',
  sessionColsAll: 'Alle Spalten',
  externalProxyBadge: 'Extern / Proxy',
  externalEstimatedBadge: 'Extern (gesch.)',
  externalCostSummary: 'Inkl. externer/Proxy-Schätzungen: {extCost} ({extPct}%) · Anthropic-Modelle: {claudeCost} ({claudePct}%)',
};

const PT_BR_DIAGNOSTICS: ClaudeDiagnosticsCopy = {
  ...EN_DIAGNOSTICS,
  experimentalInsightsTitle: 'Insights experimentais',
  experimentalInsightsHint: 'Estimativas locais dos seus logs JSONL — heurísticas locais; nenhum prompt sai da sua máquina.',
  cacheChurnTitle: 'Custo de desgaste de cache',
  estimateLast30Days: 'estimativa · últimos 30 dias',
  last30DaysTag: 'últimos 30 dias',
  idleGaps: 'pausas',
  modelSwitches: 'trocas de modelo',
  cacheWarmthByModelTitle: 'Aquecimento de cache por modelo',
  bigOneShotTitle: 'Turnos únicos grandes',
  activeHoursTitle: 'Horas ativas',
  skillRoiTitle: 'ROI de Skills / Plugins',
  cacheWarmthTitle: 'Aquecimento do cache',
  topCostliestTitle: '10 turnos mais caros',
  topCostliestNumericTitle: 'Atribuição de custos (Top 10)',
  promptHiddenHint: 'Texto do prompt oculto (ative nas Configurações para visualizar).',
  exactThinkingLabel: 'Thinking exato',
  thinkingExactTag: 'exato',
  cacheWriteSplitTitle: 'Divisão TTL de escrita de cache (5m 1.25× vs 1h 2×)',
  cacheWriteSingleLabel: 'TTL de escrita de cache',
  cacheWriteOnly5m: 'Tudo 5m (1.25×)',
  cacheWriteOnly1h: 'Tudo 1h (2×)',
  effortDistributionTitle: 'Distribuição e custo por Effort',
  effortSingleLabel: 'Effort',
  effortOnlyTier: 'apenas {tier}',
  costPerMsgLabel: 'Custo / mensagem',
  costPerMsgShort: 'Custo/msg',
  costPerMsgTip: 'Custo total ÷ mensagens enviadas',
  tokensPerMsgLabel: 'Tokens / mensagem',
  tokensPerMsgTip: 'Todos os tokens (entrada + saída + cache) ÷ mensagens',
  cacheSavingsLabel: 'Economia de cache',
  cacheSavingsTip: 'Economia das leituras de cache em relação ao preço integral de entrada',
  apiDurationLabel: 'Espera de API',
  toolDurationLabel: 'Tempo de ferramentas',
  linesChangedLabel: 'Linhas',
  compactionsLabel: 'Compactações',
  telemetryDetails: 'Telemetria nativa e subagentes',
  subagentTreeTitle: 'Thread principal / Subagentes',
  mainThreadLabel: 'Principal',
  subagentCountBadge: 'subagentes',
  subagentsLabel: 'Subagentes',
  sessionSignalAll: 'Todos',
  sessionSignalSubagent: 'Com subagentes',
  sessionSignalCompact: 'Com compactação',
  sessionColsCompact: 'Colunas compactas',
  sessionColsAll: 'Todas as colunas',
  externalProxyBadge: 'Externo / proxy',
  externalEstimatedBadge: 'Externo (est.)',
  externalCostSummary: 'Inclui estimativas externas/proxy: {extCost} ({extPct}%) · Modelos Anthropic: {claudeCost} ({claudePct}%)',
};

const ID_DIAGNOSTICS: ClaudeDiagnosticsCopy = {
  ...EN_DIAGNOSTICS,
  experimentalInsightsTitle: 'Wawasan eksperimental',
  experimentalInsightsHint: 'Perkiraan lokal dari log JSONL Anda — heuristik; tidak ada prompt yang meninggalkan perangkat Anda.',
  cacheChurnTitle: 'Tagihan penulisan ulang cache',
  estimateLast30Days: 'perkiraan · 30 hari terakhir',
  last30DaysTag: '30 hari terakhir',
  idleGaps: 'jeda idle',
  modelSwitches: 'ganti model',
  cacheWarmthByModelTitle: 'Ketahanan cache per model',
  bigOneShotTitle: 'Respons besar sekali jalan',
  activeHoursTitle: 'Jam aktif Anda',
  skillRoiTitle: 'ROI Skill & Plugin',
  cacheWarmthTitle: 'Ketahanan cache',
  topCostliestTitle: '10 respons termahal',
  topCostliestNumericTitle: 'Atribusi biaya (Top 10)',
  promptHiddenHint: 'Teks prompt disembunyikan (aktifkan di Pengaturan untuk melihat).',
  exactThinkingLabel: 'Thinking akurat',
  thinkingExactTag: 'akurat',
  cacheWriteSplitTitle: 'Pemisahan TTL tulis cache (5m 1.25× vs 1h 2×)',
  cacheWriteSingleLabel: 'TTL tulis cache',
  cacheWriteOnly5m: 'Semua 5m (1.25×)',
  cacheWriteOnly1h: 'Semua 1h (2×)',
  effortDistributionTitle: 'Distribusi & biaya Effort',
  effortSingleLabel: 'Effort',
  effortOnlyTier: 'hanya {tier}',
  costPerMsgLabel: 'Biaya / pesan',
  costPerMsgShort: 'Biaya/pesan',
  costPerMsgTip: 'Total biaya ÷ jumlah pesan',
  tokensPerMsgLabel: 'Token / pesan',
  tokensPerMsgTip: 'Semua token (masuk + keluar + cache) ÷ pesan',
  cacheSavingsLabel: 'Hemat cache',
  cacheSavingsTip: 'Penghematan baca cache dibanding tarif input penuh',
  apiDurationLabel: 'Waktu tunggu API',
  toolDurationLabel: 'Waktu alat',
  linesChangedLabel: 'Baris diubah',
  compactionsLabel: 'Kompaksi',
  telemetryDetails: 'Telemetri & subagen',
  subagentTreeTitle: 'Utas utama / Subagen',
  mainThreadLabel: 'Utas utama',
  subagentCountBadge: 'subagen',
  subagentsLabel: 'Subagen',
  sessionSignalAll: 'Semua',
  sessionSignalSubagent: 'Dengan subagen',
  sessionSignalCompact: 'Dengan kompaksi',
  sessionColsCompact: 'Kolom ringkas',
  sessionColsAll: 'Semua kolom',
  externalProxyBadge: 'Eksternal / proksi',
  externalEstimatedBadge: 'Eksternal (est.)',
  externalCostSummary: 'Termasuk perkiraan eksternal/proksi: {extCost} ({extPct}%) · Model Anthropic: {claudeCost} ({claudePct}%)',
};

export const CLAUDE_DIAGNOSTICS_COPY: Record<SupportedLanguage, ClaudeDiagnosticsCopy> = {
  en: EN_DIAGNOSTICS,
  'zh-CN': ZH_CN_DIAGNOSTICS,
  'zh-TW': ZH_TW_DIAGNOSTICS,
  'de-DE': DE_DIAGNOSTICS,
  ja: JA_DIAGNOSTICS,
  ko: KO_DIAGNOSTICS,
  'pt-BR': PT_BR_DIAGNOSTICS,
  id: ID_DIAGNOSTICS,
};

const EN_QUOTA: ClaudeQuotaCopy = {
  cardTitle: 'Claude official quota & burn pace',
  refreshQuota: 'Refresh quota',
  refreshingQuota: 'Refreshing…',
  lastUpdated: 'Last updated',
  credSourceFile: 'Credentials: .credentials.json',
  credSourceKeychain: 'Credentials: macOS Keychain',
  credSourceUnknown: 'Credentials: unavailable',
  keychainHint: 'macOS Keychain changes cannot be file-watched automatically; click Refresh quota after switching Claude accounts.',
  fiveHourLayer: '5h rolling window',
  sevenDayLayer: '7d weekly cap (all models)',
  scopedLayer: 'Model-scoped weekly caps',
  extraUsageLayer: 'Extra Usage overflow',
  activeBindingBadge: 'binding cap',
  extraUsageActive: 'Active',
  extraUsageDisabled: 'Not active',
  estCapIn: 'At current pace: hits 100% in ~{eta} (resets in {reset})',
  resetsInShort: 'resets in {reset}',
  paceSafeFinish: 'On pace for ~{projected}% before reset ({reset} left)',
  paceExhausted: '5h cap reached — resets in {reset}',
  paceIdle: 'Quiet window — resets in {reset}',
  burnRateLabel: 'Recent burn: ~{rate}%/h',
  rateLimitedWait: 'Rate-limited by API; retry in {sec}s',
  weeklyPaceMergedNote: 'Weekly quota & pace shown in Weekly quota pace above.',
};

const ZH_CN_QUOTA: ClaudeQuotaCopy = {
  cardTitle: 'Claude 官方额度与燃烧预测',
  refreshQuota: '刷新额度',
  refreshingQuota: '刷新中…',
  lastUpdated: '最近更新',
  credSourceFile: '凭据来源：.credentials.json',
  credSourceKeychain: '凭据来源：macOS 钥匙串',
  credSourceUnknown: '凭据来源：未检测到',
  keychainHint: 'macOS 钥匙串无法通过文件变化自动监听；在 Claude Code 切换账号后请点此“刷新额度”立即同步。',
  fiveHourLayer: '5 小时滚动窗口',
  sevenDayLayer: '7 天总周限额（全模型）',
  scopedLayer: '分模型独立周限额',
  extraUsageLayer: 'Extra Usage 超额计费',
  activeBindingBadge: '当前主约束',
  extraUsageActive: '已开启',
  extraUsageDisabled: '未开启',
  estCapIn: '按当前消耗速率：约 {eta} 后触顶（距重置还剩 {reset}）',
  resetsInShort: '距重置 {reset}',
  paceSafeFinish: '按当前节奏预计重置前达 ~{projected}%（剩余 {reset}）',
  paceExhausted: '5h 窗口已耗尽 — 距重置还剩 {reset}',
  paceIdle: '近期较平稳 — 距重置 {reset}',
  burnRateLabel: '近期速率：~{rate}%/小时',
  rateLimitedWait: '接口限流冷却中，请在 {sec} 秒后重试',
  weeklyPaceMergedNote: '7 天周限额与节奏预测已在上方「周额度使用节奏」中合并展示。',
};

const ZH_TW_QUOTA: ClaudeQuotaCopy = {
  ...ZH_CN_QUOTA,
  cardTitle: 'Claude 官方額度與消耗預測',
  refreshQuota: '重新整理額度',
  refreshingQuota: '更新中…',
  lastUpdated: '最後更新',
  credSourceFile: '憑證來源：.credentials.json',
  credSourceKeychain: '憑證來源：macOS 鑰匙圈',
  credSourceUnknown: '憑證來源：未偵測到',
  keychainHint: 'macOS 鑰匙圈無法由檔案監聽自動感知；切換 Claude 帳號後請按「重新整理額度」立即同步。',
  fiveHourLayer: '5 小時滾動視窗',
  sevenDayLayer: '7 天總週限額（全模型）',
  scopedLayer: '分模型獨立週限額',
  extraUsageLayer: 'Extra Usage 超額用量',
  activeBindingBadge: '主要限制',
  extraUsageActive: '已啟用',
  extraUsageDisabled: '未啟用',
  estCapIn: '依目前速率：約 {eta} 後觸頂（距重置剩 {reset}）',
  resetsInShort: '距重置 {reset}',
  paceSafeFinish: '依目前節奏重置前約達 ~{projected}%（剩 {reset}）',
  paceExhausted: '5h 額度已達上限 — 距重置剩 {reset}',
  paceIdle: '目前較平緩 — 距重置 {reset}',
  burnRateLabel: '近期速率：~{rate}%/小時',
  rateLimitedWait: 'API 冷卻中，請於 {sec} 秒後重試',
  weeklyPaceMergedNote: '7 天週額度與節奏預測已於上方「週額度使用節奏」合併顯示。',
};

const DE_QUOTA: ClaudeQuotaCopy = {
  ...EN_QUOTA,
  cardTitle: 'Offizielles Claude-Kontingent & Verbrauchsprognose',
  refreshQuota: 'Kontingent aktualisieren',
  refreshingQuota: 'Aktualisiere…',
  lastUpdated: 'Zuletzt aktualisiert',
  credSourceFile: 'Anmeldedaten: .credentials.json',
  credSourceKeychain: 'Anmeldedaten: macOS-Schlüsselbund',
  fiveHourLayer: '5h-Fenster',
  sevenDayLayer: '7-Tage-Limit (alle Modelle)',
  scopedLayer: 'Modellspezifische Wochenlimits',
  activeBindingBadge: 'aktives Limit',
  estCapIn: 'Bei aktuellem Tempo: 100% in ~{eta} (Reset in {reset})',
  resetsInShort: 'Reset in {reset}',
  paceSafeFinish: 'Prognose bis Reset: ~{projected}% ({reset} übrig)',
  weeklyPaceMergedNote: 'Wöchentliches Kontingent & Tempo oben im Bereich „Wöchentliches Kontingenttempo“ zusammengeführt.',
};

const JA_QUOTA: ClaudeQuotaCopy = {
  ...EN_QUOTA,
  cardTitle: 'Claude 公式クォータと消費ペース',
  refreshQuota: 'クォータを更新',
  refreshingQuota: '更新中…',
  lastUpdated: '最終更新',
  credSourceFile: '認証情報: .credentials.json',
  credSourceKeychain: '認証情報: macOS キーチェーン',
  keychainHint: 'macOS キーチェーン切替時は自動検知できないため、アカウント切替後に「クォータを更新」を押してください。',
  fiveHourLayer: '5時間ローリング枠',
  sevenDayLayer: '7日間全体枠',
  scopedLayer: 'モデル別週間枠',
  extraUsageLayer: 'Extra Usage 超過利用',
  activeBindingBadge: '適用中',
  estCapIn: '現在のペースで約 {eta} 後に上限到達（リセットまで {reset}）',
  resetsInShort: 'リセットまで {reset}',
  paceSafeFinish: '現在のペースでリセット前到達見込み ~{projected}%（残り {reset}）',
  paceExhausted: '5h 上限に到達 — リセットまで {reset}',
  weeklyPaceMergedNote: '7日間枠と使用ペース予測は上の「週間クォータの使用ペース」に統合表示しています。',
};

const KO_QUOTA: ClaudeQuotaCopy = {
  ...EN_QUOTA,
  cardTitle: 'Claude 공식 할당량 및 소모 속도',
  refreshQuota: '할당량 새로고침',
  refreshingQuota: '새로고침 중…',
  lastUpdated: '마지막 업데이트',
  credSourceFile: '자격 증명: .credentials.json',
  credSourceKeychain: '자격 증명: macOS 키체인',
  keychainHint: 'macOS 키체인 변경은 자동 감지가 어려우므로 계정 전환 후 할당량 새로고침을 클릭하세요.',
  fiveHourLayer: '5시간 롤링 한도',
  sevenDayLayer: '7일 전체 주간 한도',
  scopedLayer: '모델별 주간 한도',
  activeBindingBadge: '현재 제한',
  estCapIn: '현재 속도 기준 약 {eta} 후 100% 도달 (초기화까지 {reset})',
  resetsInShort: '초기화까지 {reset}',
  paceSafeFinish: '현재 속도 기준 초기화 전 예상 ~{projected}% ({reset} 남음)',
  weeklyPaceMergedNote: '7일 주간 한도와 사용 속도는 위 「주간 할당량 사용 속도」에 통합 표시됩니다.',
};

const PT_BR_QUOTA: ClaudeQuotaCopy = {
  ...EN_QUOTA,
  cardTitle: 'Cota oficial Claude e ritmo de consumo',
  refreshQuota: 'Atualizar cota',
  refreshingQuota: 'Atualizando…',
  lastUpdated: 'Última atualização',
  credSourceFile: 'Credenciais: .credentials.json',
  credSourceKeychain: 'Credenciais: Chaves do macOS',
  fiveHourLayer: 'Janela móvel de 5h',
  sevenDayLayer: 'Limite semanal de 7d (todos os modelos)',
  scopedLayer: 'Limites semanais por modelo',
  activeBindingBadge: 'limite ativo',
  estCapIn: 'No ritmo atual: atinge 100% em ~{eta} (reinicia em {reset})',
  resetsInShort: 'reinicia em {reset}',
  weeklyPaceMergedNote: 'Cota semanal e projeção consolidadas em „Ritmo da cota semanal” acima.',
};

const ID_QUOTA: ClaudeQuotaCopy = {
  ...EN_QUOTA,
  cardTitle: 'Kuota resmi Claude & laju pemakaian',
  refreshQuota: 'Segarkan kuota',
  refreshingQuota: 'Menyegarkan…',
  lastUpdated: 'Terakhir diperbarui',
  credSourceFile: 'Kredensial: .credentials.json',
  credSourceKeychain: 'Kredensial: macOS Keychain',
  fiveHourLayer: 'Jendela bergulir 5 jam',
  sevenDayLayer: 'Batas mingguan 7 hari (semua model)',
  scopedLayer: 'Batas mingguan per model',
  activeBindingBadge: 'batas aktif',
  estCapIn: 'Pada laju saat ini: penuh dalam ~{eta} (reset {reset} lagi)',
  resetsInShort: 'reset {reset} lagi',
  weeklyPaceMergedNote: 'Kuota mingguan & proyeksi digabung di bagian Laju kuota mingguan di atas.',
};

export const CLAUDE_QUOTA_COPY: Record<SupportedLanguage, ClaudeQuotaCopy> = {
  en: EN_QUOTA,
  'zh-CN': ZH_CN_QUOTA,
  'zh-TW': ZH_TW_QUOTA,
  'de-DE': DE_QUOTA,
  ja: JA_QUOTA,
  ko: KO_QUOTA,
  'pt-BR': PT_BR_QUOTA,
  id: ID_QUOTA,
};

export function claudeDiagnosticsCopyFor(locale: SupportedLanguage | string): ClaudeDiagnosticsCopy {
  return CLAUDE_DIAGNOSTICS_COPY[(locale in CLAUDE_DIAGNOSTICS_COPY ? locale : 'en') as SupportedLanguage];
}

export function claudeQuotaCopyFor(locale: SupportedLanguage | string): ClaudeQuotaCopy {
  return CLAUDE_QUOTA_COPY[(locale in CLAUDE_QUOTA_COPY ? locale : 'en') as SupportedLanguage];
}
