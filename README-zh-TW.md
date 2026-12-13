# Claude Code 使用量監控

🌐 **語言**: [🏠 Main](README.md) | [English](README-en.md) | [Deutsch](README-de-DE.md) | **繁體中文** | [简体中文](README-zh-CN.md) | [日本語](README-ja.md) | [한국어](README-ko.md) | [Português (Brasil)](README-pt-BR.md) | [Bahasa Indonesia](README-id.md) | [Türkçe](README-tr.md) | [Français](README-fr.md)

---

**看清 Claude Code 與 Codex 的本地用量，讓 AI 幫你用得更好。** 不是帳單工具。Claude 保留成本與配額檢視；Codex 依自己的 token 與行為語意提供分析。

> **它是什麼**：一個 VS Code 狀態列小工具，讀取本地 Claude Code 與 Codex 用量日誌，依各自語意顯示 token、配額與估算值；並提供可選的建議，協助減少不必要的消耗。
>
> **它不是什麼**：帳單工具。Claude 成本與 Codex API 等效成本均為估算值，不是訂閱扣款或發票；實際帳單請以相應供應商帳戶為準。Codex 配額僅為本地最後觀測，並非即時餘額。

> 截圖包含英文與簡體中文介面。完整功能說明請見[主 README](README.md)。

## 視覺化與配額更新

- Claude 與 Codex 成就頁採用一致的新佈局。成就保留原圖尺寸，等級飾件沿外緣展開；分享卡突出圖案、徽章置中排列，保留原授獎資格。
- 專案圖表集中顯示 30／90 天範圍、已索引 Token 小計與涵蓋狀態，圖例數值對齊以利比較。初始顯示近期日期，並保留使用者捲動位置；日／週／月尺度、專案篩選及未知／零／部分小計的區別均保留。
- 金額分享可選緊湊版式，預設仍為標準。各供應商的金額分開顯示。修改設定後須重新接受預覽，儲存後會讀回 SVG 原始位元組並核驗。
- 七天用量及分供應商金額成就依已結束的連續七自然日核驗；舊獎項保留原紀錄並註明舊規則，證據不足時不補造日期。實際額度重置週期不變。
- Codex 的 API 等值金額成就及各推理檔位的費用統計已納入 GPT-6.3 Astra。已取得的徽章保留原參考價版本。
- Claude、Codex 和 Antigravity 的分析頁先顯示所選期間的重要數據，再列出觀察、依據與建議。每實際經過小時的輸出及已觀察用量變化預設關閉，保留部分涵蓋說明；小時輸出不是生成 TPS，變化不證明因果。
- Codex 可透過選填的 `codex.statusBarUsageFormat` 同時顯示輸入、輸出與快取用量；留空沿用目前指標。詳見[格式說明](CHANGELOG.md)。
- Claude 配額查詢更新 OAuth 重新整理網址，並儲存輪換後的憑證。詳見[本機資料](LOCAL-DATA.zh-CN.md)。

上述更新保留本機用量處理；Claude 配額查詢沿用現有 OAuth 重新整理流程。詳見[本機資料與清除](LOCAL-DATA.zh-CN.md)。

## 截圖

### 狀態列

![狀態列](images/v2-status-bar-en.png)

將滑鼠移到配額指示器上可看到明細：

![配額提示](images/v2-quota-en.png)

### 儀表板

![儀表板](images/v2-dashboard-en.png)

### v2.3 Codex 與比較

![Claude 今日，簡體中文深色主題](images/v2.3.1/claude-today-zh-CN-dark.png)

![Codex 概覽，簡體中文深色主題](images/v2.3.1/codex-overview-zh-CN-dark.png)

![Codex 每週額度估算，英文深色主題](images/v2.3.1/codex-weekly-estimate-en-dark.png)

![Claude 與 Codex 綜合熱力圖，英文淺色主題](images/v2.3.1/compare-heatmap-en-light.png)

![專案活動矩陣，英文深色主題](images/v2.3.2/project-activity-matrix-en-dark.png)

以上五張 v2.3 影像使用正式儀表板渲染器、合成資料與 VS Code Light+/Dark+ 主題變數產生，不是個人用量或帳單證據；原生 VSIX 安裝另行驗證。

