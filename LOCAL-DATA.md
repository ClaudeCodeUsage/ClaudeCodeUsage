# Local data and privacy

Claude Code Usage is local-first. It reads provider-owned usage logs, stores
only bounded derived state needed for fast refresh and reset-aware estimates,
and never treats API-equivalent cost as a bill.

This page is the current inventory and versioned data-contract supplement for
version 2.6.2. It covers persisted usage indexes, dashboard state, sharing,
quota history, and achievements. The historical v2.3.1 field-level baseline is in
[`docs/superpowers/specs/2026-09-02-v2.3.1-local-data-contract.md`](docs/superpowers/specs/2026-09-02-v2.3.1-local-data-contract.md).
The later compression, sharing, quota-pace and achievement sections here govern their added
runtime/persistent fields and exact clearing rules, including the canonical v2
envelope and thirteen sharing keys. They do not relax unchanged baseline source-log,
credential, account-separation or explicit-network-consent restrictions.

## What the extension reads and retains

| Data class | Source | What is retained by the extension | Retention and clearing | Remote interaction |
|---|---|---|---|---|
| Claude usage records | Claude Code's local `projects/**/*.jsonl` | Runtime usage records plus a bounded disk-persisted P1c incremental index (`claude-index-v1-<hmac>.json` keyed by anonymous HMAC file IDs under `ccu.claude.machineSalt`: byte offsets, numeric tokens including exact thinking/effort/5m-vs-1h cache splits, `cost-state` durations/line deltas, compaction counts, skill/agent tags — zero raw paths, titles, or prompt bodies persisted); bounded prompt samples in memory only when content analysis is enabled | Until rebuild (`rebuild-claude-index`), explicit clear, schema replacement, or host removal; runtime prompt samples release on reload/exit. Data controls never touch source logs | None unless the user separately previews and sends an advice request |
| Codex usage records | `.jsonl` and `.jsonl.zst` regular files recursively under `$CODEX_HOME/sessions` and `$CODEX_HOME/archived_sessions` | A schema-3 incremental index of pseudonymous file keys, decoded offsets, numeric usage, dates, model/effort, sanitized structural aggregates, and optional compressed-source fingerprints/EOF marker | Until rebuild, explicit clear, schema replacement, or host removal | None |
| Codex titles | Exactly `$CODEX_HOME/session_index.jsonl` | `id → thread_name` is streamed for runtime display; titles are not written to the index | Runtime only | None |
| Quota observations | Claude's official quota response or structured Codex rate-limit events | Provider, machine-local anonymous account epoch, observed/reset time, period, used/remaining fraction, anonymous window identity, source, confidence, and quality flags; separately, an account-neutral list of at most 16 Claude scope names (the model or surface a scoped cap applies to), used only to name a cap shown from another window's observation after it matches the stored window identity | At most 180 days and 512 observations per provider/account/period after boundary-preserving compaction; clear separately or with all derived data. Any clear covering Claude also removes the scope-name list | Claude quota lookup contacts Anthropic when enabled; an expired Claude token is refreshed with Anthropic and written back to its credential source. Codex quota evidence is local |
| Settings and UI preferences | User choices | Typed extension settings, selected tab/filters, bounded background-work state, sharing presentation, Share Card draft controls, heatmap title/range/privacy/palette/provider/metric/show-amounts controls, gallery filter/size, and the optional display-currency preset | Until reset, clear, or uninstall; ordinary VS Code settings may participate in Settings Sync | No extension-initiated transfer; no exchange-rate lookup |
| Heatmap artifact (2.5.0) | At most 366 selected materialized civil-day aggregates | One accepted immutable SVG/Markdown artifact, opaque document-bound preview ID, source references and whitelisted config/quality identity | Runtime only; replaced/retired on control, source, pricing or display change, reset or disposal | None; preview/local export adds no source-log reads or network requests |
| Weekly quota pace (2.5.0) | Existing successful raw quota cache and original observation time | Runtime-only ≤16-window numeric projection, original-response metadata and bounded verified-account/window continuity anchors; default-off shared `showWeeklyQuotaPace` STATE preference | No extra observation store; source/credential invalidation withdraws forecasts and disposal releases runtime state | None added; does not enable quota tracking or request new credentials |
| Share destination | User-entered GitHub target | One versioned `ccu.heatmapDestination.v1` object containing optional `owner/repository/path`; no GitHub credential | Until sharing preferences are reset | Only after an explicit publish action and exact destination confirmation. A successful write is reported even if saving this convenience preference fails |
| Advice evidence | Derived local aggregates and explicit feedback | Coarse observations, recommendations, ratings, snoozes, comparable-task metrics, coverage, and versions | Bounded local ledger; clear independently | Nothing by default; only the exact previewed request is sent after a separate action |
| Local achievements (2.5.0) | Verified numeric usage and deliberate allowlisted local actions | A ≤64 KiB award envelope with public IDs, sequence/reason/unread state and optional first-record day/zone; safe setting-key/feature enums (never values), hour-streak maximum and qualified four-week peak | Default on; off stops new grants and extra proof work. Clear all removes exact achievement state and retains only an empty clear fence | None; sharing requires explicit local preview/export, not GitHub authentication |
| Advice API key | User-provided secret | Secret value in VS Code SecretStorage only | Until the key or all derived data is cleared | Used only as the authorization credential for the explicitly configured endpoint |

## Project history

Open history from a project row or the VS Code command. The timeline and summary use local indexes without Git, a network request, a conversation body or a new log scan. The native picker can show local paths to distinguish matching names. Claude activity requires the directory observed on the individual usage row. The worker passes changes of directory and gaps at exact record offsets in memory. The disk index does not store the new observations. A folder hint on a restored prefix is insufficient even after new records are appended. The history can therefore omit earlier days after restart until those rows are indexed again. Codex uses its indexed project identity, which can span checkouts. Select a separately keyed Codex repository in the panel and return to automatic matching to clear that association. Antigravity shows inferred activity only for a unique directory match.

The first and latest dates reflect retained usage. Active days count distinct dates in the selected time zone and range. Missing dates, incomplete indexes and time buckets crossing local midnight can limit coverage. Gaps do not establish inactivity. Source changes, deletion or reindexing can move the earliest date. A session summary shows models and input/output counts for the project and day, with date span and active days limited to the selected range. Input accounting follows each provider. Missing model labels keep valid usage visible. When session identifiers are missing, the total is unknown and only linked sessions can be opened. Usage cannot establish work time or code authorship.

Additional view state holds only panel-scoped project handles, an optional Codex association, the day, expansion mode and page positions. Short session labels work across dates in the same dashboard and expire when it closes. Collapse history to clear the selection. Closing or resetting the dashboard releases temporary history data. No new on-disk database or source-log writes are needed.

## Native project timeline

**Toggle Project AI Activity in Timeline** is off by default. Run the command
again to turn it off. The choice lasts only for this window’s extension host
and resets on reload. The extension uses indexed local activity without
rereading logs, requesting conversation bodies or making network calls for
this view. It adds no persistent timeline store.

- Claude requires the working directory observed on the usage record itself.
  The local worker passes this evidence in memory only. A shared directory hint
  restored from a checkpoint cannot establish it, so older activity can disappear
  after a restart.
- Codex requires a project key derived from the exact working directory.
  A repository key shared across checkouts cannot identify a particular root.
- Antigravity uses only existing inferred project matches and labels them as
  inferred. A day bucket can contribute to a row when another observation
  supplies a real time for that checkout and day.

Only matching local workspace roots appear. Activity is never attributed to
files, non-root folders, lines or Git commits. The date uses the
configured time zone, including daylight-saving changes. The time represents
one recorded activity that day. Incomplete coverage is marked, and an absent
day does not establish zero usage.

