# Claude Code Usage

🌐 **Language**: [🏠 Main](README.md) | **English** | [Deutsch](README-de-DE.md) | [繁體中文](README-zh-TW.md) | [简体中文](README-zh-CN.md) | [日本語](README-ja.md) | [한국어](README-ko.md) | [Português (Brasil)](README-pt-BR.md) | [Bahasa Indonesia](README-id.md) | [Türkçe](README-tr.md) | [Français](README-fr.md)

---

**Track Claude Code and OpenAI Codex token usage and quota locally in VS Code.**
Open the dashboard from the status bar to explore cache, models, sessions,
projects, and optional advice. [Install from the VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=growthjack.claude-code-usage).
This is not a billing tool: Claude costs and Codex API-equivalent values are estimates.

> **What it is:** a VS Code status-bar monitor that reads local Claude Code and Codex usage logs, shows provider-appropriate token and quota views, and offers optional advice for reducing avoidable overhead.
>
> **What it is _not_:** a billing tool. Claude costs and Codex API-equivalent values are estimates, not subscription charges or invoices. Refer to the relevant provider account for billing truth.

> Screenshots include English and Simplified Chinese. See the [main README](README.md) for the full feature reference.

## Visualization and quota updates

- Claude and Codex achievement pages share a clearer layout. Artwork keeps its full size with rank ornaments around its edges; sharing cards put artwork first with centered badge rows, preserving award eligibility.
- Projects groups the selected 30/90-day range, indexed Token subtotal and coverage above aligned legends and charts. Recent dates appear first and your scroll position is remembered. Day/week/month views, project filters and unknown/zero/partial distinctions remain available.
- Amount sharing offers an optional compact layout; standard remains the default. Each provider’s amount is shown separately. Changed settings require a new accepted preview, and saved SVG bytes are read back and checked against that preview.
- Seven-day volume and provider amount achievements use completed rolling seven-civil-day windows. Existing awards keep their original records and are labelled as legacy rules; missing evidence does not invent dates. Actual quota reset cycles remain unchanged.
- Codex includes GPT-6.3 Astra in API-equivalent achievement totals and costs by reasoning effort. Earned badges keep their original price reference.
- Analysis for Claude, Codex and Antigravity starts with key figures for the selected dates, followed by observations, evidence and advice. Optional output-per-elapsed-hour and observed-usage-change diagnostics remain off by default; partial coverage stays visible. Hourly output is not generation TPS, and changes do not establish causes.
- Codex can show input, output and cache usage together with optional `codex.statusBarUsageFormat`; empty keeps the current metric. See [format details](CHANGELOG.md).
- Claude quota token refresh uses the current OAuth endpoint and saves rotated credentials. See [local data](LOCAL-DATA.md).

These updates preserve local usage processing. Claude quota lookup uses its existing OAuth refresh flow. See [local data and clearing](LOCAL-DATA.md).

## Screenshots

### Status bar

![Status bar](images/v2-status-bar-en.png)

Hover the quota indicator for a breakdown:

![Quota tooltip](images/v2-quota-en.png)

### Dashboard

![Dashboard](images/v2-dashboard-en.png)

### v2.3 Codex and Compare

![Claude Today, Simplified Chinese, dark theme](images/v2.3.1/claude-today-zh-CN-dark.png)

![Codex overview, Simplified Chinese, dark theme](images/v2.3.1/codex-overview-zh-CN-dark.png)

![Codex weekly allowance estimate, English, dark theme](images/v2.3.1/codex-weekly-estimate-en-dark.png)

![Combined Claude and Codex heatmap, English, light theme](images/v2.3.1/compare-heatmap-en-light.png)

![Project activity matrix, English, dark theme](images/v2.3.2/project-activity-matrix-en-dark.png)

These five v2.3 captures use the production renderer, synthetic fixtures, and VS Code Light+/Dark+ theme variables—not personal usage or billing evidence. Native VSIX installation is checked separately.