- Codex 狀態列分別顯示**今日已用 token**和**剩餘額度**：已用 36% 時顯示 `wk 64%`。提示卡保留使用進度條、重置時間與換行說明；額度是本地最後觀測，不是即時餘額。
- 週期明細預設收合，分享設定位於預覽下方。分享工作台預設開啟、可關閉；色階可選分位數、對數或線性。
- CLI 呼叫須留下帶 usage 的持久工作階段日誌才能計入。未保存的呼叫無法回填；今日與最近 30 天使用設定時區。
- Codex 歷史補齊完成後，一般日誌追加與新增檔案不再閃現補齊提示；工作階段身分歧義仍有品質說明，但不重複啟動無法消除歧義的補齊工作。真正未完成的索引與重試提示仍保留。
- Projects 為兩個 provider 新增僅 Token 的 30／90 天「專案 × 日期」熱力圖與每日堆疊趨勢，並保留精確提示、涵蓋狀態、有界列數及「其他專案」長尾。

## 功能特色

- **狀態列** — 今日成本、當前 session 成本，以及真實的 5 小時 / 每週配額（`5h:N% wk:N%`），透過 Claude Code 自身的 OAuth 工作階段讀取，無需設定。
- **配額格式** — ⚙ 設定可選內建（預設）、僅 5 小時或僅每週；選「自訂」時才會顯示範本輸入欄。
- **儀表板分頁** — 今日 / 最近 30 天 / 全部時間，外加 **Sessions / Projects / Content / Branches**，皆可排序。
- **堆疊式成本構成圖**，含 Y 軸與參考線 —— 一眼看出每日 / 每月的成本中，輸入、輸出、快取寫入、快取讀取各佔多少。
- **Content 分頁** — 估算哪些內容消耗你的 token（你的提示 vs 工具結果 vs 助理輸出 / 思考）。
- **AI 建議**（選用）— 先呈現本機證據與可解釋行動。可選的自備金鑰個人化預設只含聚合資料；提示樣本需要另行同意。完整請求會先精確預覽，再由你另外按下「傳送」；有用 / 無用 / 已套用回饋只留在本機。單一建議可暫停有限期間，期間會從摘要移除，期滿或手動恢復後再顯示。
  撤回建議的資料授權會立即使預覽失效並取消進行中的建議請求；已傳出的位元組無法收回。
- **多廠商定價** — Opus 4.x / Sonnet 4.x / Haiku 4.5 對照 Anthropic 官方定價；OpenAI / Gemini / DeepSeek / Kimi / GLM / Qwen 參考價，含家族感知回退。`Refresh Token Pricing` 可拉取 LiteLLM 即時價格。
- **個人化** — 語言、時區、小數位數、精簡數字、專案分組、儀表板自動刷新開關。

## v2.6 新功能

- **預算與匯出**：可設定每日或每月預算、選擇開啟提醒、匯出 CSV 或 JSON 用量報表，並備份儀表板設定。工作階段報表涵蓋所選日期內已建立索引的所有工作階段。比較頁按供應商分別顯示費用估算。Codex 費用估算已支援 GPT-6.3 Astra。
- **索引與分析**：背景執行緒儲存 Claude 本機用量索引，供下次啟動重用。日誌有提供資料時，可檢視原生思考 Token、快取時長、推理強度與子代理活動。Codex 和 Antigravity 的分析頁採用與 Claude 相同的版面，僅顯示可從各自本機紀錄確認的指標。
- **成就與額度**：新增 Antigravity、跨供應商及 Claude 工作方式成就。校準記錄時會一併核對 Antigravity 的本機歷史記錄。資料充足時，在 Claude 狀態列範本加入 `{5h.eta}`，即可查看預計多久用完 5 小時額度。Claude 額度預測可在用量明細下方展開。每週額度的 API 等效估算以簡短標籤標示週期及定價涵蓋情形。
- **狀態列與側欄**：滑鼠移至狀態列時可顯示快捷操作或多供應商摘要，也可啟用用量側欄查看用量、額度與工作階段詳情。狀態列可同時顯示任兩家或全部三家已啟用的供應商，例如 Codex + Antigravity。可查看每週或 5 小時額度的已用比例，也可顯示各自的用量指標。預設仍為「自動」。
- **日期與分享**：在資料上方切換共用的日期範圍。分享與比較頁先顯示用量比較，再提供分享工具。部分模型缺少價格時，分享的熱力圖會標示「已定價小計」，日期格不再使用虛線外框。
- **工作階段與設定**：從日期、模型、專案或分支切換到對應的工作階段，並在側面板閱讀 Claude 對話。設定支援搜尋、狀態列格式預覽及以表格編輯模型費率。Antigravity 工作階段的檔案操作只符合一個已登記資料夾時，專案名稱旁會標示「推定」。

