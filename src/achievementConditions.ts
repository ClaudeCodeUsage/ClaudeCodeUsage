import {isRollingSevenDayAchievement} from './achievementRuleVersions';
import {achievementRollingCopyFor} from './achievementRollingCopy';
import type { AchievementId } from './achievements';
import type { SupportedLanguage } from './types';

interface ConditionTemplates {
  team: (members: number, output: string) => string;
  participation: string;
  models: (models: number, output: string) => string;
  effort: (processed: string, output: string, tasks: number) => string;
  rainbow: string;
  evidence: string;
  roots: string;
  claudeCacheMastery: string;
  claudeSubagentOrchestrator: string;
  claudeEffortSpectrum: string;
  claudeSkillCraft: string;
}

// Qualification only: repetition, tier-count and family-count targets are
// already shown by the caller. K/M/B denote token counts in every locale.
const templates: Record<SupportedLanguage, ConditionTemplates> = {
  en: {
    team: (n, output) => `Per task: ≥${n} distinct subagents, each with ≥${output} output tokens; main session has output.`,
    participation: 'Each distinct subagent: ≥5K output tokens.',
    models: (n, output) => `Per task: ≥${n} distinct recognized models, each with ≥${output} output tokens. Model aliases count once.`,
    effort: (processed, output, tasks) => `Per effort tier: ≥${processed} processed tokens and ≥${output} output tokens across ≥${tasks} distinct root tasks. Pool each task and tier first; count only tasks with output in that tier.`,
    rainbow: 'Per recognized family (including supported Fable 5/5.1): ≥10M processed tokens and ≥20K output tokens. Family aliases count once.',
    evidence: 'Verified, deduplicated usage only; approval reviewers excluded.',
    roots: 'Main tasks with verifiable log ownership and recognized model usage. A task and its subagents count once together; this does not mean task completion.',
    claudeCacheMastery: 'Per deduplicated Claude session: ≥50K total input tokens, ≥80% cache-hit rate, and positive output.',
    claudeSubagentOrchestrator: 'Per Claude parent session: positive output and ≥2 distinct output-bearing subagent transcripts.',
    claudeEffortSpectrum: 'Each recognized Claude effort tier (low, medium, high, xhigh, max) backed by ≥5 distinct output-bearing sessions.',
    claudeSkillCraft: 'Per deduplicated Claude session: ≥1 invoked skill, plugin, or workflow tag and positive output.',
  },
  tr: {
    team: (n, output) => `Her görevde ≥${n} farklı alt ajan, her biri ≥${output} çıkış belirteci üretmeli. Ana oturum da çıkış üretmeli.`,
    participation: 'Her farklı alt ajan ≥5K çıkış belirteci üretmeli.',
    models: (n, output) => `Her görevde tanınan ≥${n} farklı model, her biri ≥${output} çıkış belirteci üretmeli. Model takma adları bir kez sayılır.`,
    effort: (processed, output, tasks) => `Her düzeyde ≥${tasks} farklı ana görevde toplam ≥${processed} işlenen ve ≥${output} çıkış belirteci. Önce her görev ve düzeyin toplamı alınır. Yalnızca o düzeyde çıkış üreten görevler sayılır.`,
    rainbow: 'Tanınan her ailede (desteklenen Fable 5/5.1 dahil) ≥10M işlenen ve ≥20K çıkış belirteci. Aile takma adları bir kez sayılır.',
    evidence: 'Yalnızca doğrulanmış, yinelenmeyen kullanım sayılır. Onay inceleyicileri hariçtir.',
    roots: 'Günlükte hangi oturuma ait olduğu doğrulanabilen ve tanınan modelleri kullanan ana görevler. Görev ve alt ajanları birlikte bir kez sayılır. Bu sayı, görevin tamamlandığını göstermez.',
    claudeCacheMastery: 'Her benzersiz Claude oturumunda ≥50K toplam giriş belirteci, ≥%80 önbellek isabet oranı ve sıfırdan fazla çıkış.',
    claudeSubagentOrchestrator: 'Her Claude ana oturumunda sıfırdan fazla çıkış ve çıkış üreten ≥2 farklı alt ajan kaydı.',
    claudeEffortSpectrum: 'Tanınan her Claude çaba düzeyinde (low, medium, high, xhigh, max) çıkış üreten ≥5 farklı oturum.',
    claudeSkillCraft: 'Her benzersiz Claude oturumunda çağrılmış ≥1 beceri, eklenti veya iş akışı etiketi ve sıfırdan fazla çıkış.',
  },
  'zh-CN': {
    team: (n, output) => `每任务≥${n}个不同子智能体，各输出≥${output} Token；主会话有输出。`,
    participation: '每个不同子智能体输出≥5K Token。',
    models: (n, output) => `每任务≥${n}个不同明确模型，各输出≥${output} Token；模型别名不重复计数。`,
    effort: (processed, output, tasks) => `每档已处理≥${processed} Token且输出≥${output} Token，分布于≥${tasks}个不同根任务；先按根任务与同档位汇总，仅计入该档有输出的任务。`,
    rainbow: '每个可识别家族（含支持的 Fable 5/5.1）已处理≥10M Token且输出≥20K Token；家族别名不重复计数。',
    evidence: '仅计可确认、去重用量；排除审批审查器。',
    roots: '可从日志核验归属、且含已识别模型用量的主任务；同一主任务及其子会话只计一次，不表示任务完成。',
    claudeCacheMastery: '每个去重 Claude 会话：总输入≥50K Token、缓存命中率≥80%且有正输出。',
    claudeSubagentOrchestrator: '每个 Claude 主会话：主线或整体有正输出，且包含≥2个各自有输出的子智能体日志。',
    claudeEffortSpectrum: '每个已识别 Claude Effort 档位（low/medium/high/xhigh/max）须至少分布于 5 个不同的有输出会话。',
    claudeSkillCraft: '每个去重 Claude 会话：记录有≥1个技能/插件或工作流调用且有正输出。',
  },
  'zh-TW': {
    team: (n, output) => `每任務≥${n}個不同子代理，各輸出≥${output} Token；主工作階段有輸出。`,
    participation: '每個不同子代理輸出≥5K Token。',
    models: (n, output) => `每任務≥${n}個不同明確模型，各輸出≥${output} Token；模型別名不重複計數。`,
    effort: (processed, output, tasks) => `每檔已處理≥${processed} Token且輸出≥${output} Token，分布於≥${tasks}個不同根任務；先按根任務與同檔位彙總，僅計入該檔有輸出的任務。`,
    rainbow: '每個可識別家族（含支援的 Fable 5/5.1）已處理≥10M Token且輸出≥20K Token；家族別名不重複計數。',
    evidence: '僅計已確認、去重用量；排除審批審查器。',
    roots: '可由日誌核驗歸屬，且含已識別模型用量的主任務；同一主任務與其子工作階段只計一次，不表示任務完成。',
    claudeCacheMastery: '每個去重 Claude 工作階段：總輸入≥50K Token、快取命中率≥80%且有正輸出。',
    claudeSubagentOrchestrator: '每個 Claude 主工作階段：具有正輸出且協調≥2個各有輸出的子代理日誌。',
    claudeEffortSpectrum: '每個已識別 Claude Effort 檔位（low/medium/high/xhigh/max）須至少累積≥5個不同有輸出工作階段。',
    claudeSkillCraft: '每個去重 Claude 工作階段：記錄≥1次技能、外掛或工作流呼叫且有正輸出。',
  },
  'de-DE': {
    team: (n, output) => `Je Aufgabe: ≥${n} verschiedene Unteragenten, je ≥${output} Ausgabe-Token; die Hauptsitzung hat Ausgabe.`,
    participation: 'Je verschiedener Unteragent: ≥5K Ausgabe-Token.',
    models: (n, output) => `Je Aufgabe: ≥${n} verschiedene erkannte Modelle, je ≥${output} Ausgabe-Token. Modell-Aliasse zählen einmal.`,
    effort: (processed, output, tasks) => `Je Denkstufe: ≥${processed} verarbeitete Token und ≥${output} Ausgabe-Token aus ≥${tasks} verschiedenen Hauptaufgaben. Erst je Aufgabe und Stufe summieren; nur Aufgaben mit Ausgabe in dieser Stufe zählen.`,
    rainbow: 'Je erkannter Familie (einschließlich unterstützter Fable 5/5.1): ≥10M verarbeitete Token und ≥20K Ausgabe-Token. Familien-Aliasse zählen einmal.',
    evidence: 'Nur bestätigte, deduplizierte Nutzung; Freigabeprüfer ausgeschlossen.',
    roots: 'Hauptaufgaben mit prüfbarer Protokollzuordnung und Nutzung erkannter Modelle. Aufgabe und Unteragenten zählen gemeinsam einmal; kein Nachweis eines Aufgabenabschlusses.',
    claudeCacheMastery: 'Je deduplizierter Claude-Sitzung: ≥50K Eingabe-Token, ≥80% Cache-Trefferquote und positive Ausgabe.',
    claudeSubagentOrchestrator: 'Je Claude-Hauptsitzung: positive Ausgabe und ≥2 verschiedene Unteragenten-Logs mit Ausgabe.',
    claudeEffortSpectrum: 'Jede erkannte Claude-Effort-Stufe (low, medium, high, xhigh, max) mit ≥5 verschiedenen Sitzungen mit Ausgabe.',
    claudeSkillCraft: 'Je deduplizierter Claude-Sitzung: ≥1 ausgelöster Skill-, Plugin- oder Workflow-Tag mit positiver Ausgabe.',
  },
  ja: {
    team: (n, output) => `各タスクに異なる子エージェント≥${n}件、各出力≥${output}トークン；メインセッションも出力あり。`,
    participation: '各異なる子エージェントの出力≥5Kトークン。',
    models: (n, output) => `各タスクに異なる認識済みモデル≥${n}種類、各出力≥${output}トークン。モデルの別名は重複計上しません。`,
    effort: (processed, output, tasks) => `各推論レベルで処理≥${processed}トークンかつ出力≥${output}トークン、異なるルートタスク≥${tasks}件。タスクとレベルごとに先に合計し、そのレベルに出力のあるタスクのみ計上。`,
    rainbow: '各認識済み系統（対応する Fable 5/5.1 を含む）で処理≥10Mトークンかつ出力≥20Kトークン。系統の別名は重複計上しません。',
    evidence: '確認済み・重複除去済みの使用量のみ；承認レビュアーは除外。',
    roots: 'ログで所属を検証でき、認識済みモデルの使用量があるメインタスク。同じタスクと子セッションはまとめて一件と数え、完了を意味しません。',
    claudeCacheMastery: '重複除去済み Claude セッションごとに総入力≥50Kトークン、キャッシュヒット率≥80%、正の出力あり。',
    claudeSubagentOrchestrator: '各 Claude 親セッションで正の出力があり、出力付きの異なる子エージェントログを≥2件統合。',
    claudeEffortSpectrum: '認識済み Claude Effort レベル（low/medium/high/xhigh/max）ごとに異なる出力ありセッション≥5件。',
    claudeSkillCraft: '重複除去済み Claude セッションごとに≥1個の Skill・プラグイン・ワークフロー使用記録と正の出力。',
  },
  ko: {
    team: (n, output) => `각 작업에 서로 다른 하위 에이전트 ≥${n}개, 각 출력 ≥${output} 토큰; 주 세션에도 출력이 있어야 합니다.`,
    participation: '서로 다른 각 하위 에이전트의 출력 ≥5K 토큰.',
    models: (n, output) => `각 작업에 서로 다른 인식된 모델 ≥${n}개, 각 출력 ≥${output} 토큰. 모델 별칭은 중복 집계하지 않습니다.`,
    effort: (processed, output, tasks) => `각 추론 단계에서 처리 ≥${processed} 토큰 및 출력 ≥${output} 토큰, 서로 다른 루트 작업 ≥${tasks}개. 작업과 단계별로 먼저 합산하고 해당 단계에 출력이 있는 작업만 집계.`,
    rainbow: '인식된 각 계열(지원되는 Fable 5/5.1 포함)에서 처리 ≥10M 토큰 및 출력 ≥20K 토큰. 계열 별칭은 중복 집계하지 않습니다.',
    evidence: '확인된 중복 제거 사용량만 집계; 승인 검토자는 제외.',
    roots: '로그에서 소속을 검증할 수 있고 인식된 모델 사용량이 있는 주 작업입니다. 같은 작업과 하위 세션은 함께 한 번만 집계하며 완료를 뜻하지 않습니다.',
    claudeCacheMastery: '중복 제거된 Claude 세션별 총 입력 ≥50K 토큰, 캐시 적중률 ≥80%, 양의 출력.',
    claudeSubagentOrchestrator: '각 Claude 주 세션에서 양의 출력이 있고 출력이 있는 서로 다른 하위 에이전트 ≥2개 조정.',
    claudeEffortSpectrum: '인식된 각 Claude Effort 단계(low/medium/high/xhigh/max)마다 서로 다른 출력 세션 ≥5개.',
    claudeSkillCraft: '중복 제거된 Claude 세션별 ≥1회 스킬/플러그인/워크플로 사용과 양의 출력.',
  },
  'pt-BR': {
    team: (n, output) => `Por tarefa: ≥${n} subagentes distintos, cada um com ≥${output} tokens de saída; a sessão principal tem saída.`,
    participation: 'Cada subagente distinto: ≥5K tokens de saída.',
    models: (n, output) => `Por tarefa: ≥${n} modelos reconhecidos distintos, cada um com ≥${output} tokens de saída. Aliases de modelo contam uma vez.`,
    effort: (processed, output, tasks) => `Por nível de esforço: ≥${processed} tokens processados e ≥${output} tokens de saída, em ≥${tasks} tarefas raiz distintas. Some por tarefa e nível primeiro; conte apenas tarefas com saída nesse nível.`,
    rainbow: 'Por família reconhecida (incluindo Fable 5/5.1 compatíveis): ≥10M tokens processados e ≥20K tokens de saída. Aliases de família contam uma vez.',
    evidence: 'Apenas uso verificado e deduplicado; revisores de aprovação excluídos.',
    roots: 'Tarefas principais com vínculo verificável nos logs e uso de modelos reconhecidos. A tarefa e seus subagentes contam uma vez em conjunto; não significa conclusão.',
    claudeCacheMastery: 'Por sessão Claude deduplicada: ≥50K tokens de entrada totais, taxa de acerto de cache ≥80% e saída positiva.',
    claudeSubagentOrchestrator: 'Por sessão principal Claude: saída positiva e ≥2 subagentes distintos com saída.',
    claudeEffortSpectrum: 'Cada nível Effort reconhecido do Claude (low, medium, high, xhigh, max) com ≥5 sessões distintas com saída.',
    claudeSkillCraft: 'Por sessão Claude deduplicada: ≥1 invocação de skill, plugin ou workflow com saída positiva.',
  },
  fr: {
    team: (n, output) => `Par tâche\u00A0: ≥${n} sous-agents distincts, chacun avec ≥${output} tokens de sortie\u00A0; la session principale a une sortie.`,
    participation: 'Chaque sous-agent distinct\u00A0: ≥5K tokens de sortie.',
    models: (n, output) => `Par tâche\u00A0: ≥${n} modèles reconnus distincts, chacun avec ≥${output} tokens de sortie. Les alias de modèle comptent une seule fois.`,
    effort: (processed, output, tasks) => `Par niveau d’effort\u00A0: ≥${processed} tokens traités et ≥${output} tokens de sortie sur ≥${tasks} tâches racines distinctes. Regroupez d’abord par tâche et par niveau\u00A0; ne comptez que les tâches avec sortie à ce niveau.`,
    rainbow: 'Par famille reconnue (dont Fable 5/5.1 pris en charge)\u00A0: ≥10M tokens traités et ≥20K tokens de sortie. Les alias de famille comptent une seule fois.',
    evidence: 'Utilisation vérifiée et dédupliquée uniquement\u00A0; relecteurs d’approbation exclus.',
    roots: 'Tâches principales dont la propriété est vérifiable dans les journaux et avec une utilisation de modèle reconnue. Une tâche et ses sous-agents comptent une seule fois ensemble\u00A0; cela ne signifie pas que la tâche est terminée.',
    claudeCacheMastery: 'Par session Claude dédupliquée\u00A0: ≥50K tokens d’entrée au total, taux de cache hit ≥80\u00A0% et sortie positive.',
    claudeSubagentOrchestrator: 'Par session Claude parente\u00A0: sortie positive et ≥2 transcriptions de sous-agents distincts avec sortie.',
    claudeEffortSpectrum: 'Chaque niveau d’effort Claude reconnu (low, medium, high, xhigh, max) étayé par ≥5 sessions distinctes avec sortie.',
    claudeSkillCraft: 'Par session Claude dédupliquée\u00A0: ≥1 tag de skill, de plugin ou de workflow invoqué et sortie positive.',
  },
  id: {
    team: (n, output) => `Setiap tugas: ≥${n} subagen berbeda, tiap subagen dengan ≥${output} token output; sesi utama memiliki output.`,
    participation: 'Setiap subagen berbeda: ≥5K token output.',
    models: (n, output) => `Setiap tugas: ≥${n} model dikenali yang berbeda, tiap model dengan ≥${output} token output. Alias model dihitung sekali.`,
    effort: (processed, output, tasks) => `Setiap tingkat upaya: ≥${processed} token diproses dan ≥${output} token output, dalam ≥${tasks} tugas akar berbeda. Jumlahkan per tugas dan tingkat dahulu; hanya tugas dengan output pada tingkat itu dihitung.`,
    rainbow: 'Setiap keluarga dikenali (termasuk Fable 5/5.1 yang didukung): ≥10M token diproses dan ≥20K token output. Alias keluarga dihitung sekali.',
    evidence: 'Hanya penggunaan terverifikasi dan dideduplikasi; peninjau persetujuan dikecualikan.',
    roots: 'Tugas utama dengan asal log yang dapat diverifikasi dan penggunaan model yang dikenali. Tugas beserta subagennya dihitung sekali bersama; bukan berarti tugas selesai.',
    claudeCacheMastery: 'Tiap sesi Claude terdeduplikasi: total input ≥50K token, rasio cache-hit ≥80%, dan output positif.',
    claudeSubagentOrchestrator: 'Tiap sesi utama Claude: memiliki output positif dan ≥2 transkrip subagen berbeda yang beroutput.',
    claudeEffortSpectrum: 'Tiap tingkat Effort Claude yang dikenali (low, medium, high, xhigh, max) didukung ≥5 sesi berbeda yang beroutput.',
    claudeSkillCraft: 'Tiap sesi Claude terdeduplikasi: ≥1 pemakaian skill, plugin, atau workflow dengan output positif.',
  },
};

