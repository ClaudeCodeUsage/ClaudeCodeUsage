# Claude Code Usage

🌐 **Idioma**: [Página principal](README.md) · [English](README-en.md) · [Deutsch](README-de-DE.md) · [繁體中文](README-zh-TW.md) · [简体中文](README-zh-CN.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · **Português (Brasil)** · [Bahasa Indonesia](README-id.md) · [Türkçe](README-tr.md) · [Français](README-fr.md)

**Uso local do Claude Code e do Codex na barra de status do VS Code.** A
extensão lê registros locais e mostra cada provedor conforme o significado
dos seus dados. **Não é uma ferramenta de cobrança.**

## Atualizações de visualização e cota

Selecione `tr` para usar turco ou mantenha `auto` para seguir o VS Code. A lista de fusos comuns inclui **(UTC+03:00) İstanbul** (`Europe/Istanbul`).

- As páginas de conquistas Claude e Codex compartilham um layout mais claro. As ilustrações mantêm o tamanho integral com adornos de nível nas bordas; os cartões de compartilhamento destacam as imagens em fileiras de emblemas centralizadas, preservando os critérios de conquista.
- Os gráficos de projetos reúnem o período selecionado de 30/90 dias, o subtotal de Tokens indexados e a cobertura acima de legendas e gráficos alinhados. As datas recentes aparecem primeiro e a posição de rolagem é preservada. Continuam disponíveis as escalas diária, semanal e mensal, os filtros de projetos e a distinção entre valores desconhecidos, zero e subtotais parciais.
- O compartilhamento de valores oferece layout compacto opcional; o padrão continua sendo o normal. Os valores aparecem separados por provedor. Alterações exigem uma nova prévia aceita; os bytes do SVG salvo são relidos e comparados com essa prévia.
- Conquistas de volume e valores por provedor em sete dias usam janelas móveis encerradas de sete dias civis. Prêmios existentes preservam os registros e são identificados como regras anteriores; evidência ausente não gera datas. Os ciclos reais de redefinição de cota não mudam.
- O Codex inclui o GPT-6.3 Astra nas conquistas por valor equivalente de API e nos custos por nível de esforço de raciocínio. Os emblemas já conquistados mantêm a referência de preço original.
- A análise do Claude, do Codex e do Antigravity começa pelos números do período escolhido, seguidos de observações, evidências e sugestões. Saída por hora decorrida e mudanças observadas no uso permanecem desativadas por padrão; a cobertura parcial continua visível. Saída por hora não é TPS de geração, e mudanças não provam causas.
- O Codex pode mostrar entrada, saída e cache juntos com `codex.statusBarUsageFormat` opcional; vazio mantém a métrica atual. Veja [detalhes do formato](CHANGELOG.md).
- A consulta de cota do Claude usa o endpoint OAuth atual e salva as credenciais renovadas. Veja [dados locais](LOCAL-DATA.md).

As atualizações preservam o processamento local de uso. A cota do Claude usa o fluxo OAuth existente. Consulte [dados locais e limpeza](LOCAL-DATA.md).

## O essencial

- **Atualização e recuperação mais claras:** a pausa vale para as duas páginas,
  não para a coleta em segundo plano nem a barra de status. Falhas mantêm dados
  verificados; preenchimento de histórico e espera de nova tentativa são separados.
  Painéis ocultos sem mudanças reutilizam caches limitados.
  Históricos Codex concluídos não exibem avisos a cada novo registro; identidades
  ambíguas continuam como aviso de qualidade, sem repetir o preenchimento.
- **Prévias exatas e configurações seguras:** destino, formato e modelo de IA ficam
  visíveis, sem trocar de provedor silenciosamente. Share Cards exportam o SVG aprovado;
  controles alterados exigem nova prévia. Restaurar padrões preserva a chave de API,
  e o diretório Codex pode ser corrigido nas duas páginas de configurações.
- **Diagnósticos de preço limitados:** avisos de modelos desconhecidos são
  deduplicados e limitados por execução do Extension Host ([#122](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/issues/122)).
  Contribuições de
  análise já expiradas permanecem vazias sem atrapalhar a atualização incremental.
- **Novos modelos e atualização segura:** preços padrão/cache próprios para Opus 5.5,
  Sonnet 5.5, GPT-6.1 Sol, GPT-6 Sol e GPT-6 Luna. Campos de modelo inválidos não
  interrompem todo o índice; agregados são copiados uma vez por atualização. Resultados
  em segundo plano e consultas de preços têm limites. IDs Codex desconhecidos ficam sem preço.
- **Históricos grandes:** a atribuição de conteúdo sem mudanças usa cache, mantendo os
  controles de IA atualizados. Opções de exibição reaproveitam a indexação concluída;
  resultados atrasados não sobrescrevem preços atualizados.
  A atribuição de hoje usa cache por dia: consultas sem mudanças, espaçadas por minuto,
  atualizam a contagem regressiva sem percorrer todo o histórico dentro da mesma hora.
  A atualização horária dos painéis ocultos ainda recalcula a atribuição de conteúdo uma vez.
- **Atualização segura:** consultas sem mudanças mantêm prévias aceitas; mudar o diretório
  Claude limpa dados antigos mesmo com atualização pausada. Chaves existentes sem formato
  explícito mantêm Anthropic. Em caso de incompatibilidade, escolha formato e URL nas
  configurações e revise a prévia. Novas instalações usam o padrão OpenAI-compatible,
  sem redirecionar silenciosamente chaves antigas para outro host.
- **Claude Code:** custos estimados a partir de tokens e, quando a conta está
  autenticada, limites oficiais de 5 horas e semanais do perfil ativo.
- **Codex:** tokens processados hoje e saldo semanal restante da última
  observação local. Esse saldo não é uma consulta em tempo real à conta.
- **Painel:** hoje, últimos 30 dias, histórico, sessões, projetos e sugestões
  locais. Os gráficos podem detalhar mês, dia e hora sem reler os registros
  a cada clique.
- **Compartilhamento:** uma área única com prévia antes da exportação. SVG e
  Markdown locais não enviam dados; publicar no GitHub exige confirmação
  separada. A opção vem ativada e pode ser desativada nas configurações.

![Visão geral do Codex com dados sintéticos](images/v2.3.1/codex-overview-zh-CN-dark.png)

A imagem usa dados sintéticos, não informações de uma conta real. Veja mais
imagens e detalhes na [página principal completa em inglês](README.md).

## Novidades da v2.6

- **Orçamentos e exportação** — defina orçamentos diários/mensais, alertas opcionais, backup de configurações e exportação CSV/JSON com todas as sessões indexadas no período para Claude, Codex e Antigravity (mantendo aliases qualificados do Codex). A comparação separa estimativas por provedor. Codex suporta GPT-6.3 Astra e `customModelPricing` qualificado; Antigravity suporta Gemini Helium em estimativas e conquistas, preservando referências anteriores.
- **Índice do Claude e análise** — processamento em segundo plano com índice incremental comprimido, menor uso de memória/E/S e encerramento de workers ociosos. Exibe tokens de raciocínio, cache, esforço e subagentes quando presentes. Codex e Antigravity seguem o layout do Claude com métricas locais.
- **Conquistas e cotas** — conquistas para Antigravity, múltiplos provedores e fluxo no Claude, com histórico local do Antigravity na recalibração. `{5h.eta}` estima o tempo até esgotar a cota de 5 horas, com previsão expansível e rótulos curtos de período/cobertura semanal.
- **Barra de status e barra lateral** — ative ações ao passar o ponteiro, resumo de provedores ou a barra lateral de uso. Mostre dois ou três provedores ativos na barra de status (como Codex + Antigravity) por cota semanal/5h ou métrica própria; Automático continua padrão.
- **Período e compartilhamento** — escolha o período comum acima dos dados. Comparação antes das ferramentas de compartilhamento com exportação local SVG/PNG. Mapas de calor indicam o subtotal precificado quando faltam tarifas, sem bordas tracejadas.
- **Sessões e configurações** — abra sessões a partir de data, modelo, projeto ou branch e leia conversas do Claude no painel lateral. Busque ajustes, visualize formatos da barra, edite preços (incluindo aliases do Codex) e copie um resumo limpo. Antigravity marca projetos inferidos de pasta única.

Consulte o [histórico de alterações](CHANGELOG.md) e [dados locais e privacidade](LOCAL-DATA.md).

## Atividade do projeto e retrospectivas

### Histórico do projeto

Abra o histórico em **Espaços de trabalho → Projetos** ou execute **Claude Code Usage: Histórico do projeto** no VS Code. Selecione um intervalo de datas, expanda um dia ativo e abra o resumo da sessão. Pressione Esc para voltar ao mesmo dia. A primeira e a última data vêm do índice local. A associação do Antigravity ao projeto é inferida. Se o repositório do Codex aparecer separado, selecione-o no histórico. Git é opcional.

Os botões mostram a quantidade de marcos e de dias ativos no período escolhido. Vá a uma data ou à atividade mais recente do período. Se faltarem identificadores de sessão, só as sessões vinculadas serão listadas e o total ficará desconhecido. Uma indicação de pasta recuperada do cache do Claude não basta para atribuir atividade ao projeto.

### Atividade do projeto na linha do tempo

No VS Code 1.145 ou posterior com a API estável de linha do tempo, execute **Mostrar ou ocultar a atividade de IA no projeto na linha do tempo** na Paleta de Comandos. A opção vem desativada, vale apenas na janela atual e é desativada ao recarregar.

No Explorador, clique com o botão direito em uma pasta raiz local do espaço de trabalho e escolha **Open Timeline** ou use **Pin Workspace Timeline** no menu da linha do tempo. Escolha uma data para listar as sessões daquela cópia do projeto. Selecione uma sessão e pressione **Enter** para ver localmente o resumo de uso da sessão naquele dia. Ao terminar, escolha **Voltar à lista de sessões**. As conversas permanecem fechadas. Só aparecem dias com sessão indexada e horário de atividade registrado. Números distinguem raízes com o mesmo nome. Veja [cobertura e privacidade](LOCAL-DATA.md).

### Retrospectiva anual

Na Paleta de Comandos, execute **Retrospectiva anual**. Com o compartilhamento
ativado, o botão também aparece em **Compartilhar e comparar** para várias
ferramentas ou em **Visão geral → Todo o período** para uma só.

Escolha o ano e percorra ou pule as seções sobre dias ativos e famílias de
modelos. O ano atual inclui hoje no fuso horário configurado. Abra um mês
para ver os dias ativos e quantas ferramentas foram registradas em cada dia.
Cada dia conta uma vez. Os registros diários não indicam se as ferramentas
rodaram ao mesmo tempo.

Alterne entre **3 temas visuais** (*Obsidian Telemetry*, *Editorial Paper*, *Aurora Bento*)
e **4 layouts** — **Perfil completo** (padrão; pode incluir métricas de uso, rótulos de modelos
permitidos, datas de pico e estimativas rotuladas de valor equivalente de API), **Engenharia**
(oculta gastos), **Banner GitHub** (16:9 com mapa de calor de 52 semanas) e modo **Anônimo**
estrito (apenas contagens, com opção para incluir os nomes dos meses com mais dias ativos) — e
salve ou copie PNG 2× local, salve SVG ou copie Markdown para README correspondente ao layout.
Tudo é gerado localmente e nunca enviado.
[Dados incluídos no cartão](LOCAL-DATA.md#annual-review)

### Resumo da versão e créditos finais

Em um espaço de trabalho local confiável, execute **Resumo da versão e créditos finais**
na Paleta de Comandos. Escolha a raiz do repositório e duas tags do Git. O resumo
mostra separadamente os novos commits, os dias com commits e os dias de uso de IA
no projeto. Só os dias inteiramente cobertos pelo período escolhido entram na
contagem de uso de IA. Esses registros não indicam quem escreveu o código.

Leia os créditos em uma lista ou inicie e pause a reprodução. Confira a
[prévia anônima por padrão](LOCAL-DATA.md#release-recap-and-credits) antes de
copiar o Markdown para uma release no GitHub ou salvar um cartão estático em SVG.
A extensão não envia os dados.

## Novidades da v2.5

<details>
<summary>v2.5 · conquistas locais, ritmo de cota e histórico comprimido</summary>

- **Conquistas locais** — veja medalhas, progresso e próximos objetivos. Ativas por padrão;
  desative em Local achievements nas configurações (`enableAchievements`). As datas vêm dos
  logs retidos, não do histórico completo da conta; a calibração manual atualiza as datas compatíveis.
- **Cartões de conquistas** — escolha medalhas conquistadas, confira a prévia e exporte
  explicitamente como SVG local. Sem login no GitHub ou upload automático.
- **Compartilhamento de mapa de calor** — escolha Claude, Codex ou ambos, com Tokens ou
  valores equivalentes de API opcionais. São estimativas, não faturas; os valores ficam separados por provedor.
- **Ritmo da cota semanal** — previsão opcional, desativada por padrão, baseada nas observações
  semanais existentes. Exige dados recentes e confiáveis; os logs atuais do Codex não permitem essa previsão.
- **Histórico Codex comprimido** — leia `.jsonl.zst` junto com `.jsonl` localmente, sem alterar
  os logs de origem, salvar cópias descomprimidas ou contar o mesmo histórico duas vezes.

Consulte o [histórico de alterações](CHANGELOG.md) e [dados locais e privacidade](LOCAL-DATA.md)
para os limites de datas, exportação, armazenamento e cotas.

</details>

## Antigravity (Beta)

- **Indexação local somente leitura** — lê incrementalmente `~/.gemini/antigravity/brain/*/.system_generated/logs/transcript.jsonl` e `~/.gemini/antigravity-cli/...` (ou `antigravity.dataDirectory`), sem tocar nos arquivos SQLite do Antigravity.
- **Consulta opcional oficial via `agy`** — desativada por padrão (`antigravity.quota.enabled`); quando ativada, executa localmente `agy -p /usage --output-format json` em modo somente leitura para cotas por pool e Valor Equivalente Semanal.
- **Preços integrados e personalizados** — inclui tarifas padrão do Google para Gemini Helium (`gemini-helium`, incluindo `low`/`medium`/`high`/`xhigh`) e a referência de conquistas Google de dezembro de 2026 (mantendo prêmios anteriores); use `customModelPricing` em JSON para modelos adicionais, enquanto modelos sem preço permanecem como Unpriced (`—`).
- **Comparação e mapa de calor de 3 provedores** — adiciona abas `Antigravity (Beta)` e `Compare` e exportação combinada (`claude`, `codex`, `antigravity`, `both`, `all`). Veja [dados locais e privacidade](LOCAL-DATA.md).

## Como interpretar os números

No Codex, **processado = entrada + saída** e **uso sem cache = entrada sem
cache + saída**. A entrada em cache já faz parte da entrada; os tokens de
raciocínio já fazem parte da saída. Não some essas parcelas outra vez. O
**custo equivalente de API** é apenas uma estimativa com preços conhecidos,
não uma fatura nem cobrança da assinatura. Custos e limites de Claude e Codex
não são somados entre si. Registros ausentes ou ainda não indexados podem
reduzir os totais mostrados; o limite do Codex é a última observação local.

## Instalação e privacidade

Use **Exportar configurações** e **Importar configurações** na aba de configurações do painel para transferir preferências portáteis via JSON. Credenciais, caminhos locais, texto livre e dados de uso ficam na instalação original.

Procure `Claude Code Usage` em **Extensões** no VS Code ou execute
`ext install GrowthJack.claude-code-usage`. Abra o painel pela barra de status
ou pelo comando **Show Usage Details**. Idioma, diretório de dados e opções
de exibição ficam nas configurações. Os registros do Claude são lidos
localmente; o índice do Codex guarda agregados pseudônimos, não o conteúdo
das conversas. Os índices são separados por diretório de registros, salt do perfil
e fuso horário. Reconstruir afeta só o índice ativo; Apagar Tudo inclui todas as
famílias exatas de arquivos de índice nesse armazenamento da extensão.
Ao mudar de fuso horário, um checkpoint completo e comprovado da mesma origem
pode ser reutilizado em modo somente leitura; apenas os períodos de data/hora
são migrados, sem reconstruir o histórico principal do zero.
A orientação por IA é opcional: só envia uma solicitação após
prévia e envio explícito, com sua própria chave de API. Detalhes e formas de
apagar dados derivados: [Dados locais e privacidade](LOCAL-DATA.md).

Para a referência completa, consulte [inglês](README.md) ou
[chinês simplificado](README-zh-CN.md). Relate problemas e sugestões em
[Issues](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/issues).

## Créditos e licença

Agradecemos a [@ramazansancar](https://github.com/ramazansancar) pela tradução para o turco,
pelo histórico de preços dos modelos e pelo backup das configurações do painel ([#153](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage/pull/153)).
Os [créditos do README principal](README.md#credits) listam separadamente os autores
de PRs integrados, os responsáveis pelos relatos de problemas e os autores de propostas não integradas.

Licença MIT. A manutenção usa [Claude Code](https://claude.com/claude-code)
e [OpenAI Codex](https://developers.openai.com/codex/) como ferramentas;
contribuições humanas constam no [changelog](CHANGELOG.md).

[Licença MIT](LICENSE)