- Codex shows **Today token usage** and separate **remaining quota**: 36% used means `wk 64%`. Hover shows utilisation bars, resets, and wrapped notes. Quota is last-observed local evidence, not a live balance.
- Period details start collapsed; sharing settings sit below the preview. Sharing is on by default with an off switch and quantile, logarithmic, or linear intensity.
- CLI calls count only when persistent sessions leave usage-bearing logs. Non-persisted calls cannot be backfilled; Today and Last 30 days use the configured timezone.
- Projects adds a Token-only 30/90-day project × day heatmap and stacked daily trend for both providers, with exact tooltips, explicit coverage, bounded rows, and an Other-projects tail.

## Features

- **Status bar** — today's cost, current-session cost, and real 5-hour / weekly quota (`5h:N% wk:N%`) read from Claude Code's own OAuth session. Zero configuration.
- **Quota format** — choose Built-in (default), 5-hour only, or Weekly only in ⚙ Settings; Custom reveals the optional template field.
- **Dashboard tabs** — Today / Last 30 Days / All Time, plus **Sessions / Projects / Content / Branches**, all sortable.
- **Stacked cost-composition charts** with a Y-axis and reference lines — see at a glance how much of each day / month went to input, output, cache-write and cache-read.
- **Insights** — estimates which content consumes your tokens (your prompts vs. tool results vs. assistant output / thinking).
- **AI advice** (opt-in) — starts with local evidence and explainable actions. Optional BYOK personalisation defaults to aggregates only; prompt samples require separate consent. The exact full request is previewed before a separate Send action, and helpful / not-helpful / applied feedback stays local. Recommendations can be snoozed for a bounded period and return after expiry or on demand.
  Withdrawing advice consent immediately invalidates previews and cancels active advice requests; already transmitted bytes cannot be recalled.
- **Multi-vendor pricing** — Opus 4.x / Sonnet 4.x / Haiku 4.5 verified against Anthropic's public pricing; reference rates for OpenAI / Gemini / DeepSeek / Kimi / GLM / Qwen with family-aware fallback. `Refresh Token Pricing` pulls live LiteLLM data.
- **Personalisation** — language, timezone, decimal places, compact numbers, project grouping, dashboard auto-refresh toggle.

## What's new in v2.6

- **Budgets and exports** — set daily or monthly budgets, opt into alerts, back up settings, and export CSV/JSON covering all indexed sessions in the selected range across Claude, Codex, and Antigravity (keeping qualified Codex model aliases). Compare separates per-provider estimates. Codex supports GPT-6.3 Astra and qualified `customModelPricing` overrides; Antigravity supports Gemini Helium for estimates and achievements while keeping prior badge price books.
- **Indexing and analysis** — a background worker keeps a compressed incremental Claude index with lower memory and disk I/O and idle cleanup. Inspect thinking tokens, cache lifetimes, effort, and subagents when logged. Codex and Antigravity share Claude’s Analysis layout using only each provider’s local metrics.
- **Achievements and quota** — discover Antigravity, cross-provider, and Claude work-style achievements, with local Antigravity history included in recalibration. Add `{5h.eta}` to Claude’s status format for estimated time to 5-hour quota exhaustion, expand the forecast under usage, and view short period/coverage labels on weekly estimates.
- **Status bar and sidebar** — enable hover quick actions, a provider summary, or the Usage Companion sidebar. Show any two or all three enabled providers in the status bar (such as Codex + Antigravity) with weekly/5-hour quota used or each provider’s usage metric; Auto stays the default.
- **Dates and sharing** — pick a shared date range above the data. Compare appears before sharing tools with local SVG and PNG export. Shared heatmaps label the priced subtotal when rates are missing, without dashed cell outlines.
- **Drill-down and Settings** — jump from date, model, project, or branch into Sessions and open Claude transcripts in a drawer. Search Settings, preview status formats, edit model prices (including Codex aliases), and copy a sanitized setup summary. Antigravity marks inferred single-folder projects.

See the [changelog](CHANGELOG.md) and [local data and privacy](LOCAL-DATA.md).

## Project activity and reviews

### Project history

In **Workspaces → Projects**, open a project's history or run **Claude Code Usage: Project history** in VS Code. Pick a date range, expand an active day and open a session summary. Escape returns to the same day. The first and latest dates cover locally indexed records. Antigravity project matches are inferred. If a Codex repository is listed separately, choose it in the history panel. Git is optional.