function conditionsFor(copy: ConditionTemplates): Partial<Record<AchievementId, string>> {
  const detail = (text: string): string => `${text} ${copy.evidence}`;
  const ordinaryTeam = detail(copy.team(3, '5K'));
  const participation = detail(copy.participation);
  const ordinaryModels = detail(copy.models(2, '10K'));
  const rainbow = detail(copy.rainbow);
  return {
    'root-portfolio-bronze': copy.roots,
    'root-portfolio-silver': copy.roots,
    'root-portfolio-gold': copy.roots,
    'agent-standup': ordinaryTeam,
    'tiny-ai-company': detail(copy.team(5, '10K')),
    'agent-team-gold': detail(copy.team(8, '20K')),
    'agent-conductor': ordinaryTeam,
    'agent-conductor-silver': ordinaryTeam,
    'agent-conductor-gold': ordinaryTeam,
    'agent-participation-bronze': participation,
    'agent-participation-silver': participation,
    'agent-participation-gold': participation,
    'multi-core-human': ordinaryModels,
    'same-root-models-silver': detail(copy.models(3, '20K')),
    'same-root-models-gold': detail(copy.models(4, '50K')),
    'model-relay-roots-bronze': ordinaryModels,
    'model-relay-roots-silver': ordinaryModels,
    'model-relay-roots-gold': ordinaryModels,
    'effort-explorer': detail(copy.effort('100M', '100K', 5)),
    'effort-breadth-silver': detail(copy.effort('500M', '500K', 10)),
    'effort-spectrum': detail(copy.effort('2B', '2M', 30)),
    'model-rainbow-bronze': rainbow,
    'model-rainbow': rainbow,
    'model-rainbow-gold': rainbow,
    'claude-cache-mastery-bronze': copy.claudeCacheMastery,
    'claude-cache-mastery-silver': copy.claudeCacheMastery,
    'claude-cache-mastery-gold': copy.claudeCacheMastery,
    'claude-subagent-orchestrator-bronze': copy.claudeSubagentOrchestrator,
    'claude-subagent-orchestrator-silver': copy.claudeSubagentOrchestrator,
    'claude-subagent-orchestrator-gold': copy.claudeSubagentOrchestrator,
    'claude-effort-spectrum-bronze': copy.claudeEffortSpectrum,
    'claude-effort-spectrum-silver': copy.claudeEffortSpectrum,
    'claude-effort-spectrum-gold': copy.claudeEffortSpectrum,
    'claude-skill-craft-bronze': copy.claudeSkillCraft,
    'claude-skill-craft-silver': copy.claudeSkillCraft,
    'claude-skill-craft-gold': copy.claudeSkillCraft,
  };
}

const conditions: Record<SupportedLanguage, Partial<Record<AchievementId, string>>> = {
  en: conditionsFor(templates.en),
  tr: conditionsFor(templates.tr),
  'zh-CN': conditionsFor(templates['zh-CN']),
  'zh-TW': conditionsFor(templates['zh-TW']),
  'de-DE': conditionsFor(templates['de-DE']),
  ja: conditionsFor(templates.ja),
  ko: conditionsFor(templates.ko),
  'pt-BR': conditionsFor(templates['pt-BR']),
  id: conditionsFor(templates.id),
  fr: conditionsFor(templates.fr),
};

/** Pure detail/SVG copy lookup; unknown locales use English, other IDs have no condition. */
export function achievementConditionFor(locale: string, id: AchievementId): string | undefined {
  if(isRollingSevenDayAchievement(id))return achievementRollingCopyFor(locale).scope;
  const copy = Object.prototype.hasOwnProperty.call(conditions, locale)
    ? conditions[locale as SupportedLanguage] : conditions.en;
  return Object.prototype.hasOwnProperty.call(copy, id) ? copy[id] : undefined;
}