詳見[更新日誌](CHANGELOG.md)和[本機資料與隱私](LOCAL-DATA.zh-CN.md)。

## v2.5 新功能

<details>
<summary>v2.5 版本 · 本機成就、額度節奏與壓縮紀錄</summary>

- **本機成就** — 查看已獲徽章、進度與下一目標。預設開啟，可在設定的「本機成就」
  （`enableAchievements`）中關閉。日期依據保留日誌，不代表完整帳號歷史；手動校準可更新支援的日期。
- **成就分享卡** — 選擇已獲徽章、預覽卡片，再明確匯出為本機 SVG；不需 GitHub 登入，不會自動上傳。
- **熱力圖分享** — 可選 Claude、Codex 或兩者，顯示 Token 或主動選擇的 API 等效金額。
  金額為估算而非帳單，兩個供應商的金額分開顯示。
- **每週額度節奏** — 預設關閉，可依既有每週額度觀測查看用量趨勢預測；需要新近、可信的資料，
  目前 Codex 日誌尚無法提供此預測。
- **壓縮 Codex 歷史** — 支援在本機讀取 `.jsonl.zst` 與 `.jsonl`，不改寫來源日誌、
  不儲存解壓副本，同一份歷史不會重複計數。

日期涵蓋、匯出、儲存與額度限制詳見[更新日誌](CHANGELOG.md)及[本機資料與隱私](LOCAL-DATA.zh-CN.md)。

</details>

## Antigravity (Beta)

- **唯讀本機對話日誌索引** — 支援讀取 `~/.gemini/antigravity/brain/*/.system_generated/logs/transcript.jsonl` 與 `~/.gemini/antigravity-cli/brain/*/.system_generated/logs/transcript.jsonl`（或自訂 `antigravity.dataDirectory`），僅在擴充功能儲存區保存增量位移與衍生索引，不觸碰 Antigravity SQLite 狀態檔。
- **選填官方 `agy` 額度查詢** — 預設關閉（`antigravity.quota.enabled`）；開啟後以唯讀子行程呼叫本機 `agy -p /usage --output-format json`（含冷卻快取），顯示模型池剩餘額度與依模型池對齊的每週等值估算。
- **自訂模型單價覆寫** — 可透過 `customModelPricing` JSON 為未定價模型設定費率；未設定時維持 Unpriced（`—`）。
- **三端分享與比對** — 提供 `Antigravity (Beta)` 與 `Compare` 分頁，以及三供應商熱力圖匯出（`claude`、`codex`、`antigravity`、`both`、`all`）。詳見[本機資料與隱私](LOCAL-DATA.zh-CN.md)。

## v2.4 新功能

<details>
<summary>v2.4 的主要更新</summary>

- **減少更新干擾**：暫停自動更新同時作用於兩個頁面，背景收集與狀態列仍運作。
  失敗保留已驗證資料，回填與等待重試分開顯示；未變更的隱藏面板復用有界快取。
- **預覽與設定一致**：AI 預覽顯示實際地址、協定與模型，不靜默切換供應商。
  分享卡匯出使用已接受的 SVG，變更控制項後須重新預覽。還原預設保留 API 金鑰；
  Codex 目錄修正欄位在兩個設定頁都可用。