The buttons show how many milestones and active days fall in the selected range. Jump to a date or to the latest activity in that range. When some session links are missing, only the linked subset is listed and the total stays unknown. A restored Claude folder hint alone cannot establish project activity.

### Project activity in Timeline

On VS Code 1.145 or later with the stable Timeline API, run **Toggle Project AI Activity in Timeline** in the Command Palette. Activity starts hidden, applies only to this window and turns off on reload.

Right-click a local workspace root in Explorer and choose **Open Timeline**, or choose **Pin Workspace Timeline** from the Timeline menu. Select a day to list that checkout’s sessions. Press **Enter** on a session to view its local usage summary for that day. Choose **Back to sessions** to return to the list. Conversations stay closed. A day appears only with an indexed session and a recorded activity time. Root numbers distinguish folders with the same name. See [coverage and privacy](LOCAL-DATA.md).

### Annual Review

Run **Annual Review** from the Command Palette. With sharing enabled, the
same button appears in **Share & compare** for multiple tools or under
**Overview → All Time** for one tool.

Choose a year and browse or skip stories about your activity and model
families. The current year runs through today in your configured time zone.
Open a month to see active dates and how many tools were recorded each day.
Each day counts once across tools. Daily records cannot show concurrency.

Switch between **3 visual themes** (*Obsidian Telemetry*, *Editorial Paper*, *Aurora Bento*)
and **4 layouts** — **Full Profile** (default; can include usage metrics, allowlisted model labels, peak dates, and labelled API-equivalent estimates), **Engineering** (hides monetary spend),
**GitHub Banner** (16:9 with a 52-week mini heatmap), and strict **Anonymous** mode (counts only, with optional tied peak month names) —
then save or copy a local 2× PNG, save an SVG, or copy layout-matched README Markdown. Every card is
generated locally and never uploaded.
[What the card contains](LOCAL-DATA.md#annual-review)

### Release Recap and Credits

In a trusted local workspace, run **Release Recap and Credits** from the Command Palette.
Choose a repository root and two Git tags. The recap shows new commits and days with
commits separately from days with recorded AI use on the project. AI activity counts only
calendar days fully covered by the selected time interval. These records cannot establish authorship.

Read the credits at your own pace or play and pause them. Review the
[anonymous preview](LOCAL-DATA.md#release-recap-and-credits) before copying Markdown
for a GitHub Release or saving a static SVG card. Nothing is uploaded.

## What's new in v2.5

<details>
<summary>v2.5 · local achievements, quota pace, and compressed history</summary>

- **Local achievements** — browse earned badges, progress and next goals. Enabled by default;
  turn off Local achievements in Settings (`enableAchievements`). Dates reflect retained
  logs, not complete account history; manual calibration refreshes supported dates.
- **Achievement sharing cards** — choose earned badges, preview the card and explicitly
  export it as a local SVG. No GitHub sign-in or automatic upload.
- **Heatmap sharing** — choose Claude, Codex or Both, with Tokens or optional API-equivalent
  amounts. Amounts are estimates, not bills; provider amounts stay separate.
- **Weekly quota pace** — an optional, default-off forecast based on existing weekly quota
  observations. It needs fresh, trusted data; forecasting is unavailable for current Codex logs.
- **Compressed Codex history** — read `.jsonl.zst` locally alongside `.jsonl`, without
  modifying source logs, saving decompressed copies or counting the same history twice.

See the [changelog](CHANGELOG.md) and [local data and privacy](LOCAL-DATA.md)
for date coverage, export, storage and quota limits.

</details>

## Antigravity (Beta)

- **Read-only local transcript indexing** — discovers `~/.gemini/antigravity/brain/*/.system_generated/logs/transcript.jsonl` and `~/.gemini/antigravity-cli/brain/*/.system_generated/logs/transcript.jsonl` (or `antigravity.dataDirectory`), storing only incremental derived offsets in extension storage without touching Antigravity's SQLite state.
- **Opt-in official `agy` quota** — disabled by default (`antigravity.quota.enabled`). When enabled, runs local `agy -p /usage --output-format json` read-only with cooldown caching to render pool quotas and Weekly Equivalent Value (with overage exclusion).
- **Built-in & custom model pricing** — includes Google Standard rates for Gemini Helium (`gemini-helium`, including `low`/`medium`/`high`/`xhigh` variants) alongside existing Gemini models and the December 2026 Google achievement reference (retaining earlier awards); configure optional `customModelPricing` JSON to supply rates for additional models, while unpriced models remain marked Unpriced (`—`) instead of guessing.
- **Three-provider Share & Compare** — includes `Antigravity (Beta)` and `Compare` navigation tabs plus 3-provider heatmap sharing (`claude`, `codex`, `antigravity`, `both`, `all`). See [local data and privacy](LOCAL-DATA.md).

## What's new in v2.4

<details>
<summary>v2.4: status bar, smoother scrolling, and one sharing workspace</summary>

- **Bounded pricing diagnostics** — unknown-model warnings are deduplicated
  and capped per Extension Host lifetime, addressing the warning flood in
  [#122](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/issues/122).
  Already-expired analysis files
  keep their empty contribution without disrupting live-tail refreshes.
- **Current model prices** — dedicated Standard/cache rates for Opus 5.5,
  Sonnet 5.5, GPT-6.1 Sol, GPT-6 Sol and GPT-6 Luna. Unknown Codex IDs remain
  unpriced; fallback estimates do not become exact-price coverage.
- **Defensive refreshes** — malformed model metadata cannot abort a whole index
  or mutate shared prototypes. Aggregate buckets are copied once per update;
  worker results and manual price refreshes have explicit capacity limits.
- **Quieter updates and recovery** — auto-refresh pause applies to both pages,
  not background collection or the status bar. Manual refresh still works;
  failures retain verified data, and backfill/retry phases are clearly labelled.
  Completed Codex history stays quiet during normal appends/new files; identity
  ambiguity remains a quality warning, not a repeating backfill attempt.
  Unchanged hidden panels and weekly aggregates reuse bounded caches.
- **Exact previews and safe settings** — AI previews include the endpoint,
  protocol and model without silently changing providers. Share Card export
  writes the accepted SVG; edited controls require a new preview. Default reset
  preserves the API key, and Codex directory recovery stays visible on both pages.
- **Large-history refreshes** — unchanged Content attribution is cached while AI
  controls stay live. Display settings reuse completed index work, and old index
  results cannot overwrite refreshed prices.
  Today attribution is cached by calendar day: unchanged minute-spaced polls
  update countdowns without rescanning the full history within the hour. The
  hourly hidden-panel refresh still recomputes Content attribution once.
- **Upgrade safety** — unchanged polls keep accepted previews; changing Claude
  directories clears old data even while updates are paused. Existing API keys
  without an explicit protocol keep the prior Anthropic format. If preview
  reports a mismatch, select the intended format and URL in Settings and preview
  again before sending. New installs use the matching OpenAI-compatible default.
- **Codex status and scrolling** — today's processed tokens are the default
  compact metric, while weekly quota shows remaining capacity. Live panel
  updates briefly defer during scrolling, with a bounded delay.
- **One preview-first sharing workspace** — a full-width export preview now
  comes first, with controls below it and one presentation selector for the
  **Combined activity heatmap**, **Claude Share Card**, and **Claude token
  heatmap**. The combined presentation requires real data from both providers;
  both legacy presentations remain Claude-only.
- **Compatibility without duplicate panels** — `exportShareCard`,
  `exportHeatmap`, and `publishHeatmapToGitHub` remain available and open the
  matching presentation. `enableShareCard` is still the single visible sharing
  switch and defaults to on; retired `showHeatmap` state remains only for one
  release of compatibility and bounded clearing.
- **Strict local-artifact and provider boundaries** — selecting, previewing,
  and local SVG/Markdown export use materialized aggregates only and make no
  network request, GitHub sign-in, or profile/avatar/name lookup. Only the
  separate Claude-heatmap **Publish to GitHub** action can connect; it remains
  public-repository-only and confirms the exact target and create/overwrite
  action before writing. Combined activity does not claim billing,
  productivity, capability, or provider equivalence.

![v2.4 combined sharing workspace, light theme](images/v2.4.0/compare-sharing-en-light.png)

Production renderer, synthetic usage and VS Code theme variables; not an
installed-VSIX or real-account screenshot.

</details>

## What's new in v2.3

The v2.3 series added Codex tracking, provider-aware comparisons, honest
token accounting, weekly estimates, and month → day → hour drill-down.
For patch-level detail, see [CHANGELOG.md](CHANGELOG.md).

<details>
<summary>Read the v2.3 technical details</summary>

### Models and accounting

- **Refined throughout the v2.3 line** — GPT-6 Astra and Fable 5.1 model
  metadata, optional AWS Bedrock pricing, a fixed-reference display-currency
  selector, a Token-only 30/90-day project activity matrix, complete
  month/day/hour drill-downs, state-preserving refresh, accessible charts, and
  lower watcher/title-index overhead. Patch-level
  details stay in the changelog and GitHub Releases.
- Codex usage records are discovered only from `sessions/**/*.jsonl` and `archived_sessions/**/*.jsonl`; credential, database, and unknown files remain excluded. Separately, the extension streams exactly `$CODEX_HOME/session_index.jsonl` to map `id` to `thread_name` for truthful thread titles. Absolute paths are redacted and titles remain memory-only. Usage-record JSONL lines are streamed and temporarily parsed only to extract allowlisted usage and structural metadata; prompt, response, command, and tool-argument fields are not inspected or used for analysis, and are never retained or persisted.
- **Processed** means input + output, **uncached usage** means uncached input + output, **cached input** remains a subset of input, and reasoning remains a subset of output. The overview also shows input cache hit rate as cached input / input. Codex billing cost is not shown. Its first summary card is a clearly labelled API-equivalent cost estimate for the selected scope, and the All-time view shows the weekly trend on the same pricing basis; Claude / Codex / Compare keep each provider's accounting separate.
- Codex **Today** means the current calendar day in the configured timezone. It adds exact hourly API-equivalent cost beside a separate token-composition view; daily and monthly primary charts also default to API-equivalent cost while token composition stays separately visible. Only exact known-model prices contribute, so unknown models remain unpriced and pricing coverage stays visible. The additive, schema-3-compatible hourly sidecar keeps sparse buckets for the rolling last 30 days, is checkpointed and resumable, evicts day 31, and serves date expansion without reading JSONL on click. Codex monthly charts and tables list months oldest-first.
- Request-level attribution prefers valid `last_token_usage` components; its `total_tokens` is active-context size, not request usage. A full numeric total-plus-last signature suppresses only proven replay from the same pseudonymous rate-limit source or an immediately adjacent duplicate. Missing last snapshots fall back to cumulative lineage high-water. Upgrading triggers one automatic reindex, while the indexed subtotal remains visible throughout the pass.
- Claude and Codex All-time / Compare views calculate historical used equivalents directly from local token logs. The newest valid official reset observation anchors one sequence of unique, non-overlapping weekly periods, so each usage event is counted once; without a usable observation, usage-only rows fall back to Monday-to-Monday UTC calendar weeks. A genuinely different quota series with an overlapping, non-aligned future reset is a conflict; same-series observations remain one series and may be shown as a low-confidence approximation. It cannot create another current period, and period ranges are shown separately from reset times. Codex usage is stored in daily slices, and an account-wide `codex` observation may decorate both historical and current buckets. If an observed reset drifts from the seven-day grid, the sample is mapped to the display period containing its observation time; file-source uncertainty, reset drift, and daily boundary crossings lower confidence and are labelled approximate. File keys are not account identities, so eligible local files in one home are included together. If local quota series overlap, the current period uses the latest real observation for a low-confidence blended estimate; ambiguous completed periods, or periods without a usable observation, stay used-only rather than inventing an account split. Any coherent observed window—including the current one—can show total and unused durability estimates; attribution or boundary uncertainty lowers confidence instead of silently replacing the values with dashes. This display rule does not change the index schema or trigger a rebuild. Current official API rates are applied consistently across history. This is a proxy, not a bill, official balance, or official subscription price. The panel is enabled by default and can be hidden in Settings with `showWeeklyEquivalentValue`. Claude records profile-scoped quota observations from this release onward.
- Switching to Codex keeps the established Today / Last 30 days / All time / Sessions / Projects / Content / Settings structure, relabelled where Codex semantics differ. Both providers use the same render functions, HTML classes, charts, tables, spacing, and responsive rules; their time-series charts stay width-aligned while dense content scrolls inside its own region. Codex recommendations use indexed 30-day structural evidence.
- Root tasks use the latest real thread title after path redaction. Child rows prefer their own real thread title; when it is missing, they use the reported nickname and display the parent/root title; if those are also missing, they receive a localized neutral fallback. Project names use the Git repository name, or the directory basename outside Git. The extension does not invent Branches or Workflows that cannot be measured reliably.
- Rolling 7-day and 30-day values use exact event-day slices in the configured timezone. During an incomplete migration or rebuild, every Codex card, table, project, session, recommendation, and status value is visibly an **indexed subtotal**; unverified legacy totals are excluded. Once a Codex home is detected, its provider tab appears immediately; the page shows exact indexed-file, percentage, and byte progress during the first build, while Compare waits until both providers have real data. After the first atomic checkpoint, the complete subtotal dashboard stays usable while indexing continues; progress never replaces its cards or tables. A selected Codex home is account-agnostic, so logs left by multiple sign-ins in that same home are combined. Local logs expose no reliable account identity, so limit cards remain **last-observed** and are never summed.
- Each recommendation presents an observation, readable evidence, and a conditional action only when the indexed 30-day structural aggregates support it; no evidence means no generic advice.
- The persistent index stores machine-salted pseudonymous keys; numeric and structural aggregates; and sanitized project, directory, agent, model, effort, role, time, and quality metadata. It never stores raw IDs, full paths or repository URLs, thread titles, or conversation bodies.
- The shared Settings tab shows only common and Codex-effective controls when Codex is selected. Codex collection and local Codex recommendations can be disabled independently; the background watcher delay is configurable (30 seconds by default, with Off and longer intervals available). A first-time index or incomplete legacy migration gets one bounded 64 GiB / 16,384-file-pass streaming ceiling; it does not reserve that amount of memory and remains cancellable and resumable. After convergence, background work returns to 128 MiB / 64 file passes and the always-visible Refresh action uses 2 GiB / 512 file passes. Unchanged warm refreshes still read zero usage-record JSONL body bytes.

</details>

## Install

Search for **`Claude Code Usage`** in the Extensions view (`Ctrl+Shift+X`), or:

```
ext install GrowthJack.claude-code-usage
```

Also on the [Open VSX Registry](https://open-vsx.org/extension/GrowthJack/claude-code-usage) for Cursor / Windsurf.

## Configuration

Use **Export settings** and **Import settings** in the dashboard Settings tab to move portable preferences as a JSON file. Credentials, local paths, free text, and usage data stay on the original installation.

Select `tr` for Turkish or keep `auto` to follow VS Code. The Common timezone list includes **(UTC+03:00) İstanbul** (`Europe/Istanbul`).

Open the dashboard's ⚙ Settings tab for most options, including the BYOK API
key, which is stored in SecretStorage and is not synced. VS Code Settings
(`Ctrl+,`) retains only `language`, `dataDirectory`, and
`codex.dataDirectory`. The most useful options are:

- `language` — UI language (`auto` / `en` / `de-DE` / `zh-TW` / `zh-CN` / `ja` / `ko` / `pt-BR` / `id` / `tr` / `fr`).
- `timezone` — IANA timezone for date display (e.g. `Asia/Hong_Kong`).
- `usageLimitTracking` — show the real 5h / weekly quota indicator.
- `showCost` / `showContext` — toggle the cost item and the context-window fill indicator (like `/context`) in the status bar.
- Each of these status-bar items is opt-out — set `usageLimitTracking`, `showCost`, or `showContext` to `false` to hide just that one.
- `advice.apiKey` — enter your own key in the dashboard for AI Advice and the Usage Optimizer (Anthropic or OpenAI-compatible endpoint).
- `pauseDashboardRefresh` — pause dashboard auto-refresh (also toggleable in the dashboard header).

See the [full settings table in the main README](README.md#configuration).

## Local data, privacy, and known limits

See [Local data and privacy](LOCAL-DATA.md) for the complete inventory,
retention, migration, clearing, and remote-interaction contract.

| Data | Local retention | Remote behavior |
|---|---|---|
| Source logs | Provider-owned, read-only; never copied wholesale | None by default |
| Codex index | Bounded pseudonymous aggregates, isolated by source directory, profile salt and timezone; rebuild affects the active index, Clear All includes all exact index families | None |
| Quota history | Bounded anonymous window observations; no raw account ID | Claude quota lookup only when enabled; Codex evidence stays local |
| UI/share state | Filters plus optional title/range and GitHub destination strings | Publish only after exact explicit confirmation |
| Advice state/key | Bounded aggregate evidence; key only in SecretStorage | Exact previewed request only after a separate Send action |

A timezone switch can reuse a complete, proven same-source checkpoint read-only;
only date/hour buckets migrate, without restarting primary history.

A reset absent from official/local structured evidence cannot be reconstructed.
Ambiguous multi-login Codex history uses the latest real observation for a
low-confidence current-period blend; ambiguous completed periods remain used-only. API-equivalent values
depend on visible pricing coverage and are not bills. Source-log retention is
controlled by Claude Code and Codex; explicit clear controls are the reliable
way to remove extension-derived state.

## Troubleshooting

**"No Claude Code Data"** — make sure Claude Code is installed and used at least once; check the `dataDirectory` setting (auto-detection looks at `~/.claude/projects`).

**One-shot Claude CLI activity is missing** — calls made with
`--no-session-persistence` can leave prompt history but no project transcript or
token `usage` fields. The extension does not invent token/cost totals from that
history. Run future audited calls without the flag if they should appear; past
unpersisted token usage cannot be reconstructed locally.

**Quota shows `5h:--% wk:--%`** — log in to the active Claude profile once.
Credentials follow explicit `dataDirectory`, then the first valid
`CLAUDE_CONFIG_DIR`, then `~/.claude`; the global macOS Keychain item is used
only for the default profile.

**Usage history is missing older months** — Claude Code deletes logs older than `cleanupPeriodDays` (default 30). To keep more, set `{ "cleanupPeriodDays": 365 }` in `~/.claude/settings.json`. Already-deleted logs can't be recovered.

**Token counts are lower than Claude Code's `stats-cache`** — one response can
produce separate `thinking` and `text` transcript rows with the same
`messageId`, `requestId`, and complete `usage` vector. The extension counts the
response identity once and keeps its largest vector; Claude Code's `stats-cache`
sums the rows. The extension does not multiply its total to match that cache.

**Token counts lower than your provider's dashboard** — some proxies / dynamic workflows write per-agent records to sub-directories that may be incomplete. Your actual spend is on your provider's billing page. Native workflow attribution is planned.

**High CPU or sluggish refresh on a large history (Linux included)**
- V2.2.1 removes the hidden 8-second active polling override and bounds the
  first-timestamp scan. Until you install it, set **Live refresh delay** to
  **Off**, set **Refresh interval** to **300–900 seconds**, and optionally turn
  **Content analysis** off. Turning Dashboard auto-refresh off by itself does
  not stop status-bar parsing.
- If V2.2.1 still runs hot, open **Show Diagnostic Logs** and attach only the
  anonymous `refresh:` lines to issue #70; they contain counts and timings, not
  prompts, paths, session IDs, credentials, or raw log lines.

## Credits

Created by [@jack21](https://github.com/jack21), maintained by
[@Carl723000](https://github.com/Carl723000), and improved by PR authors and
issue reporters. MIT-licensed.

Thanks to [@ramazansancar](https://github.com/ramazansancar) for Turkish localization,
historical model pricing, and dashboard settings backup ([#153](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/pull/153)).
The [full contributor credits](README.md#credits) list merged PRs, issue reports,
and unmerged proposals separately.

Development-tool credit: repository maintenance uses both [Claude Code](https://claude.com/claude-code) and [OpenAI Codex](https://developers.openai.com/codex/). This credits tools separately from human contributors; Codex is not added to Release Drafter's contributor list and receives no fabricated `Co-Authored-By` identity.

**Issues, PRs and ideas are warmly welcomed** — that's how the project grows.

## License

[MIT](LICENSE)