[Timeline actions from other extensions](https://code.visualstudio.com/api/extension-guides/timeline)
can receive a read-only copy of an item without its command. Visible data
includes the root number, date, recorded time, zone, providers, indexed session count and coverage.
VS Code can pass the selected resource URI separately. The extension embeds no
paths, project keys, raw session IDs or titles in its items or command arguments.
Selecting a day lists providers, session numbers, recorded times and sanitized
model names in a native picker. Press Enter for that session’s input and output
tokens on the selected day. Claude input excludes cache. Unavailable models,
times and counts stay unavailable. Records without a session ID do not increase
the session count. Back restores the page, filter and selection. Closing the
picker releases the local selection and filter. Source, workspace or time-zone
changes, data resets and disabling the feature invalidate previous links.

A single root might show `AI 2026-12-12 ×6 Cl+Cx`. Multiple roots use their
workspace number. `×6` counts six listable sessions. `Cl`, `Cx` and `Ag~`
mean Claude, Codex and Antigravity with inferred project attribution. An
asterisk indicates partial indexing. Hover or use a screen reader for details.

## Usage reports, budgets and settings backups (2.6.0)

CSV and JSON reports use indexed data for the selected provider and dates. Session and
project exports cover all indexed rows in the selected range across Claude, Codex, and
Antigravity without dashboard display limits. Session search
and table filters only affect the on-screen list. Session numbers
are local to each file. Titles, raw session IDs, prompts and replies are omitted.
Session reports retain bounded qualified Codex model aliases (such as `gateway/team:model`)
while still rejecting paths, URLs, and arbitrary free text.
Review project basenames, model identifiers, activity times, usage and estimates before
sharing. Codex daily reports record `threads` and leave the message count blank.
In Compare, `partial` marks incomplete index coverage. It does not certify pricing
coverage. Costs and per-session averages stay provider-specific. Unavailable totals
use empty CSV cells or JSON `null`.

Daily and monthly budgets use available estimates from enabled providers in the
configured time zone, independent of dashboard date filters. Quota and budget
notifications default off. Fired thresholds live in this extension host's memory.
Budgets do not limit actual usage.

Settings backups can include budgets. They exclude free text such as custom model
prices and status bar templates, credentials, personal context, paths and permissions
for quota lookups and session actions. Imports validate the JSON file (up to 64 KiB),
skip ineligible preferences and require confirmation before writing.
Failed writes trigger a rollback attempt.
Check settings if storage remains unavailable. Reports and backups go to the location
you select. The extension does not upload them or remove them when clearing local data.

## Claude index, dashboard restore, and session drawer (2.6.0)

Claude stores a rebuildable schema-1 checkpoint in VS Code extension global
storage as `claude-index-v1-<hmac>.json` (gzip-compressed, with backward-compatible
reading of earlier uncompressed checkpoints) and appends incremental file updates
to a sibling `claude-index-v1-<hmac>.json.delta` NDJSON log before compacting
back into the base checkpoint. The filename binds the resolved source
directory to a machine-local salt. Within the checkpoint and delta log, per-file HMAC keys
identify source contributions. The serializer retains filesystem fingerprints,
byte offsets, numeric usage and timing, structural analysis, and selected
sanitized labels such as model and branch names. Prompt markers retain offsets,
timestamps, and optional branch labels. Raw file paths, working directories,
conversation titles, and prompt and response bodies stay out of both files.
Archived logs older than 35 days omit analysis UUID arrays when their events
are outside the active analysis window. Live appends update in memory and
checkpoint incrementally at most once per 30 seconds, with a final flush on host shutdown.
The Worker checks the checkpoint against the live source manifest and analysis
configuration before reuse, and terminates after 15 seconds of idle time. Rebuild and Clear All operate on extension-owned
derived data (including sibling `.json.delta` and interrupted `.tmp-*` files) and leave the provider logs in place.

The host's in-memory `uiStateMirror` accepts the current provider and tab,
a validated global date range, the Workspaces subview, constrained session
filter and sort values, selected chart metrics, bounded scroll positions,
and known disclosure identifiers. Session drill-down restores a civil date
and opaque keys for model, project, and branch. The mirror does not accept
raw project paths, display labels, keyword searches, or conversation text.
VS Code Webview state also stores the validated drill-down selections for
restoration. The host releases its mirror when the dashboard is disposed.

Opening a Claude session drawer reads up to 16 MiB from the tail of the
selected local conversation on demand. The host returns bounded turns to the active dashboard document and
request. Transcript text, search text, and matches are held in memory. Closing
the drawer clears the displayed turns and search, and no transcript body is
written to Webview state or extension storage. Codex and Antigravity drawers
show local usage and structural telemetry.

Windows coordinate automatic refreshes through local index and quota leases.
A peer can adopt a recent verified index checkpoint from the same source or
an eligible quota observation from the matched account and window. Index
checkpoint writes use atomic replacement. Manual refresh and recalibration
retain their authoritative source checks. This coordination is per local
storage and source or account scope and adds no remote synchronization.

## Compressed Codex sources (2.5.0)

Zstd losslessly encodes the original JSONL; it is not an LLM summary and does not
change recorded token counts. Only the two usage roots above admit `.jsonl.zst`;
symlinks, non-regular files, other roots, credentials and SQLite remain excluded.
The separate title-only `session_index.jsonl` permission is unchanged. Source files
are never rewritten and no decompressed plaintext copy is saved.

Schema 3 adds optional `compression: 'zstd'`, `storageSize` (physical bytes),
`storageCtimeMs` and `compressionVerified: true`. The first three identify the
compressed representation alongside physical `mtimeMs`/`dev`/`ino`; the last marks
successful frame-EOF validation for that version. `size`, parser and migration
offsets remain decoded byte coordinates. Old entries without the new fields remain
plain. These anonymous numeric/enum/boolean fields live in the existing per-file
index and follow its rebuild/clear lifecycle; no new store or remote disclosure is added.
Deterministic decoding failures retain only `compressionFailure: { version: 1, code }`
and the physical fingerprint. The code is an allowlisted enum, never a native error,
path or message. Such rows contain no usage or proof, remain incomplete, and are not
retried until the physical version changes. Transient I/O and source changes remain
retryable. Unknown failure versions are discarded and revalidated.
Only verified compressed versions can add observations to the retained quota
history; a provisional checkpoint or rejected frame cannot seed that store.

This is a rebuildable index, not a historical backup: a source truly removed from
both allowed roots loses its usage contribution. Compression or an archive move
is not deletion; its remaining canonical source is reconciled without adding it twice.

Same-directory, same-basename plain JSONL is canonical and the compressed HMAC
key strips `.zst`; selection does not assert identical contents. Cross-area copies
still require full-census lineage deduplication. Encoding/physical-version changes
invalidate old completion evidence and trigger quiet targeted historical rereads,
including moves with changed ctime; they do not create new live-usage receipts.

Unchanged verified files need at most 18 header bytes each and no body decompression
on warm refresh. Resume replays the decoded prefix, counts that work and permits
cancellation. The codec accepts one explicit-size frame without a dictionary-ID
field; corrupt/unknown-size input, extra frames or trailing data fail rather than
produce false completion. Limits are 4 GiB decoded/replay, 2 GiB physical and a
64 MiB window; the first historical compressed file may exceed a soft refresh budget
within those hard caps. Cold backfills containing compressed sources use at most
two file-pass workers. Native Node Zstd (22.15+ / 23.8+) adds no dependency.
Unsupported hosts report the limitation and retain last-good verified totals.
See [architecture](ARCHITECTURE.md) for the implementation boundary.

## What is never cached

Long-term and weekly monetary ranks add only public catalog IDs to the existing envelope: at most 254
current records within the unchanged 64 KiB total cap, including auxiliary evidence
and retained old-rule records. No usage/cost value or source identity is stored per rank.
Old 144-record v2 envelopes and pins retain provenance;
new IDs cannot be accepted in v1 or inferred from an old rank. Downgrade readers
may fail closed without overwriting unknown current records.

The three weekly API-equivalent series each have five levels: Bronze $100, Silver
$500, Gold $2,500, Platinum $10,000 and Legendary $25,000. Current catalog totals are
36 monetary conditions within 254 rules and 68 display themes (covering Claude, Codex, Antigravity,
combined cross-provider activity, and extension exploration). Weekly
evidence in the released baseline used a completed Monday-start week; the
rule-version-3 migration below uses closed rolling seven-day windows in the configured
timezone with the same frozen reference-price basis. No live weekly receipt, extra
usage history or storage schema is introduced. New IDs are rejected by
legacy-envelope parsing; a pre-expansion reader fails closed without rewriting
or clearing either envelope. The reported maximum-envelope fixture is 51,915 bytes
against the unchanged 65,536-byte cap; this is synthetic validation, not native acceptance.

The compact achievement overview adds no stored fields or source reads. A bounded
runtime set of positive combined-calendar lower-bound rule IDs reuses validated
provider days; it is recomputed on evaluation, cleared when achievements stop and
never serialized or shared as an identity. NEXT capacity checks and first-tier
display stages are pure projections, not additional awards or dates. Claude
split-only cache-creation normalization changes only accepted numeric aggregates
when both known TTL counts are explicit and safe; source JSONL remains unchanged.
Legacy Codex calendar proof recovery reuses existing numeric migration cursors and
lineage markers after bounded body revalidation, not another store or scanner.

- OAuth access or refresh tokens, cookies, authorization headers, or GitHub
  credentials in extension-owned derived storage. Claude's provider-owned
  credential file or macOS Keychain item may be updated when its OAuth token
  needs refreshing for a quota lookup.
- API keys outside VS Code SecretStorage.
- Full account identifiers, email addresses, display names, or subscription
  names. Account continuity uses a machine-local HMAC fingerprint or an
  isolated unattributed epoch.
- Raw prompt/response bodies, tool arguments, commands, complete CLI output,
  absolute source-log paths, repository remotes, or persistent thread titles.

When Claude quota tracking is enabled, the extension uses the selected Claude
profile's existing access token to query `api.anthropic.com/api/oauth/usage`.
If it is expired, the existing refresh token is sent to
`platform.claude.com/v1/oauth/token` with Claude Code's public OAuth client ID.
A valid replacement access token and expiry, plus a rotated refresh token and
scopes when returned, are written back to that profile's credential file or macOS
Keychain item. Absent optional fields retain their previous values; rejected or
cancelled refresh responses are not saved. This is separate
from optional BYOK AI advice, which never uses Claude subscription credentials.

Different anonymous account fingerprints are not merged into an account-level
fact. Current-cycle total/unused API-equivalent estimates nevertheless retain
the existing low-confidence local-history calculation when account attribution
is uncertain; they are not verified account balances or remaining subscription
allowances. For Codex this can compare eligible usage from one local home/window,
potentially spanning several sign-ins, with the latest applicable quota-observation
cluster. It does not identify or divide the result among accounts.

Each valid sample estimates total equivalent as the local priced used value
through that sample divided by its observed used fraction. Several samples use
an evidence-weighted median; coverage, attribution and boundary uncertainty lower
confidence. The displayed full estimate is no smaller than the currently known
used equivalent, and unused is the difference when the candidate remains valid.
For example, local API-equivalent use of USD 74 at an observed 74% gives an
estimated total of USD 100 and an unused equivalent of USD 26 when current use
still equals 74. This does not mean USD 26 of account credit is available.
If cumulative known local use exceeds the aggregate candidate, unused is withheld
rather than shown as a fabricated zero; the comparison does not use only the
newly added amount. Missing positive usage or valid observations leaves used value
only. Completed Codex display windows receiving multiple distinct quota series
also remain usage-only, but a single unattributed series may retain low-confidence
total/unused estimates after completion.

The 2026-10-11 maintainer decision keeps this current-period estimate unchanged.
Accurate per-account calculation is deferred until multi-account compatibility
can establish account/window ownership. This is separate from the elapsed-time
forecast controlled by `showWeeklyQuotaPace`; its trusted-account/window admission
rules are not relaxed. No extra request, credential lookup or identity store is
introduced by this documentation clarification.

Display-currency conversion is presentation-only. Pricing, aggregation,
persistence, sorting, and comparisons remain USD-denominated. The extension
stores only one validated preset code and resolves it against bundled reference
rates dated 2026-09-09. Rates are not editable and no lookup is performed.
Converted estimates carry `≈`; provider-native money such as actual usage
credits remains in its reported currency. The snapshot derives currency-per-USD
values from the [ECB euro reference rates](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html).

## Settings transfers

The dashboard uses local file pickers to export and import JSON preferences.
Version 1 includes visible boolean, bounded numeric, and enumerated selections.
It excludes credentials, custom paths, URLs, custom pricing text, free text,
usage records, derived data, and consent records. Exports create a new local
JSON file. Imports validate the complete file (up to 64 KiB) and ask for
confirmation before replacing listed preferences. Preferences omitted from
the file keep their current values. File contents stay local.

**Share setup** in Settings copies a local Markdown snippet containing store/repository
links (VS Code Marketplace, Open VSX, GitHub) and the same sanitized version-1 portable
preferences JSON to the clipboard. It excludes credentials, custom paths, URLs, custom
pricing text, free text, usage records, derived data, and machine-local permission
toggles. Copying is local-only with no network request or upload, and clearing extension
data leaves the clipboard unchanged.

## Release Recap and Credits

This command (`claudeCodeUsage.releaseRecap`) reads Git metadata only
after you select a repository root in a trusted local workspace. Git must
support `--no-lazy-fetch`. The extension checks the root and shallow status,
reads local tags and their target types, object IDs and times, then compares
your two choices using reachability and committer times. It never requests
commit messages, diffs or author details, fetches objects, checks out a ref
or changes Git state. The recap keeps this metadata in memory only.
Choose other tags from the project picker or the credits to keep the selected
repository and clear any public aliases. A range with no full day skips
project selection and activity processing.

AI activity comes from existing project indexes without rereading log files.
When prompted, check the project match or skip it. In the configured time zone, activity
starts at the first tag time and stops just before the second. Only fully
covered calendar days count. Midnight on February 4 to midnight on February 5
includes February 4. Starting at noon instead leaves no full day. If a longer
interval has records only on partial days, the recap says so.
A day with both Claude and Codex activity counts
once for the project and once for each tool. Claude and Antigravity project
matches are marked inferred. Each Claude record must have its own observed working directory.
A restored folder hint alone cannot add a day. The in-memory index keeps a
separate lookup only for working directories outside their display group.
It is discarded with the index and adds no field to disk or exports.
Gaps in the index leave activity unknown. These records cannot
identify who wrote a commit or measure a tool's contribution.

The credits and sharing preview keep separate reading positions within the panel.
Returning to the credits leaves playback paused. Reselecting moved tags clears
the earlier aliases and approval.

The sharing preview starts anonymous. It includes available counts, observed
tool names and relevant caveats. You can supply public aliases for the project,
tags and acknowledgments. Use aliases for both tags or leave both blank.
Leave other optional fields blank to hide them. The export does not
copy local names, raw tags, paths, email addresses, object or session IDs,
prompts or exact timestamps from source data.

Check the preview before copying Markdown for a GitHub Release or saving a
static SVG card. Use a new local filename. Existing files are never replaced.
Changes to the selected tags, project evidence shown, language or time zone
invalidate the preview. Neither action signs in or uploads anything. The extension
keeps no recap history or saved aliases. Clearing extension data leaves your
clipboard and exported files alone.

## Annual Review

The review uses existing local daily aggregates and already-indexed summary counts.
It adds no log or conversation reads, credential lookups, network requests, or
persistent usage history. Each date with positive token usage counts once across
tools. Same-day use cannot establish concurrency. Gaps stay unknown. Codex thread
totals count distinct threads across the selected year rather than summing daily
thread counts.

The private review can show model families and the cutoff date. Open a recorded
month to see active dates and the number of tools observed each day. Webview state
keeps the year, story, month, focus, scroll position, and non-sensitive card preview
selections (`theme`, `layout`, and card toggles, excluding the anonymous peak-months
opt-in) so you can return to the same place after an update. Closing or resetting the
review clears this selection. Changing the data source closes the old review. There
are no new `localStorage` or `globalState` keys.

A refresh keeps your chosen year even if the index temporarily lacks that year.
Without a verified active day, export is unavailable. During a rebuild, missing
records remain unconfirmed. Only a complete index can confirm that previously
shown activity is gone.

The export preview offers **3 visual themes** (*Obsidian Telemetry*, *Editorial
Paper*, *Aurora Bento*) and **4 layouts** with distinct data boundaries:

- **Full Profile (`portrait`, default)** — non-anonymous shareable summary. By
  default (controlled by card toggles) it can include processed tokens, cache hit
  rate and token mix, API-equivalent estimate in the chosen display currency
  (labelled as a local estimate, not a bill), provider names and split, allowlisted
  known model/family labels, active days and months, longest streak, peak day
  (month and day) and peak months, weekday cadence, distinct session/thread counts,
  Codex reasoning effort and subagent/tool signals, unlocked milestone count, and
  optional footer attribution.
- **Engineering (`engineering`)** — keeps the rich technical profile while hiding
  all monetary spend and API-equivalent amounts.
- **GitHub Banner (`github`)** — 16:9 landscape layout with a 52-week mini daily
  activity heatmap, provider scorecard, and toggled metrics (can include or hide
  estimates and details).
- **Anonymous (`anonymous`)** — enforces a strict anonymous allowlist. By default
  it includes only the year, whether it runs through today, coverage, counts of
  active days, active months and tools, and the number of days with multiple tools
  if known. With a complete local index and at least two active months, you can
  check a box to include the names of all months tied for the most active days for
  that preview only (names only, without per-month counts or dates; leaving the
  preview, changing years, refreshing, or resetting clears the choice). The strict
  anonymous card omits provider and model names, exact dates and times, time zone,
  token totals, and monetary amounts.

All four layouts strictly omit raw prompts and replies, project, repository, and
branch names, file paths, usernames, account identifiers, raw session IDs, thread
titles, and unallowlisted custom/proxy model strings.

Exports are strictly local and never uploaded or published:

- **SVG** saves the host-owned accepted preview bytes to a local `.svg` file and
  verifies the saved file by reading it back.
- **PNG** rasterizes the accepted preview locally at 2× resolution; saving validates
  the PNG header and 16 MiB cap on the host, writes a local `.png` file, and
  verifies by byte-for-byte readback. **Copy PNG** copies locally to the clipboard.
- **Copy Markdown** copies a local README snippet matching the active layout and
  toggles: non-anonymous layouts can include summary metrics (processed tokens,
  active days, cache hit rate, optional records, and—except Engineering—optional
  API-equivalent estimate), while Anonymous mode restricts the card and Markdown
  to anonymous-safe fields without spend, models, or exact dates.

Saved files and clipboard contents stay where you put them even after you clear
the extension's data.

## Sharing workspace and exports

The preview-first sharing workspace reuses materialized provider aggregates; it
does not scan logs again or create another statistics cache. Its remembered
presentation is one local enum (`ccu.sharing.template`): combined activity
heatmap, Claude Share Card, Claude token heatmap, or (in 2.5.0)
explicitly selected earned badges. `enableShareCard` is the
only visible on/off setting. The retired `showHeatmap` value remains catalogued
for bounded clearing and one-release compatibility, but it no longer creates a
second panel. Explicit legacy-command coordination is runtime-only: the host
keeps a monotonically increasing provider-lifetime revision separately from the
single live intent, and removes that intent after the Webview acknowledges its
exact revision. No command revision is stored in browser storage.

Share Card project and session selections can contain raw local paths or
session identifiers, so those values remain memory-only and disappear when the
Webview closes. Browser storage keeps only non-identifying presentation
controls such as range, theme, visible sections, number format, and the
selected presentation.

Share Card export uses the exact accepted SVG. Changing visible sections or
other controls requires a new preview; a single runtime artifact and opaque
preview ID are retained, not an export history. Resetting ordinary dashboard
settings preserves the BYOK key. Its separately confirmed clear-key command
remains the explicit removal route.

```text
Claude processed = input + cache creation + cache read + output
Codex processed  = input total + output total
Combined activity = Claude processed + Codex processed
```

Codex cached input is already part of input total, and reasoning is already
part of output total, so neither is added again. Combined activity is local
token volume—not productivity, billing, model capability, or provider
equivalence.

Local SVG and Markdown exports contain only a bounded title, selected date
range, daily Claude/Codex/combined Token aggregates or explicitly selected separate
provider amount estimates, pricing/source coverage, labels and caveats. They do not
contain accounts, projects, thread titles, paths, prompts, or log content.
Claude Share Card and Claude token heatmap presentations consume Claude
aggregates only; they do not imply that Codex exposes equivalent fields.
Preview and local export are strictly network-free and do not request GitHub
authentication, profile, avatar, or name data.

The heatmap defaults to Tokens and allowlists Claude/Codex/Both plus
Tokens/API-equivalent amount. Amounts require an explicit choice and reuse current
floating daily estimates, not the fixed USD pricebooks used for achievements.
Claude estimates retain current backend/fallback/override semantics. Codex uses
configured custom rates or exact built-in rates. Missing/unpriced/partial/true-zero days remain distinct;
incomplete data or pricing is labelled, and a priced subset proves a lower bound.
Both renders independent monetary panels and never sums provider amounts.
The read-only projector selects at most 366 dates from existing daily arrays;
it neither scans the retained corpus nor reprices usage. Token/hidden mode does
not access money/quality getters. Hiding amounts restores Token text, colors,
titles/tooltips, metadata and Markdown and retires the old opaque preview handle.

One accepted heatmap artifact is retained in host memory, not as an export history.
Document/request checks reject superseded replies; source references, controls,
pricing/timezone/locale/currency/display revisions bind acceptance. A changed
source or pending repricing cannot export a previous amount preview. Export checks
before and after the save dialog, including the current visible/ready document,
then writes the immutable accepted SVG bytes. It reads the same destination URI back,
compares exact bytes and rechecks acceptance; a read failure, mismatch or retired
receipt is not reported as a successful export. Local **PNG** export follows the same
acceptance and readback checks after validating the locally rasterized PNG header and
16 MiB size cap, without network access. Markdown copying also requires current acceptance.

Reset Sharing Preferences clears exactly thirteen browser keys: `ccu.sharing.template`,
`ccu.sharing.achievementBadges`, `ccu.sharing.shareCardDraft`, and the ten
`ccu.combinedHeatmap.` suffixes `title`, `range`, `intensityMode`, `privacyPreview`,
`palette`, `customAccent`, `provider`, `metric`, `showAmounts`, `presentation`. These are bounded
presentation choices, not provider logs, quota observations or credentials. It
uses the existing request-ID/ACK path and applies defaults only after deletion succeeds.

Direct GitHub publication is a separate optional action and never runs in the
background. It requests `public_repo`, verifies the repository is public and resolves its
default branch, then asks the user to confirm the exact
`owner/repository/branch/path` and whether the file will be created or replaced.
Private repositories use local SVG plus Markdown instead of silently requesting
broader access. After GitHub accepts the write, success is authoritative and is
reported before any warning that the atomic destination preference could not be saved.

## Weekly quota pace (2.5.0)

`showWeeklyQuotaPace` defaults false, is shared by both providers and does not
enable quota tracking. Off exits before source getters, clock/cache/client access
or projection. On uses only the existing successful raw response and its original
`observedAt`; repainting never refreshes the observation time. Account continuity
uses the existing verified request-account HMAC in memory, not a profile, home,
label, raw account ID or credential. No new request, timer, log scan, observation
store or account history is added. The numeric DTO exposes no HMAC or identity.

The inferred start is reset minus seven days. A 29% observation at 25% elapsed
projects 116% account-wide cycle use, including other devices/members. No forecast
is shown in the first six hours; after thirty minutes without a fresh observation
or after reset it is withdrawn. Credential invalidation zeroes the successful-cache
time and withdraws it immediately. Counter drops, changed account/source/window
or unexpected resets latch distrust until a verified ordinary seven-day rollover;
higher counters or a repaint alone cannot restore it. Current Codex local-log
evidence has unknown account trust, so forecasting remains unavailable.

Existing refresh callbacks send a minimal document/provider-bound host patch,
including when dashboard auto-refresh is off. The client does not optimistically
recompute forecasts. The dashboard and status-bar tooltip reuse shared eight-locale
copy without changing compact bar text or custom quota formats.

<a id="local-achievements-242-candidate"></a>

## Local achievements (2.5.0)

The historical-date manifest explicitly registers 138 current rules; registration
alone never proves that retained logs can date a level. Unknown IDs or changed
counter/threshold/version/ownership/base/scope remain undated. Manual session
dates follow canonical uncapped admission; weak cache keys retain no second
records corpus and source retirement releases the annotations. Changed logs require
another calibration. Real producer-verified new usage remains an independent
receipt with its original date/unread contract, even when calibration is cancelled;
historical reconciliation does not consume it. Partial saves have a separate result.

Gallery management reuses existing card `openDetails` local UI persistence.
Expand/collapse does not touch sources, awards or unread state. Localized
Bronze/Silver/Gold labels and exact shared conditions/units add no stored field.
One shared money-reference section shows each enabled provider's current book/date
and the non-billing explanation. Different historical books keep their exact award
associations from saved `referencePricebook` values; presentation does not relabel
or rewrite awards. Cards retain scope and pricing coverage without repeated
price/basis notes. Legacy IDs,
pins and pricebooks remain unchanged. Even a fully earned card shows the uncapped
current statistic; stale or missing evidence is not replaced by its target.

Compact expanded rows use per-rank theme colors (foreground fallback in high
contrast) and bold, right-aligned thresholds on the same header row. “In progress”
appears only on the next rank above the highest earned when proof is ready, never
on later ranks, fully earned cards or pending proof. Verified retained-log dates
appear as bare ISO dates; Evidence details explains their source once, while
title/ARIA retains provenance. If both dates exist, only the verified date is visible
and first-recorded details remain in title/ARIA; first-recorded-only dates retain
their explicit label and unknown dates remain unknown. This display precedence
does not mutate awards, rules, date calculations, catalog, records or storage.

The `root-portfolio` display name is Independent root tasks. Its existing aggregate
counts verifiable Codex root ownership with recognized positive model usage (input
or output), counting a root and its children once. It does not prove task completion,
read task content or add persisted identities. IDs, thresholds and saved awards are unchanged.

The navigation/page label Share & compare, basic equal-width badge choices and
separate rank line add no data category. The checkbox-icon repair permits
the same bundled local resource source (`webview.cspSource`) as the main webview
CSP, without enabling remote images. Broad sharing-page visual unification/beautification
and a durable usage archive are deferred to the next version; version 2.5.0 adds
neither. Current derived caches are not a promised durable usage archive.

Log-derived per-level dates are runtime-only annotations (`schemaVersion: 1`),
bound to `ruleVersion`, timezone, catalog shape and current source/pricing context.
Source changes, OFF, timezone and price changes rebuild or withdraw this derived
cache. It adds no persistent store and does not alter canonical v2 original
`recordedDay`, unknown dates, unread state or storage schema. The earliest date
verifiable from retained logs is not the account's actual complete history and
remains distinct from when the extension first recorded an award.

Supported volume/output/cache/model/family/activity/weekly dates automatically reuse
materialized days and strictly verified fully dated Codex files. Active-day counts
and streaks include today's positive activity and use that day; qualified family/day
conditions require a closed day and use day + 1. Four-week windows exclude the first
incomplete week using the first positive activity day, not leading zero-only rows.
This follows existing rules. Only manual calibration additionally reduces already-held,
uncapped Claude record memory for output-session, Fable-session and same-session
Fable/other-family dates. Date reduction uses only materialized numbers or held
record usage metadata, without extra log-body scans, conversation-content inspection
or metadata export. Normal incremental refresh may read allowlisted new/changed
JSONL under existing analysis settings, without forced full rereads, new scanners or
network access. Ordinary warm updates do not regroup those records for dates. Joint-agent/effort,
hour/night, single-task money and timestamp-less migrated local-action dates remain
unknown or retain first-record dates; today is never invented as a replacement.

Calibration is local-only, single-flight and incremental, with no forced full scan,
old-award clearing, OAuth/quota, online pricing, BYOK or other network call. A pending
guard pauses historical grants and baseline advancement while real native receipts are staged; the guarded
commit reconciles history quietly without new notices or forced grants. Busy work,
an unaccepted current index census, failure or pre-commit cancellation is not success.
Verified partial history retains lower bounds or unknowns; completion does not mean
all award scopes are fully covered. Cancellation before the historical commit adds no historical awards;
after a valid atomic commit, saved records remain and late cancellation must not
misreport the completed commit.
Future date handlers require an explicit allowlist and rule-version isolation;
new scopes default to unknown, and future catalog envelopes remain read-only and
fail closed. Source parsers, dependencies and package version are unchanged.

Codex achievement reuse compares the rebuilt full file census and independent
witnesses exactly, then reuses detached, deeply immutable copies for revision and
calendar/money-projection memoization. Flags or matching totals alone do not prove
equality. These copies and caches are runtime-only, not another persistent index;
source reads, exported identity and clearing boundaries are unchanged.

Flat Claude `agent-*.jsonl` files without a path-proven parent are excluded only
from session-achievement evidence. Token totals, prices, daily aggregates and
visible session rows remain unchanged. Nested agents retain their parent-path
contract, source logs stay untouched, and cached/saved awards are retained.

`enableAchievements` defaults to true. The once-only upgrade reminder reuses
`ccu.lastSeenVersion`; it requests no new permission, opens no panel automatically,
respects disabled release reminders and preserves an existing achievement opt-out.
Historical unlocks are saved quietly before new-activity notifications become
eligible. Later notices are brief, dashboard-only, and never play sound or move focus.
Night/24–48-hour output badges do not produce these notices.

The host's 64-character achievement proof revision is memory-only, streamed
from existing numeric/identity aggregates, never logged, persisted or exported.
It separates proof changes from chart changes without retaining a second index
or reading logs. Turning achievements off skips this projection and evaluation;
source replacement retires the cached proof. Existing grants remain saved.

Codex calendar witnesses are runtime-only projections of the provider's independent
current contribution size/offset/prefix/zone, admitted only with a verified current
manifest and complete base index, without period migration, oversized-line discard
or lineage reconciliation.
`sourceRevision` binds the full census, global calendar fence and numeric day
vectors in the existing hash/cache; ancestry is resolved before date selection.
Neither witnesses nor revisions are logged, persisted or exported; they add no
raw identity exposure, index field, I/O, timer or store. Weekly money coverage's
`scopeLowerBound` is only a runtime marker alongside numeric coverage, distinct
from pricing coverage; no subset identity list reaches the UI or exports.

Nine fixed, memory-only evidence-domain latches distinguish first/recovered
history from later eligible awards. Pending or stale proof is shown explicitly,
not as zero usage; saved awards remain independent. No action history, new
persistent key, source identifier or network request is added by these latches.
Record loading, unavailable, changed and disabled states have explicit eight-locale
copy before gallery counts render, rather than an apparent empty `0 / 0` catalog.
A verified Claude cumulative subtotal remains a `≥` lower bound while an enabled
Codex source is unverified. Next-target names/ranks and duplicate-free SVG rank
labels are display projections, with no new stored fields or award authority.

Plugin notices require an actual target crossing in a successfully saved local
action delta. Hydrated/imported actions grant quietly; re-enabling does not turn
them into new actions. At most six public plugin-rule IDs are held temporarily
in memory until their grant saves, or the feature is disabled/cleared. There are
no action timestamps in that provenance latch. A failed grant save can retry without
repeating the action. Provider-log proof retirement does not cancel these independent
local-action awards. Saving while the dashboard is hidden/closed does not open or
refresh it. This provenance guard is not a durable missed-notice journal.

Intermediate Token stages are ephemeral display targets derived from formal
thresholds, not new awards. They store no milestone history, produce no notices,
and never become selectable export badges.

The automatic overview retains at most six public series/rule selection keys
(three badges plus three goals) in host memory during a visit. It adds no timestamp, usage history or
share consent. Entering the gallery can recompute this small display selection
from accepted aggregates without reading logs. Manual pins and first-record dates
use the canonical envelope below, not a second Webview preference copy.
Manual mode shows only up to six chosen themes, with saved order and no automatic
fillers. Closed-card pin controls and the searchable editor use the same lease;
bulk selection/reorder checks the current pin revision. Nearby save errors retain
the old choice, with stable summary focus when a control is removed or disabled.
The toolbar precedes the overview; Small/Medium/Large changes collection emblems
to 56/80/112 px and showcase emblems to 56/72/96 px while preserving text/click areas.
Above 960 px, the badge column fits its content up to two overview-card widths
plus their internal gap; next targets fill the remaining space, with 16 px between
columns. At 960 px or below they stack directly with a 12 px gap; auxiliary history
sections follow both.
Count chips and decorative control icons retain the existing localized labels.
The pure `achievementUiIcons` module renders known inline SVG paths without
dependencies, network access or additional asset files. These presentation changes
add no stored fields or source reads and preserve controls, persistence, eligibility
and message protocols. Early-data evidence remains under investigation; no data
repair or new validation pass is claimed here.

Pending/stale card details show calendar, model-ownership, money and current-source
requirements in all eight I18n locales, with information icons on notes. These
scope requirements do not classify exact root causes, expose raw source/error
details, or confer new evidence authority.

The host returns early only for explicit
`codexWorkerCancellationRequested`, an `error` outcome with
`failureCode === 'cancelled'`, and exactly `result.diagnostic?.failedFiles === 0`.
A missing count remains unknown and follows failure/revocation behavior.
The zero-count check is defensive: the current producer reports `failedFiles: 0`
on terminal cancellation/throws because final file diagnostics are unavailable.
It does not prove that no files failed before cancellation.
The cancellation result supplies no applied snapshot, success timestamp or new
acceptance receipt; prior failed state and last successful time remain intact.
Processing resumes after a fresh successful scan. The interrupted result does not
authorize new awards; subsequent history-only reconciliation remains import-only,
without live dates or notices. All error results mark the manifest incomplete.
Reported nonzero/missing failure counts, other errors and unowned cancellations
retain failure/revocation behavior. Tests supplying a nonzero cancelled count cover
a defensive host branch, not a failure census supplied by the current producer.

Valid period-migration checkpoints now resume with `tokenEventsSeen` below the
inherited prefix when `days` is empty. Their bounded cursor advances across passes,
persistence/restart and cancellation; dates are promoted only after the complete
prefix, EOF and current-timezone witness checks. Reviewed regressions cover
batching, persistence, cancellation, negative EOF cases and unchanged warm reads
of zero bodies. Undated, oversized and conflicting evidence remains conservatively
pending; this does not resolve every missing date.

The gallery persists only `all` / `next` / `earned` filter and small/medium/large
size enums in existing Webview UI state; disclosure keys are public series IDs. The sharing
return route remembers only a Claude/Codex enum and a one-shot focus boolean. They contain no
usage, paths or identities and are removed by Reset Dashboard UI State. Opening,
filtering or expanding the gallery does not read logs or add network calls.
Current-statistics navigation also keeps one public theme key and a provider enum
in that same UI state until return, ordinary navigation or UI reset. It stores no
dates, models, paths or new action history and does not scan provider logs.
Explicit sharing can include retained earned badges from a disabled provider.
The gallery and new pins filter by enabled providers. Retained badges do not supply
current progress or new grant authority, and sharing does not re-enable a provider
or read its logs.
Badge-sharing preferences remember only manually selected public rule IDs (at
most nine). One accepted SVG and its opaque preview handle stay in provider
memory, not on disk as an export history. The current language is checked before
export; switching language never silently saves an outdated-language preview.
Export writes those exact preview bytes;
replacement, reset, disable or panel close releases the retained artifact.

The extension-owned ledger contains only the following validated fields:

- `globalStorage/achievements-v2.json`: the canonical award envelope, at most
  64 KiB and one current record for each of 254 public rule IDs. Fields are schema/catalog/rule
  version, monotonic clear generation/record sequence, four reason enums
  (`existing`, `history`, `usage`, `activity`), unread boolean, optional first-record
  calendar day and timezone, at most six ordered public series pins, automatic/manual
  showcase mode, pin revision and one notification
  cooldown number, plus the existing auxiliary proof described below. The entire
  envelope, including auxiliary proof, shares the 64 KiB limit. A bounded legacy
  boundary contains only the old derived-store generation/sequence/signature.
  At most 48 old-rule records retain saved awards from the 21 changed model/team/
  effort/rainbow conditions without authorizing new rules; unknown dates stay unknown.
  Money records may retain a public frozen-reference pricebook version, never
  personal amounts. Reads accept the provider's current books and the versions
  explicitly listed for that provider in `achievementReferenceBooks.ts`,
  including the October and November 2026 Codex books and the November 2026 Google book. Changing the current book does not relabel
  saved records; new `append` and `recordUsage` drafts require a current provider
  book. Historical readability does not authorize a new grant. This registry
  adds no prices, IDs, storage fields or schema and does not admit future books
  by string pattern. Unknown non-current books fail closed, leaving the entire
  envelope untouched even by Clear All; the exact deletion scope is not broadened.
  Notice reservation
  updates the shared five-minute cooldown, not unread state. Only foreground display
  confirmation with a current opaque runtime token reads its represented IDs through
  the issued sequence; other/later awards remain unread. Failed delivery, OFF, blur,
  clear or a replaced document cannot confirm a retired notice. The missed-notice
  summary is folded by default and shows at most six exact visible non-historical
  levels per group. Explicit Mark this group read saves only those IDs after
  current document/provider/source/focus/clear checks under the same lease;
  other windows' later awards remain unread. The opaque group and document
  identities exist only in memory, not in the file or network. Failed saves
  retain unread state; browsing/pinning/sharing are not confirmation. No extra
  timer or log scan is added. Earned badge details save one pin/unpin intent under the
  shared v1 lease, with at most six public keys; no award, read status or share choice
  is changed. Failed saves retain the old preference; old/OFF/clear requests are rejected.
  Disabled-source pins can be removed explicitly from a folded list of at most
  six saved public keys; this does not enable a provider or read its logs.
  The gallery shows at most three recent non-historical series and a folded
  thirty-row record projection without deleting awards. Dates are first-record
  days in their saved zones, not inferred attainment dates. Old records explicitly
  retain unknown dates; ordinary browsing is not a read ACK or sharing consent.
  Audited old awards migrate quietly with unknown dates. Verified Claude/Codex Token
  crossings and newly crossed, saved local actions retain unread first-record
  days—not inferred original attainment times. Other usage reconciliation stays
  quiet until its own new source activity can be proved. Claude cache-creation
  origin adds one safe numeric runtime component, never a persisted field.
  Claude/Codex observation windows,
  fixed numeric deltas and retry receipts exist only in bounded runtime memory;
  no new source identity or timeline is stored. Claude retains references to the
  already committed materialized inputs, not another copied log corpus. Only late history recorded after
  the observation's canonical sequence can be replaced by proven live origin;
  pre-existing history is not rewritten. Retired/disabled/cleared sources discard
  pending proof. No action timeline is retained.
  The default-on `showAchievementNotices` local setting only controls floating
  in-panel notices. Turning it off keeps grants and unread records, retires queued
  delivery/ACKs and never replays missed notices when re-enabled. It is not counted
  in the setting-exploration achievement ledger and does not start scans.
  Transactions merge the latest bytes under a cross-process lease, with flushed
  private temporary files and atomic rename. Missing-state initialization waits
  for legacy audits and does not run while OFF. Unknown/future/malformed/oversized
  or symlink files fail closed without quarantine or overwrite. Clear All deletes
  exact regular `.achievements-v1.json.<UUID>.tmp` / `.achievements-v2.json.<UUID>.tmp`
  files and related old keys under that lease, replacing the canonical v2 file with an empty clear fence
  (schema/generation/sequence, empty records/pins/activity, zero cooldown/hour
  maximum and no calendar peak), then writes an empty v1 downgrade fence. It is not
  unlinked, preventing a still-running old host from resurrecting legacy awards.
  Hosts with the old generation suspend writes until reload. Leases,
  lookalikes, unknown files and provider sources are not deleted. Inventory P12
  reports only aggregate byte/record counts, not record contents or dates.
- `globalStorage/achievements-v1.json`: read-only migration input outside explicit
  clearing; not a current award mirror. Existing v2 is authoritative after downgrade.
  Both files share the existing v1 lease; interrupted clear fences resume under it.

- `ccu.achievements.grants.v5`: audited legacy migration input of at most 124 IDs;
  real hosts do not write a grant mirror after adopting the canonical envelope.
- `auxiliary.activity` (old `ccu.achievements.activity.v2` migration input): at most 29 safe setting-key names and four feature
  enums. Only deliberate, successful local actions count; no setting values,
  secrets, paths, consent decisions or default/migration/reset events are retained.
- `auxiliary.hours` (old `ccu.achievements.hours.v3` migration input): the numeric maximum positive-output hour streak,
  capped at 48. It is not a list of human working hours.
- `auxiliary.calendarPeak` (old `ccu.achievements.calendarPeak.v1` migration input): one verified four-completed-week average
  maximum plus measurement versions, timezone and provider-presence bitmask.
  Reuse requires matching context and complete current normalized numeric evidence.
  Claude-only peaks ignore unrelated Codex parser/period versions; rule version,
  timezone, provider-presence and complete-current evidence checks remain. Any
  context including Codex still requires matching parser and period versions.
  Canonical transactions merge activity sets/hour maxima and matching-context
  calendar peaks; different calendar contexts are never combined. Real hosts do
  not mirror these fields back to cached Memento entries. The empty clear fence
  wins over every old auxiliary migration input, as well as old award IDs.
- Exact audit/migration booleans and a bounded rule-ID migration draft; unknown
  fields are rejected. Clear All includes these and known older achievement schemas
  by exact name, without deleting unrelated or future state.

Non-monetary collaboration/rainbow model recognition in `achievementModels.ts`
is independent of fixed pricing aliases. Claude admits only explicit `global`,
`us`, `eu`, `jp`, `apac` and `in` Anthropic prefixes, rejecting `xx`; recognized
named-family labels without fixed rates remain unpriced. This adds no pricing
coverage or proof of upstream model identity.

The Codex reference dated 2026-12-13 (`api-reference-2026-12-openai-v1`) adds
`gpt-6.3-astra` and `openai/gpt-6.3-astra` for monetary achievements and effort
statistics. Per million tokens, the standard short-context rates are USD 8 for
uncached input, USD 0.40 for cached input and USD 40 for output. [OpenAI model pricing](https://developers.openai.com/api/docs/models/gpt-6.3-astra)

The Google reference dated 2026-12-18 (`api-reference-2026-12-google-v1`) adds
`gemini-helium` and `google/gemini-helium` (alongside its `low`, `medium`, `high`,
and `xhigh` reasoning-effort variants in Antigravity API-equivalent estimates) for
Antigravity monetary achievements while retaining previously earned awards under
`api-reference-2026-11-google-v1`. Per million tokens, Google Standard rates are
USD 1.50 for fresh input, USD 7.50 for output, and USD 0.075 for cache read.
[Google AI Studio pricing](https://aistudio.google.com/docs/pricing#gemini-helium)

Numeric evaluation reuses materialized indexes. API-equivalent achievement
themes use fixed versioned USD reference prices, exact known models and
complete component rates (including known Claude
cache-write TTL). They cover cumulative priced subtotals, closed rolling-seven-day
peaks under the unreleased migration below, and one Claude session/verified Codex task tree.
Priced subsets prove a lower bound, not a bill. Monetary history stays quiet;
only the four cumulative money tiers per provider can save unread first-record
day/zone from accepted native Claude/Codex tail-window increments. Before/after
cumulative evidence and the increment must use the same frozen public pricebook;
the increment must suffice from the prior total and be necessary to the new total
crossing the tier. Price changes, imports and rebuilds do not establish live origin.
Peak and single-session/task money awards stay quiet. A verified rolling-window
date does not establish live origin or rewrite the saved first-record date.

Monetary-origin proof is runtime-only: public provider/backend/book version,
bounded exact units, microUSD and eligible processed Tokens. The new numeric money,
exact units and proof counters are never added to the index or award file; the award
retains only public `referencePricebook` plus its ordinary bounded record metadata.
Money-only pricebook/scope invalidation does not cancel independently valid Token
receipts; common source/index, clear, OFF and disposal guards still apply to both.
A Claude backend change also invalidates the index generation and can retire pending
Token proof. Saves recheck source/scope/book, date/timezone, clear generation and OFF
under the shared lease. Failed saves retain bounded retryable proof without an
optimistic date. Same-book provisional peer history written after the accepted
baseline sequence may be repaired; pre-baseline history or a different pricebook
keeps its saved basis/date. One accepted update uses the existing notice batch.

The existing Codex effort-breadth details consume an optional six-row runtime
`effortStatistics` DTO, cached by complete-current-index proof revision. It pools
each non-approval-reviewer root task × effort and requires that population's own
positive output; no raw root/session IDs, model labels or exact-unit strings reach
the UI. Processed Tokens, output and distinct qualifying roots jointly determine
progress using the existing shared tier constants. The frozen USD subtotal and
coverage are informational and do not qualify effort awards. Model/effort marginals
are never allocated proportionally; only a reconciled single-model or single-effort
population admits a known priced subset. Empty, unpriced, partial, invalid and
overflow states remain explicit: partial money shows a lower bound, unsafe money
is withheld; absent/incomplete evidence shows
unknown, not six zero rows. No new effort preference, rule, storage or log read is added.

Once the verified current manifest is fully indexed, positive Codex milestones
may use independently verified lineages, excluding conflicting branches and
descendants. Sound witnessed dates support activity/family/weekly Token lower
bounds. When the only gap is an isolated child session with a missing parent
and all its usage reconciles to verified dates, those dates are excluded from
Codex shared-day counts and any four-week windows that include them are skipped.
Only fully covered days and windows can contribute to these lower bounds.
Unlocated gaps still block these calculations. Partial history cannot prove
zero or update the retained four-week peak.
Weekly money revalidates the full-census revision and day vectors, then requires
exact billable/model date equality in each selected fully dated file. Only positive
amounts support a partial-scope lower bound; partial zero-only/empty remains pending.
Date coverage does not imply pricing coverage: unknown prices and overflow retain
their existing states. Cumulative/task scopes and reference prices are unchanged.
This selection stays in memory; no new scan, network call or persistence is added.
Codex's per-file index additionally
stores positive-output UTC hour IDs with a verified byte offset and excluded-lineage
event count: at most 32,768 hours per file and 524,288 unique hours per snapshot.
Capacity exhaustion fails closed instead of certifying a partial hour history.
Existing indexes can complete this proof through a bounded, resumable pass, leaving
primary token totals intact. With achievements off, no extra historical proof pass
is scheduled; ordinary new-log indexing still runs.

Refreshed grants require current verified evidence; displayed stale statistics
after a refresh failure cannot grant new awards. Saved legitimate awards remain
available when the underlying rolling window expires. Source changes and clearing
invalidate queued evidence. Continuous output means recorded output in each UTC
hour, not continuous human work. Week-based rules use the configured timezone;
partial dates cannot be counted as proven zero-use dates.

Badges cover local history, which may include shared accounts and multiple sign-ins.
They do not certify identity, skill, productivity, subscription allowance or bills.
Badge sharing exports only selected public rule labels, tier markers, bundled icons,
caveats and the fixed public repository link
`https://github.com/ClaudeCodeUsage/ClaudeCodeUsage`, not source paths, account data
or logs. The SVG hyperlink contains no user-supplied URL or tracking parameters;
preview/export does not fetch it. It adds no automatic network request, external
image dependency or personal metadata. Long labels wrap with reserved spacing;
the accepted immutable preview/export seal remains unchanged. Choose up to nine earned badges
and accept a local preview before export; no automatic export, sign-in or upload.

## Clear and migration behavior

Separate Command Palette actions rebuild the Claude or Codex derived index, clear quota
history, clear advice data, reset UI or sharing preferences, and remove the BYOK
secret. “Clear all extension-derived data” first lists its targets. These
maintenance actions stay out of the dashboard Settings tab so it remains
concise. None of them deletes Claude or Codex source logs or provider-owned
credentials.

Codex indexes are isolated by log directory, profile-local salt, and data
timezone, even when VS Code profiles share extension storage. An owned legacy
checkpoint can be adopted using metadata alone; unprovable, malformed, or
oversized legacy data is left untouched. Rebuild affects the active index only
and leaves an empty checkpoint to prevent legacy resurrection. Clear All removes
all exact legacy/scoped index families in this extension storage, never locks,
lookalike files, or provider logs. Other running instances are not stopped and
may later recreate their own derived data. A separate test window or profile
does not by itself prove that its persistent writes are isolated.
When switching timezone with no target checkpoint, a complete, proven same-source
checkpoint may be reused read-only; date/hour buckets migrate without restarting
primary history. Optional reads have a shared 256 MiB / 16-candidate limit.

Codex model labels may include bounded namespace segments separated by `/` or
`:`. Explicit filesystem paths, URLs, and identity-shaped segments are rejected.
Older parser checkpoints trigger a one-time, resumable rescan from local logs to
restore these model labels. Coverage reports the rebuilt subtotal during the rescan.
Custom dashboard rates (`customModelPricing`) apply to dashboard API-equivalent
estimates and do not expand frozen achievement reference pricebooks.

Clearing all quota history atomically replaces the quota store with one valid
empty schema-2 document and removes only its exact quarantine/interrupted-write
siblings under the same cross-process lease. A provider/account-only clear
fails closed when quarantined data or an unresolved legacy migration cannot be
assigned safely; the user may then explicitly choose the all-history clear.
Every clear that covers Claude, including Clear All, also removes the
`quota-scope-labels-v1.json` scope-name list and its interrupted-write
siblings under that lease; a Codex-only clear keeps it.

Observations and scope names from one successful response share a write lease;
clear/cancellation ownership is checked inside that lease and before updating
in-memory history. A refresh started before clearing cannot restore the cleared
host history or recreate the scope-name file in a later write. Adopting another
window's quota also selects the matched account's history from the same read-only
snapshot. Invalid shared snapshots are ignored without quarantining or renaming
files; this does not add retained fields or broaden any deletion scope.

Clear All deletes an exact catalog of released setting/state names, not every
key beginning with `ccu.setting.`. Unknown or future keys are preserved. Before
any mutation it checks all currently visible configuration scopes; an
unregistered legacy setting that VS Code cannot safely update blocks the whole
operation, leaves existing data intact, and is reported for manual removal.
Queued activation writes are drained before deletion and exact postconditions
are verified afterward. If the Webview cannot acknowledge its allowlisted
browser-state reset, a value-free pending action marker is retried on the next
panel open instead of reporting a false success. The reset button inside the
sharing workspace uses this same host request → request-id client reset → ACK
path; it reports browser-storage deletion failures and applies defaults only
after the allowlisted deletion succeeds.

This clearing boundary is separate from the opt-in Session Actions feature.
That feature can move one user-selected Claude session log to the OS trash only
after its own modal confirmation; it never participates in Clear All.

v2.3.1 validates and atomically migrates known legacy quota/config state before
removing the legacy copy. Corrupt or future-schema files fail closed; an old
valid file is not overwritten until the replacement validates. Uninstall may
leave host-managed extension storage behind, so the explicit clear command is
the reliable deletion route.

VS Code only lets the running extension inspect Global, the current Workspace,
and currently open Workspace Folder configuration scopes. A legacy value that
exists only in a closed workspace remains there until that workspace is opened
and the clear control is run again (or the setting is removed manually).

## Known limits

This inventory describes data contracts, not a release or acceptance record.
Native/F5, installed-package and performance checks require their own evidence;
browser checks do not establish those results. Live monetary award dates are
limited to verified cumulative crossings; other monetary scopes remain historical.
Source-level guards check source contracts, not executed UI transitions, native
Webview behavior or installed-package acceptance.

- A reset that never appears in an official response or local structured event
  cannot be reconstructed. Day-only Codex evidence lowers boundary confidence.
- Local Codex histories may include several sign-ins. Current-cycle total/unused
  estimates retain the low-confidence local-history approximation described above.
  Multiple distinct quota series mapped to one completed window remain used-only;
  the extension never invents an account split. Accurate per-account separation
  remains deferred to multi-account support.
- API-equivalent values use currently known public API prices and pricing
  coverage. They are estimates, not provider bills or subscription prices.
- Retention of source logs is controlled by Claude Code and Codex, not this
  extension.

## Unreleased visualization data boundaries

Project controls extend the existing provider-scoped `projectUsageMatrix` Webview
state with `scale`, up to 200 opaque `filters`, a `filterScope` and a bounded
selection key, alongside range/view/expanded. Selection is encoded as
`range:scale:h:handle:period` for heatmap cells or `range:scale:t:period` for trend
periods. It does not persist rendered project labels or detail text. Details are
rebuilt from matching current DOM data; old free text is not restored as a detail.
Handles are stable local pseudonyms: SHA-256 over `vscode.env.machineId`, a fixed
project-filter namespace, provider and the host-only project key, truncated to
32 hexadecimal characters. This is not encryption or a claim of global anonymity.
Filtering messages must match the current document/provider/scope and available
handles. Unavailable restored handles are not sent; their saved filter and
selection are cleared. Stable handles retain valid choices across same-source reloads.

Before rendering a provider, the host replaces that provider's handle map with
at most 200 selectable projects, so the two-provider map has at most 400 entries.
The projection cache is runtime-only, weakly keyed by the materialized snapshot
and capped at 12 results per snapshot. `clearProjectChartRuntime` drops the host
selection, handle map/scope and cache on panel disposal or UI/all-client reset;
it also runs when Claude source data is cleared, its directory/error/timezone
changes, or Codex has no view, is disabled, loses current evidence or changes
timezone. Reset UI State additionally clears the Webview state. These operations
do not delete provider logs; rebuilding controls uses current aggregates only.
No source-log scan, disk chart cache, upload or network path is added.

These changes reuse existing data owners and add no source scanner, credential
lookup, background collection or publication path. The two shared STATE flags
`showUsageThroughput` and `showUsageChange` default to false and persist as
`ccu.setting.showUsageThroughput` and `ccu.setting.showUsageChange`. They follow
the existing settings reset/clear catalog; Reset UI State clears disclosure and
selection state, not these feature preferences.

`ccu.setting.statusBarProvider` also accepts pairs and all three providers.
`ccu.setting.statusBarMultiMetric` stores `weekly` (default), `fiveHour` or
`usage`. Both are display preferences in the existing settings backup and reset
catalog. A combination reads existing in-memory snapshots for enabled providers.
It leaves tracking and CLI permissions unchanged. A missing or expired window
shows a dash. Antigravity shows the highest utilization among available pools for
that period and names the pool on hover. The status bar stores no quota history.

The optional `codex.statusBarUsageFormat` adds one bounded STATE preference,
`ccu.setting.codex.statusBarUsageFormat`: a validated string of at most 120
characters, defaulting to empty. It follows the existing settings reset and exact
Clear All catalog; Reset UI State does not reset this setting. Rendering uses
existing local usage aggregates only. No new usage data, scanner, network request
or dependency is added, and no rendered status-bar history is persisted.

Numeric diagnostic DTOs and rendered results remain runtime-only. Off bypasses
projection; source/configuration invalidation, clear/reload and disposal retire
cached results. Daily diagnostics use materialized processed/output totals and
available model/role partitions. Codex supplies at most 30 days through a lazy
host-only adapter. Antigravity uses the existing daily totals and model counts.
Missing days stay unknown. These displays add no diagnostic history files or
quota observation fields. A complete closed-seven-day statistic is bounded textual context.

Compact amount layout is one additional bounded browser preference,
`ccu.combinedHeatmap.presentation`, cleared with the other sharing keys listed
above. It defaults to standard; Token/hidden-amount output canonicalizes to
standard even when a compact amount preference is remembered. One accepted SVG
remains in memory, with layout included in its identity. Integer rounding does
not turn a partial subtotal into a guaranteed rounded lower bound. Partial amounts carry a priced-subtotal label. Coverage remains in the
description and tooltips in compact mode.
Saving reads back only the exact destination URI just written and compares it
with the accepted bytes; this verification adds no source-log or credential read.

The rolling-seven-day achievement change writes no new history file. It keeps
the canonical v2 envelope and existing clearing/generation rules, reads catalog
versions 2/3, and writes catalog version 3. Thirteen affected achievement IDs use
rule version 3 for new awards. Retained rule-version-1 calendar-week records,
their original dates/provenance and pins are preserved and labelled as legacy;
they are not silently recertified. The new window start/end dates are runtime
derived evidence, not added per-window persistent usage receipts. An older reader
may reject unknown catalog/rule versions; this is not a universal downgrade-write
guarantee. This supplement supersedes the earlier Monday-week wording only for
those peak-award rules; active-week measures and real quota cycles remain separate.

Cache-field availability for the optional Codex status template is one optional
boolean in the existing per-file parser checkpoint, projected into runtime scopes.
It records whether all retained contributing input had explicit valid cache fields;
missing fields or older checkpoints remain unknown. Normal parsing updates it;
there is no forced rescan, new file, timer, or change to numeric token accounting.
中文：新状态栏仅沿既有逐文件解析检查点保留一个可选缓存字段可用性布尔值；缺失字段及
旧检查点保持未知，由普通解析更新，不强制重扫、不增加文件／定时器，也不改变数值统计。

## Antigravity (Beta) Provider Supplement

- **Source logs (`R3`)**: Strictly read-only local `transcript.jsonl` files under `~/.gemini/antigravity/brain/<id>/.system_generated/logs/` or `~/.gemini/antigravity-cli/brain/<id>/.system_generated/logs/` (or user-configured `claudeCodeUsage.antigravity.dataDirectory`). Never modified or deleted.
- **Project inference** (`antigravity.inferProjects`, on by default, machine-local) uses only the default log locations. Reads the local `folderUri` or `gitFolder.folderUri` resources of `~/.gemini/config/projects/<id>.json` (up to 256 entries, 4 MiB total and 512 folders). For a valid planner step, only the structured `Path` argument of `read_file`, `write_file` or `edit_file` is compared with those folders. It never opens the referenced files. One unique matching directory across the session yields a folder name marked as inferred. No match or conflicting matches leave it unattributed. Folder names are visible in the dashboard and user-requested project and session reports. The derived index stores only machine-keyed digests for the folder and catalog revision, or a conflict marker. Turning matching off hides the labels and drops these fields on the next index refresh. The setting stays out of portable backups.
- **Derived incremental index (`P1b`)**: Stored atomically in `globalStorageUri/antigravity-index-v1-<hmac>.json` with HMAC-pseudonymized `fileKey` and `sessionKey`, numeric token totals, UTC hour buckets, and quality flags. Raw prompts, response bodies, thinking text, tool arguments, conversation titles, and absolute filesystem paths are never persisted. Cleared via `claudeCodeUsage.rebuildAntigravityIndex` or `claudeCodeUsage.clearAllDerivedData`.
- **Opt-in quota tracking (`antigravity.quota.enabled`, default `false`)**: When explicitly enabled, invokes the documented `agy -p /usage --output-format json` command without a shell to read remaining fraction windows (`5h`, `weekly`). Raw stdout/stderr and account details are never logged or persisted; sanitized numeric observations stored in `quota-observations-v2.json` (`source: "antigravity-cli-usage"`) are cleared by `clearQuotaHistory` / `clearAllDerivedData`.
- **Custom model pricing (`customModelPricing`, default `""`)**: Optional user-edited JSON map stored in extension `globalState` (`ccu.setting.customModelPricing`) to price unverified or custom models locally without network calls. Cleared by `clearAllDerivedData` or setting reset.