- **計價診斷防護**：未知模型警告在每次擴充功能宿主執行期間去重並限制總量，
  修正 [#122](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/issues/122) 的逐筆警告洪流。
  已過期的分析檔案保留空貢獻，避免打斷增量更新。
- **新模型與更新防護**：Opus 5.5、Sonnet 5.5、GPT-6.1 Sol、GPT-6 Sol 與 GPT-6 Luna
  採用獨立的標準及快取價格。異常模型欄位不會中斷整批索引，統計桶每輪只複製一次；
  背景結果佇列與手動價格更新均設有容量限制。未知 Codex 型號仍不計價。
- **大量歷史更新優化**：未變更的內容歸因復用資料，AI 控件仍即時更新；顯示設定
  不再重複冷讀已完成的索引工作，遲到索引結果也不能覆蓋剛更新的價格。
  今日用量歸因按自然日快取，同一小時內未變更的輪詢可更新倒數計時，不遍歷完整歷史；
  整點更新隱藏面板時，內容週歸因仍重新計算一次。
- **升級相容保護**：未變更的輪詢保留已確認預覽；切換 Claude 目錄即清空舊來源，
  不受頁面暫停影響。已有密鑰而未明確設定協定時保留舊 Anthropic 格式。
  若預覽提示不相容，請在設定中明確選擇 API 格式與網址後重新預覽。
  新安裝採用 OpenAI 相容預設，不會因升級將舊密鑰靜默轉送至其他供應商。
- **Codex 狀態列與捲動**：預設精簡指標顯示今日已處理 Token，獨立的每週額度顯示
  剩餘比例。捲動期間面板更新會短暫延後，並設有最長等待邊界。
- **統一、預覽優先的分享工作台**：全寬匯出預覽成為視覺焦點，控制項統一置於下方；
  一個呈現方式選擇器即可切換**綜合活動熱力圖**、**Claude 分享卡**與 **Claude token
  熱力圖**。綜合呈現只在兩個供應商都有真實資料時出現，後兩種舊版呈現仍只使用 Claude 資料。
- **相容入口，不再重複面板**：`exportShareCard`、`exportHeatmap` 與
  `publishHeatmapToGitHub` 繼續保留並開啟對應預覽。`enableShareCard` 仍是唯一可見的
  分享開關且預設開啟；退役的 `showHeatmap` 僅為一個版本的狀態相容與有界清除而保留。
- **嚴格的本機產物與供應商邊界**：切換、預覽和本機 SVG/Markdown 匯出只使用已物化彙總，
  不發出網路請求，也不登入 GitHub 或取得 profile／頭像／名稱。只有 Claude 熱力圖中獨立的
  **發佈到 GitHub** 動作可以連線；它仍僅支援公開儲存庫，並在寫入前確認精確目標及建立／覆寫動作。
  綜合活動不代表帳單、生產力、能力或跨供應商等價。

</details>

## v2.3 新功能

<details>
<summary>展開 v2.3 的 Codex、比較與歷史功能</summary>


- **v2.3 系列持續完善**——新增 GPT-6 Astra、Fable 5.1 模型中繼資料與
  可選 AWS Bedrock 定價，提供固定參考匯率幣別選擇、僅 Token 的 30／90 天
  專案活動矩陣、完整的月/日/小時下鑽、保留介面狀態的重新整理、無障礙圖表，以及更低的 watcher/標題
  索引開銷。逐修補版本明細只保留在 CHANGELOG 與 GitHub Releases。
- Codex 用量記錄只會從 `sessions/**/*.jsonl` 與 `archived_sessions/**/*.jsonl` 中發現；憑證、資料庫與未知檔案仍明確排除。此外，擴充功能會精確串流讀取 `$CODEX_HOME/session_index.jsonl`，僅將 `id` 對應到 `thread_name`，用於真實執行緒標題。標題中的絕對路徑會先去識別化，標題只保留在記憶體。用量 JSONL 會逐行串流並暫時解析，以擷取白名單內的用量與結構中繼資料；提示、回覆、命令和工具參數欄位不會被檢查或用於分析，也不會被保留或持久化。
- **已處理** = 輸入 + 輸出；**未快取用量** = 未快取輸入 + 輸出；**快取輸入**仍是輸入的子集，reasoning 仍是輸出的子集。概覽也會依「快取輸入 / 輸入」顯示輸入快取命中率。Codex 不顯示帳單成本；首張摘要卡會針對目前範圍顯示明確標示的 API 等效成本估算，「全部時間」則依同一定價口徑顯示每週趨勢。Claude / Codex / Compare 仍維持各供應商口徑獨立。
- Codex 的**今天**指設定時區中的目前自然日。頁面會顯示精確的每小時 API 等效成本，並將 Token 構成保留為獨立檢視；每日與每月主圖也預設顯示 API 等效成本，Token 構成仍分開呈現。只有精確符合的已知模型才參與計價，未知模型維持未定價，定價涵蓋率始終可見。這個相容 schema 3 的增量小時 sidecar 會保留最近 30 天的稀疏日期 / 小時分桶，支援檢查點與續傳、淘汰第 31 天，並在展開日期時不讀取 JSONL。Codex 按月圖表與表格會按月份由舊到新顯示。
- 單次請求 Token 歸因優先採用有效的 `last_token_usage` component；其中 `total_tokens` 表示目前上下文大小，不是該次請求的用量。只有完整的 total-plus-last 數字簽名能證明同一假名化 rate-limit 來源或相鄰記錄發生重播時才去重；缺少 last snapshot 時回退為 cumulative lineage high-water。升級後會自動重建一次索引，期間持續顯示已索引小計。
- Claude 與 Codex 的「全部時間」/「比較」會直接依本機 Token 日誌計算歷史已用等價值。最新且有效的官方重設觀測會錨定一組唯一、互不重疊的每週週期，每筆用量只計入一個週期；沒有可用觀測時，僅已用歷史才回退到 UTC 週一至週一的自然週。只有真正不同的 quota series 且其未來重設重疊、未對齊時才視為衝突；同一 series 的觀測仍維持為一個 series，並可按低可信度近似顯示，不會再建立第二個「目前週期」。週期範圍與重設時刻會分開呈現。Codex 的 account-wide `codex` 觀測可同時裝飾歷史與目前週期；若重設時間偏離七天網格，就依觀測時間映射到對應展示週期。檔案來源、重設漂移或日切片跨邊界時仍可給出總額度近似，但會降低可信度並標示為近似。檔案鍵不是帳號身分，因此同一個 home 中符合條件的本機檔案會一起參與；即使本機 quota series 重疊，目前週期仍採用最後一次真實觀測提供低可信度混合估算；歸屬不清的已結束週期或沒有可用觀測的週期維持僅已用值，不會虛構帳號拆分。任何內部一致且有觀測的週期（包括目前週期）都可顯示總額度與未用耐用度估算；歸屬或邊界不確定時降低可信度，而不是靜默顯示破折號。Codex 用量按日切片保存，Token 仍只計入一個週期；此顯示規則不改變索引 schema，也不會觸發重建。歷史統一套用目前官方 API 單價；這是代理估算，不是帳單、官方餘額或官方訂閱價格。此面板預設開啟，可在設定中透過 `showWeeklyEquivalentValue` 關閉。Claude 從此版本開始依本機 profile 記錄額度觀測。
- 切換到 Codex 後仍沿用既有的今天 / 最近 30 天 / 全部時間 / 工作階段 / 專案 / 內容 / 設定結構，並依 Codex 語義調整標籤。兩個供應商共用同一組 render function、HTML class、圖表、表格、間距與響應式規則；時間序列圖維持寬度對齊，密集內容只在各自區域內捲動。Codex 建議使用已索引的 30 天結構化證據。
- 根任務使用經過路徑去識別化的最新真實執行緒標題；子任務優先使用自己的真實執行緒標題，缺少時使用其回報的暱稱並顯示父級 / 根任務標題；這些資訊仍缺少時採用本地化的中性回退名稱。專案名稱使用 Git 儲存庫名稱，非 Git 目錄則使用資料夾的末級名稱。擴充功能不會虛構無法可靠統計的 Branches 或 Workflows。
- 最近 7 天與 30 天依設定時區中的事件發生日精確切片。遷移或重建未完成時，Codex 的卡片、表格、專案、工作階段、建議與狀態列都會明確標為**已索引小計**，並排除未驗證的舊版總量。偵測到 Codex home 後會立即顯示供應商分頁；首次建立索引期間會在頁面內即時顯示精確的已索引檔案數、百分比與容量進度，「比較」則等到兩個供應商都有真實資料後才出現。產生第一個原子檢查點後，完整的小計儀表盤會在索引繼續期間保持可用；進度提示不會取代卡片和表格。所選 Codex home 不區分帳戶，因此同一目錄中多個登入帳戶留下的記錄會合併統計；本機記錄沒有可靠的帳戶身分欄位，額度卡只能保留**最後觀測**，不會相加。
- 每則建議只在已索引的 30 天結構聚合有證據時顯示觀測、易讀證據和條件式行動；沒有證據就不會產生泛化建議。
- 持久索引保存使用本機鹽值產生的假名化鍵、數值與結構聚合，以及經過去識別化的專案、目錄、agent、模型、effort、角色、時間和品質中繼資料；絕不保存原始 ID、完整路徑或儲存庫 URL、執行緒標題或對話正文。
- 共用設定分頁在 Codex 下只顯示通用與對 Codex 有效的選項。Codex 資料收集和本地 Codex 建議可分別關閉；背景監聽延遲可設定（預設 30 秒，也可關閉或選更長間隔）。首次建立索引或舊索引遷移尚未收斂時，會取得一次受限的 64 GiB / 16,384 檔案輪次串流上限；這不會預先占用等量記憶體，且仍可取消、可續傳。收斂後，背景工作恢復為 128 MiB / 64 檔案輪次，永遠可見的「重新整理」使用 2 GiB / 512 檔案輪次。未變更的常規重新整理仍不會讀取用量 JSONL 內文。

</details>

## 安裝

在擴充功能檢視（`Ctrl+Shift+X`）搜尋 **`Claude Code Usage`**，或：

```
ext install GrowthJack.claude-code-usage
```

也發佈於 [Open VSX Registry](https://open-vsx.org/extension/GrowthJack/claude-code-usage)，供 Cursor / Windsurf 使用。

## 設定

在儀表板的設定頁使用 **匯出設定** 和 **匯入設定**，以 JSON 檔案移轉可攜式偏好設定。憑證、本機路徑、自由文字與使用資料會保留在原本的安裝中。

介面語言可選擇 `tr`（土耳其語），或保留 `auto` 跟隨 VS Code。常用時區包含 **(UTC+03:00) İstanbul**（`Europe/Istanbul`）。

開啟設定（`Ctrl+,`）並搜尋 **`Claude Code Usage`**。所有設定皆為選用，最常用的：

- `language` — 介面語言（`auto` / `en` / `de-DE` / `zh-TW` / `zh-CN` / `ja` / `ko` / `pt-BR` / `id` / `tr` / `fr`）。
- `timezone` — 日期顯示用的 IANA 時區（如 `Asia/Hong_Kong`）。
- `usageLimitTracking` — 顯示真實的 5 小時 / 每週配額指示器。
- `showCost` / `showContext` — 切換狀態列的成本項目與上下文視窗佔用指示器（類似 `/context`）。
- 上述狀態列項目皆可個別隱藏：將 `usageLimitTracking` / `showCost` / `showContext` 設為 `false` 即可只隱藏該項。
- `advice.apiKey` — AI 建議與 Usage Optimizer 共用的自備 API key（Anthropic 或 OpenAI 相容 endpoint）。
- `pauseDashboardRefresh` — 暫停儀表板自動刷新（也可在儀表板標題列切換）。

完整設定表請見[主 README](README.md#configuration)。

## 本機資料、隱私與限制

完整清單、保留期、遷移、清除及遠端邊界見
[本機資料與隱私](LOCAL-DATA.zh-CN.md)（[English](LOCAL-DATA.md)）。

| 資料 | 本機保留 | 遠端行為 |
|---|---|---|
| 來源日誌 | 供應商擁有、唯讀，不整份複製 | 預設無 |
| Codex 索引 | 有界假名化聚合，按日誌目錄、設定鹽與時區隔離；重建只處理目前索引，全部清除包含所有精確索引檔案族 | 無 |
| 額度歷史 | 有界匿名窗口觀測，不含原始帳號 ID | 啟用時僅 Claude 查詢額度；Codex 證據留在本機 |
| UI/分享 | 篩選與可選標題/範圍/GitHub 目的字串 | 僅在精確確認後發佈 |
| 建議/金鑰 | 有界聚合證據；金鑰僅在 SecretStorage | 另行傳送精確預覽的請求 |

切換時區可唯讀沿用能證明同一來源的完整檢查點，只遷移日期／小時，不從零重建主歷史。

未出現在結構化證據中的重設無法重建；多登入歸屬不清時，目前週期會用最後一次真實觀測提供低可信度混合估算，已結束週期維持僅已用值。
API 等效價值不是帳單。來源日誌保留由 Claude Code/Codex 控制，明確清除才是移除擴充功能派生狀態的可靠方式。

## 疑難排解

**「無 Claude Code 資料」** — 確認 Claude Code 已安裝並至少使用過一次；檢查 `dataDirectory` 設定（自動偵測會查 `~/.claude/projects`）。

**一次性 Claude CLI 呼叫沒有計入** — 使用 `--no-session-persistence` 的呼叫
可能只留下提示歷史，不會寫入專案轉錄，也沒有 token `usage` 欄位。本擴充功能
不會根據提示歷史虛構 token 或成本。希望之後的審計呼叫計入時，請不要使用該參數；
過去未持久化的 token 用量無法在本機重建。

**配額顯示 `5h:--% wk:--%`** — 請登入目前的 Claude profile。憑證依序跟隨
明確設定的 `dataDirectory`、第一個有效的 `CLAUDE_CONFIG_DIR`、最後
`~/.claude`；全域 macOS 鑰匙圈項目只用於預設 profile。

**缺少較早月份的歷史** — Claude Code 會刪除超過 `cleanupPeriodDays`（預設 30 天）的日誌。若要保留更多，在 `~/.claude/settings.json` 設定 `{ "cleanupPeriodDays": 365 }`。已刪除的日誌無法復原。

**Token 總數低於 Claude Code 的 `stats-cache`** — 一次回應可在轉錄中產生
分開的 `thinking` 與 `text` 記錄，兩者帶有相同的 `messageId`、`requestId`
和完整 `usage` 向量。擴充功能按回應身分只計一次並保留最大向量；Claude
Code 的 `stats-cache` 則逐行累加。本擴充功能不會用倍率去貼合快取讀數。

**Token 數低於供應商後台** — 部分代理 / 動態工作流會將各 agent 記錄寫入子目錄，可能不完整。實際消費請以供應商帳單為準。原生工作流歸因功能規劃中。

**大量歷史資料下 CPU 佔用高或重新整理緩慢（包括 Linux）**
- V2.2.1 移除了 active 狀態下隱藏的 8 秒輪詢覆蓋，並限制首時間戳掃描。
  安裝 V2.2.1 前，可先把**即時重新整理延遲**設為**關閉**，把**重新整理間隔**
  設為 **300–900 秒**，並視需要關閉**內容分析**。只關閉儀表板自動重新整理
  並不會停止狀態列所需的日誌解析。
- 若 V2.2.1 仍持續高佔用，請執行 **Show Diagnostic Logs**，只把匿名的
  `refresh:` 行附到 issue #70；其中只有計數與耗時，不含提示詞、路徑、
  session ID、憑證或原始日誌行。

## 致謝

由 [@jack21](https://github.com/jack21) 建立、[@Carl723000](https://github.com/Carl723000) 維護。
感謝 [@ramazansancar](https://github.com/ramazansancar) 提供土耳其語翻譯，並為儀表板新增依使用日期套用模型價格與備份設定的功能（[#153](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/pull/153)）。
[主 README 的完整致謝名單](README.md#credits)依已合併的 PR、問題回報與未合併的提案分組。

開發工具 [Claude Code](https://claude.com/claude-code) 與 [OpenAI Codex](https://developers.openai.com/codex/) 另行致謝。

**歡迎提出 Issue、PR 與想法** —— 這正是專案成長的方式。

## 授權

[MIT](LICENSE)
