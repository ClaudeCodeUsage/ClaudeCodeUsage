# Changelog

All notable changes to this fork compared to upstream
[`ClaudeCodeUsage/ClaudeCodeUsage`](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage) (last
upstream release: 1.0.8). Format follows [Keep a Changelog](https://keepachangelog.com).

## [Unreleased]

## [2.6.3] - 2026-12-26

### Added

- **Selectable high-value achievements & personalization in Annual Review** — high-value unlocked achievements can now be surfaced on Annual Review cards with both a standalone toggle and an interactive badge picker (up to 4 badges; pinned awards prioritized by default; monetary badges automatically excluded in **Engineering** mode; all badges and custom labels omitted in strict **Anonymous** mode). Also adds multi-provider filter chips, an optional custom subtitle/handle, local preference persistence (cleared when resetting sharing defaults), a clickable chapter stepper, keyboard (`←`/`→`) and backdrop navigation, Fit/100% preview zoom, an in-place indexing status banner with manual refresh, and a prominent entry banner inside the Sharing Workspace alongside Release Recap.
  中文：年度报告新增高价值成就展示，支持独立开关与成就自选（最多 4 枚，默认优先置顶与高阶徽章；「工程深潜」模式自动剔除金额类徽章，「极简匿名」模式严格隐藏所有徽章与自定义副标题）；同步新增多端数据源筛选、自定义副标题/署名、本地偏好记忆（重置分享默认时清除）、可点击章节进度条、键盘左右键与背景遮罩关闭、适应/100% 缩放切换、重建索引状态条与手动刷新，以及位于分享工作台显眼位置的年度报告与版本回顾入口。

### Changed

- **Dashboard, indexing & preview runtime performance** — reuses a single filtered Annual Review profile across SVG and Markdown preview builds, defers session-row metadata JSON parsing until search/drilldown/subagent filters require it and skips unnecessary table-sort scans, replaces Claude context sorting with single-pass linear selection, caps Codex thread-row materialization to displayed dashboard previews while keeping exports uncapped, reuses Compare render fragments across patch baselines, and skips redundant session-timestamp scans for already-counted sessions.
  中文：进一步优化宿主聚合与 Webview 运行时性能：年度报告预览在 SVG 与 Markdown 之间复用单次筛选聚合结果；未启用检索/钻取/子代理筛选时延迟解析会话行元数据 JSON 并跳过无保存排序的表扫描；Claude 上下文选择改为线性单遍扫描；Codex 仅物化仪表盘展示所需的会话预览行（报表导出保持全量）；对比面板复用渲染片段避免重复构建；统计会话数时对已计入会话跳过重复时间戳解析。
- **Restrained Rate / Star prompt placement** — removed the review/star prompt from the shared daily dashboard footer so Overview, Sessions, Workspaces, Insights, Achievements, and Compare stay focused on data; kept the prompt only in low-frequency surfaces (the bottom of Settings and the scrollable bottom of Annual Review).
  中文：收紧「觉得插件好用吗？去评分 / 点 Star」出现频次，从各日常数据页签底部移除，仅保留在设置页底部与年度报告可滚动底部等低频位置。
- **Updated issue templates & contributor quality guardrails** — refreshed GitHub Issue forms to cover Claude Code, Codex, and Antigravity (Beta) along with v2.6+ surfaces (Annual Review, Release Recap, Budgets, Exports, Sharing Workspace), and codified product restraint and full-surface visual/interactive/performance verification rules in `AGENTS.md` / `AGENTS.zh-CN.md`.
  中文：更新 GitHub Issue 模板以覆盖 Claude Code、Codex 与 Antigravity (Beta) 三端及 2.6+ 功能面，并在 `AGENTS.md` / `AGENTS.zh-CN.md` 中固化产品克制品味规范与全表面视觉/交互/性能自动验收规则。

### Fixed

- **Prevent Claude Code logout on macOS when Keychain credentials exceed 4096 bytes ([#168](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/issues/168))** — preflights the macOS Keychain `security -i` 4096-byte command limit (reserving headroom for rotated tokens/scopes) before calling the OAuth refresh endpoint so large Keychain items (for example with multiple `mcpOAuth` entries) skip refresh rather than revoking Claude Code's active refresh token; reloads fresher credentials from the store on `401` before refreshing; and persists already-rotated HTTP `200` tokens even if cancellation (such as window blur) arrives mid-response.
  中文：修复 macOS 上因 Keychain 凭证项（含多条 `mcpOAuth` 记录等）超过 `security -i` 4096 字节限制导致刷新 OAuth Token 后无法写回并使 Claude Code 退出登录的问题（[#168](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/issues/168)）：刷新前按相同序列化逻辑预检字节上限并预留增长余量，超限时跳过刷新交由 Claude Code 自行续期；收到 `401` 时先重读存储中可能已更新的凭证再决定是否刷新；收到服务端 HTTP `200` 轮换响应后即使中途触发取消（如切换窗口失焦）也会先安全落盘再取消后续额度请求。
- **Background refresh churn & Codex reindex accuracy** — stops idle refresh ticks from wiping active Sharing Workspace previews, resetting Compare panels, or flickering Achievements/Annual Review state; stabilizes Annual Review sessions against unchanged selected-year values and historical-year completeness; hydrates partial Codex progress from resumable checkpoints during schema rescans instead of staying at `0`; reduces unnecessary credential file-watcher triggers; and surfaces rebuilding/partial status consistently across the Status Bar, Companion Sidebar, and Budget progress.
  中文：修复后台刷新频繁打断界面与重建索引期间数据失真问题：空闲刷新不再清空分享工作台预览、重置对比面板或引发成就/年度报告闪烁；年度报告按所选年份数据值稳定会话并修正历史年份完整性判断；Codex 索引结构升级重扫期间从检查点持续回填已扫描进度而非长期显示为 `0`；减少凭据监听误触发；并在状态栏、侧边栏与预算进度中一致提示重建/部分统计状态。
- **Cross-tab interactive controls, Codex effort drilldown & SVG/PNG export polish** — replaces webview-blocked `window.confirm` with a native VS Code modal confirmation for clearing local advice data; wires the `manageLocalData` command to an interactive QuickPick; fixes Workflows sub-agent column alignment, Codex reasoning-effort session drilldown, Achievement Share first-visit auto-preview, Release Recap default save filename, Refresh button busy state, monthly drilldown retry, Settings Clear Search (`Only modified` reset), live session drawer reconciliation, and GitHub Banner contrast/overflow/Clipboard PNG copy reliability.
  中文：修复多个跨页签交互与导出问题：清除本地建议数据改用原生 VS Code 模态确认（避免 Webview 拦截 `window.confirm`）；`manageLocalData` 命令接入交互式 QuickPick 菜单；修复工作流子代理表头列错位、Codex 推理力度钻取会话、成就分享首次打开自动预览、版本回顾默认导出文件名、刷新按钮禁用态、月度钻取重试、设置清除搜索同步重置「仅已修改」、会话抽屉实时同步，以及 GitHub 横幅文字对比度/防溢出与剪贴板 PNG 复制稳定性。

## [2.6.2] - 2026-12-19

### Added

- **Multi-theme Annual Review & local PNG/SVG/Markdown export (#162, #163)** — switch between 3 refined visual themes (Obsidian Telemetry, Editorial Paper, Aurora Bento) and 4 layouts (**Full Profile** default, **Engineering** hiding monetary spend, **GitHub Banner** 16:9 with a 52-week mini heatmap, and strict **Anonymous** mode). Rich non-anonymous layouts can include processed tokens, cache efficiency, API-equivalent estimates in your chosen display currency (hidden in Engineering), multi-tool split, allowlisted model labels, peak dates and cadence metrics, Codex reasoning effort and subagent signals, and unlocked milestone count; strict Anonymous mode keeps only the minimal anonymous allowlist. Supports one-click local 2× PNG save/copy, SVG save, layout-matched README Markdown copy, and an optional footer credit toggle.
  中文：升级年度报告与视觉样式（#162、#163），支持精密仪器、纸墨画报、星夜极光 3 套主题与完整画像（默认）、工程深潜（隐藏金额）、16:9 GitHub 横幅（含 52 周微缩热力图）、极简匿名 4 种样式一键切换；非匿名样式可按开关呈现处理 Token、缓存复用率、所选币种的 API 等效估值（工程深潜隐藏金额）、多工具占比、白名单模型标签、峰值日期与节律、Codex 推理力度与子代理信号及里程碑数量，极简匿名模式严格遵循匿名白名单；支持本地 2 倍高清 PNG 保存/复制、SVG 保存、按当前样式与开关生成的 README Markdown 复制，以及可关闭底部署名。
- **Gemini Helium pricing & December 2026 Google achievement reference** — adds `gemini-helium` (including `low`, `medium`, `high`, and `xhigh` reasoning-effort variants) to Antigravity API-equivalent estimates using Google Standard rates verified 2026-12-18 (`$1.50` / `$7.50` / `$0.075` per 1M fresh input / output / cache-read tokens; [Google AI Studio pricing](https://aistudio.google.com/docs/pricing#gemini-helium)), and adds the December 2026 Google achievement reference (`api-reference-2026-12-google-v1`) while retaining earlier earned awards under their original reference book.
  中文：Antigravity API 等效估算新增支持 `gemini-helium`（含 `low`、`medium`、`high`、`xhigh` 推理档位变体），采用 2026-12-18 核验的 Google Standard 费率（每百万非缓存输入 / 输出 / 缓存读取分别为 $1.50 / $7.50 / $0.075；[Google AI Studio 定价](https://aistudio.google.com/docs/pricing#gemini-helium)），并新增 2026 年 12 月 Google 成就参考价表（`api-reference-2026-12-google-v1`），已获得的旧徽章保留原参考价版本。
- **Sharing workspace PNG export & local sanitized settings sharing** — export high-resolution PNG images locally from the Combined Heatmap sharing workspace, copy a sanitized setup snippet (portable preferences JSON plus Marketplace, Open VSX, and GitHub links, excluding credentials, paths, custom pricing text, and usage data) from Settings, and open Annual Review from the upgrade notice.
  中文：综合热力图分享工作区新增本地高清 PNG 导出；设置页新增本地脱敏配置分享（复制可迁移偏好 JSON 与商店/仓库链接，排除凭据、路径、自定义单价文本与用量数据）；升级通知支持直接打开年度报告。

### Changed

- **Startup, refresh, and dashboard UI performance (#164)** — parallelizes provider startup loading, caches `Intl` formatters, model-pricing lookups, and Git roots, stabilizes unchanged Antigravity snapshots and caches achievement evidence to cut idle refresh churn, eliminates O(N²) webview patch scans and redundant client reflows/listeners, and caps in-memory Antigravity dashboard session rows at 1,000 while keeping exports uncapped.
  中文：优化启动、后台刷新与仪表盘交互性能（#164）：并行化多端启动加载，缓存 `Intl` 格式化器、单价解析与 Git 根目录查询，稳定未变更的 Antigravity 快照并缓存成就证据以减少空闲刷新开销，消除 Webview 的 O(N²) 补丁扫描与重复监听/回流抖动，并将 Antigravity 仪表盘内存展示会话数限制在 1,000 条（报表导出仍保留全量）。
- **Marketplace & Open VSX metadata** — added the official `AI` Marketplace category, dark gallery banner, expanded discovery keywords (including Cursor, Windsurf, Bedrock, rate-limit, and Annual Review), and refreshed README previews and environment notes.
  中文：补齐 VS Code Marketplace `AI` 分类、顶部横幅与多 IDE/网关检索关键词，并更新 README 年度报告展示与适用环境说明。

### Fixed

- **Codex custom model IDs & dashboard pricing (#161)** — preserves bounded qualified model aliases such as `gateway/team:model` and applies `customModelPricing` overrides in Codex dashboard API-equivalent cost estimates without expanding frozen achievement pricebooks. Older parser checkpoints trigger a one-time resumable reindex from local logs to recover model attribution.
  中文：Codex 保留 `gateway/team:model` 等受限命名空间模型别名，并在仪表盘 API 等效费用估算中应用 `customModelPricing` 自定义单价（不改变冻结成就参考价表）；旧解析器检查点会自动触发一次可续跑的本地重扫以恢复模型归属（#161）。
- **Historical pricing cache** — cached model-price lookups no longer bypass dated historical reference periods (such as when runtime pricing overrides are active), keeping dated estimates aligned with each record's timestamp.
  中文：修复模型单价缓存可能绕过按日期生效的历史参考费率区间（例如启用运行时单价覆盖时）的问题，使按时间估算保持与记录时间戳一致。
- **Complete Antigravity session export** — CSV and JSON session exports for Antigravity now include all indexed sessions in the selected date range instead of stopping at the dashboard display limit.
  中文：修复 Antigravity 会话报表（CSV/JSON）受仪表盘展示行数限制截断的问题，现导出所选日期范围内的全部已索引会话。
- **Qualified Codex model aliases in reports** — CSV and JSON session reports now retain bounded colon-qualified Codex model aliases (such as `gateway/team:model`) while continuing to reject paths, URLs, and arbitrary free text.
  中文：修复 CSV/JSON 会话报表丢弃含冒号命名空间的 Codex 模型别名（如 `gateway/team:model`）的问题，同时继续拦截路径、URL 与任意自由文本。
- **Codex annual thread count** — Annual Review now counts distinct Codex threads across the year instead of summing per-day thread counts across multiple active days.
  中文：修复年度报告中 Codex 线程数按活跃日重复累加的问题，改为按年度去重统计独立线程数。

## [2.6.1] - 2026-12-14

### Added

- **French language support** — select `fr` or follow the VS Code display
  language with `auto` (`fr` and `fr-*`). Includes the French README edition
  and the localized extension manifest strings. ([@dasimon135](https://github.com/dasimon135))
  中文：新增法语界面、扩展说明和法语版 README。语言设为 `auto` 时可跟随 VS Code 的法语地区设置。

- **Project history** — open a project in Workspaces or from the Command Palette, jump to an active date and inspect its session summaries. Inferred Antigravity activity is marked.
  中文：在「工作区 → 项目」或命令面板打开项目成长史，定位活跃日期并查看会话摘要。Antigravity 的推定归属单独标示。
- **Project activity in Timeline** — in VS Code 1.145 or later with the stable Timeline API, turn on local project activity for the current window. Select a day to review its sessions. Reloading turns it off.
  中文：在支持正式时间线接口的 VS Code 1.145 及以上版本中，可为当前窗口开启项目 AI 活动，选择日期查看会话。默认关闭，重载后关闭。
- **Annual Review** — browse local activity by year, month and day. Preview an anonymous SVG card and choose whether to include peak months before saving.
  中文：按年、月、日回顾本地活动。保存匿名 SVG 卡片前可预览并选择是否显示最活跃的月份。
- **Release Recap and Credits** — compare two Git tags in a trusted local workspace, view new commits and AI activity on fully covered days, then preview a summary for Markdown or SVG export. Requires Git with `--no-lazy-fetch` support.
  中文：在受信任的本地工作区比较两个 Git 标签，分别查看新增提交和完整自然日内的 AI 活动。预览后可复制 Markdown 或保存 SVG。本机 Git 需支持 `--no-lazy-fetch`。

### Fixed

- **Claude large-history memory, allocation churn, and disk I/O** — substantially reduces extension-host memory, per-refresh allocations, and disk writes on large Claude Code transcript histories:
  - Compacts the persisted `claude-index-v1-<hmac>.json` base snapshot with gzip compression, in-file streaming deduplication, deduplicated UUID arrays, and omitted redundant lookup tables (reading older uncompressed checkpoints seamlessly), and appends only changed files to a sibling `.json.delta` log on live flushes instead of rewriting the full base file.
  - Updates large internal index maps in place with transactional rollback protection, reuses incremental project/branch aggregates, keeps 30-day analysis cutoff expiries incremental, and stops new sessions that begin with `file-history-snapshot` from triggering full-corpus re-reads.
  - Uses targeted single-path manifest refreshes on watcher events, coalesces focus-triggered saves, auto-terminates the idle Claude Worker thread after 15 seconds, and exposes `claudeCodeUsage.refreshInterval` and `claudeCodeUsage.fileWatchSeconds` directly in VS Code Settings (synchronized with the dashboard's Settings tab).
  中文：全面优化大型 Claude Code 对话历史下的内存占用、刷新分配抖动与磁盘重写问题：压缩持久化基线索引（兼容旧版未压缩索引）并在实时刷新时仅向同级 `.json.delta` 增量日志追加变更文件而不再重写整份基线；主索引大映射改用可原子回滚的原地更新并复用增量项目/分支聚合，保持 30 天分析窗口过期增量更新，修复以 `file-history-snapshot` 开头的新会话触发全量重读的问题；文件监听改用定向单文件 stat、合并窗口聚焦落盘、空闲 15 秒后自动销毁 Claude 后台 Worker，并在 VS Code 原生设置中直接暴露 `claudeCodeUsage.refreshInterval` 与 `claudeCodeUsage.fileWatchSeconds`（与仪表盘设置双向同步）。
- **Shared stores, Codex, and Antigravity I/O and worker reliability** — eliminates unnecessary background lock/fsync cycles and tightens multi-provider indexing safety:
  - Caches unchanged `lstat` file identities in the achievement and quota observation stores (skipping no-op lease locks and fsyncs on 2-second watch ticks and 60-second warm polls), stops contended leases from recreating and fsyncing temp directories on every retry, preserves Claude scope labels when clearing Antigravity-only quota history, and replaces quadratic hot loops in quota matching and Codex 30-day hourly view aggregation.
  - Auto-terminates idle Antigravity Worker threads after 15 seconds, fails closed on unexpected Worker exits across Claude/Codex/Antigravity, hardens atomic saves (`wx` + cleanup) and symlink/truncation guards, parallelizes Codex and Antigravity manifest probing, and applies `codex.fileWatchSeconds` and `antigravity.fileWatchSeconds` in place without reloading other providers.
  中文：同步修复共享存储、Codex 与 Antigravity 中的同类高开销 I/O 与后台 Worker 可靠性问题：成就与额度存储新增未变更文件的 `lstat` 快速路径（消除 2 秒监听与 60 秒轮询中的无效加锁与 `fsync`），锁竞争等待不再反复创建并 `fsync` 临时目录，清理 Antigravity 额度历史时保留 Claude 共享作用域标签，并优化额度匹配与 Codex 30 天小时视图的聚合复杂度；Antigravity 空闲 Worker 15 秒后自动回收，补齐三端 Worker 异常退出处理与并发截断/符号链接防护，并将 Codex/Antigravity 监听间隔修改改为就地生效。
- **Empty lock directories no longer block quota or store refreshes forever** ([#159](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/issues/159)) — treats empty `.lock` / `.coord.lock` directories left behind by an interrupted release (such as VS Code closing or transient Windows directory locks between unlinking the owner token and `rmdir`) as stale after a short grace window and reaps them safely via `rmdir` (never touching non-empty directories containing unknown files), while retrying transient `EBUSY`/`EPERM` `rmdir` failures during lease release.
  中文：修复异常中断释放遗留的空 `.lock` / `.coord.lock` 文件夹导致额度与本地存储刷新永久卡死的问题（[#159](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/issues/159)）：超过短暂宽限期后的空锁目录会被判定为过期并通过 `rmdir` 安全回收（绝不删除含未知文件的非空目录），同时在释放锁时对 Windows 瞬态 `EBUSY`/`EPERM` 增加短暂重试。
- **Codex achievement pricing** — GPT-6.3 Astra now counts toward API-equivalent achievements and cost totals by reasoning effort. Previously earned badges keep their original price reference. ([@ramazansancar](https://github.com/ramazansancar))
  中文：Codex 的 API 等值金额成就及各推理档位的费用统计已包含 GPT-6.3 Astra。已获得的徽章保留原参考价版本。

## [2.6.0] - 2026-12-13

### Added
- **Turkish language support** — select `tr` or follow the VS Code display
  language with `auto`. The Common timezone list includes İstanbul
  (`Europe/Istanbul`, UTC+03:00). Thanks [@ramazansancar](https://github.com/ramazansancar)
  for the Turkish localization contribution.
  中文：新增土耳其语界面，可选 `tr` 或用 `auto` 跟随 VS Code。常用时区新增
  伊斯坦布尔（`Europe/Istanbul`，UTC+03:00）。

- **Budgets and alerts** — set daily or monthly USD budgets in Settings. Notifications for budget and quota thresholds are optional. The dashboard marks missing prices and shows the priced subtotal when only part of the usage has an estimate.
- **Usage reports** — save daily, session, project or comparison data as CSV or JSON for the selected dates. The session export covers all indexed sessions in the selected period, including those hidden by search or filters. Session numbers are local to the file. Codex daily reports distinguish threads from messages. Project names and model identifiers remain visible, so review files before sharing.
- **Compare** — start with active days, sessions, cache usage and weighted cache hit rate in one table. Jump directly between the comparison and the sharing tools. Weekly estimates keep the calculation notes in the expandable details. Cost and cost per session stay separate for each provider. A dash means the combined figure is unavailable.
- **Settings backup** ([@ramazansancar](https://github.com/ramazansancar), [#153](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/pull/153)) — move dashboard preferences between installations using a JSON file. Review the change count before import. Credentials, advice destinations, personal context and machine paths stay on the original machine.
- **Global dashboard time range** — pick dates just above the data. Custom dates start from the active period in your chosen time zone. Select **Apply** to keep the dates visible, or use **Cancel** or Escape to discard edits. Sessions use this same range, so older local filters no longer hide matching sessions. Today, 7 days, 30 days, All Time, and custom dates apply across the dashboard. Compare aligns the available providers on the same calendar dates and keeps local API cost estimates separate from subscription quotas.
- **Session drill-down and conversation drawer** — open Sessions from a heatmap day, model, project, or branch. Select **Clear filters** to reset the search and active filters while keeping the date range, sort order and columns. Claude sessions have a single subagent filter with a count. The Claude drawer reads local turns on demand and highlights slow turns and cache breaks.
- **Settings tools** — search by setting label, key, or description, filter to modified values, and reset settings individually. Preview quota and usage templates with clickable placeholders, and edit custom model prices in a visual table synchronized with JSON.
- **Combined status bar** — select a pair or all three providers under Status-bar provider. The new Metric for combined providers defaults to weekly quota used. You can also show five-hour quota used or each provider’s usage metric. Each item opens that provider’s overview. Only enabled providers appear. The original Auto selection stays in place.
  中文：状态栏可并排显示两家或三家已启用的供应商。组合默认显示每周额度已用比例，也可选 5 小时额度或各自用量。点击各项可直接打开对应总览，原有自动模式保持不变。
- **Status bar hover actions and provider summary** — two independent opt-in settings add refresh and navigation links, or show today's estimated costs, core tokens, and available quota side by side.
- **Usage Companion** — an opt-in VS Code sidebar view shows quota, today's usage, and available session telemetry for the selected provider.
- **Antigravity & tri-provider + Claude work-style achievements (68 display themes / 254 award conditions)** — adds 15 Antigravity & tri-provider badge emblems, 12 Google API reference spend conditions across 3 series (`antigravity-api-{total,week,session}` under `api-reference-2026-11-google-v1`, 36 monetary conditions total across 9 series), 10 Gemini/Antigravity progression series (with Platinum & Legendary tiers), `tri-provider-days` / `tri-provider-day`, the `Achievements` tab in the Antigravity dashboard, plus 4 Claude work-style achievement series (`claude-cache-mastery`, `claude-subagent-orchestrator`, `claude-effort-spectrum`, `claude-skill-craft`) with 4 bespoke terracotta sticker emblems.
- **Claude persistent disk index (`P1c`) & off-main-thread Worker** — persists deduplicated Claude incremental aggregates to `claude-index-v1-<hmac>.json` (using pseudonymous HMAC keys under `ccu.claude.machineSalt`, never writing raw paths, titles, or prompts) for warm zero-body-read startup and adds a `Rebuild Claude Derived Index` action/command.
- **Claude native telemetry, localized diagnostics & subagent tree** — parses native `thinking_tokens`, `effort`, 5m vs 1h cache creation splits, `cost-state` (API/tool durations, line diffs), `compact_boundary`, `advisorModel`, `speed: "fast"` (2×), and `inference_geo` (`us`/`eu` 1.1×); localizes Content diagnostics (`renderInsights`, `renderCacheWarmth`, spend-attribution causes) across all 9 UI locales, enables `showEfficiency` and `showInsights` by default while keeping `showCostliestMessages` prompt text strictly opt-in, and surfaces expandable session telemetry + parent/subagent trees.
- **Claude official quota 5h burn countdown & manual refresh** — adds an in-memory 5-hour burn-rate / cap-hit ETA estimator, layered quota card (5h, 7d, per-model caps, Extra Usage), credential-source indicator (including macOS Keychain hint), a `{5h.eta}` status bar placeholder, and a manual quota refresh action.
- **Nov 2026 model pricing** — adds `gpt-6.2-astra`, `gpt-6.2-sol`, `gpt-6.1-terra`, `gpt-5.4-mini`, `gpt-5.4-nano`, `claude-fable-5-2` / `claude-mythos-5-2`, `claude-haiku-5-5` (direct & Bedrock), and `gemini-3.6-flash` across live cost calculation and frozen `api-reference-2026-11-*-v1` achievement books while keeping `2026-10` records valid.

### Changed
- Codex and Antigravity Insights follow Claude’s summary and breakdown layout. They use the selected dates for token composition, model shares and thread or session details. Antigravity also supports optional output per elapsed hour and model changes. Codex no longer compares a fixed 30-day thread sample with another period’s total.
- API-equivalent heatmaps use the same color scale for priced amounts and partial subtotals. The title or summary labels the subtotal, and the dashed border and legend are gone. Short labels replace repeated estimates and coverage explanations on the weekly panels. Calendar weeks use Monday through Sunday in UTC.
- Antigravity now labels inferred projects in Workspaces, Sessions and exported reports. For default log locations, file operations must match exactly one registered local folder. Missing or conflicting matches stay unattributed. Turn off **Infer Antigravity projects** in Settings to disable matching.
- Claude quota and the burn forecast start collapsed below the usage summary and model breakdown. Expand the row for details or a manual refresh. The dashboard remembers the choice.
- Codex API-equivalent estimates now include GPT-6.3 Astra at Standard short-context rates. Historical achievement prices stay fixed.
- The dashboard uses provider tabs and up to five domain tabs. Settings opens from the top bar, and Projects, Branches, and Workflows are grouped under Workspaces. Existing tab routes continue to open their corresponding views.
- The production esbuild build bundles the extension and its Workers, loads translation chunks on demand, and ships reusable dashboard and Companion JavaScript and CSS separately from the HTML. The development build keeps TypeScript modules available for tests.
- Dashboard refreshes render only the selected tab and reuse cached panels. Hidden panels defer rendering and patch delivery. On reveal the dashboard restores the tab, date range, filters, disclosures, metric, and scroll position.
- VS Code windows can reuse recent local usage indexes and quota observations from a peer window. Manual refresh and recalibration still run against the current source.

### Fixed
- **First use** — missing default Claude logs no longer trigger a false failure for users starting with Codex or Antigravity. You can check data directories in Settings or retry directly from the empty or error screen.
- **Share cards** — failed previews show a single retry message and disable export until a new preview succeeds. If a saved file cannot be opened, the notification confirms that it was saved.
- **Antigravity achievements** — a single refresh now finishes indexing large histories in batches. Recalibration also checks local Antigravity logs, even when it is the only provider in use.
- **Achievement progress** — Codex checks the local index when a second window opens. Paused dashboards receive the first verified update for Codex and Antigravity. A missing Codex parent session with known dates no longer blocks unrelated shared days or complete four-week windows. Earned ranks stay visible when current progress is unavailable.
  中文：在多个窗口打开扩展或暂停自动刷新时，Codex 和 Antigravity 成就也能显示首次核验的进度。缺少父会话的 Codex 记录若能确定日期，其他完整日期和四周窗口仍可参与统计。已获得的等级会保留，当前进度缺失时会显示具体原因。
- **Historical Claude cost estimates** ([@ramazansancar](https://github.com/ramazansancar), [#153](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/pull/153)) — apply dated reference rates to usage
  records when a verified rate history exists. For Sonnet 5.5, cache reads before
  October 7, 2026 retain the pre-cut direct API or Bedrock rates. User-defined
  overrides still take precedence.
  中文：对有已核验费率历史的型号按 Claude 记录日期估算。Sonnet 5.5 在
  2026-10-07 前的缓存读仍采用下调前的直连 API 或 Bedrock 价格，自定义费率优先。
- **Visible settings fields in light themes** ([@ramazansancar](https://github.com/ramazansancar), [#153](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/pull/153)) — dropdowns and input fields use
  VS Code theme borders with a visible keyboard focus outline.
  中文：设置下拉框和输入框使用 VS Code 主题边框，并保留可见的键盘焦点。
- **Missing model cost estimates** ([@ramazansancar](https://github.com/ramazansancar), [#153](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/pull/153)) — expanded the reference-price catalog for
  current and retired Codex models and updated verified rates for Claude,
  Gemini, DeepSeek, Kimi, GLM, MiniMax, Xiaomi MiMo, Qwen, Tencent and StepFun. Estimates use
  published reference tiers and keep unrecognized models unpriced.
  中文：补充当前与已退役 Codex 模型的参考价格并更新其他供应商已核验的价格。金额
  按公布的参考档位估算，无法识别的模型仍不计价。
- Large Claude conversation logs load the most recent ten prompt rounds using a bounded tail read.
- Live Claude usage refreshes publish the dashboard before deferred index saves. The extension flushes pending writes on shutdown.
- Claude diagnostic analyses refresh when usage records, pricing, or the time zone changes.
- macOS Keychain access times out after five seconds and sends refreshed credentials through standard input.
- Budget alerts follow the selected time zone and avoid counting a previous day's snapshot after midnight. Pausing dashboard refresh leaves optional notifications active.
- Session and project exports include indexed rows beyond the dashboard display limits. Starting an export from Compare respects the selected report type.
- Settings import checks file size before reading and attempts to restore previous settings if a write fails.
- **Dashboard and Companion polish** — aligns heatmap columns and month labels, preserves tri-provider sharing settings, gives sharing fields and Weekly Value dates more room, improves dark-theme controls and Compare trend bars, widens the time range on session drill-down, and refines session filters, drawer search, and Companion utilization indicators.
- **Codex paginated rollout reconciliation** — recognizes `history_mode: "paginated"` + `history_base` continuation segments in deduplication and achievement proofs so full Codex history reconciles without being held as ambiguous duplicates or forcing a full disk rescan.

## [2.5.2] - 2026-11-30

### Added

- **Antigravity (Beta) local usage provider** — read-only incremental indexing of
  `~/.gemini/antigravity/brain/*/.system_generated/logs/transcript.jsonl` and
  `~/.gemini/antigravity-cli/brain/*/.system_generated/logs/transcript.jsonl`
  (or custom `claudeCodeUsage.antigravity.dataDirectory`), keeping extension-derived
  offsets isolated in extension storage without touching Antigravity's SQLite state.
  Beta limitation: session project paths are not inferred from SQLite, so the Projects
  tab displays `Unattributed` unless attributed fields exist in retained transcripts.
  中文：新增 **Antigravity (Beta)** 本地用量支持，以只读增量方式索引本机
  `transcript.jsonl`（默认 `~/.gemini/antigravity` 与 `~/.gemini/antigravity-cli`
  或自定义 `antigravity.dataDirectory`），仅在扩展存储中保存增量偏移，不触碰
  Antigravity 的 SQLite 状态库；因对话日志不含可靠项目路径，Beta 版 Projects 页暂统一显示为 `Unattributed`。
- **Opt-in official `agy` quota lookup** — off by default (`antigravity.quota.enabled`).
  When enabled, invokes local `agy -p /usage --output-format json` read-only with single-flight
  coalescing, cooldown backoff, `~/.local/bin/agy` fallback detection, and 30s timeout to render
  model pool quotas and pool-matched Weekly Equivalent Value (excluding 100%-saturated / AI Credits
  overage windows and falling back to `usage-only` when unpriced or saturated).
  中文：新增默认关闭的官方 `agy` 配额开关（`antigravity.quota.enabled`）；开启后以只读方式执行本地
  `agy -p /usage --output-format json`（支持单飞合并、冷却退避、`~/.local/bin/agy` 兜底与 30s 超时），
  展示模型池余量及按池匹配的周等值估算（满额/AI Credits 超额桶自动剔除并诚实回退 `usage-only`）。
- **Optional `customModelPricing` JSON override & 3-provider Share / Compare** — configure optional
  USD/1M rates (`input`, `output`, `cacheRead`), or `0` / `"ignore"` and prefix wildcards (`"gateway/*"`)
  to suppress or override gateway/proxy model billing (#151) in Dashboard Settings; built-in rates also cover
  Google Gemini 4 (`gemini-4-carbon`, `gemini-4-argon`, `gemini-4-neon`, `gemini-4-hydrogen` including
  `-tiered` variants) and Gemini 3.1 / 3.8 alongside existing Gemini 2.5 models, while unverified models remain
  strictly `Unpriced (—)`. Switch across `Claude` / `Codex` / `Antigravity (Beta)` / `Compare`,
  and export 3-provider activity heatmaps (`claude`, `codex`, `antigravity`, `both`, `all`) across all 8 UI locales.
  中文：支持 `customModelPricing` 自定义单价，以及对网关/代理模型（#151）通过 `0` / `"ignore"` 和前缀通配
  （如 `"gateway/*"`）显式忽略计费或覆盖单价（优先级高于内置及 Bedrock 表）；同时内置补齐 Google Gemini 4
  （`carbon`/`argon`/`neon`/`hydrogen` 及 `-tiered` 后缀）与 Gemini 3.1 / 3.8 官方定价，未认证模型仍保持
  `Unpriced (—)`；支持 4 标签切换与三端热力图分享及全部 8 种界面语言。

### Changed

- **Streamlined Share & Compare layout** — keeps the share preview first, collapses secondary
  disclaimers into a disclosure section, replaces the verbose privacy block with a compact bar,
  and maintains WCAG AA foreground contrast on subtle surfaces in light themes.
  中文：精简 Share & Compare 布局，保持预览区优先，将次要口吻与说明折叠收纳并将隐私清单改为紧凑横条，同时确保浅色主题下辅助表面文本满足 WCAG AA 对比度。
- **Actionable Codex recommendations & project chart refinements** — enables ratio-based 30-day
  aggregate recommendations (`effort-comparison`, `post-patch-tool-intensity`, and low-cache-hit
  `cache-context`) across all 8 UI locales, adds a 30-day cache/effort/top-sessions strip and
  quantified insight badges, switches Project Heatmap to sparse day headers with discrete 5-level
  cells and a `Less / More` legend, and applies a 6-color engineering palette with top-edge area
  strokes and legend hover highlighting on Project Trend / Stacked Area.
  中文：补全 Codex 30 天聚合窗口建议规则、浓缩概览条、卡片定量徽章及全 8 语种直白文案；优化项目热力图（稀疏日期表头、无边框 5 档色阶与 `Less / More` 图例、悬浮读数）及趋势/面积图（克制 6 色工程色板、顶边勾线与图例悬浮高亮）。

### Fixed

- **Windows `.cmd`/`.bat` `agy` shim execution & full salted index cleanup** — safely route
  Windows `.cmd`/`.bat` wrappers through `cmd.exe /d /s /c` with metacharacter validation to avoid Node
  `EINVAL` errors, and sweep all historical salted `antigravity-index-v1-*.json` files during
  `Clear All Extension-Derived Data`.
  中文：修复 Windows 下 `execFile` 直接调用 `agy.cmd` 可能触发 `EINVAL` 的问题，并在清除全部派生数据时一并清扫历史加盐 `antigravity-index-v1-*.json` 文件。
- **Achievement webview icons in symlinked extension directories** — derive achievement asset URIs
  from `context.extensionPath` instead of Node's symlink-resolved `__dirname` so icons render cleanly
  when `--extensions-dir` or `~/.vscode/extensions` traverses a symlink (e.g. `/tmp` on macOS).
  中文：修复扩展目录经过软链接时（如 macOS `/tmp` 指向 `/private/tmp` 或自定义符号链接扩展目录）成就图标路径与 Webview 默认放行根目录不匹配导致图标不显示的问题。

## [2.5.1] - 2026-10-29

### Added

- **Custom Codex status-bar usage (#132)** — optional `codex.statusBarUsageFormat`
  shows today’s input, output and cache usage together; empty (default) keeps
  `codex.statusMetric` as the fallback. The string accepts up to 120 characters:
  `{input}` is total input including cached input, `{output}` is output,
  `{cachedInput}` is cached input, `{processed}` is input + output, and
  `{cacheHitRate}` is rounded cached input / input × 100 without the `%` suffix.
  Example: `CX | In {input} | Out {output} | Cache {cacheHitRate}%`.
  Unsupported/malformed placeholders, control characters and VS Code `$(` icon
  syntax are rejected. Unavailable components render as `—`; zero input leaves
  the rate unknown. Indexed subtotals retain the existing `*` marker and tooltip.
  This uses existing local aggregates, with no new scanning, network requests
  or dependencies; coverage does not establish exact account billing.
  中文：可选 `codex.statusBarUsageFormat` 同时显示今日输入、输出与缓存用量；默认空串
  沿用 `codex.statusMetric` 备用指标。最多 120 字符；`{input}` 为含缓存的总输入，
  `{output}` 为输出，`{cachedInput}` 为缓存输入，`{processed}` 为输入＋输出，
  `{cacheHitRate}` 为缓存输入／总输入 × 100 四舍五入后的数值，不含 `%` 后缀。
  示例：`CX | In {input} | Out {output} | Cache {cacheHitRate}%`。
  不支持或格式错误的占位符、控制字符及 VS Code `$(` 图标语法会被拒绝；不可用分量
  显示 `—`，输入为零时命中率未知。已索引小计保留既有 `*` 标记和提示。复用本地聚合，
  不新增扫描、网络请求或依赖；覆盖状态不保证与账户账单精确一致。
Cache-field availability for the optional Codex status template is one optional
boolean in the existing per-file parser checkpoint, projected into runtime scopes.
It records whether all retained contributing input had explicit valid cache fields;
missing fields or older checkpoints remain unknown. Normal parsing updates it;
there is no forced rescan, new file, timer, or change to numeric token accounting.
中文：新状态栏仅沿既有逐文件解析检查点保留一个可选缓存字段可用性布尔值；缺失字段及
旧检查点保持未知，由普通解析更新，不强制重扫、不增加文件／定时器，也不改变数值统计。

- **Clearer achievements and sharing** — full artwork with rank ornaments, a
  continuous gallery with expandable facts, centered SVG badge layouts and public
  targets. Compact amount heatmaps remain optional and keep provider values separate.
- **Readable project charts** — grouped range, indexed subtotal and coverage;
  day/week/month views, filters, aligned legends and retained scroll positions.
- **Analysis results first** — same-range key numbers precede expandable evidence
  and advice. Output per elapsed hour and observed usage-change diagnostics are
  optional and off by default; they do not measure generation TPS or causation.
- **Closed rolling seven-day achievements** — volume and provider amount peaks
  use completed seven-civil-day windows. Earlier calendar-week awards retain
  their records, dates and pins, labelled as legacy rules. Actual quota reset
  cycles remain separate.

中文：成就保留完整原图及外缘等级饰件，连续图鉴与 SVG 分享明确目标和依据；项目图
集中范围、小计及覆盖，保留筛选和滚动位置；分析先呈现结果，按需展开依据。小时输出
及用量变化默认关闭。连续七天峰值奖项保留旧自然周奖项记录；实际额度周期独立。

### Fixed

- **Claude quota token refresh (#145)** — update the OAuth token endpoint and
  include Claude Code's public client ID so expired credentials can refresh before
  requesting five-hour and weekly quota. Validate replacement credentials and
  preserve returned refresh-token rotation and scopes in the selected credential
  source; absent optional fields retain their prior values. Failed or cancelled
  refresh responses are not saved.
  中文：更新 Claude OAuth 刷新地址并携带公开 client ID，使过期凭据可以刷新后查询
  五小时／每周额度；校验响应，将轮换 refresh token 与 scopes 写回所选凭据来源，
  未返回的可选字段保留旧值。失败或取消的刷新响应不会保存。
- **Quota sharing history and clearing** — adopting a shared quota now selects
  the matching account's weekly history. Pending refreshes cannot restore cleared
  history or scope names, and read-only sharing lookups cannot quarantine a valid
  store that replaced an invalid snapshot.
  中文：采用共享额度时同步选中匹配账号的每周历史；待完成刷新不能恢复已清除的历史或
  范围名称，只读共享查询也不会误隔离替换无效快照的新有效存储。
- **Readable achievement targets on hover** — target units and completion labels
  retain sufficient text contrast in the light-theme gallery hover state.
  中文：浅色主题图鉴悬浮时，目标单位及完成标签保持清晰的文字对比度。
- **Rewriting a transcript re-read the whole history (#99)** — a mid-file edit
  or truncation (`/rewind`, session repair, an external touch) tripped the
  source-mutation guard and every file was rebuilt from its body. The rewrite
  now re-reads only that file; UUIDs it used to own go to the
  ownership-restoration pass, including a claimant that only grew a tail in
  the same refresh. A moved first event or a UUID claimed ahead of its later
  owner still falls back to one ordered rebuild. Measured on a 976-file,
  1.58 GB corpus: 19.3 s CPU and 976 body reads become 0.8 s and one body read.
- **Deleting a transcript re-read the whole history (#99)** — a removed `.jsonl`
  forced a full body rebuild of every surviving file. The deletion now drops
  the file's stored contribution, hands UUIDs it owned to the existing
  ownership-restoration pass (only a surviving twin that also carries them is
  re-read, including one that only grew a tail in the same refresh), and
  rebuilds the materialized analysis in memory. An earlier append that
  preempts a later owner still falls back to one ordered rebuild. Measured on
  a 976-file, 1.58 GB corpus: 30 s of re-reading becomes one second and zero
  body reads for an ordinary delete.
- **Quota missing in additional windows (#55)** — with several VS Code windows
  open on one Claude login, a window showed the 5-hour and weekly quota only
  after a successful request of its own, so a newly opened or rate-limited
  window could go without it for a long time. A window now shows a fresh quota
  that another window of the same VS Code profile has already fetched for the
  same login, without a request of its own, and the windows no longer compete
  for the usage endpoint.

### Changed

- **Manifest scans stat files concurrently (#99)** — every refresh statted the
  whole history one file at a time; through the Windows filter stack that is
  the difference between a stalled and an invisible refresh when the system is
  busy. Results stay in discovery order.

## [2.5.0] — 2026-10-15

Version 2.5.0 combines local achievements and Codex compressed-log compatibility.
The maintainer reported successful testing, accepted the candidate and authorized
Squash and merge plus publication. This records maintainer acceptance, not an
agent-performed native/F5 or Linux installed-package pass.
中文：2.5.0 整合本地成就与 Codex 压缩日志兼容。维护者反馈测试通过、接受候选，
并明确授权 Squash and merge 及发布；此处记录维护者验收，不声称代理完成原生／F5
或 Linux 已安装包测试。

Broad sharing-page visual unification/beautification and a durable usage archive
are deferred to the next version; neither is implemented in 2.5.0.
中文：分享页整体视觉统一／美化与持久用量归档推迟至下一版本，2.5.0 未实现这两项。

### Added — 2.5.0

- **Compact expanded achievement rows** — grade names use per-rank theme tokens
  (foreground fallback in high contrast), with bold, right-aligned thresholds on
  the same header row. Only the next rank above the highest earned shows “In progress”
  when proof is ready; later ranks, fully earned cards and pending proof omit it.
  Verified retained-log dates display as bare ISO dates, with source interpretation
  once in Evidence details and provenance in title/ARIA. When both dates exist,
  only the verified date is visible; first-recorded details remain in title/ARIA.
  First-recorded-only dates keep an explicit label; unknown stays unknown. Awards,
  rules, date calculations, catalog and stored records are unchanged.
  中文：展开等级行按各等级主题 token 显示名称（高对比回退到前景色），门槛在同一标题行
  加粗、右对齐。仅证据就绪时，最高已获等级的下一等级显示「进行中」；后续等级、满级及
  证据待定均不显示。已核验保留日志日期仅显示 ISO 日期，来源含义在「数据依据」解释一次，
  title／ARIA 保留来源说明。两种日期同时存在时仅显示已核验日期，首次记录详情留在
  title／ARIA；仅有首次记录日期时保留明确标签，未知仍为未知。授奖、规则、日期计算、
  目录及已存记录不变。

- **Five weekly API-equivalent ranks per provider** — Claude and Codex each retain
  Bronze $100, Silver $500 and Gold $2,500, and add Platinum $10,000 and Legendary
  $25,000. Version 2.5.0 includes these new thresholds. Four new IDs bring the catalog to 178 rules, including 24
  monetary conditions, with 50 themes unchanged and 138 explicit date registrations.
  Completed Monday-start weeks, configured timezone, frozen reference prices and
  provider-specific provenance retain their existing requirements. Old IDs,
  thresholds, awards and artwork remain intact; legacy envelopes cannot grant the
  new ranks, and an older reader rejects unknown ranks without rewriting or clearing
  either envelope. This does not add live weekly-award receipts or a usage archive.
  中文：Claude／Codex 的周 API 等价金额各保留铜 $100、银 $500、金 $2,500，新增铂金
  $10,000、传奇 $25,000，合为五级；2.5.0 采用这组新门槛。四个新 ID
  将目录增至 178 项规则，其中金额条件 24 项；主题仍为 50 个，显式日期注册增至 138 项。
  仍须设置时区内已结束的周一自然周、固定参考价及各供应商来源证明。旧 ID、门槛、授奖
  和图案不变；旧封套不能授予新等级，旧读取器遇未知等级拒绝操作，不改写或清除任一封套。
  不新增周奖章实时收据或用量归档。

- **Shared achievement money reference** — show the current book/date once per
  enabled provider with a shared non-billing explanation. Different historical
  books retain exact award associations. Cards retain scope and pricing coverage
  while repeated price/basis notes are removed; saved award provenance is unchanged.
  中文：金额参考说明集中显示各已启用供应商的当前价表／日期及非账单提示；不同历史价表
  保留与具体奖项的准确关联。卡片保留范围和计价覆盖率，移除重复价表／依据说明，不改已存授奖来源。
- **Independent root tasks** — rename `root-portfolio` in all eight locales
  (独立主任务 in Simplified Chinese). Count verifiable root ownership with recognized
  positive model usage, input **or** output; a root and its children count once.
  This does not establish task completion. Existing IDs, thresholds and awards remain unchanged.
  中文：`root-portfolio` 八语名称明确为独立主任务；要求根归属可核验且已识别模型的输入或输出
  有正用量，主任务及子任务合计一次，不表示任务已完成；既有 ID、门槛与授奖不变。
- **Share & compare: bounded sharing fixes** — rename the navigation/page label
  (分享与对比), align badge choices at equal width with a separate rank line, and
  add the fixed public `https://github.com/ClaudeCodeUsage/ClaudeCodeUsage` link to
  exported SVGs. Long headings, footers and rank/threshold labels use wrapping and
  spacing safeguards. The checkbox-icon repair uses the main webview's
  `webview.cspSource`, rather than an additional remote image source. Preview/export
  adds no automatic network request or personal metadata; explicit selection and
  the immutable accepted-preview/export contract remain intact.
  中文：导航／页标题改为「分享与对比」，徽章选项仅做等宽对齐与等级单列，导出 SVG 加入
  固定公开仓库链接；长标题、页脚及等级／门槛通过换行和间距避免重叠。勾选图标
  修复沿用主 Webview 的 `webview.cspSource`，不新增远程图片来源。预览／导出不新增自动
  网络请求或个人元数据，主动选择及不可变预览／导出约定不变。

- **Compressed Codex history** — discover `.jsonl` and `.jsonl.zst` only under
  `sessions` / `archived_sessions`, retaining the regular-file and no-symlink
  boundary. Zstd is lossless compression, not an LLM summary: disk savings do not
  change logged tokens. Sources stay read-only, with no plaintext copy on disk.
  Same-directory plain files win with a canonical key that strips `.zst`; cross-area
  copies still use full-census lineage deduplication. Schema 3 adds compressed-source
  fingerprints and verified-EOF evidence while preserving decoded size/cursors and
  old plain entries. Encoding or physical-version changes cause quiet targeted
  rereads, not new live-usage receipts. Verified unchanged files need only header
  checks on warm refresh; cancellable resume accounts for prefix replay. Native
  Node Zstd (22.15+ / 23.8+) adds no dependency; unsupported hosts retain last-good
  results with an explicit error. Only explicit-size, dictionary-free single frames
  are accepted; corruption, extra frames and trailing data fail. Hard caps are
  4 GiB decoded/replay, 2 GiB physical and a 64 MiB window; the first historical
  compressed file may exceed a soft refresh budget within those caps.
  中文：仅在 sessions／archived_sessions 读取普通 `.jsonl`／`.jsonl.zst` 文件，拒绝符号链接。
  Zstd 无损压缩不是 LLM 摘要，磁盘变小不改变 token；不写源、不落地明文。同目录 plain
  优先，文件键剥离 `.zst`，跨区仍按完整清单 lineage 去重。schema 3 附加物理指纹与 EOF
  验证标记，保留 decoded 大小／游标和旧 plain 记录；编码／物理版本变化定向静默重读，
  不生成新活动收据。warm 仅读 header，resume 前缀重放计工作量且可取消。使用原生 Node
  Zstd，不新增依赖；旧宿主明确报错并保留 last-good。仅接受显式大小、无字典的单 frame，
  损坏／额外帧／尾随数据失败；解压及重放各限 4 GiB、物理 2 GiB、window 64 MiB，首个
  历史压缩文件可在硬上限内超出 soft budget。

- **Date compatibility and calibration transaction boundaries** — explicitly register
  138 rule shapes, including counter/series/base/scope, instead of dating future IDs
  by series membership. Canonical uncapped session admission excludes output-only
  non-sessions; weak cache keys are retired on source/evidence changes. Changed logs
  require recalibration. Independently verified native usage keeps its first-recorded
  receipt when calibration is cancelled or fails; historical reconciliation stays
  quiet and partial saves are not reported as total failure or full completion.
  中文：138 项日期规则显式注册，完整匹配计数器／系列／基础／范围，未知新 ID 不自动继承。
  会话沿用规范完整准入，弱键缓存随来源／证据退役，日志变化后重新校准。真实已核验增量
  的首次记录不因校准取消或失败而丢失；历史补认静默，部分保存单独报告。

- **Gallery management and log-date annotations** — expand/collapse reuses card
  `openDetails` local UI state only. Localized Bronze/Silver/Gold labels preserve
  legacy IDs, pins and pricebooks. Exactly matching conditions/units appear once;
  the shared money-reference section retains current and historical award bases.
  Fully earned cards retain uncapped current
  statistics, never a target substituted for stale evidence. Per-level dates use
  a runtime-only v1 annotation bound to rule version, timezone, catalog shape and
  source/pricing context, without changing v2 `recordedDay`, unknown dates or unread
  state. Retained logs establish only the earliest verifiable date, not complete
  account history. Supported daily reductions reuse materialized days and strictly
  verified fully dated Codex files. Active-day counts/streaks include today's positive
  activity; qualified family/day dates require closure and use day + 1. Four-week
  windows exclude the first incomplete week from the first positive activity day.
  Only manual calibration additionally reduces already-held uncapped Claude record
  memory for output/Fable/mixed-family session dates; ordinary warm refreshes do not
  regroup records. Unsupported joint-agent/effort/hour/night/single-task money and
  timestamp-less migrated actions remain unknown or first-recorded, never dated today
  by default. Date reduction uses materialized numbers or held-record usage metadata,
  without extra log-body scans, conversation-content inspection or metadata export.
  Normal local incremental refresh may read allowlisted new/changed JSONL under
  existing analysis settings; no forced full reread, new scanner, network request
  or old-award clearing is added. Pending
  guards pause historical grants/baselines while native receipts are staged; a valid history commit stays quiet.
  Cancellation before the historical commit adds no historical awards; cancellation after atomic commit does
  not undo saved records or misreport them as unsaved. Busy work, an unaccepted
  current index census, failure or pre-commit cancellation is not success. Verified
  partial history retains lower bounds or unknowns; completion does not establish
  full coverage of all award scopes. Explicit date-handler allowlists and rule-version isolation keep new
  scopes unknown; future catalog envelopes remain read-only and fail closed. No new
  persistent store, storage schema, source parser, dependency or package version.
  中文：图鉴展开状态沿用本地 UI 存储，铜／银／金短名不改 ID、固定项或价表；完全相同
  条件／单位集中一次，金额参考区保留当前及历史授奖依据；满级保留未截断当前统计，过期证据不冒充目标值。
  逐级日期仅为绑定规则版本、时区、目录及来源／计价上下文的运行期 v1 注释，不改 v2
  原日期与未读，不承诺完整账户历史。自动日归约复用物化数据与严格完整日期文件；
  活跃计数／连续活跃含当天正活动，合格家族日须闭日后加一天，四周窗口按首个正活动日
  排除首个不完整周。仅手动校准归约已持有的未截断 Claude 会话记录，普通热更新不重聚合；
  不支持的联合／小时／单任务金额及缺时迁移操作保持未知或首次记录，不补今天。
  日期归约仅读物化数值或已持有记录的 usage 元数据，不额外扫描日志正文、不检查对话内容
  或导出元数据；正常本地增量刷新仍按既有分析设置读取允许的新增／变更 JSONL，
  不强制全量重读、不新增扫描器或网络、不清旧徽章。
  pending guard 暂停历史补认及基线推进，真实增量独立暂存；历史提交静默。提交前取消不新增历史奖，提交后不撤销
  已保存记录或误报未提交；忙碌、当前索引全清单未获接纳、失败及提交前取消不是成功。
  已核验部分历史保留下界或未知，完成不代表所有授奖范围完整覆盖。未来处理器显式白名单及版本隔离，
  新范围未知、未来封套只读拒写；不新增持久存储、schema、解析器、依赖或版号。

- **Merge policy** — default to Squash and merge: retain development commits and
  validation evidence locally, then land one squash commit per PR on `main`.
  Normal merge is an explicit maintainer exception; published history is not rewritten.
  中文：默认 Squash and merge；开发阶段保留本地提交与验证证据，每个 PR 最终在 `main`
  形成一个 squash commit；普通 merge 须维护者显式例外，不追溯改写已发布历史。

- **Claude-heavy long-term ranks** — fifteen existing Claude/sustained-activity
  series gain thirty Platinum/Legendary conditions, preserving the original three
  targets and artwork. Output, sessions and nonconsecutive activity support solo
  Claude and concentrated weekly patterns without buying models or using Codex.
  No consecutive-day tiers are added. Locale-native titles, current progress,
  explicit sharing and quiet historical reconciliation retain their contracts.
  Frozen v1 IDs/pin keys and v2 canonical records stay compatible; up to 178 current
  records remain bounded by 64 KiB. Old labels cannot authorize new high ranks.

- **Provider/metric heatmap sharing** — Claude / Codex / Both × Tokens /
  API-equivalent amount, defaulting to Tokens with explicit amount disclosure.
  Current daily Claude estimates and Codex exact-model-priced subsets remain
  separate from achievement reference prices. Both amount panels never sum;
  missing/partial pricing and incomplete sources retain explicit coverage/lower bounds.
  Hiding amounts restores Token colors/text/tooltips/metadata/Markdown and retires
  the old handle. A read-only ≤366-date projector reuses materialized daily rows,
  without scanning the corpus, repricing or adding network access. Export writes
  the accepted immutable SVG after document/source/pricing/display/config checks
  before and after the single-flight save dialog; stale replies cannot enable it.
- **Weekly quota pace** — default-off shared STATE preference uses existing quota
  snapshots and their original observation time. At 25% elapsed, 29% used forecasts
  116% over the account-wide cycle. No forecast in the first six hours, beyond
  thirty minutes without a fresh observation or after reset. Credential invalidation
  withdraws it immediately. Verified account-HMAC/window continuity stays runtime-
  only; counter/source/account/reset discontinuities latch until a verified ordinary
  seven-day rollover. Codex local-log account trust is unknown, so forecasting is
  unavailable. Existing callbacks update a document/provider-bound dashboard fragment
  even with auto-refresh off; no optimistic client calculation, new request, timer
  or history. Dashboard/status tooltip share eight-locale copy; bar text and custom
  formats are unchanged. Off avoids source getter, clock/cache/client access.
- **Verified cumulative-money awards** — four existing cumulative tiers per provider
  now use accepted native Claude/Codex tail-window increments under the same frozen
  public pricebook as the before/after scope. The increment must be sufficient from
  prior progress and necessary to the new crossing. Token/money receipts remain
  independent; money-only book/scope invalidation cannot erase a separately valid
  Token receipt. Common source/index, clear, OFF and disposal guards still apply
  to both; a Claude backend switch can retire pending Token proof via its index
  invalidation. Atomic saves retain unread first-record day/zone and public
  `referencePricebook`, never numeric money or proof. Same-book provisional history
  after the accepted baseline can be repaired; older or different-book history
  keeps its basis/date. Failed saves have no optimistic dates, and one update uses
  one existing notice batch. History, completed weeks and single sessions/tasks stay
  quiet with unknown dates; price changes and rebuilds are not new activity.
- **Inline Codex effort statistics** — the existing effort-breadth disclosure shows
  low/medium/high/xhigh/max/ultra rows from complete current root-task × effort
  populations with their own positive output, excluding approval reviewers.
  Processed/output/root-count progress uses the existing three shared tier criteria.
  Frozen USD subtotal/coverage is informational, never an effort qualification.
  Ambiguous model × effort attribution is not allocated by ratios; empty/unpriced/
  partial/invalid/overflow states remain explicit and absent evidence is unknown,
  not six zero rows. The optional DTO is cached by proof revision; no new rule,
  preference, stored history or log read.
- **Recognizable API resource emblems** — six Claude/Codex cumulative, week and
  single-session/task emblems use restrained gold coins or small money pouches
  alongside their ledger, calendar or task scope. These cues identify API-equivalent
  resources, not income, wealth or task quality. Original artwork is retained;
  gallery, notices and explicitly selected SVG exports share the versioned lookup.
  中文：六枚 API 资源徽章以少量金币或小钱袋增强金额辨识度，保留账册、周历及单次
  会话／任务标记，不使用财富炫耀意象，也不表示收入或任务质量；旧图案保留。
- **Current statistics from badge details** — model/token badges link to existing
  same-provider statistics, with a reload-safe keyboard return and preserved
  disclosures. Shared/calendar conditions and absent views have no misleading
  totals link. No log scan, award date, new host command or automatic sharing.
- **Quiet badge arrival** — a new foreground notice gives its emblem one 440 ms
  reveal, with no moving text, sound or focus change. Reduced-motion and both
  high-contrast modes stay static; dashboard patches and reloads do not replay it.
- **Accurate exploration artwork** — the three-step local journey uses a new
  text-free emblem instead of the obsolete “10X” picture, including in SVG export.
  Existing award conditions are unchanged.
- **Short local feature journey** — the exploration badge details list collection,
  share-preview and successful local-export facts from saved action proof. Queued
  or cancelled exports and optional advice feedback cannot complete the journey;
  old awards do not invent missing step records. No extra awards or actions.
- **Keyboard-safe legacy pins** — removing a merged milestone pin restores focus
  to that theme's summary when its button disappears. Surviving controls retain
  focus normally; no refresh, read acknowledgement or new preference is added.
- **Growing themes without duplicate cards** — the current default gallery has 50 theme
  cards, 178 rules and 52 artwork groups, including six API resource themes. The fourteen-day and
  first shared-day milestones live inside their growing themes, not as extra
  tiers. Old disclosure links and pins still work; duplicate old pins can be
  removed separately. Recent views collapse themes but preserve exact records,
  unread levels, dates and independent share choices.
- **Accurate model experience names** — all eight locales and share cards now
  distinguish model breadth within one task, repeated multi-model tasks and
  same-session Fable output. Names no longer imply an unproven sequential relay;
  rule identities, thresholds, artwork and saved awards are unchanged.
- **Current-tab reselection** — clicking the already selected dashboard tab no
  longer clears saved expanded rules or repeats host tab/inventory requests.
  Real tab switches keep their existing reset behavior.
- **Separate notice opt-out** — turn off Show achievement notices without hiding
  the gallery, stopping grants or deleting unread records. It dismisses an active
  notice, retires queued delivery and its old ACK, and never replays missed notices
  when re-enabled. The local preference does not restart providers or indexing.
- **Verified new-Token awards** — Claude and Codex tail parsers can return bounded,
  runtime-only new-Token proof without extra log reads or persisted index fields.
  Codex verifies settled canonical lineages and transports only fixed numeric
  fields through local workers; imports, recovery, foreign requests and failed
  saves cannot fabricate live origin. Exact-tier helpers retain approved targets.
  Accepted Claude/Codex snapshots now hand off independently of dashboard refresh; proven
  Token tier crossings save first-record days and unread state under the shared
  lease. Late peer history cannot steal new provenance; pre-existing history is
  not rewritten. Failed saves retain bounded retryable proof, retired sources
  release it. Claude commits its index before handoff and explicit rebuilds stay
  quiet. Four Claude families, output, cache reads, cache creation and cumulative
  volume are supported; cumulative-money crossings use their independent proof
  above, while other live usage scopes still require their own origin proof;
  unsupported or historical crossings stay quiet with unknown dates.
- **Personal badge pins and size controls** — closed-card icons and a searchable
  editor select/order up to six manual showcase themes. Manual mode shows only
  chosen pins; automatic mode recommends at most three. Revision-checked atomic
  intents preserve other windows' choices without changing goals or sharing consent. Only a
  saved host preference updates the UI; failed saves retain the old choice.
  Disabled-source pins remain removable from a folded management list without
  re-enabling that source, reading logs or deleting other saved pins.
  Size/filter controls precede the overview; collection emblems use 56/80/112 px,
  showcase emblems 56/72/96 px. Errors stay near controls and disabled/removed
  controls fall back to a stable summary without losing keyboard focus.
- **Recent award views** — up to three actually recorded new series, plus a
  collapsible thirty-row list linked to the existing rules. First-record dates
  stay distinct from historical unknown dates; browsing neither marks records
  read nor selects sharing.
- **Explicit unread groups** — a folded New awards summary presents up to six
  exact earned levels, including multiple tiers of the same series. Mark this
  group read saves only those represented IDs after foreground/source/document
  checks under the shared lease; peer additions stay unread. Failed saves retain
  the group with fixed localized feedback. Browsing/pinning/sharing do not confirm
  it, and missed notices never replay as popups. No new scan, timer or store is added.
- **Quiet confirmed notices** — only the visible foreground panel can show new
  action awards, with a shared five-minute cooldown across windows/restarts.
  Display ACK reads only its bounded batch; missed, failed or retired deliveries
  remain unread. Hover/keyboard interaction pauses dismissal without stealing
  focus. Verified Claude/Codex Token crossings use the same delivery guards;
  cumulative-money crossings now share this guarded delivery path. Other live
  usage scopes still require their own origin proof.
- **Bounded durable award records** — a ≤64 KiB canonical file keeps each public
  rule once, with quiet unknown-date migration and unread saved-action records.
  Cross-process leases merge peers' awards; an empty clear-generation fence
  prevents older hosts from restoring deleted awards or cached auxiliary
  proof. Existing bounded local-action/hour/calendar proof is merged in the same
  envelope, not mirrored into stale window caches. Invalid/future
  input remains untouched; OFF does not initialize it. Inventory and Clear All
  cover the file. Pins and explicit unread confirmations use the same envelope.
- **Badge overview** — automatic mode shows up to three earned representatives,
  manual mode only the selected themes (up to six); three
  reachable goals precede the complete collection. Selection favors distinct
  themes and current-provider ties, and stays stable during browsing. Unused,
  zero-progress, pending or stale goals are not promoted. Clicking opens the
  existing rule with keyboard focus; it does not refresh logs or select exports.
- **Progress between Token tiers** — closed cards show integer progress toward
  the next formal tier; long Token ladders include display-only 1/2/5 stage targets.
  These are not extra awards, notifications or sharing choices, and do not change
  any formal threshold. Pending/outdated proof never fabricates stage progress.
- **Tiered local achievements** — 50 icon-first themes and 178 award conditions,
  with distinct bundled artwork per series, shared by its colored tiers. Token-led Claude Sonnet/Opus/Haiku/Fable and Codex
  Astra/Sol/Luna progression, output/cache, model/effort and agent experiences,
  calendar activity, weekly peaks, completed four-week averages, and a few safe
  deliberate plugin actions. Cumulative tokens share one five-tier series.
- **Default-on with a clear opt-out** — a once-only non-modal upgrade reminder
  offers View achievements or Turn achievements off, respecting release-reminder
  settings and existing opt-outs. Historical awards establish a quiet baseline;
  subsequent eligible awards use a brief in-panel notice without sound or focus
  theft. Sensitive time-of-day and 24/48-hour output badges remain silent.
- **Local badge sharing** — explicitly choose up to nine earned badges, accept
  the preview and export a self-contained SVG. No authentication or background
  upload; no credential/network-consent achievements.
- **Lower-friction gallery** — series and level counts are separate; All / Next
  level / Earned filters stay local and survive reload. Cards show a compact next
  target, with every tier's rule inside a stable disclosure. The settings shortcut
  focuses the existing opt-out without changing it; sharing offers a return path.

### Fixed — 2.5.0

- **Codex achievement evidence reuse** — each successful refresh reconstructs the
  full file census and independent witnesses, then compares them exactly with a
  detached, deeply immutable publication. Equal evidence can reuse its revision
  and calendar projection, including the projection checked by monetary scopes.
  Unchanged flags, zero body reads or matching totals alone cannot authorize reuse.
  Changed evidence retains full validation; this does not make refresh work constant-time.
- **Claude session-achievement evidence** — flat `agent-*.jsonl` files without a
  path-proven parent no longer count as independent session evidence for achievements.
  Token totals, prices, daily aggregates and visible session rows are unchanged.
  Nested agents retain the existing parent-path contract, and saved awards remain.
- **Complete UI CI gate** — the canonical browser suite runs in four isolated
  shards, each with one worker and a 35-minute limit. The stable `UI Test` aggregate
  fails if any shard fails, is cancelled or is skipped. `Node Tests` and
  `Release Package` retain their check names; packaging still requires both gates.

- **Achievement recognition and retained history** — non-monetary collaboration/
  rainbow model recognition is separate from fixed pricing aliases; Claude accepts
  only explicit global/us/eu/jp/apac/in Anthropic prefixes, and recognized but
  unpriced labels remain unpriced. Saved monetary records retain current or
  explicitly published reference-book labels, while new append/usage writes
  require a current provider book. Unknown non-current books still fail closed
  and remain untouched by clearing. Claude-only retained peaks ignore unrelated
  Codex parser/period changes, preserving rule/timezone/provider and complete-current
  evidence checks. No prices, award IDs, storage fields or schema are added.
- **Achievement record and target display** — eight-locale loading, unavailable,
  changed and disabled states precede gallery counts instead of showing `0 / 0`.
  Verified Claude cumulative usage stays a `≥` lower bound while enabled Codex
  evidence is unverified. Next-target cards show the target name/rank/color;
  earned gallery ranks remain unchanged. Shared public title handling removes
  only exact localized rank suffixes from SVG titles when rank is shown separately.

- **Codex calendar subset proof** — runtime contribution witnesses and full-census
  ancestry/revision checks preserve positive activity/family/weekly Token bounds.
  Weekly money requires fully dated billable/model equality; date/pricing coverage
  stays separate. Partial zero-only/empty stays pending, without four-week means or
  retained peaks. Cumulative/task scopes, prices and rules are unchanged; no new
  I/O, timers, stores, persistent witnesses or identity export.

- **Calendar cursor cache binding** — cursor-only period changes now retire
  runtime achievement date/Money revisions even when displayed counters match.
  This adds no source reads, persistent fields or new award authority.

- **Historical rank versus current progress** — retained awards preserve their
  earned rank but never replace a current verified subtotal with the old target.
  After log retention, an earned Legendary badge can therefore show a smaller
  current amount truthfully without deleting its historical qualification.

- **Calendar proof recovery and partial progress** — legacy Codex date indexes
  without current lineage proof enter bounded, resumable revalidation when
  achievements are enabled, then return to zero-body warm refresh. Independently
  validated positive Claude calendar metrics remain visible as lower bounds while
  Codex dates are incomplete; shared-provider dates and four-week means retain
  complete-proof gates and recovered history does not generate live notices.
- **Claude split-only cache writes** — both explicit safe TTL components restore
  a missing flat count consistently through full/incremental aggregates and fixed
  reference money. Contradictory totals, unknown fields and incomplete splits do
  not gain pricing proof. Source records are unchanged.
- **Reachable next targets** — model-rainbow tiers above enabled-provider family
  capacity are not recommended; pins and formal rules remain. Positive proven
  Token progress gains display-only stages within one decade before its first
  formal tier, without new grants, dates, notifications or monetary entry stages.

- **Compact achievement overview** — bounded horizontal badge/next-target cards
  replace sparse full-width columns. Icons, titles, ranks and progress stay together,
  pins remain inside their cards, and next targets show a thin progress bar. Existing
  artwork, three sizes, theme tokens, evidence labels and keyboard routes remain.
  Light-theme gold rank labels use legible foreground text with a gold accent.

- **Achievement controls and paired showcase** — lightweight inline SVG icons
  accompany existing localized share/settings/filter/size/editor/info labels;
  counts use compact chips. Above 960 px, the badge column fits its content up to
  two overview-card widths plus their internal gap; next targets fill the remaining
  space, with a 16 px column gap. At 960 px or below they stack directly with a
  12 px gap. Auxiliary history
  sections follow both. Gallery icons remain 56/80/112 px; overview icons use
  56/72/96 px. The pure `achievementUiIcons` module uses known SVG paths without
  dependencies, network access or additional asset files. Existing controls,
  persistence, eligibility and message protocols are unchanged.

- **Owned Codex cancellation** — an explicitly host-requested cancellation can
  retain the prior accepted view without accepting the interrupted snapshot,
  recording a successful refresh or creating a new award receipt. Earlier failures
  stay failed; new activity requires a fresh verified scan, and history-only
  reconciliation stays quiet. The strict zero failed-file check is defensive:
  the current producer reports zero on terminal cancellation because final file
  diagnostics are unavailable, not because no file failed. Missing/nonzero reported
  counts, other errors and unowned cancellations retain failure/revocation behavior.

- **Codex period-migration continuation** — valid checkpoints now resume while
  `tokenEventsSeen` is below the inherited prefix when `days` is empty. The bounded
  cursor advances across passes, persistence/restart and cancellation; dates are
  promoted only after the complete prefix, EOF and current-timezone witness checks.
  Reviewed regressions cover batching, persistence, cancellation, negative EOF
  cases and unchanged warm reads of zero bodies. Undated, oversized or conflicting
  evidence remains conservatively pending; this does not fix every missing date.

- **Sharing and subtotal edge cases** — the Codex-only gallery share action
  selects the requested achievement card, not the heatmap fallback. Restoring a
  default title no longer suppresses provider/amount preview regeneration.
  Positive partial subtotals below one dollar use `<$1`, without the invalid `≥<` prefix.
- **Usage-origin integration** — verified Claude/Codex Token append proof now reaches
  atomic awards independently of dashboard delivery, as described above. Per-level
  checks cannot turn unrelated live tokens into dated historical awards; analysis
  reparsing retains verified boundaries and observation windows precede asynchronous
  work. Cumulative money has independent origin proof; other live usage scopes
  still need their own proof. No new scan, timer
  or index field.
- **Retired dashboard messages** — readiness, tab changes and unread receipts
  carry a runtime document identity. Full replacement and failed-patch fallback
  retire the old identity; ordinary in-place patches retain it. A late old page
  cannot revive readiness or confirm another group's awards.
- **Source-only compilation** — TypeScript discovers only `src/**/*.ts`, so
  private source snapshots used for evidence cannot be emitted or included as
  extension source. This changes no runtime dependency or packaged feature.
- **Deliberate plugin-action provenance** — restored experience records grant
  quietly; only a newly crossed target in a successfully saved action can notify.
  Awards save even with the dashboard closed, without refreshing hidden panels.
  Provider-proof retirement no longer cancels independently queued action awards;
  failed grant saves remain retryable and re-enabling reconciles quietly.
- **Unknown progress is not zero** — pending/outdated evidence is visible on the
  badge and excluded from Next filtering, without deleting earned tiers. Independent
  quiet baselines prevent incomplete calendar proof from suppressing later verified
  Token upgrades; migration rechecks no longer silence all future usage levels.
- **Proof changes without chart refreshes** — refreshed Codex period lineage
  evidence and effort validation now reach achievements even when chart data is
  identical. Display-only changes reuse proof; disabling achievements skips this
  extra computation. No new log read, timer or persisted data is introduced.
- **Repeated Claude watcher setup** — directory discovery no longer invalidates
  an already installed watcher's event or error callbacks when the watched
  directory is unchanged. Overlapping setup still accepts only the newest
  request; blur, disabling and disposal cancel pending setup and retire callbacks.
- **Codex awards blocked by unrelated identity conflicts** — after complete current
  indexing, independently verified token/model/effort/agent lineages can prove
  positive milestones. Conflicting copies and affected descendants are excluded;
  calendar awards still require complete identity and date proof. Deep lineage
  selection/root resolution is iterative and memoized, without rereading logs.
- **Integer-first, quieter achievement cards** — progress/targets use integer
  abbreviations floored below the next threshold; exact integer progress remains
  accessible. Duplicate status and tier-title prose is removed; necessary retained-
  log/calendar caveats stay available in an initially collapsed evidence disclosure.
- **Large Claude group stack overflow** — reported by [@mkgaskin-ops](https://github.com/mkgaskin-ops)
  in [#126](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/issues/126), fixed by
  [@Carl723000](https://github.com/Carl723000). Project, session, branch and workflow
  timestamp bounds use a one-pass reducer rather than passing unbounded arrays
  as function arguments. Project merging likewise appends records individually.
  Regression coverage includes 150,000 synthetic records and zero-body-read
  unchanged refreshes. This is distinct from the v2.4.1 warning-flood fix and is
  not evidence that every Windows memory/CPU issue is solved.
- **Award-proof lifecycle** — refresh failures immediately revoke permission to
  award from stale numeric evidence, even while dashboard presentation is paused.
  Last displayed statistics and legitimate saved awards remain intact; source
  changes, clearing and retired callbacks cannot grant on behalf of a new source.
- **Optional hour-proof work** — old Codex checkpoints retain primary totals while
  a bounded, resumable positive-output-hour pass completes. Disabling achievements
  stops this extra historical work without recreating the usage provider or index.
- **Stable achievement interaction** — tier upgrades preserve disclosure identity
  and canonical card order. Live notices count advanced series rather than calling
  them imported history. Sharing exports the exact accepted SVG, rejects superseded
  responses/handles, reconciles unavailable selections and recovers visibly from
  preview failures without exposing private diagnostics. Automatic display restore
  reuses the accepted artifact instead of silently regenerating it.
- **Review-driven polish** — high-tier cards name the actual milestone; single-provider
  views hide unreachable dual-provider series. Qualified units, near-target number
  precision and consecutive-hour wording are explicit. Five-level disclosures fit
  320px; silver and platinum have distinct accents. Sharing returns to the original
  provider with keyboard focus, reports save/cancel/failure, prevents duplicate save
  dialogs and checks language before accepting an export.

### Fixed

- **Source-scoped Codex caches** — different Codex homes, profile salts and
  data timezones sharing VS Code global storage no longer replace one another's
  incremental index. Proven legacy checkpoints are adopted without rereading
  unchanged logs; unprovable legacy data remains untouched. Rebuild and clear
  controls include the exact scoped file families. A completed backfill can
  resume after coverage regresses, and failures retain only privacy-safe codes.
  A first switch to another timezone can reuse a complete, proven same-source
  checkpoint for targeted date/hour migration rather than restart primary
  history. Optional checkpoint reads are bounded and leave their inputs intact.

### Added

- **Documentation in every supported UI language** — German and Brazilian
  Portuguese now have concise READMEs alongside the existing editions. The
  Marketplace README links all eight language variants; English and Chinese
  retain the fuller references. The extension description and tags identify
  its Claude/Codex token and quota use cases without presenting estimates as
  billing data.
- **`statusBarQuotaFormat`** (default empty) — name the quota windows in the
  status bar yourself when you want a different set, order or separators than
  the built-in `5h 6% · wk 1%`: `{5h.pct}`, `{wk.pct}` (or `{7d.pct}`) and
  `{model:Fable.pct}`, each also taking `.reset` and `.label`. `.reset` follows
  `resetCountdownFormat` unless it names its own style, so one bar can mix them:
  `{5h.reset:units}`, `:decimal`, `:clock` or `:at` (wall clock, `Thu 16:59`).
  Empty keeps the built-in layout, and a template supersedes
  `quotaFiveHourOnly` and `showScopedWeekly` since it names its windows itself.
  A segment whose window your account does not report is dropped along with its
  separator. The dashboard keeps this optional feature compact: a Built-in,
  5-hour-only, Weekly-only, or Custom dropdown reveals the template field only
  when Custom is selected.

### Changed

- **Codex graduates from Beta** — after the shared interaction, accessibility,
  performance, localization, package, and installed-extension gates passed,
  current UI and documentation now present Codex as a first-class provider.
  Historical v2.3 release notes retain their original Beta wording.
- **One preview-first sharing workspace** — the full-width export preview is
  now the visual focus, with controls below it and one presentation selector
  for the combined Claude + Codex activity heatmap, the legacy Claude Share
  Card, and the Claude-only token heatmap. Provider accounting and labels remain
  distinct: the combined view is activity volume, while the two legacy views
  continue to use Claude aggregates only.
- **Command and setting compatibility** — `exportShareCard`, `exportHeatmap`,
  and `publishHeatmapToGitHub` remain registered and open their matching preview
  instead of bypassing the workspace. `enableShareCard` remains the one visible
  on/off control and still defaults to `true`; retired `showHeatmap` state stays
  catalogued and clearable for one release without creating a duplicate panel.
- **Strict local-artifact boundary** — previews and local SVG/Markdown exports
  use only materialized aggregates and cannot request GitHub authentication,
  profile, avatar, or name data. Claude heatmap publication is the only sharing
  network path; it remains a separate explicit public-repository action with
  exact repository/branch/path and create-or-overwrite confirmation.
- **Codex status bar** — newly defaulted metric is today's processed tokens;
  explicit uncached/output choices remain available. The weekly indicator
  continues to show remaining capacity, not used tokens.
- **Smooth live scrolling** — during an active scroll burst, the newest
  provider-panel refresh waits for a short quiet interval before replacing
  its DOM. A 500 ms ceiling prevents continuous scrolling from starving live
  updates; the existing scroll/focus preservation and single-flight index
  boundaries remain in place.
- **Bounded sharing refreshes** — only the selected presentation is rendered;
  hidden Share Card and heatmap artifacts are not rebuilt on every refresh.
  Materialized daily aggregates are reused while their input and pricing
  identity is unchanged.
- **Shared exact content-analysis cutoff (#99)** — the full loader and
  incremental index now use one rolling-cutoff helper. The full loader captures
  it once for both content analysis and calibration, keeping those windows
  aligned even if parsing crosses an expiry boundary. Millisecond precision
  remains unchanged; existing timestamp frontiers skip body reads between
  actual expiries. The proposed hourly approximation is not applied.

### Fixed

- **Quiet completed Codex history** — normal log appends and new files no longer
  flash a completed history-backfill banner. Ambiguous session identities remain
  visible as data-quality evidence, without restarting history work that cannot
  resolve them. Actual main-log, date and hourly backfills, pauses and retry
  failures keep their progress and recovery feedback.
- **AI destination mismatch** — the initial DeepSeek configuration now selects
  its matching OpenAI-compatible format. Request normalization preserves the
  configured host and proxy prefix, rejects protocol conflicts and secret-bearing
  URLs, and supports DeepSeek's explicit Anthropic-compatible prefix. Previews
  disclose endpoint, format and model alongside canonical bytes; private integrity
  seals bind destination metadata to the exact prepared request.
  Before advice activation, an existing BYOK key without an explicit format
  retains its prior Anthropic protocol. Explicit formats remain unchanged;
  new installs use the matching OpenAI-compatible default. Incompatible legacy
  endpoints require an explicit format/URL correction, never a silent host switch.
  Migration failure disables advice for that activation without losing the
  stored key or disabling usage views. Ordinary reset retains this compatibility
  default; separately confirmed clear-all also clears the non-secret enum marker.
  Obsolete VS Code configuration is ignored after the generic settings migration,
  so resetting a local override cannot resurrect an old API format.
- **Share Card preview/export mismatch** — editing range, theme, number format
  or visible sections disables export until a matching preview is accepted.
  Stale preview replies cannot enable a newer draft. Export writes that immutable
  SVG rather than recalculating a different artifact when opening the save dialog.
- **Auto-refresh pause across providers** — both Claude and Codex pages respect
  the switch while indexing and status items continue. Manual/settings updates
  remain available. Source revisions still invalidate stale advice handles while
  paused; privacy revocation is never gated by presentation pause.
- **Misleading indexing completion** — primary logs, period migration and hourly
  history use their own counters; cooldown, no-progress and user-pause states
  show recovery/wait text rather than treating primary 100% as full completion.
- **Warm refresh failures without feedback** — verified data remains displayed
  with a coalesced, anonymous inline failure/last-success indicator. Retry success
  clears it without replacing charts, scroll or focus merely to report status.
  Codex retains same-directory snapshots through temporary unavailability, but
  clears old data on a directory change. Retired asynchronous callbacks cannot
  mutate the replacement provider's state.
  Claude source changes likewise immediately revoke old usage, quota, advice
  and sharing previews even while presentation is paused; late discoveries or
  index results cannot restore a retired source or its last-success timestamp.
- **Repeated hidden-panel work** — unchanged panel HTML and Claude weekly usage
  inputs have provider-lifetime bounded caches. Data, configuration, prices,
  locale, configured calendar day and quota-reset boundaries invalidate them;
  Today's relative reset text expires by minute without recalculating history.
  Complete, unchanged Codex polls retain the verified view and insight revisions
  instead of generating false backfill progress and invalidating hidden panels.
  Production Claude poll/focus refreshes also reuse the complete time-aware
  dashboard contract; identical quota observations retain their references.
  Unchanged polls no longer invalidate accepted Share Card previews.
  Default-on Content attribution also reuses one bounded data section without
  freezing live advice or Optimizer controls; it expires at calendar/settings
  boundaries and releases retained records when the source is revoked.
- **Minute-spaced Today polling** — Today's numeric usage attribution now has
  a single-entry calendar-day cache, independent from minute-sensitive quota
  countdowns. Unchanged minute polls within an hour avoid full-history scans;
  the hourly hidden-panel refresh still computes Content attribution once.
  Record/analysis changes, configured midnight/timezone, pricing and
  source revocation still invalidate it. Coordinator and scale regressions now
  advance both Date.now() and new Date() between polls rather than testing only
  repeated refreshes at one frozen instant.
- **Cold-build interruption and price-refresh race** — display-only settings
  changes retain completed, verified same-source index work without delivering
  the retired presentation. A separate source/pricing generation rejects late
  results after price refresh, source changes, clear-all or disposal, so an
  old-priced index cannot overwrite the replacement and keep stale costs.
- **API key removed by ordinary defaults reset** — the dashboard and host exclude
  secret keys from that action. The separately confirmed clear-key command remains
  the explicit deletion route.
- **Codex directory recovery hidden after fallback** — its existing directory
  field is available on both providers' settings pages, including when Codex is
  unavailable and the dashboard falls back to Claude. No additional setting is added.
- **Unknown-model warning flood and Opus 5.5 pricing (#122, #120)** — pricing
  diagnostics are emitted once per bounded model label, with a hard limit of
  128 labels plus one suppression message per Extension Host lifetime. The
  deduplication set cannot grow without bound; oversized or non-model labels
  are neither retained nor echoed. This removes the per-record console/IPC
  amplification reported by @jordanvalnet, building on @rsyuzyov's #120.
  Opus 5.5 now has its own verified standard and cache-write/read prices,
  including the explicit Bedrock regional backend, instead of inheriting
  Opus 5 rates. Codex and weekly-value exact-price coverage still exclude
  family/default fallback rates; Claude's main cost retains its existing
  estimated fallback behavior.
- **Current exact model prices** — GPT-6.1 Sol, GPT-6 Sol, GPT-6 Luna, and
  Sonnet 5.5 now use dedicated, officially verified Standard/cache rates.
  Sol generations retain their distinct cache-read rates; Sonnet 5.5 retains
  its separate 1-hour cache-write price and explicit Bedrock regional premium.
  Unknown dated labels do not acquire fabricated exact-price coverage.
- **Malformed metadata and related refresh hazards** — non-string, oversized,
  control-character, and prototype-named model labels become a fixed unpriced
  label without dropping their valid numeric usage. Model/tool/session object
  keys cannot mutate shared prototypes. Each aggregate bucket is copied only
  once per transaction, including model-label churn, while old snapshots stay
  immutable. Failed provider UI synchronization cannot strand either refresh
  gate, stop Codex provider work, or repeatedly emit diagnostic messages;
  a failed Claude new-snapshot render does not discard its verified index.
- **Bounded background results and pricing downloads** — a slow first Codex
  file or checkpoint no longer accumulates the entire batch of later results:
  dispatch is limited to twice the worker count ahead of ordered application.
  Manual price refreshes share one request, have a 16 MiB response cap,
  16,384-entry catalog cap and 15-second absolute deadline, and replace the
  runtime catalog atomically only after validation. Failed downloads preserve
  the previous catalog. The compatibility loader reports anonymous counts
  instead of per-line/file console errors or arbitrary diagnostic labels.
- **Claude all-time drill-down cost on large histories** — month → day uses a
  materialized configured-timezone daily aggregate built by the incremental
  index, rather than rescanning retained records when a month is opened.
  Eligible recent days can continue to the existing hour detail without any
  source-log read.
- **Raw Share Card scope persisted in browser storage** — project paths and
  session identifiers now remain memory-only; only non-identifying display
  controls survive a Webview reload.
- **Large Claude transcript buffers retained in memory** — dedup now keeps
  fixed-size UTF-16-accurate digests, bounded prompt/task excerpts are detached,
  and usage-bearing assistant rows retain only the fields needed for usage
  calculations after content analysis. An opt-in 2.4 GiB synthetic corpus with
  content analysis enabled showed sampled peak RSS falling from about 3.04 GB
  to 360 MB for long user prompts; a separate long assistant-body fixture also
  stays below 350 MB. Unchanged files are not reread. This does not establish
  Windows or real-history smoothness; #99 remains open.
- **PR first-pass review that only posted boilerplate (#108–#112)** — a failed
  model request or empty answer now fails the PR workflow with a safe tier/status
  diagnostic and posts no comment; issue triage retains its explicit fallback.
  DeepSeek's cheap tier disables default thinking to preserve reply tokens, the
  escalation tier has an output cap above its thinking budget, and the default
  flash identifier tracks the current supported model. A cheap reply marked
  as needing source is never posted when escalation fails. Existing bot
  comments are not edited retroactively.
- **Full rebuild whenever a new transcript appeared (#99)** — a file that had
  just been created was treated as an unsafe mutation, so every new session
  rebuilt every contribution in the corpus. A new file is now read in full on
  its own while the established files stay untouched; ordering state is
  recomputed from metadata, and a new file carrying an already-owned UUID still
  falls back to the full rebuild. Measured on 15 real transcripts with two
  appends and one new file: 16 body reads and 3042 ms became 3 body reads and
  567 ms.
- **Full re-read when several sessions append at once (#99)** — the content
  analysis fast path required exactly one changed file, so a machine running
  more than one agent never took it: every refresh rebuilt all contributions
  from every file. Any number of pure tail appends now stays incremental.
  Appends are parsed in full-scan order and new-UUID ownership is attributed to
  the owning file, so results match the full loader. Measured on 15 real
  transcripts (34 MB) with three files appended: 15 body reads and 8.7 s became
  3 body reads and 0.6 s.
- **High CPU during indexing (#99)** — day, month and hour bucketing no longer
  constructs a fresh `Intl.DateTimeFormat` for every ingested record. The
  resolved zone and both formatters are memoised per zone, so a large local
  history is indexed without pinning a core. On a 1.4 GB history the key
  derivation went from ~1.1k to ~168k records/second (158x) with identical
  keys; invalid and empty zones still fall back exactly as before.
- **Dashboard date labels rebuilt a formatter for every row (#99)** — the same
  per-call `Intl.DateTimeFormat` construction, in the table and chart labels:
  `toLocaleDateString` built a fresh formatter for every date it rendered. The
  formatter is now memoised per locale and options, with output identical to
  `toLocaleDateString` for every UI locale; one label went from ~31 µs to ~1 µs.
- **Append fast path never ran on a history older than the window (#99)** —
  every file whose events were all older than the content-analysis window got
  fresh empty collections on each refresh, so it read as a changed payload and
  kept the fast path off for good. Such a file now keeps its empty
  contribution. On a 979-file history, 53 spurious payload rebases per refresh
  became none.
- **Every new transcript re-tagged all files discovered after it (#99)** — a new
  session or sub-agent log shifted the stored discovery position of every later
  file, and each of those had all of its records removed and re-added. Known
  files now keep their rank while their order is unchanged, and a new file takes
  a rank between its neighbours, so tie-breaks still match the full loader. On
  a 1,043-file history one new transcript went from 20.7 s of CPU and 116k
  aggregate mutations to 2.2 s and 19.
- **One-shot sharing command intent** — command-opened previews now override a
  previously saved Claude tab and presentation exactly once. A provider-local
  monotonic revision history is separate from the live intent; the Webview ACK
  consumes that intent, so reset, normal rerender, and dispose/reopen cannot
  replay an acknowledged command or reuse its revision.
- **Verified sharing reset** — the in-workspace button now uses the same
  confirmed host request → request-id client action → ACK protocol as Local Data
  controls. Browser-storage deletion failure is reported, and successful reset
  defaults survive a full reload.
- **Readable and accessible SVG previews** — the 1200×680 Share Card keeps its
  intrinsic width inside a local horizontal scroller at 360px. Deterministic
  inner-SVG geometry and contrast tests cover every normal label at 4.5:1 or
  better without excluding the artifact from the surrounding Axe scan.

## [2.3.3] — 2026-09-16

### Fixed

- **Startup with legacy workspace advice keys (#105)** — a workspace-scoped
  plaintext BYOK key or unavailable SecretStorage no longer prevents the usage
  status bar, commands, and dashboard from activating. The old key remains
  untouched and is never copied into a global secret; AI advice stays
  unconfigured until the user completes the manual migration. A localized
  warning no longer blocks extension startup.
- **Resilient release delivery** — the verified VSIX is attached to the GitHub
  Release before either registry publish begins, and VS Code Marketplace and
  Open VSX are attempted independently. Both registry uploads use pinned,
  Node-engine-compatible CLIs, bounded retries, and duplicate-safe publishing,
  so a transient timeout cannot silently block the other registry or leave the
  release without its downloadable package. Targeted retries reuse that exact
  attached VSIX; a missing legacy asset is rebuilt once from its release tag.
  A failed asset download is never mistaken for a missing asset or silently
  replaced by a rebuild.
  Release Drafter also performs a merge-complete reconciliation pass so the PR
  that triggered the main-branch push cannot be omitted by event-ordering races.
- **Smoother live Webview refreshes** — provider-panel patches now preserve
  bounded chart, table, project-matrix, heatmap, sharing, preview, and tab-strip
  horizontal positions with transient privacy-safe structural keys, alongside
  the existing document identity, focus, selection, and vertical anchor. Local
  scrolling still performs no per-frame Extension Host persistence.
- **Stable unchanged Compare refreshes** — the displayed update time now follows
  the stable rendered data snapshot. An unchanged Compare refresh remains
  byte-identical and no longer forces a complete Webview document replacement.
- **Bounded Codex project aggregation** — project previews now index sorted
  thread rows once instead of rescanning every thread for every project, and
  last-activity maxima no longer expand history into function arguments.
- **Single-flight Codex refresh lifecycle** — overlapping poll, watcher, focus,
  settings, and manual triggers now share one provider lifecycle. A burst keeps
  only the strongest pending follow-up, all callers await the same bounded
  drain, diagnostics retain the coalesced-trigger count, and disposal or local
  data clearing drops queued work instead of starting another index pass.
  Index teardown also raises a synchronous suspension fence before its first
  await, so an already queued follow-up cannot recreate the index while a clear
  or rebuild is active; on success the fence remains until the replacement
  provider is installed.
- **Quota status contract** — disabling quota tracking hides both Claude and
  Codex quota status items while preserving the all-off dashboard entry icon.
- **Claude calendar rollover** — unchanged histories now republish Today and
  the rolling 30-day snapshot at configured-timezone midnight without
  rereading JSONL bodies.
- **Bounded credentials-watcher recovery** — asynchronous failures from the
  Claude credentials-directory watcher now use the same capped exponential
  re-arm path as the provider log watchers while polling remains available. A
  temporarily absent profile directory no longer breaks that bounded chain,
  and recovery stops when quota tracking, the window, profile, or extension no
  longer owns it.
  Anonymous refresh diagnostics count unnamed quota-watcher events, and Codex
  index diagnostics now identify their trigger, watcher/debounce counts, and
  actual backfill/worker mode without paths, filenames, or account data.
- **Exact bounded Claude content analysis** — the incremental index now preserves
  the legacy full scan's global tool/Skill attribution, canonical timestamp and
  discovery ordering, 5,000-Skill boundary, response calibration, and valid
  JSON-at-EOF behavior. Safe appends replay only touched structural IDs and use
  direct UUID-owner lookups; unchanged refreshes read zero bodies even when a
  completed malformed line is present. Re-enabling analysis after a disabled
  timezone change rebuilds day-sensitive contributions before publication,
  including across DST boundaries.

## [2.3.2] — 2026-09-12

### Added

- **Project activity matrix (brought forward from the planned v2.3.3)** — the
  existing Projects page now gives Claude and Codex the same Token-only 30/90-day
  project × day heatmap and daily stacked trend. Exact tooltips and explicit
  complete/partial coverage keep the view auditable; bounded project rows,
  matrix cells, and trend series roll the long tail into **Other projects**.
  It reuses provider indexes already built during normal refresh, so opening,
  switching, or expanding the view performs no source-JSONL read and adds no
  watcher, timer, cache, worker, dependency, or network path.
- **Curated display currencies (#91)** — a single compact Settings dropdown now
  selects USD (default) or one of thirteen common display currencies. Conversion
  uses a bundled 2026-09-09 ECB-derived snapshot; rates are deterministic,
  offline, and not user-editable. Stored prices, aggregation, sorting, and
  persistence remain in USD, converted estimates carry an `≈` marker, and
  provider-native usage credits are never converted.
- **Complete chart drill-down paths** — both providers support All time month →
  day and Last 30 days day → hour expansion wherever materialized aggregates
  exist. Mouse, Enter, and Space share the same selection, disclosure, focus,
  nested-collapse, and reload-restoration behavior without reading JSONL on
  click.
- **Provider-qualified chart names** — chart regions and heatmaps expose stable,
  localized provider, scope, chart-type, and selected-metric names. Names update
  with metric switches and remain unique across Compare.

### Changed

- **Project insight schedule** — the formerly planned v2.3.3 project matrix is
  included in this v2.3.2 candidate; the later roadmap now starts after X-06
  instead of carrying a duplicate implementation phase.
- **State-preserving live refresh** — ordinary updates replace only the active
  provider panel and preserve the selected tab, drill-down chain, chart/hour
  selection, temporary Optimizer input, keyboard focus, and nearest scroll
  anchor. Structural changes and failed delivery still fall back safely to a
  complete Webview document.
- **Exact dashboard ranges** — Today remains 24 configured-zone hours and Last
  30 days remains today plus the preceding 29 calendar dates. Missing buckets
  are represented as zero without extending source aggregates.
- **Quieter hourly charts** — zero-usage hours retain their axis positions,
  table rows, click details, tooltips, and accessible values, but no longer
  repeat `0` above every empty bar. Real activity with unavailable pricing still
  displays `—`.

### Fixed

- **Resilient provider watchers** — failed Claude or Codex watchers re-arm with
  bounded exponential backoff while polling remains available; recovery and
  disposal cannot create a retry hot loop.
- **Efficient Codex title lookup** — validated file identity and stat metadata
  avoid repeatedly streaming an unchanged `session_index.jsonl`; titles remain
  memory-only and path-redacted.
- **Quota and Webview boundaries** — bounded quota compaction preserves series
  endpoints and reset boundaries, and dynamic sharing failures render as text
  instead of interpreted HTML.

## [2.3.1] — 2026-09-08

### Added

- **GPT-6 Astra and Claude Fable 5.1 pricing** — exact model IDs now use their
  current official Standard API rates and context windows: `gpt-6-astra`
  (1.05M context) and `claude-fable-5-1` / `claude-mythos-5-1` (1M context).
  Fable 5.1's model-specific cache-read rate is `$0.25 / MTok`; historical
  Fable 5 pricing remains unchanged. GPT-6 requests above 272K input receive a
  request-wide surcharge from OpenAI, but local aggregate logs cannot prove
  that per-request boundary, so the API-equivalent estimate deliberately uses
  the standard short-context rate and keeps the existing request-level-pricing
  disclaimer.
- **AWS Bedrock in-region Claude pricing (#95)** — an opt-in Claude pricing
  backend covers Opus 4.5–5, Sonnet 4.5–5, and Haiku 4.5 with separate
  5-minute/1-hour cache-write and cache-read rates. Switching backends
  invalidates cached Claude cost aggregates so unchanged local logs are
  repriced immediately. Sonnet 5 uses the standard in-region rate that applies
  after its launch promotion ended on 2026-08-31. Thanks to
  [@akapti](https://github.com/akapti) for the contribution.
- **Combined activity heatmap and private sharing** — Compare now leads with a
  Claude + Codex calendar heatmap built from the existing provider daily
  aggregates. Its preview-first share studio exports deterministic local SVG, a
  privacy-safe card, and a copyable Markdown snippet with configurable title,
  30/90-day or yearly range, and an explicit privacy preview. The default
  Academic Violet ramp follows the project-profile visual reference, quantile
  bands keep isolated peaks from flattening ordinary days, and the mapping can
  be switched locally between quantile, logarithmic, and linear modes. Four
  curated or one custom accent palette can be selected. Claude-only and
  Codex-only histories remain useful; no second log scan or statistics cache is
  introduced.
- **Durable quota observation history** — versioned, atomically written,
  bounded observations keep provider, machine-local anonymous account epoch,
  observation/reset time, used/remaining fraction, window identity, source,
  confidence, and quality flags. Window-ID changes, reset-time changes, and
  significant usage rollbacks preserve irregular and same-day reset events.
- **Observed weekly allowance estimates** — every valid observation in a
  coherent window contributes `priced used equivalent / used fraction`; robust
  aggregation weights price/log coverage, boundary quality, attribution, and
  recency. Total estimates never fall below confirmed usage, unused estimates
  never go negative, and a coherent current or completed window exposes both as
  a subscription-durability estimate. If later logs overrun a stale observation,
  the full value remains a low-confidence lower bound while unused is withheld
  instead of showing a false zero. Unattributed or approximate windows are
  labelled low confidence. Even when local Codex quota series overlap, the
  current period uses the latest real observation for a clearly labelled
  low-confidence blended total/unused estimate; ambiguous completed periods
  stay used-only.
- **Evidence-backed advice loop** — the default-off feature keeps local
  observations, evidence, recommendations, actions, local helpful/not-helpful/
  applied feedback, and guarded comparable-task results in one surface. When
  reliable comparable work is unavailable, it says that the evidence is
  insufficient instead of manufacturing an improvement claim.
- **Exact BYOK preview and explicit send** — aggregate-only is the default.
  Prompt personalization has separate consent. The complete Anthropic or
  OpenAI-compatible request body is prepared once, previewed with its byte count
  and SHA-256, and only the same canonical bytes can be sent after a second user
  click. Claude Code OAuth credentials are never used for generative requests.
- **Versioned local comparison evidence** — sanitized task pairs and frozen
  comparison-result envelopes retain only coarse provider, cohort, metric,
  quality, coverage, and version fields. Prompt text, response text, paths,
  session identifiers, and task bodies have no persistence field.
- **Bounded local advice snooze** — each recommendation can be paused for seven
  days (up to thirty days), moved out of the default summary, and shown again
  on demand or after expiry; ratings and applied feedback remain independent.
- **Thirty-day Codex hourly drill-down** — every populated date in the rolling
  30-day view can expand from the already-indexed sparse date/hour sidecar.
  Clicking a date reads zero JSONL bodies; the 31st day is evicted, and Claude
  and Codex use the configured timezone and shared `HH:00` labels.

### Changed

- **Refreshed release documentation** — all seven README editions now show the
  current Claude Today, Codex overview, collapsed weekly details, and vertical
  sharing studio. Captures use the production renderer with disclosed synthetic
  fixtures; a repeatable capture script keeps screenshot provenance explicit.
- **Shared dashboard system** — Claude and Codex now reuse the same density,
  headings, disclosure controls, chart/table framing, empty states, focus
  treatment, responsive navigation, and light/dark design tokens while keeping
  provider-specific metric labels and meanings. Dashboard figures use the VS
  Code UI font again; monospace remains limited to code and copyable snippets.
- **Preview-first sharing layout** — the combined heatmap now occupies the full
  reading width and Card settings sit directly below it. Weekly period tables
  are collapsed by default so the trend chart remains primary. The sharing
  workspace is enabled by default and one Settings toggle hides all sharing UI.
- **Concise plugin settings** — the verbose local-data inventory and destructive
  privacy-control panel no longer renders inside the dashboard. The authoritative
  inventory, retention boundaries, and clear paths remain in the repository's
  `LOCAL-DATA.md` files.
- **Aligned Codex status bar** — the main Codex item now uses configured-zone
  Today instead of Recent task. Its compact quota percentage means remaining
  allowance; the tooltip and warning colour continue to use observed utilisation
  with Claude's progress bars, thresholds, reset columns, and line wrapping.
- **Chronological month views** — Codex monthly charts and tables render
  oldest-first in every range.
- **Explicit Codex uncached composition** — the Token composition summary now
  surfaces uncached usage (uncached input + output) while retaining the
  non-overlapping uncached-input / cached-input / output stack; reasoning stays
  a disclosed subset of output.
- **System-reminder prompt filtering remains intentional** — framework reminder
  messages are excluded from user-input counts; token and cost totals are unchanged.
- **One AI request boundary** — the former Get AI Advice command and Usage
  Optimizer now enter the same preview, explicit-send, cancellation, strict
  response parsing, and local-state boundary. The optimizer still sends only
  the draft pasted by the user and keeps its copyable result format.
- **Resumable Codex historical work** — first-use and migration work records its
  progress, failure streak, next eligible time, and pause reason. Successful
  work continues without an artificial delay; failure or no progress cannot be
  hot-looped by ordinary refreshes, and restart resumes from a safe checkpoint.
- **Unified resource ownership** — timers, watchers, workers, network requests,
  and backfills expose their creator, stop conditions, and actual disposal to
  lifecycle tests. A bounded first-index exception may finish after focus loss,
  but disable, explicit cancellation, and extension disposal still stop it.
- **Safer Codex rolling totals and reset history** — recent 7/30-day views no
  longer trust an inflated or still-rebuilding period sidecar; they use the
  verified daily aggregate until the configured-zone projection catches up.
  The existing index pass also captures compact quota observations without
  polling, credentials, or a second scanner.

### Fixed

- **One-time v2.3.0 Codex token-semantics migration** — the per-file parser
  state now carries a new semantics version. Existing schema-3 indexes request
  one bounded, resumable rebuild instead of retaining pre-fix request
  attribution indefinitely; completed files survive partial checkpoints.
- **Account-aware quota confidence** — a reset boundary may remain useful for
  deterministic weekly alignment across anonymous Codex epochs, but crossing
  an account/profile fingerprint can no longer erase `account-ambiguous`.
  Current-window total and unused estimates remain available at low confidence.
- **Deterministic scroll debounce test** — continuous-scroll coverage now emits
  one synchronous gesture and advances only the fake clock, removing a race
  between animation frames and the 180 ms persistence timer.
- **Immediate advice-consent revocation** — withdrawing aggregate or prompt
  consent immediately invalidates prepared previews and cancels active advice
  requests, without waiting for local storage. New previews/sends stay blocked
  until all consent writes settle; persistence failures stay closed. Unrelated
  user-draft Optimizer requests are not cancelled. Already transmitted bytes
  cannot be recalled.
- **Claude watcher failures fall back safely** — asynchronous `fs.watch`
  errors (for example, an exhausted watch-handle limit) are now handled after
  registration, close the owned watcher cleanly, and leave normal polling
  active instead of escaping through the Extension Host.
- **Timezone-stable chart date labels** — daily and monthly usage keys no
  longer roll back a day or month when a chart metric changes or a drill-down
  renders in a Webview host/configured timezone west of UTC. Bare monthly keys
  also render as the intended month instead of `Invalid Date`.
- **Configured-zone advice snooze dates** — Advice and Optimizer now format a
  snooze expiry with the selected UI locale and configured timezone instead of
  whichever timezone happens to host the Extension process.
- **Configured-zone rolling ranges** — the Claude provider heatmap now ends on
  today in the configured timezone. Share Card 7-day, 30-day, and yearly scopes,
  plus Usage tracking and AI-advice 7-day/30-day attribution, use exact
  civil-date windows instead of fixed millisecond cutoffs. Claude and Codex
  session range filters now follow those same Today/7-day/30-day date keys.
  Claude session, project, branch, and workflow timestamps also use the
  configured timezone for their clock and Today/Yesterday/year labels.
  Activity near UTC boundaries is no longer omitted or pulled from an adjacent
  local day.
- **Complete Share studio localization** — the active Compare sharing workspace
  now carries complete German, Japanese, Korean, Brazilian Portuguese, and
  Indonesian copy instead of silently falling back to English. A repository
  coverage guard keeps all eight supported locales aligned when copy fields
  change.
- **Hardened Codex thread-title path redaction** — runtime titles now mask POSIX
  absolute paths even when a path is attached directly to a colon or other
  punctuation (for example, `3:/Users/name`), preventing local usernames and
  filesystem locations from reaching dashboard text or screenshots.
- **Claude chart drill-down reload parity** — expanded day-to-hour and
  month-to-day rows now survive a Webview reload, re-request their lazy detail
  data, and retain selected/ARIA state. Chart controls derive their drill-down
  kind from their own tab instead of whichever tab happened to be active while
  the page initialized; an intentional tab switch still clears expansions.
- **Claude rolling-range regression** — Claude's middle dashboard tab now uses
  Today plus the preceding 29 configured-zone calendar dates instead of the
  current calendar month. The Workflows summary now uses the same rolling range,
  classifies runs by their configured-zone start date, and compares against the
  matching 30-day total. The monthly-cost status-bar option remains a calendar
  month, and an empty Today view identifies the latest recent activity date.
- **Reconciled 30-day Codex statistics** — “Last 30 days” is the configured
  timezone's current calendar date plus the preceding 29 dates. The view is
  projected from verified daily aggregates, so Today ≤ Last 30 days ≤ All time,
  daily/monthly/model/effort totals reconcile, and repeated refresh/reindex does
  not accumulate duplicate thread or historical-file usage.
- **Reasoning-effort normalization** — current, legacy, nested, missing, and
  invalid structured variants are normalized without guessing from a model
  name. Non-zero unknown usage is visible with an explanation; zero-value
  unknown rows are omitted.
- **Duplicate share rows fail safely** — identical provider/date rows are
  idempotent, conflicting duplicates block export, and absent dates render as
  zero in the selected range.
- **Smooth Codex dashboard scrolling** — scroll position is persisted once
  after a gesture instead of serializing Webview state on every animation
  frame. Live first-index progress now patches its status text in place rather
  than rebuilding the complete dashboard DOM every 250 ms, so active indexing
  no longer interrupts scrolling or disclosure state.
- **Per-model API-equivalent headlines** — Codex model disclosures now follow
  Claude's visual meaning: the green value is an exact-model API-equivalent
  price with pricing-coverage help. Unknown models remain visibly unpriced, and
  effort disclosures keep their uncached-token value in neutral text.
- **OpenAI reasoning-effort requests** — OpenAI-compatible request bodies now
  send `reasoning_effort` without the unsupported top-level `thinking`
  parameter, fixing [#94](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/issues/94).
  Thanks to [@aaroncvan](https://github.com/aaroncvan) for the report and
  [@Alex668866](https://github.com/Alex668866) for the precise diagnosis.

### Privacy and packaging

- Disabled or unconsented advice adds no timer, watcher, worker, network request,
  log scan, or hidden Webview render relative to v2.3.0. There are no default or
  background AI requests.
- Combined exports contain only title, date range, daily aggregate totals,
  provider labels, and caveats—never accounts, fingerprints, projects, threads,
  paths, prompts, or log content. Local SVG/Markdown needs no account permission.
- Direct GitHub publication remains an explicit, exact-destination action. It
  requests only `public_repo`, verifies a public repository and default branch,
  previews create/overwrite, and stores owner/repository/path only after success.
  Release validation uses mocks and performs no real repository write.
- Dormant migration/experiment modules and internal v2.3.1 review documents are
  explicitly excluded from the VSIX. The human-controlled publish workflow
  stamps package metadata from the reviewed `v2.3.1` release tag.

## [2.3.0] — 2026-08-28

### Fixed

- **Codex Today is now the configured calendar day** — the first Codex tab now
  pairs its day total with exact hourly API-equivalent cost and a separate
  token-composition view. Its additive schema-3 current-day sidecar scans only
  canonical files already known to contain that day, checkpoints and resumes,
  and does not trigger a full-history reindex. Daily and monthly primary trends
  now default to API-equivalent cost while token composition remains separate;
  unknown models stay unpriced and pricing coverage remains visible. Claude and
  Codex time-series charts keep aligned responsive widths, with dense content
  scrolling inside its own keyboard-focusable region.
- **Weekly API-equivalent periods no longer overlap or double-count usage** —
  the newest valid official reset observation anchors one sequence of unique
  `[start, reset)` weekly buckets, so each local usage event contributes to
  exactly one period. A genuinely different quota series with an overlapping,
  non-aligned future reset is treated as a conflict; same-series observations
  remain one low-confidence series rather than creating an additional
  "current" row. Codex usage is persisted in daily slices, so a slice that
  crosses an official intraday reset remains counted once but marks the affected
  period as a boundary approximation and lowers confidence on any full
  allowance estimate. Drifted reset observations are mapped by observation time
  to the corresponding display bucket. This display-only correction does not
  change the index schema or trigger a rebuild. Same-series Codex observations
  can estimate historical as well as current full values from all eligible local
  files; current unused value remains withheld, historical unused value requires
  a full estimate, and genuinely different quota series or missing evidence stays
  used-only.
- **Claude changed-file refreshes no longer reread the full corpus (#87)** —
  the production refresh path now keeps an exact in-memory per-file index,
  reads only a verified append tail, and rebuilds only affected files for
  truncate, replacement, move, and delete events. Cross-file response identity,
  request-ID degradation, content UUID ownership, titles, context, sessions,
  projects, branches, workflows, costliest messages, and all time buckets retain
  the established full-loader results. Dashboard aggregates are materialized
  incrementally, so an unchanged watcher refresh reads zero JSONL bodies and
  performs zero aggregate mutations. A new Extension Host still performs one
  cold in-memory build; normal runtime changes no longer repeat that work.
- **Codex one-time backfills now use high-end hardware** — incomplete indexes
  use an adaptive local pool of up to half the logical CPUs, capped at six
  workers, for independent file passes. One-MiB stream chunks, stage-aware
  lineage reconciliation, one durable write for a small warm append, and
  coarser resumable checkpoints prevent repeated tens-of-megabytes index writes
  from dominating the scan. Once complete, refresh returns to the bounded
  low-power incremental path. Stable duplicate-session ambiguity is now shown
  as an explicit data-quality warning and no longer leaves the page falsely
  labelled as still indexing forever.
- **Codex request-level token attribution** — valid `last_token_usage` snapshots
  now provide the exact input, cached-input, output, and reasoning components;
  their `total_tokens` value remains an active-context measurement rather than
  request usage. A full numeric total-plus-last signature suppresses only a
  replay from the same pseudonymous rate-limit source or an immediately adjacent
  duplicate. Missing last snapshots retain the cumulative lineage high-water
  fallback. Existing schema-3 indexes rebuild once, keep showing indexed
  subtotals during that pass, and never mix the two attribution semantics.
- **Conservative Codex rebuild totals** — schema and lineage migrations no
  longer expose retained legacy aggregates as current usage. Cards, tables,
  projects, sessions, recommendations, and the status bar now use only freshly
  indexed contributions and show an indexed-subtotal notice until coverage
  converges. Stale files remain visible in data-quality reporting. Account
  limits remain last-observed snapshots and are never summed.
- **Profile-scoped Claude quota credentials (#89)** — quota reads and token
  refresh writes now follow explicit `dataDirectory`, then the first valid
  `CLAUDE_CONFIG_DIR`, then `~/.claude`. A selected custom profile without a
  credentials file shows quota as unavailable instead of silently using the
  single global macOS Keychain account, and persisted quota snapshots are
  isolated by profile. Thanks to [@HoangJN](https://github.com/HoangJN) for the
  precise report.
- **Per-model weekly limits are read again** — Anthropic's usage API stopped
  filling in its per-model quota fields, so the weekly Opus figure had silently
  gone blank. The extension now reads whichever per-model weekly cap your plan
  meters and labels it the way Anthropic does, for example "Fable".
- **The quota tooltip follows the reset countdown format** — it always used
  whole units, so on the default decimal setting the same window read "4.5h" in
  the status bar but "4h 29m" in the tooltip. Every row now reads "time left
  (wall clock)" on one line, the 5-hour window included, which previously showed
  no reset time at all.
- **Missing settings translations** — four Brazilian Portuguese entries and one
  Indonesian entry showed English text in the settings panel.

### Added

- **Codex API-equivalent cost summary** — every Codex usage scope now begins
  with a clearly labelled approximate dollar value calculated from currently
  indexed tokens and exact known-model API prices. Unknown models stay unpriced,
  the hover text reports priced-model coverage, and the value is explicitly not
  presented as a bill or subscription charge.
- **Historical weekly allowance value** — Claude and Codex All-time and Compare
  views now calculate historical used API-equivalent value directly from local
  token logs. One valid observed reset anchors unique, non-overlapping weekly
  buckets; without one, usage-only rows use Monday-to-Monday UTC calendar weeks.
  Codex account-wide observations can decorate historical and current buckets;
  reset drift is mapped by observation time, while source ambiguity and boundary
  slices lower confidence. Genuinely conflicting quota series and periods with
  no usable observation remain used-value-only. Current unused value is still
  withheld, while historical unused value is shown only when a full estimate is
  available.
  Current official API prices are applied consistently and each period includes
  model-price coverage. This remains an estimate, not a bill or an official
  subscription price. The panel is enabled by default and can be hidden with
  `showWeeklyEquivalentValue`.
- **Complete Claude quota details** — the tooltip now shows every active
  all-model and model-scoped weekly cap reported by Anthropic, plus used monthly
  credits when available. Model-scoped status-bar display remains opt-in and is
  named dynamically instead of assuming Opus.
- **Codex** — local-only Codex usage views for processed, uncached input +
  output, cached input, input cache-hit rate, output, reasoning, model, effort,
  thread structure, index coverage, quality flags, and last-observed limit
  snapshots.
- **Provider-aware dashboard** — Claude, Codex, and side-by-side Compare
  modes preserve provider-specific semantics; Compare does not sum cost or quota.
- **Immediate Codex entry during backfill** — once an allowed Codex home is
  detected, its provider tab appears before the first index finishes and shows
  exact indexed-file, percentage, and byte progress inside the page. The last
  atomic checkpoint is hydrated before the worker starts, so its full indexed-
  subtotal dashboard remains usable while reconciliation continues; a brand-new
  index adopts its first checkpoint without waiting for the whole pass. Progress
  renders are coalesced so the indicator does not turn backfill into a Webview
  redraw loop. Compare still waits until both providers have real data.
- **Provider-aware Codex dashboard** — the existing Today / Month / All time /
  Sessions / Projects / Content / Settings render functions now accept a
  provider and present the corresponding Codex calendar Today with hourly detail /
  Last 30 days / All time / Sessions / Projects / Recommendations / Settings data.
- **Truthful Codex identities** — root tasks use the latest path-redacted local
  thread title; child rows prefer their own real thread title, then fall back to
  their reported nickname while displaying the parent/root title. If those are
  also missing, localized neutral fallbacks are used. Projects use the Git
  repository name (or a non-Git folder basename). Raw session IDs, repository
  URLs, and full paths remain excluded.
- **Codex detail tables and limits** — source-derived task/project names,
  provider-native token columns, model/range filtering, sortable session and
  project tables, and unexpired named limit windows make high usage traceable
  without inventing Branches, Workflows, cost, or real-time subscription state.
- **Local Codex optimization guidance** — structural signals explain unusually
  high subagent, effort, approval-reviewer, tool-call, and cache overhead without
  inspecting or retaining prompt, response, command, or tool-argument content.
- **Scalable Codex indexing** — a cancellable background worker and persistent
  per-file aggregate index support incremental progress, tail-only append reads,
  resume, and zero unchanged usage-record/rollout JSONL body rereads on warm
  refreshes. Incomplete one-time backfills may use the bounded adaptive local
  file-pass pool; completed indexes do not retain those extra workers. This does
  not include the exact `$CODEX_HOME/session_index.jsonl` title stream performed
  on every refresh.
- **One-pass initial Codex backfill** — the first non-empty index or an
  incomplete legacy migration receives a bounded 64 GiB / 16,384-file-pass
  streaming ceiling, with cancellation and atomic resume checkpoints. The
  ceiling is not an up-front memory allocation. After convergence, automatic
  work returns to 128 MiB / 64 file passes and the always-visible Refresh action
  uses 2 GiB / 512 file passes. Unchanged warm refreshes still read zero
  usage-record JSONL bodies.
- **Codex UI release gate** — production-rendered coverage checks shared-tab
  navigation, settings, charts, sorting, accessibility, responsive overflow,
  stylesheet identity, and the invariant that Codex-rendered classes are a
  subset of classes already emitted by the Claude dashboard.

### Changed

- **`showOpusWeekly` is now `showScopedWeekly`** — the setting no longer names a
  single model, because the API says which model is capped. Your existing choice
  carries over, and it stays opt-in and off by default.
- **The quota tooltip lists every weekly cap** the API reports, each on its own
  row with its own bar, whether or not the status bar is showing it. A per-model
  cap can be the binding one, so it is always one hover away.
- **The status bar nests a per-model cap in the weekly figure** — "wk 9%
  (fable 17%)" with one countdown, rather than repeating the identical reset for
  each cap. A cap that reset on its own schedule would still get its own segment.
- **Caps with nothing to report stay hidden** — a per-model weekly cap appears
  once it has usage against it, so it is absent at the start of a week rather
  than sitting at 0%. The 5-hour and all-models figures always show.
- **Reset times read to the minute** — they were shown truncated to the second,
  so a cap resetting at 16:59:59 displayed as "16:59" while the cap it resets
  alongside displayed "17:00".
- **Quota warns at the same points as the official Claude app.**
  The quota indicator and every bar in its tooltip now turn amber at 75% and red at 90%, instead of 80% and 95%.
  The context-window indicator keeps the earlier 80% and 95% steps.
- **Unified Claude/Codex dashboard shell** — Codex now uses the same
  header/action order, navigation rhythm, summary cards, detail rows, token
  composition, tables, spacing, and responsive behavior as the existing Claude
  dashboard. Usage limits are compact summary cards, recent-task identity is no
  longer followed by a duplicate statistics block, and recommendation
  composition uses the established model-detail layout.
- **Consistent Codex terminology** — user-facing metrics now use Processed,
  Input, Uncached input, Cached input, Output, Reasoning, and Uncached usage
  consistently across all eight supported locales; internal field names and
  persisted setting values remain compatible.
- **Readable Codex Sessions table** — the collapsed view keeps eight useful
  columns at 1280 px, prioritizes Thread and Project, and moves secondary token
  details into an expandable row without duplicating Role.
- **Stable dashboard UI state** — the selected provider, active tab, chart
  metric, table sort, expanded rows, recommendation filters, and page scroll
  position survive a webview reload when still applicable.
- **Generic model-scoped weekly setting** — the earlier `showOpusWeekly` choice
  migrates to `showScopedWeekly`, follows the model name supplied by Anthropic,
  and nests a shared-reset cap into the weekly status-bar segment.
- **One Claude/Codex dashboard render stack** — Codex is now a provider
  switch inside `webview.ts`. It uses the same render functions, HTML shell,
  class names, stylesheet, header/action order, tabs, summary cards, detail
  rows, charts, tables, spacing, and responsive behavior as Claude.
- **Exact-version release announcements** — the default-on notification can be
  disabled, stays quiet on a fresh install, and shows only the content for the
  complete installed version instead of falling back to stale v2.2 notes.
- Repository policy and architecture now define provider-neutral contracts,
  Codex privacy boundaries, eight-locale/seven-README parity, and the real
  OpenAI Codex co-author trailer for Codex-led commits.
- Codex indexing follows observed rollout semantics: child counters start from
  their own zero, repeated metadata preserves lineage, `guardian` sessions are
  approval reviewers, and known non-usage envelopes are not quality failures.
- The shared Settings renderer shows only shared and Codex-effective controls
  when Codex is selected. Codex and its local optimization signals can be
  disabled independently; recommendations remain grounded in the indexed
  30-day structural aggregates and disclose partial coverage.
- Codex period charts now reuse the existing dashboard's Y axis, grid, theme
  colors, horizontal scrolling, and metric-switching behavior.
- **Persistent period indexing** — the compatible `codex-index-v1.json` path now
  persists only sanitized aggregates, promotes exact local day slices in bounded
  resumable batches, and exposes independent 7-day, 30-day, and all-time
  coverage. All-time aggregates remain verified independently of partial period
  slices; exact active/archive copies are deduplicated while ambiguous identities
  remain visible as incomplete coverage.
- Rolling 7-day and 30-day views now use exact event-day slices in the configured
  timezone. Period migration and coverage gaps stay visibly partial instead of
  being presented as complete data.
- **Schema-3 lineage reconciliation** — ordered fingerprints of numeric token
  counters remove only copied parent prefixes across direct, nested, and
  multi-epoch forks and verified active/archive overlaps while preserving
  independent sibling work. Missing parents remain conservatively counted and
  surface a visible quality warning. Legacy indexes rebuild in bounded passes
  instead of retaining inflated totals.

### Fixed

- **Claude response-level token counting** — regression fixtures now lock the
  observed transcript behavior: one response may emit separate `thinking` and
  `text` rows with the same `messageId`, `requestId`, and complete `usage`
  vector, so the extension counts that response once and keeps its largest
  vector rather than summing rows like Claude Code's `stats-cache`. Identity
  degradation is also covered: a matching row that omits `requestId` still
  joins the sole known request, while distinct request IDs stay separate.
- **Shared-dashboard readability** — active tabs remain distinguishable in
  Light+ and Dark+, sortable headers expose their interaction without changing
  the established alignment, and the output segment in composition charts uses
  a fully opaque registered VS Code theme color.
- **Responsive first-pass automation** — when both configured model tiers fail
  or return no usable text, the Issue/PR workflow posts a deterministic,
  provider-neutral fallback instead of exiting without a comment; reruns avoid
  duplicate first-pass replies.
- **Consistent Claude quota reset detail** — tooltip countdowns follow the
  selected format and pair it with the wall-clock reset, while zero-use scoped
  caps stay out of the compact status bar.
- **Codex idle energy and multi-window contention** — Unfocused VS Code windows
  suspend Claude and Codex polling/watchers until focus returns. Complete,
  unchanged Codex indexes now skip aggregate recomputation and disk writes;
  cross-window refreshes share a single index lease, and atomic saves use unique
  temporary files instead of competing for one `.tmp`.
- **Stable rolling-period tests** — Codex index refreshes use an injectable clock
  internally so recent-period coverage remains deterministic without changing
  runtime date or timezone semantics.
- **Codex index self-recovery** — malformed JSON and unsupported persisted index
  schemas are atomically preserved as timestamped `.corrupt-*.json` backups,
  then rebuilt from local usage records instead of leaving Codex stuck in
  an error state. Diagnostics expose only a safe recovery reason, never the
  index path or contents; unrelated filesystem errors still fail closed.
- **Codex fork overcounting** — copied token histories replayed into child
  rollouts no longer inflate provider totals. Counter regressions use
  exact last-request components with partial confidence; only the missing-last
  cumulative fallback uses component-wise high-water containment rather than
  adding reset gaps again.
- **Visible Codex backfill state** — while bounded indexing is still converging,
  Coverage · Quality now warns that current totals are incomplete, shows the
  real indexed-files/total-files progress, and clears the warning automatically
  once base and period coverage are complete.

### Removed

- **Weekly Opus naming retired** — the fixed Opus-specific surface is replaced
  by the generic, API-named `showScopedWeekly` setting. PR #38 and
  [@wheelbarrel00](https://github.com/wheelbarrel00) remain credited for the
  original contribution.

### Privacy

- Codex usage-record discovery is restricted to `sessions/**/*.jsonl` and
  `archived_sessions/**/*.jsonl`. Separately, the extension streams exactly
  `$CODEX_HOME/session_index.jsonl` to map `id` to `thread_name` for truthful
  thread titles; credentials, SQLite databases, browser/keychain state, and
  unknown files remain excluded.
- Absolute filesystem paths embedded in a Codex thread title are replaced with
  `[path]`, and the sanitized title remains memory-only. Usage-record JSONL lines
  are streamed and temporarily parsed only for allowlisted metadata; prompt,
  response, command, and tool-argument fields are not inspected or used for
  analysis and are never retained.
- The persistent index contains machine-salted pseudonymous keys, numeric and
  structural aggregates, and sanitized project, directory, agent, model,
  effort, role, time, and quality metadata. It never persists raw IDs, full
  paths or repository URLs, thread titles, or conversation bodies.

## [2.2.2] — Unreleased

### Fixed

- **Lower multi-window energy use** — Suspend polling and file watchers in
  unfocused VS Code windows, then refresh immediately when the window regains
  focus. This avoids repeating the same local scan in every Extension Host.
- **Quota failure throttling** — Back off repeated quota authentication failures
  for up to one hour, while retrying immediately after Claude credentials
  change.
- **Usage dashboard recovery (#79, fixes #82)** — one oversized non-transcript
  `.jsonl` can no longer abort the earliest-timestamp probe and blank the whole
  dashboard. Thanks [@ptweezy](https://github.com/ptweezy).
- **Opus 5 context window (#81, reported in #84)** — recognise the bare
  `claude-opus-5` model id as a 1M-context model and remove its spurious
  unknown-model pricing diagnostic. Thanks [@e7d](https://github.com/e7d).

## [2.2.1] — 2026-07-18

### Added

- **Bahasa Indonesia (`id`) (#76)** — the extension's eighth UI language covers
  the dashboard, status bar, settings, and AI-advice demo, with a dedicated
  `README-id.md`. Thanks [@projectronic](https://github.com/projectronic).
- **Sessions: all sessions + filters (#73)** — the Sessions tab can show all
  sessions and adds persisted time-range, project, and model filters. Thanks
  [@Carl723000](https://github.com/Carl723000).
- **Reset countdown formats (#75, closes #74)** — quota reset countdowns can use
  decimal, whole-unit, or local clock/date formats. Thanks
  [@projectronic](https://github.com/projectronic).
- **Indonesian timezone presets (#77)** — the timezone picker now includes WIB,
  WITA, and WIT presets. Thanks [@projectronic](https://github.com/projectronic).

### Changed

- **Codex maintenance handoff** — `AGENTS.md` is now the canonical repository
  policy with a Simplified-Chinese review copy. Claude Code and OpenAI Codex
  are credited as development tools, separately from human contributors.

### Fixed

- **High-CPU refresh mitigation (#70)** — polling now always honors the
  configured 30–3600 second `refreshInterval`; file watching is quiet-debounce
  only and adds 60/120/300-second choices. First-timestamp reads stop after the
  first valid timestamp and run with at most eight readers.
- **Date labels (#54, PR #71)** — daily rows on the first of a month remain
  daily labels, while monthly keys no longer shift one month backward in
  negative-UTC zones. Thanks [@YuboZhang](https://github.com/YuboZhang).
- **Automatic first-pass language (#72)** — repository bot replies now default
  to English, using English-first bilingual output only for Chinese authors.
- **Cold-start refresh failures** — an incomplete first scan now clears the
  loading state and shows a localized retry/diagnostic message while preserving
  an existing successful snapshot on later transient failures.

### Diagnostics

- **Anonymous refresh timings** — Show Diagnostic Logs now reports trigger,
  file/change/reuse/removal counts, bytes, parsed lines, watcher/coalescing
  counts, and manifest/read-parse/aggregate-render/total timings. It never logs
  prompts, paths, session IDs, credentials, or raw JSONL lines.

> This is a mitigation pending Linux prerelease validation. Issue #70 remains
> open until the reporter confirms the result; the per-file incremental index
> is tracked separately.

### Security

- Hardened GitHub first-pass automation with truthful per-tier provider attribution,
  one code-owned footer, fail-closed PR diff handling, and bounded base-repository file reads
  with traversal, symlink, hidden-path, and secret-path denial.
- Manual publish retries now require an explicit existing release tag, check out
  and verify its fully qualified `refs/tags/` commit, and can target only the
  registry that needs recovery.

## [2.2.0] — 2026-07-07

### Added

- **`tokenDecimalPlaces`** (default 1, 0–2) — decimals for the *compact* token
  display (`1.2M` / `345.6K`); full integer counts are unaffected.
- **Cache-hit-rate column** in the All-time (monthly) and This-month (daily)
  breakdown tables — and in the expanded per-day / per-hour drill-downs — so the
  cache efficiency is visible per row, not just in the summary card.
- **Token heatmap on the All tab** (opt-in, `showHeatmap`, default off) — a
  GitHub-style yearly token heatmap (Claude orange) at the top of the All tab.
  Inline SVG, so the per-day hover tooltips work in the dashboard. Mainly a
  shareable view of data already shown elsewhere, hence off by default.
- **Export Token Heatmap (GitHub style)** — a command that writes a
  self-contained, GitHub-contribution-style SVG of the trailing year's token
  usage (Claude-orange scale, top-left summary, per-day tooltips, source
  watermark) to a file, with a one-click "copy Markdown embed" — for pasting
  into a GitHub profile README. Pure, unit-tested renderer (`heatmapSvg.ts`).
- **Token-composition drill-down** — clicking a month in the All-time *Token
  composition* chart expands that month's per-day composition (alongside the
  daily chart + table), so you can read the input / output / cache-write /
  cache-read split day by day, not just at the month level.
- **Share-card + heatmap foundations** — tested pure logic (`src/shareCard.ts`,
  `src/heatmap.ts`) for the upcoming Usage Share Card and Monthly token heatmap.

- **Efficiency insights** (opt-in, `showEfficiency`, default off) — starts with a
  **top-10 costliest conversations** panel on the Content tab: expandable rows
  (native disclosure) showing each session's tokens, cache-hit rate, top model
  and project, ranked by cost. (Cost-per-message + realised cache-savings chips
  on Today/projects use the same toggle.)
- **"What's new" prompt after upgrades** — a single, dismissible notification
  the first time you run a new major.minor version, pointing at the dashboard so
  new (including opt-in, default-off) features are discoverable. Shown once per
  version; skipped on a fresh install.
- **Usage Share Card** (opt-in, `enableShareCard`, default off) — a configurable
  one-page SVG you can generate and export/share: pick a range (last 30 days /
  week / month / year / a specific month), a scope (overall / a project / a
  session), which metrics to show, and a **theme** — **Claude Classic** (orange,
  default), **Claude Cream**, **Aurora Dark**, or **Auto**. Self-contained SVG;
  optional GitHub **avatar + name**; deterministic; privacy by construction (no
  prompts/paths/ids). Built on demand; config + preview survive a refresh.
- **Publish Token Heatmap to GitHub** — one-click publish of the heatmap SVG to
  a repo (default: your profile repo) via VS Code's built-in GitHub auth (no
  PAT). Shows a consent modal first.
- **Top-10 costliest *messages*** (opt-in, `showCostliestMessages`, default off,
  Content tab) — ranks single turns by cost; expand for the triggering prompt,
  model, skill, a **cost split** that distinguishes a **cache miss** from a long
  answer, the **cache-hit rate**, and the **time since the last turn** (+ a
  "model switch flushed the cache" / "idle past cache TTL" cause). (Reworked from
  the earlier costliest-*conversations* panel.)
- **Cache warmth estimate** (`showEfficiency`) — infers how long your prompt
  cache stays warm while idle from your own turns (measured **~60 min**, not 5).
- **Efficiency chips** — cost/message, **tokens/message**, realised cache savings
  on Today / month / all-time; a **Cost/msg** column in the projects table.
- **Conversation viewer** (opt-in, `showConversationViewer`, **default on** — it's
  read-only) — a "view" button on the Sessions tab opens a read-only reader for a
  past conversation: your prompts up front, the model's answers rendered from
  Markdown (tables included), with thinking and tool traffic behind toggles. Lets
  you re-read a session to jog your memory *without* loading it back into the
  model's context (unlike resume). Reads local logs only; refreshes each time you
  open it; loads the last 10 rounds.
- **Experimental insights** (opt-in, `showInsights`, default off, Content tab) —
  heuristic estimates from your local logs, labelled as estimates: a **cache-churn
  bill** ($ spent re-writing cache after model switches / idle gaps), **cache
  warmth by model** (how long each model keeps your cache warm), **big one-shot
  turns** (a checkpoint nudge), **your active hours** (a 24-h token sparkline +
  peak window), and **skill ROI** (output tokens returned per $ per skill/plugin).
- **Sessions "Active" column** — estimated hands-on time per session (gaps between
  turns, each idle gap capped at 1.5 h), which is far more meaningful than the raw
  first-to-last span for long-lived sessions. Sortable, with an explanatory tooltip.
- **Live-refresh delay control** (`fileWatchSeconds`: Off / 1 / 2 / 5 / 10 / 20 /
  30 s, default 2 s) replaces the on/off "live file watching" toggle. This only
  re-reads your **local** log files — no API call; the `/usage` quota fetch is
  throttled separately.
- **Chinese share-card units** — the share card uses 万/亿 (萬/億 in zh-TW) and its
  text follows the UI language, so an English card is fully English and a Chinese
  card fully Chinese.

### Changed

- **`enableSessionActions`** (default off) gates the Sessions **resume *and*
  delete** buttons together — both *act* on your Claude Code (reopen / trash a
  log), at odds with the extension being read-only, so they're opt-in as a pair.
  (Replaces the earlier `enableSessionDelete`.)
- **Timezone-aware bucketing** — every Today / day / month / hour total now derives
  its day boundary from the configured IANA zone (empty = system), kept in lockstep
  with the display, so the aggregations agree with each other and with the console;
  an invalid zone falls back to the system zone instead of breaking the dashboard.
- **Cache-write cost by TTL** — when a log carries the cache-creation TTL split, a
  1-hour cache write is priced at 2× base input (vs the 5-minute 1.25×), matching
  Anthropic's billing; logs without the split are unchanged. (PR #62, @zeyutang.)
- **Timezone dropdown = full UTC-offset coverage** — common zones plus every UTC
  offset (grouped Common / UTC offset), each labelled with its current offset;
  IANA identifiers only (no editorialised place names).
- **`dashboardAutoRefresh`** (positive wording, default true) replaces the
  double-negative `pauseDashboardRefresh`; existing values are migrated.
- Repository metadata (`repository` / `bugs` / `homepage`) now points at the
  `ClaudeCodeUsage` organization.

### Fixed

- **Thinking share reads "hidden", not a false 0%,** for models that omit their
  reasoning text (Fable 5 / Opus 4.8 — `"thinking":""` + a signature).
- **Quota reset countdown** in the tooltip now reads `4d 12h` (the compact
  status-bar form keeps `4.5d`); a recently-expired usage-anchored window no
  longer shows a fabricated countdown while idle.
- **Auto-refresh no longer wipes** the generated share card or collapses expanded
  Content rows (reset only on tab switch); the GitHub avatar renders (webview CSP
  now allows `data:` images).
- Message counts exclude api_error retries and the compaction summary line.
- **Timezone is a validated dropdown** — the Timezone setting is now a picker of
  valid IANA zones (`Intl.supportedValuesOf`) instead of free text, so an invalid
  value can't be entered; a guard also rejects any old bad synced value. Fixes a
  crash where a hand-typed zone made `Intl` throw and broke the whole dashboard.
  (#51)
- **German (de-DE) now selectable** — the German translation (contributed by
  @mxzinke) existed in the strings and `SupportedLanguage` but had never been
  added to the `package.json` enum or the settings dropdown, so it couldn't be
  chosen. Exposed it everywhere; verified the translation and fixed two English
  leaks (`error`, popup `currentSession`).
- **pt-BR now selectable** — Brazilian Portuguese (added in 2.1.1) was missing
  from the dashboard's language dropdown (`settings.ts` enum) and the README
  language lists, even though the strings, `package.json` enum and
  `SupportedLanguage` already had it. Wired it through everywhere.
- **Timezone-correct month / day bucketing** — the This-month and All-time
  breakdowns now bucket every record's day *and* month in the configured
  timezone (empty = system). Previously the month boundary was local while the
  day key was UTC, so a record just after local midnight on the 1st showed up
  under the previous month's last day. (`src/dateKeys.ts`, unit-tested.)
- **Breakdown table scroll** — number cells stay on one line, so the compact
  (k/M) view fits the panel with no horizontal scroll while full integer numbers
  overflow and scroll the table only; the chart keeps its own scroll.
- **API-error retries no longer inflate the Messages count** — when a request
  errors, Claude Code retries it and re-logs the same user prompt; an identical
  prompt re-appearing within a short window is now counted once (genuine
  re-sends minutes/hours later still count). (`src/promptDedup.ts`, unit-tested.)
- **Compaction summary no longer counts as a message** — when a session is
  auto-compacted, Claude Code injects the "This session is being continued…"
  summary as a *user* message; it's now excluded from the Messages count (you
  never typed it). Verified on real logs.
- **Cache-write ("input cache miss") bars render again** — in every usage bar
  chart, selecting the cache-write metric showed only the axis and value labels:
  the bar's gradient referenced a `--vscode-charts-pink` colour VS Code doesn't
  define, which made the whole gradient invalid (transparent). Added a fallback.

### Removed

- Dropped the unused `@types/glob` devDependency (clears a vulnerability
  advisory). Thanks @zeyutang (#63).

### Fixed

- **Sonnet 5 context window** — `contextWindowFor()` only recognised the 1M
  window via a "4.6+" pattern (e.g. `sonnet-4-6`), so `claude-sonnet-5` — which
  has no `-4-` segment — fell through to the 200K legacy default. The dashboard
  and status-bar context bar now correctly show a 1M window for Sonnet 5.

## [2.1.1] — Unreleased

### Added

- **Monthly cost in the status bar** — the `statusBarMetric` setting gains a
  new `monthly-cost` option. When selected, the first status-bar item shows the
  current calendar month's total cost ($(calendar) icon) instead of today's
  cost. Hover tooltip mirrors the today tooltip with month-to-date token and
  cost breakdown. (PR #41, @PhisicsLollo0.)
- **Sessions: resume / copy / delete** — each session row can copy its id, copy
  its project path, resume it (in the
  official Claude Code extension, or a terminal for cross-project sessions), or
  delete it (to the trash, after a confirm); plus a Current project / All filter.
  (PR #43, @oxsean.)
- **Quota display options** — `quotaFiveHourOnly` (show only the 5-hour window)
  and `showResetInStatusBar` (append a compact reset countdown) in the ⚙ Settings
  tab. The default stays the clean `5h 6% · wk 1%`; full reset times always live
  in the tooltip. To hide cost, set `statusBarMetric` to `tokens`. (PR #43.)
- **Sturdier quota** — the last `/usage` result is cached to disk and shown
  instantly on startup; on a 429 the fetch backs off instead of hammering the
  endpoint. (PR #43.)
- **Wider dashboard** (up to 1600 px) with indented sub-project rows; status-bar
  setting changes apply without a full dashboard reload. (PR #43.)
- **Brazilian Portuguese (pt-BR)** — adds pt-BR as a seventh interface
  language: status bar, dashboard, settings labels/help and the advice demo
  sample. (PR #48, @henrique-carvalho-dev.)

### Fixed

- **Account switch now refreshes the quota** — switching Claude accounts no
  longer leaves the status bar stuck on the previous account's usage until a
  window reload. The OAuth credentials are re-read on every quota fetch (a
  switched-in account's token is valid, so the old expiry-only re-read never
  noticed it), and the credentials file is watched so the change is picked up
  promptly instead of after a full cache interval. (Keychain-stored credentials
  on macOS update on the next refresh tick.) (PR #47.)
- **Model pricing accuracy** — several models had missing or stale pricing:
  `glm-5.1`, `glm-5.2` (were falling back to glm-4.6 rates), `minimax-m3`
  (used Sonnet default), `mimo-v2.5-pro` (used Sonnet default),
  `kimi-k2.7-code` (input/output correct via family inference, cache wrong),
  `qwen3.5-flash`, `qwen3.5-plus` (used qwen-plus rates),
  `hy3-preview` (used Sonnet default), `step-3.7-flash`, `step-3.5-flash`
  (used Sonnet default). Added correct official/exchange rates for each;
  registered family-inference branches for minimax, mimo, hy3 and step-
  so unknown future models from these providers also get sensible defaults.
  (PR #46, @YuboZhang.)

## [2.1.0] — 2026-06-26

### Added

- **Weekly Opus limit in the status bar** — opt-in `showOpusWeekly` (default
  off) appends `opus:NN%` after the 5h / weekly quota figures, for heavy Opus
  users who want an at-a-glance weekly Opus signal. Merged from
  [PR #38](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/pull/38)
  (@wheelbarrel00); re-applied here on the dashboard-managed settings.
- **Settings in the dashboard** — a new ⚙ Settings tab edits every option in
  place (grouped: General, Status bar, Data & refresh, AI advice & Optimizer),
  applied immediately. To keep VS Code's own Settings UI uncluttered, only
  three settings stay declared there (so they still sync via Settings Sync):
  `language`, `dataDirectory`, `advice.apiKey`. The rest now live in the
  extension's own storage and are managed from the dashboard. A one-time
  migration copies any existing `settings.json` values into the new store on
  first launch, so upgrades keep your configuration. (Setting labels/help are
  English; group headers and chrome are localised in all six languages.)
- **Workflows tab** — one row per multi-agent run: true dynamic-workflow
  runs (wf_ dirs) **and ad-hoc sub-agent batches** (≥2 Task-tool agents in
  one session, tagged "subagents" — what ultracode produces when the
  dynamic-workflow feature isn't engaged, e.g. via proxy routing). Columns:
  start time, name (script-derived or session title), project, **models
  used**, agent count, cost, token split, **cache hit rate** and duration;
  expands to a per-agent breakdown where each agent is labelled by **the
  task it was dispatched** (shared boilerplate hoisted into one pinned row,
  agent rows show only what differs; full text in tooltips). The cache
  hit rate is the headline diagnostic: native-Claude workflows reuse the
  prompt cache across agents (observed ~75%), a provider without cross-agent
  caching shows ~0% — i.e. the same workflow costs disproportionately more.
  A summary strip shows this month's workflow count, cost and cost share.
- **Sub-agent attribution in the loader** — records from `subagents/` logs
  now carry the workflow id, agent id and agent type (from
  `agent-*.meta.json`), resolved from the file path so worktree-isolated
  agents attribute correctly.
- **Thinking share** — estimated thinking-token share per session (new
  sortable Sessions column, ⚠ + `/effort` hint above 60%) and a one-line
  summary on the Today tab. Estimated from text length, like the rest of
  the content analysis.
- **Workflow quota guard** — a dismissible dashboard banner when the
  remaining 5-hour quota drops below `workflowQuotaWarnPercent` (default
  50%, 0 disables): interrupted workflow runs lose their prompt cache and
  re-run ~40% more expensive. The status bar stays untouched.
- **Usage attribution panel** ("What's contributing to your usage?") —
  modelled on the official `/usage` screen but multi-provider and with five
  scopes (Day / Week / Month / per-session / per-project, vs. Day/Week
  officially). Characteristic lines (independent signals, not a breakdown):
  share of usage at >150k context, from 8h+ active sessions, from
  subagent-heavy sessions, from workflow runs, plus the top skill and top
  plugin once they exceed 10%. Tables: Skills, Subagents (by agent type),
  Plugins, Models. Skill shares follow the official methodology — the
  session's usage at/after the skill's invocation counts toward it (shares
  overlap by design); trivial commands like /model and /clear are excluded.
  Full panel in the Content tab; a compact strip (≥5% lines only) on the
  Today tab.

- **AI advice transport** — speaks the **Anthropic** `/v1/messages` shape by
  default (`advice.apiFormat`), with the OpenAI chat-completions shape kept for
  DeepSeek and other compatible proxies. Timeout / retry / curl-fallback
  hardening across both. *(A keyless "subscription" backend — reuse the Claude
  Code OAuth session to call the API with no key — was prototyped and verified
  working via curl, but is NOT shipped: Anthropic returns 403 "Request not
  allowed" for that use of the OAuth token, so it's too fragile/inappropriate
  for a public extension. The transport stays dormant in advisor.ts to
  re-enable if direct calls become permitted.)*
- **AI advice fed with the new signals** — the advice prompt now includes
  the multi-agent runs (per-run cost, agent fan-out, cache hit rate per
  provider), the estimated thinking share and the usage-attribution panel
  (characteristics + top skills/subagents/plugins/models), so the model can
  give targeted advice instead of generic tips. New optional setting
  `claudeCodeUsage.advice.userContext`: free-text background about you/the
  project; when set, the advice ends with a "Personalised for this project"
  section calibrated against it. New `advice.promptWindowDays` (default 30)
  sets how many days of your own prompts and content the analysis samples.
- **AI advice card** at the top of the Content tab — the "Get AI advice"
  button now lives in a labelled card that says, in one line, what gets sent,
  instead of being tucked into the analysis header.
- **Usage Optimizer** (opt-in, `advice.optimizer.enabled`, default off) — a
  card on the Content tab where you paste a rough request and get back ONE
  tightened, paste-ready prompt plus a recommended reasoning effort / thinking
  / model for that task. Three optional lenses: flag ambiguous references,
  condense long pasted material, suggest a style direction. Runs through the
  same backend as AI advice; **only the text you paste is sent** (never your
  files or Claude Code's terminal), behind a one-time consent prompt.
- **Context-window indicator** in the status bar — shows the current
  session's context fill as a percentage (like `/context`), estimated from
  the latest log record (`input + cache read + cache write` tokens vs the
  model's window; `[1m]` long-context variants use 1M). Amber at 80%, red at
  95%. **Experimental, off by default** (`claudeCodeUsage.showContext`) — it can
  only show the input-side total, not `/context`'s category breakdown (those are
  Claude Code internals not on disk). A `~` marks a guessed window size;
  `contextWindowOverride` pins the real size for proxied/custom models. Reads
  the main-thread record (a running sub-agent no longer hijacks it) and stays
  visible across an overnight gap (24 h staleness guard). The tooltip shows a
  quota-style bar + the input-side composition.
  (Built on [PR #31](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/pull/31), @ScherbakovAl.)
- **`claudeCodeUsage.showCost` setting** — hide the status-bar cost item for
  those who only want the quota / context indicators (the dashboard still
  shows all cost figures). (PR #31, @ScherbakovAl.)
- **Authoritative skill / plugin attribution** — the Usage tracking panel now
  weights skills and plugins by the exact usage Claude Code stamps on each line
  (`attributionSkill` / `attributionPlugin`, ≥ CC 2.1) instead of the
  `<command-name>` heuristic, which it keeps only as a fallback for older logs.
- **Workflow main-session orchestration** — each run's drill-down now shows the
  main-thread spend that bracketed it (same session, within the run's window),
  so a native-Claude run whose expensive Opus/Fable orchestration lived in the
  main thread finally shows its true cost and models, not just the cheap
  sub-agent files. Heuristic (timestamp-bracketing, capped to focused windows).
- **Clearer run badges** — "workflow" (a dynamic-workflow run dir) vs
  "subagents (ad-hoc)" (a plain Task-tool fan-out), with a hint that the effort
  level itself is not recorded in the logs.
- **Per-model context-window sizes** in the status-bar context indicator
  (Opus 4.6+/Sonnet 4.6+/Fable 5 = 1M, Haiku/older Claude = 200K, DeepSeek =
  128K), and its tooltip is now a `/context`-style breakdown (fresh input /
  cache read / cache write / free space) with a tightened note. The Today
  "Usage tracking" card now shows only exact cost-weighted shares — the
  text-length thinking estimate was dropped from it (it remains on the
  Sessions tab, marked as an estimate). The Workflows tab gained a note
  explaining that native-Claude ultracode whose orchestration stays in the
  main session shows up in Sessions / Usage tracking rather than as a row.
- **Calibrated content analysis** — the Content tab can now anchor its
  per-category token figures to the *exact* billed totals (`analysis.calibrate`,
  default on): relative shares still come from text length, but the absolute
  numbers are scaled so assistant categories sum to real output tokens and
  user/tool-result categories to real input + cache-write tokens. This corrects
  a large undercount the text-length estimate had on the input side (cache
  creation is invisible to character counts). Sessions' Thinking column gains a
  calibrated "real thinking tokens" figure in its tooltip.

### Changed

- **Header trimmed** — the apple-style auto-refresh toggle moved into the ⚙
  Settings tab (a manual ↻ refresh still appears top-right when auto-refresh is
  paused). Two shortcut buttons remain: ✨ AI advice and ⚙ Settings, each
  jumping to its tab. The gear icon sits on the header button; the tab label
  drops it.
- **Usage Optimizer output is plain text** — the rewritten prompt is now
  returned without Markdown (no bold/headings/backticks/bullets) so it pastes
  cleanly into a terminal. Copy clearer, task-framed help; marked experimental.
- **AI advice + Optimizer cards redesigned** as a cohesive "action card"
  treatment (accent rail + icon badge), distinct from the data panels.

### Fixed

- **"Get AI Usage Advice" hanging or failing with `terminated`** — the
  request now has a 120 s timeout with a clear error, one retry, and a
  fallback to the system `curl` (the same transport of last resort the quota
  client uses); the prompt-sample payload is capped (40 prompts × 1500 chars).
- **Advice prompt samples polluted by agent traffic** — sub-agent logs,
  meta/sidechain lines and agent-framework scaffolding text are no longer
  harvested as "user prompts" for the advice feature.
- **Quota indicator blanked after switching folders in the same window** — the
  curl fallback now pins its working directory to the home dir (an inherited,
  now-invalid cwd made `spawn` fail with ENOENT), and a workspace-folders-change
  listener forces a fresh fetch — so the quota survives a folder switch without
  needing a new window.

## [2.0.2] — 2026-06-09

### Added

- **Claude Fable 5 / Mythos 5** pricing ($10 / $50, cache write $12.50,
  cache read $1 per MTok). Model ids with a `[1m]` long-context suffix are
  now resolved to their base pricing (also fixes proxy configs like
  `deepseek-v4-pro[1m]`).
- **Stacked cost-composition charts** on the Today (hourly), This-Month
  (daily) and All-Time (monthly) views, with a Y-axis and reference lines.
  Each cost bar splits into input / output / cache-write / cache-read; the
  metric switcher still renders single bars for token / message metrics.
- **Sessions tab "Session" column** — the conversation title (the name
  `claude --resume` shows), sortable, so same-project sessions are
  distinguishable.
- Dashboard **auto-refresh toggle** had already landed in 2.0.1; this release
  refines its surrounding behaviour.

### Fixed

- **Quota indicator stale / stuck after reset** — an expired window now shows
  0% (rolled forward to the new period) and is refetched, instead of lingering
  on a stale value or vanishing. Adapted from
  [PR #24](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/pull/24) by
  [@nickearnshaw](https://github.com/nickearnshaw).
- **Quota "only comes back after I restart VS Code"** — an expired in-memory
  OAuth token now triggers a re-read of `~/.claude/.credentials.json` (which
  Claude Code keeps refreshing) before our own refresh; the 429 cool-down was
  cut from 5 minutes to 60 s; and the `/usage` fetch cadence was made gentler
  (60 s active / 120 s idle) so rate-limiting is rare.
- **Usage not showing the first time you open VS Code** — the status bar now
  shows a loading state immediately and the quota fetch is non-blocking, so
  local cost figures appear at once and the quota follows.
  ([#26](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/issues/26))
- **"This project" figure undercounted / disappeared** — per-conversation
  attribution now keys off the session's home project directory instead of the
  per-record working directory (which wanders mid-session), and the figure is
  shown even at $0 instead of vanishing through the day.
- **Message count** now counts messages you actually typed, excluding API
  calls, command echoes (`/model` …) and interruption markers (a session that
  read 106 now reads ~86). Token figures are unchanged.
- **Per-metric chart Y-axis** now updates when switching metric (it was stuck
  on the cost units).
- **Activity-aware refresh** (≈8 s while Claude Code is writing, the user's
  interval when idle) with coalesced triggers, so high-consumption ultracode /
  Fable 5 runs update promptly without starving on rapid sub-agent writes.
- **Sub-agent / workflow log attribution** — records under
  `subagents/workflows/…` resolve to their parent session and real project
  (were fragmenting into `wf_*` / `agent-*` pseudo-entries).
- Drill-down charts: removed a double scrollbar; date labels parse the date
  textually (UTC parsing shifted labels a day in negative-UTC timezones).
- `launch.json` `preLaunchTask` fixed so F5 works in a single-root checkout
  ([PR #22](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/pull/22), @nickearnshaw).

### Docs / project

- Refreshed all language READMEs to v2 (en / zh-TW / ja / ko concise; zh-CN
  full translation); fixed the `CHANGELOG.md` link casing.
- Added `CONTRIBUTING.md`, a PR template, and issue templates; documented
  `cleanupPeriodDays` for history retention
  ([PR #21](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/pull/21), @nickearnshaw).
- Loading-spinner / re-entrancy guard for the webview
  ([PR #20](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/pull/20), @nickearnshaw).
- Updated `CLAUDE.md` to the v2 architecture and release process.

---

## [2.0.1] — 2026-06-03

### Added

- **Dashboard "Auto-refresh" toggle** — iOS-style slider in the header
  pauses automatic webview updates while the status bar continues live.
  The "Refresh Now" button appears when auto-refresh is off. State persists
  via `claudeCodeUsage.pauseDashboardRefresh` setting. Addresses
  issue #17 follow-up (constantly-reloading dashboard during agent work).
- **`claudeCodeUsage.fileWatching` setting** — disables `fs.watch`-based
  real-time refresh for users who prefer the calmer interval-only mode.
- **Diagnostic output channel** — `Claude Code Usage: Show Diagnostic Logs`
  now logs per-refresh stats: files scanned, records kept/replaced/skipped,
  rejection reasons, and per-model record counts with token sums. Useful
  for diagnosing under-reported usage with third-party proxies.

### Fixed

- **Dedup kept the wrong record** (issue #18, reported by @zhaoxiao9302):
  proxies such as mimo / CC Switch write a `tokens=0` placeholder first
  and then a second record with real values sharing the same `messageId`.
  The dedup now keeps whichever record has the higher total token sum
  instead of always keeping the first.
- **DeepSeek pricing wrong** — `deepseek-chat` and `deepseek-reasoner`
  were priced at V4-Flash rates ($0.14/$0.28); corrected to V4-Pro
  ($0.435/$0.87, cache hit $0.003625). Added explicit `deepseek-v4-pro`
  entry. Family fallback now also resolves to Pro tier.
- **Quota indicator hidden in workspaces without local data** — quota is
  account-level; it now refreshes unconditionally and is no longer hidden
  when the workspace has no Claude history or the data directory cannot
  be found.
- **Webview / status bar stuck on "Loading…"** (PR #20, @nickearnshaw):
  added re-entrancy guard so overlapping refresh triggers coalesce instead
  of piling up. Spinner now only shows on cold start (no data yet);
  background refreshes keep the existing dashboard visible.
- **Log timestamps were UTC** — diagnostic output channel now shows the
  user's local time.

### Added (models)

- **Opus 4.8** added to the pricing table (same tier as 4.7/4.6/4.5).

### Changed

- Quota fetch cache: 2 min (v2.0.0) → 120 s (unchanged value, restored
  from an intermediate 30 s that was too chatty).
- Validator relaxed: only `timestamp` and numeric `input_tokens` /
  `output_tokens` are required; secondary fields with unexpected types
  are accepted rather than causing the whole record to be dropped.
- `claudeCodeUsage.advice.apiKey` no longer falls back to the pre-2.0
  flat `adviceApiKey` key (fixes demo-mode never triggering).

### Docs

- README intro replaced with "The Claude Code coach in your status bar"
  positioning (EN + 中文 + ja + ko + zh-TW slogan updated).
- New Troubleshooting entries: missing history (→ `cleanupPeriodDays`),
  token counts lower than provider dashboard (→ sub-agent note).
  Thanks @nickearnshaw (PR #21) for the `cleanupPeriodDays` docs.

### Dev

- `launch.json` `preLaunchTask` fixed so F5 works in a single-root
  checkout (PR #22, @nickearnshaw).

---

## [2.0.0] — 2026-05-26

### Added

#### Pricing accuracy

- **Opus 4.6 / 4.7 / Sonnet 4.5 / Sonnet 4.6 / Haiku 4.5** added to the pricing
  table (verified against the official Anthropic pricing page).
- Reference pricing for common non-Anthropic models that may appear in proxied
  Claude Code setups: **OpenAI** (GPT-5.x, 4.1.x, 4o, o3, o4-mini), **Google
  Gemini** (2.5 Pro/Flash, 2.0 Flash), **DeepSeek** (chat / reasoner /
  v4-flash), **Moonshot Kimi** (K2.5 / K2.6), **Zhipu GLM** (4.5 / 4.6) and
  **Alibaba Qwen** (Max / Plus / Turbo / Long).
- **Family-aware pricing fallback**: unknown model snapshots are now priced
  against the current tier of their detected family (Opus / Sonnet / Haiku /
  GPT / Gemini / DeepSeek / Kimi / GLM / Qwen) instead of always falling back
  to Sonnet 4.
- **Per-model rates** displayed inline in the model breakdown section.
- **`Refresh Model Pricing`** command + button pulls live prices from
  LiteLLM's public dataset as runtime overrides.

#### Quota tracking (real `/usage` data)

- **5-hour and weekly limit utilisation** + reset times fetched via Claude
  Code's own OAuth session at `~/.claude/.credentials.json` →
  `api.anthropic.com/api/oauth/usage`. Zero configuration. *Approach adapted
  from upstream [PR #9](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/pull/9) by
  [@Dobidop](https://github.com/Dobidop).*
- Dedicated, quieter status-bar item shows `5h:N% wk:N%`; warns yellow at
  ≥80%, red at ≥95%.
- Tooltip is a Markdown table with utilisation, reset countdown and weekly
  reset weekday/time.

#### Usage insights

- **Sessions tab** — usage per conversation (one row per `.jsonl` file), with
  project, peak context window, duration and a session-id tooltip. Sortable.
- **Projects tab** — usage aggregated per working directory. Paths that differ
  only in case are merged. Projects are grouped (configurably) by their
  enclosing git repository with sub-folder drill-down. Sortable.
- **Content tab** — estimated breakdown of which conversation content consumes
  tokens (your prompts vs. tool results by tool vs. assistant output /
  thinking), scoped to the last 30 days.
- **Branches tab** — usage aggregated per git branch.
- **Stacked token-composition chart** on the daily / monthly / hourly views,
  with Y-axis and reference lines.
- **Today's hourly chart** now has a Y-axis, two dashed reference lines and a
  value label on every bar; tooltip no longer repeats the hour.
- **Cost composition** in the usage summary: how much of the cost comes from
  input / output / cache-write / cache-read tokens.
- **Cache hit rate** metric in the usage summary.
- **Peak context** column on the Sessions tab, mirroring what `/context`
  reports for a single request.

#### AI advice (opt-in)

- **`Get AI Usage Advice`** command + button. Sends an aggregate summary
  plus a sample of your recent user prompts (or just the aggregates if
  prompts are unavailable) to an OpenAI-compatible chat endpoint
  (DeepSeek V4 Pro by default, `reasoning_effort=max`) and opens the
  optimisation advice as a Markdown document.
- **Scope picker**: overall, or one specific project.
- Output filename is `claude-advice-<scope>-YYYY-MM-DD_HHmm.md`.
- Advice model is instructed to reply in the user's UI language.
- **Demo-mode fallback**: if no API key is configured, the command offers
  a `Preview demo` option that opens a static example of what real advice
  looks like — so users can decide whether to set up a key before
  configuring one. The demo file is filename-marked `…-DEMO-…`, opens
  with a prominent banner ("This file is a static demo, not real advice"
  - 4 enable steps), and the body is **localised per UI language**
  (en / zh-CN / zh-TW / ja / ko / de-DE) so users can judge the feature
  in their own language.

#### Quality-of-life

- **Status-bar tooltip** is now an aligned Markdown table.
- Status bar also shows the **current-session cost** next to today's cost.
- **Compact number format** option (`1.2M` / `345K`).
- **Reading-friendly timestamps** ("Today HH:MM", "Yesterday HH:MM",
  "MM-DD HH:MM", "YYYY-MM-DD").
- **Sortable columns** on Sessions / Projects / Branches tabs.
- **`Refresh Model Pricing`** + `Get AI Usage Advice` commands in the
  Command Palette.

#### Settings (all opt-in)

- `enableContentAnalysis` — toggle the Content tab + analysis pipeline.
- `projectGroupingMode` — `git` (default), `folder` (no fs walk) or `flat`.
- `compactNumbers` — toggle `1.2M`/`345K` formatting.
- `usageLimitTracking` — enable/disable the OAuth quota indicator.
- `adviceApiKey` / `adviceApiUrl` / `adviceModel` / `adviceReasoningEffort` —
  AI advice configuration.

### Changed

- **`advice.apiKey` is no longer back-compat read from the pre-2.0
  `adviceApiKey` flat key.** Other `advice.*` config still falls back so
  URL / model / effort survive the rename. Reason: with the apiKey
  fallback, clearing the *new* key in Settings did not actually disable
  the feature (the old key kept it alive silently and the demo-mode
  fallback never triggered). Migration: if you set `adviceApiKey`
  before 2.0, re-paste it under **`claudeCodeUsage.advice.apiKey`**.
- **OAuth usage API calls now go through the system `curl` binary** instead
  of Node's `fetch` / `https`. Reason: Anthropic's edge now rejects
  requests whose TLS ClientHello (JA3/JA4) does not match a real CLI
  client — Node's openssl handshake gets `403 "Request not allowed"` from
  both the usage and token-refresh endpoints, while the same bearer token
  works fine through `curl`. `curl.exe` ships with Windows 10+ (2018) and
  is universally available on macOS / Linux, so this is portable. If
  `curl` is missing the quota indicator just stays hidden, like before.

### Fixed

- **Opus 4.5** 5-minute cache-write rate: was `$6.00 / MTok`, corrected to
  `$6.25 / MTok` (= 1.25× the input rate).
- **Haiku 3.5** 5-minute cache-write rate: was `$1.60 / MTok` (that's the
  1-hour rate), corrected to `$1.00 / MTok`.
- `claudeCodeUsage.decimalPlaces` setting was ignored by `formatCurrency` —
  now respected throughout the UI.
- Cache metrics renamed to **"Input Cache (Miss/Hit)"** for clarity.
- **Hard-coded Traditional Chinese strings** in the drill-down views
  (`renderHourlyData`, `renderDailyData`, `renderDailyChart`) replaced with
  proper i18n — non-zh-TW users no longer see Chinese in the daily/hourly
  detail panels. Affected closing upstream **PR #8** in spirit.
- **Light theme tab visibility**: tab labels inherited a white foreground
  on light themes and became unreadable. Fixed by setting an explicit
  `color: var(--vscode-foreground)` on `.tab`. **Closes upstream #11.**
- All `toLocaleString` / `toLocaleDateString` calls now pass the user's
  selected locale explicitly, so thousands-separators and date order match
  the UI language (German `.`, English `,`, etc.). Aligned with upstream
  **PR #8**'s locale-aware approach.

### Personalisation

- `enableContentAnalysis` (default true) — toggle the Content tab + analysis pipeline.
- `projectGroupingMode` — `git` (default), `folder` (no fs walk) or `flat`.
- `timezone` — IANA timezone name for date display (e.g. `Asia/Hong_Kong`,
  `UTC`). Useful inside sandboxes / devcontainers whose system timezone
  doesn't match the user's actual zone. **Closes upstream #10.**
- `compactNumbers` — toggle `1.2M`/`345K` formatting.
- `usageLimitTracking` — enable/disable the OAuth quota indicator.
- `adviceApiKey` / `adviceApiUrl` / `adviceModel` / `adviceReasoningEffort` —
  AI advice configuration.

### Issues closed by this release

- **#7** Phantom `ccusageIntegration.js` in published `.vsix` — this release
  is built from clean source; the file does not exist. `.claude/**` and
  `.github/**` added to `.vscodeignore` as a belt-and-braces measure.
- **#10** Preferred timezone configuration — see `timezone` setting above.
- **#11** Display anomaly under light theme — fixed.
- **#13** "Feature request: % used" — fulfilled by the real OAuth quota
  indicator described above.

### Performance & stability

- **Idle-aware refresh**: when no log file has changed since the last load,
  the refresh skips the recompute and only updates the (independent) quota
  indicator. Idle ticks now do near-zero work.
- **Non-blocking refresh**: the loader yields to the event loop every 25
  files so a large history no longer freezes the extension host (and the
  Claude Code extension that shares it).
- Refresh uses an `mtime`-based check instead of a fixed 1-minute cache age.

### Acknowledgements

Based on [`ClaudeCodeUsage/ClaudeCodeUsage`](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage)
MIT-licensed. Significant inspiration / patches from upstream
PRs:

- [#9](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/pull/9) — Real 5-hour and
  weekly usage limit tracking via the Anthropic OAuth API, by
  [@Dobidop](https://github.com/Dobidop). The OAuth approach in this fork is
  adapted from that PR.

Many code changes in this fork were drafted with assistance from
[Claude Code](https://claude.com/claude-code) (commits credit
`Co-Authored-By: Claude <noreply@anthropic.com>`).

---

## Pre-2.0 history (upstream 1.0.x)

Released under [`ClaudeCodeUsage/ClaudeCodeUsage`](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage)
before the 2.0 fork.

## [1.0.8] — 2025-11-28

- Converted all code comments from Traditional Chinese to English.
- Improved code internationalisation standards.
- Pricing: added Opus 4.5 / Haiku 4.5 rates (thanks to
  [@mxzinke](https://github.com/mxzinke)).
- Added German (de-DE) translation support (thanks to
  [@mxzinke](https://github.com/mxzinke)).

## [1.0.7] — 2025-11-28

- Multilingual translation support for hourly usage labels.
- Removed hardcoded Chinese text from code; replaced with i18n
  translation system.

## [1.0.6] — 2025-08-10

- Added support for Claude Opus 4.1 model pricing
  (`claude-opus-4-1-20250805` / `claude-opus-4-1`).
- Pricing matches Opus 4 ($15 / $75 per MTok).

## [1.0.5] — 2025-01

- Hourly usage statistics and visualisation.
- Dashboard hourly breakdown.

## [1.0.4] — 2025-01

- All-time data calculation.
- "All Time" translations across supported languages.

## [1.0.3] — 2025-01

- GitHub repository URL migration.
- README image-link fixes.

## [1.0.0] — 2025-01

- Initial complete release.
- Status-bar usage monitoring.
- Multi-language support (en / zh-TW / zh-CN / ja / ko).
- Analytics dashboard with charts and tables.
- Theme integration and responsive design.
