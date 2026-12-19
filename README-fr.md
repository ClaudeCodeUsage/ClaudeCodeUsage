# Claude Code Usage

🌐 **Langue** : [Accueil](README.md) · [English](README-en.md) · [Deutsch](README-de-DE.md) · [繁體中文](README-zh-TW.md) · [简体中文](README-zh-CN.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [Português (Brasil)](README-pt-BR.md) · [Bahasa Indonesia](README-id.md) · [Türkçe](README-tr.md) · **Français**

Une extension VS Code qui affiche l’utilisation de Claude Code, Codex et Antigravity à partir des journaux locaux. De la barre d’état au tableau de bord, vous accédez au détail par modèle, par session et par projet.

## Visualisation et quota

- Les pages de succès de Claude et de Codex partagent la même disposition. Les visuels des badges gardent leur taille d’origine, et la carte de partage les centre.
- L’onglet Projets affiche la période de 30 ou 90 jours choisie, le sous-total des tokens indexés et la couverture au-dessus des graphiques. Les dates vont du plus récent au plus ancien. Les échelles jour, semaine et mois sont disponibles. Les données partielles, les valeurs inconnues et les zéros vérifiés sont distingués.
- Les montants de la heatmap ont une disposition standard et une disposition compacte. Ils sont affichés séparément pour chaque fournisseur. Si les paramètres changent, régénérez l’aperçu avant d’exporter.
- Les succès de volume et de montant sur sept jours s’appuient sur sept jours calendaires locaux consécutifs et terminés. Les badges obtenus avec l’ancienne règle conservent leur date de premier enregistrement.
- Codex inclut GPT-6.3 Astra dans les montants équivalents à l’API pour les succès et dans les coûts par niveau d’effort de raisonnement. Les badges déjà obtenus conservent leur tarif de référence.
- Les vues d’analyse de Claude, Codex et Antigravity présentent d’abord les mesures de base de la période choisie, puis les constats, les preuves et les recommandations. Les diagnostics de sortie par heure et de variation de l’utilisation sont désactivés par défaut.
- Avec `codex.statusBarUsageFormat`, vous pouvez afficher ensemble l’entrée, la sortie et l’utilisation du cache dans la barre d’état. Si le champ est vide, la métrique existante est utilisée. [Détail du format](CHANGELOG.md)

## Captures d’écran

### Barre d’état et tableau de bord

![Barre d’état](images/v2-status-bar-en.png)

![Infobulle du quota](images/v2-quota-en.png)

![Tableau de bord d’utilisation](images/v2-dashboard-en.png)

### Codex et comparaison

![Vue Aujourd’hui de Claude, thème sombre](images/v2.3.1/claude-today-zh-CN-dark.png)

![Vue d’ensemble de Codex, thème sombre](images/v2.3.1/codex-overview-zh-CN-dark.png)

![Estimation du quota hebdomadaire de Codex](images/v2.3.1/codex-weekly-estimate-en-dark.png)

![Heatmap combinée Claude et Codex](images/v2.3.1/compare-heatmap-en-light.png)

![Matrice d’activité des projets](images/v2.3.2/project-activity-matrix-en-dark.png)

Les images proviennent des interfaces existantes en anglais et en chinois simplifié.
Les exemples v2.3 ont été réalisés avec des enregistrements d’utilisation synthétiques
et les variables de thème de VS Code.

## Fonctionnalités

- **Claude Code.** Totaux de tokens, coût estimé, cache hit, sessions, projets et workflows. Quota de 5 heures et hebdomadaire provenant d’Anthropic, s’il est configuré.
- **Codex.** Historique de sessions local, répartition par modèle et par niveau de raisonnement, activité des projets et recommandations d’optimisation locales. Les limites d’utilisation reposent sur la dernière observation présente dans les journaux.
- **Antigravity (Bêta).** Suivi de l’utilisation en lecture seule à partir des transcriptions locales. L’interrogation du quota via la CLI officielle `agy` est facultative et désactivée par défaut.
- **Comparaison et partage.** Examinez l’activité locale des fournisseurs par jour calendaire. Prévisualisez avant d’exporter en SVG ou en Markdown.

### Tableau de bord Claude

- **Barre d’état.** Affiche le coût estimé du jour ou du mois, le nombre de tokens, l’utilisation de la session en cours et le remplissage de la fenêtre de contexte. Pour le quota, vous pouvez choisir la disposition intégrée, 5 heures uniquement, hebdomadaire uniquement ou un format personnalisé.
- **Vues par période et par session.** Résumés pour aujourd’hui, les 30 derniers jours et depuis le début, avec des onglets triables Sessions, Projets, Contenu et Branches.
- **Répartition du coût.** Avec des graphiques empilés, examinez par jour ou par mois l’entrée, la sortie, les écritures dans le cache et les lectures du cache.
- **Analyse du contenu.** Montre la part approximative des prompts, des résultats d’outils, des réponses et du raisonnement dans l’utilisation de tokens. Vous pouvez désactiver l’analyse du contenu dans les paramètres.
- **Conseils IA.** Facultatifs. Examinez les preuves locales, puis prévisualisez le corps de la requête. Par défaut, la requête ne contient que des données agrégées. Les extraits de prompts et le contexte personnel exigent un consentement distinct. Aucune requête n’est envoyée tant que vous n’avez pas cliqué sur Envoyer. Les retours restent sur l’appareil.

## Nouveautés de la v2.6

- **Budgets et export.** Définissez des budgets quotidiens/mensuels, des alertes facultatives, sauvegardez vos réglages JSON ou copiez un résumé nettoyé, et exportez en CSV/JSON toutes les sessions indexées de la plage pour Claude, Codex et Antigravity (en gardant les alias Codex qualifiés). Codex prend en charge GPT-6.3 Astra et `customModelPricing` ; Antigravity prend en charge Gemini Helium pour les estimations et succès, en gardant les tarifs des badges existants.
- **Plage de dates, analyses et partage.** Choisissez la plage commune au-dessus des données. La comparaison précède le partage avec export local SVG/PNG. Codex et Antigravity suivent l’analyse de Claude avec des mesures locales. Si des prix manquent, la heatmap indique le sous-total tarifé sans bordures en pointillés.
- **Détail des sessions.** Ouvrez les sessions depuis un jour, un modèle, un projet ou une branche et lisez Claude dans le panneau. Antigravity indique un projet déduit lorsqu’un seul dossier enregistré correspond.
- **Index Claude et quota.** L’index local compressé et incrémental réduit mémoire et E/S disque avec arrêt des workers inactifs. Les succès intègrent l’historique local d’Antigravity. `{5h.eta}` estime l’épuisement du quota 5 h, avec prévision dépliable et étiquettes courtes de période et couverture tarifaire.
- **Barre d’état et barre latérale.** Activez les actions rapides ou la barre latérale. Affichez deux ou trois fournisseurs actifs (ex. Codex + Antigravity) par quota hebdomadaire/5 h ou mesure propre ; Auto reste par défaut.

Pour les détails, consultez les [notes de version](CHANGELOG.md) et le [document sur les données locales](LOCAL-DATA.md).

## Activité et bilans du projet

### Historique du projet

Dans **Espaces de travail → Projets**, ouvrez l’historique d’un projet ou lancez **Historique du projet** depuis la palette de commandes. Choisissez une période, puis une date pour consulter le résumé d’une session. La touche **Échap** vous ramène à la même journée.

Vous pouvez parcourir les étapes clés et les jours actifs, ou rejoindre la dernière activité de la période. Les dates correspondent aux relevés indexés localement. Si certaines sessions ne peuvent pas être reliées au projet, seules les sessions liées sont affichées et le total reste inconnu. Une simple indication de dossier restaurée pour Claude ne suffit pas. Le projet est déduit pour Antigravity. Si le dépôt Codex apparaît séparément, sélectionnez-le dans le panneau. Git est facultatif.

### Activité IA dans la chronologie

Dans VS Code 1.145 ou version ultérieure, lancez **Afficher ou masquer l’activité IA du projet dans la chronologie**. L’affichage est désactivé par défaut et ne vaut que pour la fenêtre en cours, jusqu’à son rechargement.

Dans l’explorateur, ouvrez la chronologie d’un dossier racine local ou épinglez celle de l’espace de travail. Les numéros de racine distinguent les dossiers de même nom. Seuls les jours avec une session indexée et une heure d’activité connue apparaissent. Sélectionnez un jour, puis appuyez sur **Entrée** sur une session pour lire son résumé local sans ouvrir la conversation. **Retour aux sessions** réaffiche la liste. [Données et confidentialité](LOCAL-DATA.md)

### Bilan annuel

Lancez **Bilan annuel** depuis la palette de commandes. Si le partage est activé, le bouton apparaît également dans **Partager et comparer** pour plusieurs outils ou dans **Vue d’ensemble → Depuis le début** pour un seul outil.

Choisissez une année et parcourez les temps forts de votre activité. L’année en cours s’arrête à aujourd’hui dans le fuseau horaire choisi. Sélectionnez un mois pour voir les jours actifs et le nombre d’outils utilisés chaque jour. Chaque jour compte une seule fois. Les relevés ne précisent pas si les outils ont fonctionné en parallèle.

Alternez entre **3 thèmes visuels** (*Obsidian Telemetry*, *Editorial Paper*, *Aurora Bento*)
et **4 dispositions** — **Profil complet** (par défaut ; peut inclure les mesures d’utilisation,
les libellés de modèles autorisés, les dates de pic et l’estimation équivalente API étiquetée),
**Ingénierie** (masque les montants), **Bannière GitHub** (16:9 avec mini-heatmap sur 52 semaines)
et mode **Anonyme** strict (uniquement les compteurs, avec option pour les noms des mois les plus
actifs) — puis enregistrez ou copiez un PNG 2× local, enregistrez le SVG ou copiez un Markdown
README adapté à la disposition. Tout reste généré localement et n’est jamais envoyé.
[Contenu de la carte](LOCAL-DATA.md#annual-review)

### Bilan de la version et générique

Dans un espace de travail local approuvé, lancez **Bilan de la version et générique**. Choisissez un dépôt et deux tags Git. Le bilan distingue les nouveaux commits, les jours avec des commits et les jours d’activité IA sur le projet. Seules les journées entièrement couvertes par la période comptent pour l’activité IA. Ces données ne permettent pas d’attribuer le code à un auteur.

Lisez le générique à votre rythme ou lancez le défilement avec possibilité de pause. Vérifiez [l’aperçu anonyme](LOCAL-DATA.md#release-recap-and-credits) avant de copier le Markdown pour une publication GitHub ou d’enregistrer une carte SVG statique. L’extension ne publie rien.

## Nouveautés de la v2.5

<details>
<summary>Résumé de la v2.5</summary>

- **Succès locaux.** Consultez les paliers d’utilisation indexés, épinglez des badges et créez une carte SVG locale. Vous pouvez masquer la galerie avec le paramètre `enableAchievements`.
- **Heatmap équivalente API.** Choisissez le fournisseur et la plage de dates. Affichez les montants si vous le souhaitez et consultez la couverture tarifaire manquante.
- **Graphiques de projets.** Filtrez les projets, passez de l’échelle quotidienne à hebdomadaire ou mensuelle et examinez les tendances empilées.
- **Historique Codex.** Quand le runtime VS Code le permet, les journaux `.jsonl` comme les journaux compressés `.jsonl.zst` sont indexés en lecture seule.
- **Diagnostic de l’utilisation.** Des vues facultatives montrent la sortie par heure écoulée et la variation de l’utilisation d’un jour à l’autre, à partir des totaux locaux existants.

Pour les détails, consultez les [notes de version](CHANGELOG.md) et le [document sur les données locales](LOCAL-DATA.md).

</details>

## Antigravity (Bêta)

- Indexe en lecture seule, par défaut, les fichiers
  `.system_generated/logs/transcript.jsonl` des sessions situées sous
  `~/.gemini/antigravity/brain` et `~/.gemini/antigravity-cli/brain`.
  `antigravity.dataDirectory` permet de choisir un autre dossier.
- Le paramètre facultatif `antigravity.quota.enabled` interroge les pools de
  quota avec la commande locale `agy -p /usage --output-format json`.
  Il est désactivé par défaut. Pour un pool saturé, le dépassement d’AI Credits
  n’entre pas dans l’estimation hebdomadaire équivalente API.
- Les tarifs Google Standard pour Gemini Helium (`gemini-helium`, y compris `low`/`medium`/`high`/`xhigh`) et le référentiel de succès Google de décembre 2026 (conservant les badges déjà acquis) sont intégrés. Si le prix publié d’un autre modèle est introuvable, vous pouvez définir votre propre prix de référence avec `customModelPricing`. Les vues de comparaison et de heatmap prennent en charge les trois fournisseurs.

## Nouveautés de la v2.4

<details>
<summary>Résumé de la v2.4</summary>

- La heatmap d’activité combinée, la carte de partage Claude et la heatmap de tokens Claude se prévisualisent dans un espace de partage commun.
- `enableShareCard` contrôle la visibilité de l’espace de partage. Les commandes `exportShareCard`, `exportHeatmap` et `publishHeatmapToGitHub` ouvrent l’aperçu correspondant.

- Après un échec d’actualisation, les dernières données vérifiées restent visibles. Les états de progression, d’attente et de nouvelle tentative s’affichent dans le tableau de bord.
- Dans la barre d’état, Codex affiche par défaut les tokens traités du jour. Le quota hebdomadaire indique la part restante. L’actualisation peut être brièvement différée pour que la vue ne saute pas pendant le défilement.
- Le SVG exporté correspond au dernier aperçu accepté. Régénérez l’aperçu quand les contrôles changent.
- L’aperçu et l’export local utilisent les agrégats existants. La publication sur GitHub est une opération distincte et exige une confirmation explicite pour le dépôt public, le fichier cible et l’écriture.

![Espace de partage combiné](images/v2.4.0/compare-sharing-en-light.png)

</details>

## Nouveautés de la v2.3

Le suivi de Codex, la comparaison des fournisseurs, l’estimation hebdomadaire
équivalente API et l’examen détaillé du mois au jour, puis du jour à l’heure,
ont été ajoutés dans cette famille de versions.
Pour les versions correctives, consultez [CHANGELOG.md](CHANGELOG.md).

<details>
<summary>Détails techniques de la v2.3</summary>

### Indexation locale

- L’historique de Codex est limité aux dossiers `sessions` et
  `archived_sessions` de `$CODEX_HOME` (par défaut `~/.codex`). Pour les
  titres de session, seule la correspondance entre l’identifiant de session et
  le titre est lue dans `session_index.jsonl`. Les chemins absolus des titres
  sont masqués et les titres ne sont pas conservés durablement.
- L’attribution des tokens privilégie les composantes d’utilisation de la
  requête en cours. Si elles sont absentes, les compteurs cumulés de la même
  chaîne de session sont utilisés. Une régression de compteur ou des liens de
  session invérifiables génèrent un avertissement de qualité des données.
- Pendant que la première indexation se poursuit en arrière-plan, vous voyez
  les fichiers, les octets et le taux de progression. Les cartes existantes
  affichent des sous-totaux vérifiés. Le contenu des journaux inchangés n’est
  pas relu.
- Les données horaires des 30 derniers jours de Codex sont indexées à
  l’avance. Développer un jour n’oblige pas à relire le fichier journal à ce
  moment-là.

### Quota et comparaison

- Les bornes des plages Aujourd’hui, 7 derniers jours et 30 derniers jours sont
  calculées selon le fuseau horaire choisi. L’utilisation hebdomadaire est
  associée aux instantanés de quota connus. Sans observation de quota, seul le
  montant d’utilisation est affiché.
- Les enregistrements d’utilisation de connexions différentes dans un même
  dossier de données Codex peuvent être fusionnés. Les observations de quota
  ne sont pas additionnées. Des bornes de période ambiguës ou des
  enregistrements qui se chevauchent abaissent le niveau de confiance de
  l’estimation.
- La comparaison montre les mesures propres à chaque fournisseur. Le quota
  d’abonnement et les montants ne sont pas additionnés entre fournisseurs.

</details>

## Installation et choix de la langue

1. Installez l’extension Claude Code Usage depuis [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=growthjack.claude-code-usage).
2. Dans la palette de commandes, exécutez **Claude Code Usage: Show Usage Details**, ou cliquez sur l’élément d’utilisation de la barre d’état.
3. Si votre VS Code est en français, l’option par défaut `auto` détecte le français. Pour le choisir manuellement, ajoutez `"claudeCodeUsage.language": "fr"` à `settings.json` de VS Code.

Les options de langue prises en charge sont `auto`, `en`, `de-DE`, `zh-TW`, `zh-CN`, `ja`, `ko`, `pt-BR`, `id`, `tr` et `fr`. Dans le tableau de bord, **Paramètres → Général → Fuseau horaire des dates** permet de choisir **Paris**. Les dates et les périodes d’utilisation suivent alors les règles du fuseau `Europe/Paris`, y compris les changements d’heure.

## Configuration

Dans l’onglet Paramètres du tableau de bord, **Exporter les paramètres** et **Importer les paramètres** transfèrent les préférences portables dans un fichier JSON. Les identifiants, les chemins de fichiers locaux, les textes libres et les données d’utilisation restent sur l’installation où ils se trouvent.

La plupart des options se trouvent dans l’onglet **Paramètres** du tableau de bord d’utilisation. Dans les paramètres de VS Code, vous pouvez choisir la langue de l’interface et les dossiers de données personnalisés des fournisseurs.

| Paramètre | Rôle |
|---|---|
| `language` | Langue de l’interface. `auto` suit VS Code. Choisissez `fr` pour le français. |
| `timezone` | Fuseau horaire des dates et des périodes d’utilisation. |
| `usageLimitTracking` | Active ou désactive l’affichage du quota de 5 heures et hebdomadaire de Claude. |
| `showCost`, `showContext` | Contrôlent l’élément de coût ou de tokens et le remplissage de la fenêtre de contexte. |
| `codex.enabled` | Active le suivi local de Codex. |
| `codex.optimization.enabled` | Affiche les recommandations d’optimisation locales de Codex. |
| `customModelPricing` | Prix personnalisés des modèles, en USD par million de tokens. |
| `advice.apiKey` | Votre propre clé API pour les conseils facultatifs et l’optimiseur. Elle est stockée dans VS Code SecretStorage. |
| `dashboardAutoRefresh` | Contrôle l’actualisation automatique du tableau de bord. |

[Tous les paramètres](README.md#configuration)

## Mesures et coût

- Pour Codex, les **tokens traités** sont la somme de l’entrée et de la sortie. L’**utilisation hors cache** est la somme de l’entrée hors cache et de la sortie. L’entrée en cache fait partie de l’entrée totale. Les tokens de raisonnement sont inclus dans la sortie.
- Le **coût équivalent API** est une estimation des tokens indexés localement aux prix d’API publiés. Ce n’est ni une facture ni un paiement d’abonnement. Les modèles sans prix connu restent dans le total de tokens. En cas d’utilisation mixte, le sous-total tarifé et la couverture sont affichés séparément.
- Les quotas Codex sont des valeurs de **dernière observation**. Pour le solde actuel de l’abonnement, consultez l’interface du fournisseur. Dans Antigravity, les sessions qui ne peuvent pas être rattachées à un projet apparaissent sous **Non attribué**.

Quand les enregistrements d’utilisation de Claude comportent un changement de tarif vérifié, le coût est calculé au prix en vigueur à la date de l’enregistrement. Par exemple, les lectures du cache de Sonnet 5.5 antérieures au 7 octobre 2026 conservent leur ancien prix. [Tarifs de référence avec dates de début et de fin](ARCHITECTURE.md#dated-reference-rates)

## Données locales et confidentialité

Les dossiers d’utilisation ne modifient pas les journaux sources. Si les actions de session Claude facultatives sont activées, le journal d’une session choisie avec votre confirmation peut être déplacé dans la corbeille. Les journaux de Codex et d’Antigravity sont en lecture seule. Les conseils et l’optimiseur de prompts n’envoient une requête réseau qu’après une action d’envoi explicite. [Détail des données locales et de la confidentialité](LOCAL-DATA.md)

### Ce qui est stocké localement

| Donnée | Stockage local | Interaction réseau |
|---|---|---|
| Journaux sources | Restent dans les fichiers du fournisseur. | Le dossier d’utilisation n’effectue aucune requête réseau. |
| Index d’utilisation de Codex | Pseudonymes propres à la machine et agrégats limités. | Aucune. |
| Historique du quota | Observations anonymes et limitées des périodes de quota. | L’interrogation du quota Claude et celle, facultative, de la CLI Antigravity s’exécutent séparément. |
| État de l’interface et du partage | Filtres, titre et plage de dates facultatifs, préférences de partage. | La publication sur GitHub exige une confirmation explicite. |
| Données de conseils et clé API | Agrégats locaux limités. La clé reste uniquement dans SecretStorage. | Uniquement la requête prévisualisée, via une action Envoyer distincte. |

## Dépannage

- **Aucune donnée Claude Code.** Lancez Claude Code au moins une fois. La
  détection regarde par défaut le dossier `~/.claude/projects`. Si vous
  utilisez un profil personnalisé, vérifiez le paramètre `dataDirectory`.
- **Une commande CLI ponctuelle n’apparaît pas.** Les commandes exécutées avec
  `--no-session-persistence` peuvent ne laisser aucun journal de session
  contenant des tokens d’utilisation. Sans enregistrement, l’utilisation passée
  ne peut pas être calculée localement.
- **Le quota est vide.** Connectez-vous dans le profil Claude actif. L’ordre
  des profils est le suivant : `dataDirectory` s’il est défini explicitement,
  puis le `CLAUDE_CONFIG_DIR` en vigueur, et enfin `~/.claude`.
- **Les anciens mois de Claude n’apparaissent pas.** Vérifiez le paramètre
  `cleanupPeriodDays` de Claude Code. L’extension ne peut pas restaurer les
  journaux supprimés.
- **Les totaux de tokens diffèrent de `stats-cache` de Claude Code.** Une
  réponse peut être découpée en lignes distinctes de raisonnement et de texte.
  L’extension ne compte qu’une fois le même identifiant de réponse vérifiable.
- **Le montant équivalent API affiche un tiret long.** Examinez le nom du
  modèle et la couverture tarifaire. Pour les modèles sans prix publié, vous
  pouvez saisir un prix connu avec `customModelPricing`. Pour le quota ou les
  informations de paiement, consultez l’écran du fournisseur.
- **L’actualisation est lente sur un gros historique.** Augmentez le délai de
  surveillance des fichiers ou désactivez-la. Au besoin, désactivez l’analyse
  du contenu. Quand vous signalez un problème, ne partagez que les lignes de
  diagnostic contenant des comptages et des durées anonymes.

## Contributions et licence

Cette extension est basée sur le projet [ClaudeCodeUsage/ClaudeCodeUsage](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage).
La traduction française est de [@dasimon135](https://github.com/dasimon135).

L’extension a été créée par [@jack21](https://github.com/jack21) et est maintenue par [@Carl723000](https://github.com/Carl723000).
La [liste complète des contributeurs](README.md#credits) distingue les PR fusionnées, les signalements de problèmes et les suggestions non fusionnées.

Le développement a utilisé [Claude Code](https://claude.com/claude-code) et [OpenAI Codex](https://developers.openai.com/codex/). Pour les étapes de contribution, consultez [CONTRIBUTING.md](CONTRIBUTING.md) ; pour la licence, consultez [LICENSE](LICENSE).
