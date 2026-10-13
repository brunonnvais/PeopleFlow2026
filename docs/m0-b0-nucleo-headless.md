# M0-B0 — Núcleo funcional headless da entrega 1.0

Branch `feature/m0-b0-headless`, a partir de `d084a31`, mesclada na `main` por fast-forward em `6234a61` (fundação M0-A1 aprovada; tag `checkpoint/m0-a1-approved` preservada).

## Situação na aprovação (tag `checkpoint/m0-b0-approved` → `6234a61`)
**M0-B0 = APROVADA.** Situação por funcionalidade (pendências não viram concluídas):

| Funcionalidade | Situação |
|---|---|
| F35 | Núcleo implementado (autorização no servidor, perfis como dados, identidade técnica dos perfis oficiais). Login/sessão: [PENDENTE — PADRÃO DA CASA] |
| F36 | Núcleo implementado. Catálogo da 1.0 vazio (P-42) |
| F37 | **PARCIAL**: trilha canônica e projeção de leitura implementadas; **D10 não implementada** |
| F39 | **PARCIAL**: decisões funcionais pendentes (chave, CPF, unidade, transições, data de desligamento) |
| F40 | Motor headless implementado; **dados reais, Excel e IA pendentes** |
| F41 | **PARCIAL**: leitor de XML real e decisões de correspondência/salário pendentes |

**Escopo:** regras, modelos, validações, casos de uso e testes de F35, F36, F37, F39, F40 e F41, **sem** tela, API HTTP, autenticação, banco definitivo nem componentes. Tudo o que depende do padrão da casa fica **[PENDENTE — PADRÃO DA CASA]** e substituível. F38 (grids) não faz parte desta etapa.

Fonte: Especificação Funcional v2.1 (Seção 6, F35–F41; D10, D24, D25, D38, D39; Seção 11) e backlog v0.4 (tarefas 0.2 a 0.9). Perguntas: `decisoes-em-aberto.md`, seção E.

## Organização técnica (provisória)
| Pasta | Conteúdo |
|---|---|
| `src/server/core/` | Domínio e casos de uso, **sem I/O** (sem HTTP, sem banco, sem sistema de arquivos) — verificado por teste de arquitetura |
| `src/server/adapters/memory/` | Repositórios em memória (portas) e transação em memória. **Temporários e removíveis**; o mecanismo definitivo de acesso a dados aguarda o padrão da casa |
| `src/server/adapters/csv/` | Leitor CSV → tabela (F40). O núcleo recebe a tabela por porta e não conhece a sintaxe do arquivo |
| `src/server/adapters/esocial-xml/` | Leitor XML → evento normalizado (F41). **TESTE / PROTÓTIPO SINTÉTICO — NÃO APROVADO PARA XML REAL DO ESOCIAL**; leitor real [PENDENTE — PADRÃO DA CASA] |
| `tests/unit/core/` | Testes por funcionalidade |
| `tests/fixtures/` | CSV e XML **sintéticos** (nenhum dado real) |

Sem MySQL nesta etapa: nenhuma regra exige persistência real para ser provada, e migrations/acesso a dados aguardam o padrão da casa.

## Princípios aplicados em todos os casos de uso
1. Autorização **no servidor**, pela identidade resolvida no servidor (`userId` → usuário e perfis lidos do repositório); nada vindo do navegador é confiado.
2. Toda escrita passa pelo **portão de alteração (D10)** e gera **auditoria** (F37), na mesma operação.
3. Erros e logs **sem dado pessoal ou salarial** (mensagens com código e campo, nunca com o valor).
4. O que a baseline não define fica como **política injetada obrigatória**, sem valor padrão: o código não escolhe sozinho (ex.: chave funcional do colaborador, unidade obrigatória, política de gravação do lote).

---

## F35 — Perfis de acesso e sigilo (núcleo)
Origem: F35 [DEF] "Matriz perfil × módulo × ação (ver, criar, editar, aprovar, excluir, exportar); perfis ADMIN, RH, DP, GESTOR e COLABORADOR; o nível do perfil define o que cada um vê, inclusive salários (D25)". P4: autorização por perfil em toda ação.

| ID | Regra | Origem |
|---|---|---|
| F35-RN-001 | Perfil é **dado** (id, código, nome, ativo). Os cinco perfis iniciais são seed; novos perfis são criados sem alterar código. Nenhum `if` pelo nome do perfil | F35 [DEF]; DV-R09 |
| F35-RN-002 | Ações oficiais: ver, criar, editar, aprovar, excluir, exportar | F35 [DEF] |
| F35-RN-003 | Permissão = perfil × módulo × ação. Módulos são declarados em catálogo de código (um por funcionalidade protegida) | F35 [DEF]; [DECISÃO TÉCNICA] |
| F35-RN-004 | Usuário com vários perfis: **união** das permissões dos perfis **ativos**. Estratégia injetada (sem padrão) e substituível | **[ASSUNÇÃO FUNCIONAL TEMPORÁRIA]** (P-47) — a baseline não define |
| F35-RN-005 | Usuário inativo, usuário inexistente, identidade ausente, perfil inativo, módulo ou ação desconhecidos → **negado** (falha segura). Falha ao ler o repositório → erro, **nunca** permissão | P4; [DECISÃO TÉCNICA DE SEGURANÇA] |
| F35-RN-006 | Sem cache: mudança de perfil ou permissão vale na próxima verificação | [DECISÃO TÉCNICA DE SEGURANÇA] |
| F35-RN-007 | O sistema nunca fica sem usuário ativo capaz de administrar perfis (verificado dentro da transação) | **[DECISÃO TÉCNICA DE SEGURANÇA]** — não é requisito funcional da v2.1 (lição do protótipo) |
| F35-RN-008 | Perfis oficiais do seed têm **identidade técnica estável** (`systemKey`), imutável e exclusiva do seed; perfis criados pela aplicação nunca a recebem. Não é enum: perfis continuam dados | [DECISÃO TÉCNICA] (para regras da baseline que nomeiam um perfil oficial) |
| F35-RN-009 | Salário do S-1200 **só para o perfil oficial DP**, reconhecido pela `systemKey` (nunca pelo texto visível). Não é permissão concedível: perfil personalizado não obtém o salário | F41/D39 [DEF]. Não é a política ampla da D25 (P-41) |

Identidade: `Identity = { userId }`, produzida por um provedor de identidade **[PENDENTE — PADRÃO DA CASA]** (login, sessão, identidade corporativa). Nos testes, identidade fake controlada.

Seed de permissões: só o que tem texto na baseline (DP cadastra/edita/desliga — F39; DP importa e confere — F40; DP carrega o XML — F41; RH parametriza — F36). O salário do S-1200 não é permissão do seed: é a regra F35-RN-009. ADMIN administrando perfis é **[ASSUNÇÃO FUNCIONAL TEMPORÁRIA]** (P-40). Quem vê a auditoria, o cadastro (RH, GESTOR, COLABORADOR) etc.: **sem seed** até a resposta (P-21, P-40).

Critérios de aceite: autorizado passa; sem permissão é negado; perfil inativo não concede; usuário inativo é negado mesmo com perfil válido; união de dois perfis; módulo/ação desconhecidos negados; erro do repositório não vira permissão; perfil novo criado como dado concede acesso sem código novo; não é possível inativar o último perfil/usuário administrador; toda alteração de perfil passa pelo portão D10 e é auditada.

## F36 — Parametrização (núcleo)
Origem: F36 "Prazos, regras, tipos de ausência, elegibilidade, documentos por cargo e lembretes em cadastros com status ativo/inativo, sem depender de desenvolvimento. Versão básica na 1.0".

| ID | Regra | Origem |
|---|---|---|
| F36-RN-001 | Definição do parâmetro em catálogo de código (chave, rótulo, tipo, limites, valor inicial, origem na especificação); valor e situação (ativo/inativo) são dados | F36; [DECISÃO TÉCNICA] (como no protótipo) |
| F36-RN-002 | Tipos: inteiro, decimal, booleano, texto; validação de tipo e limites no servidor, mensagem em pt-BR sem eco do valor | F36; [DECISÃO TÉCNICA] |
| F36-RN-003 | Concorrência otimista por versão: alteração com versão desatualizada é recusada | [DECISÃO TÉCNICA] |
| F36-RN-004 | Parâmetro inativo não está em vigor: `requireActive` recusa | F36 ("status ativo/inativo") |
| F36-RN-005 | Alteração passa pelo portão D10 e é auditada (antes/depois = histórico) | F37/D10 |

**Catálogo vazio nesta etapa.** Os parâmetros citados na baseline pertencem a outras entregas (validade da procuração — 1.1; limite de dias acumulados de férias — 1.2; modelo de IA — 2.1; lembretes de audiência — 2.4). Nenhum parâmetro da 1.0 foi identificado; os testes usam definições sintéticas. Pergunta P-42.

## F37 — Auditoria e dupla checagem (núcleo)
Origem: F37 [DEF] "Toda alteração de dado passa por dupla checagem e aprovação e fica registrada com usuário, data e valores antes e depois (D10)".

| ID | Regra | Origem |
|---|---|---|
| F37-RN-001 | Registro: ator, instante UTC, operação, entidade, identificador, antes, depois, correlation ID | F37 [DEF]; [DECISÃO TÉCNICA] (instante UTC, correlação) |
| F37-RN-002 | Trilha **append-only** pela aplicação: a porta só tem "acrescentar" e "consultar"; registros retornados são imutáveis | F37; [DECISÃO TÉCNICA DE SEGURANÇA] |
| F37-RN-003 | **Registro canônico** guarda antes/depois **reais** e a classificação dos campos sensíveis; **projeção de leitura** (`audit-query-service`) exige "auditoria × ver" e mascara os sensíveis sem "valores sensíveis da auditoria × ver". Proteção em repouso (criptografia/coluna/banco): **[PENDENTE — PADRÃO DA CASA]** | F37 [DEF] ("valores antes e depois"); P4; [DECISÃO TÉCNICA DE SEGURANÇA]; quem vê: P-40, P-48 |
| F37-RN-004 | Auditoria funcional ≠ log técnico: a trilha não usa o logger e o log não recebe antes/depois | P4; [DECISÃO TÉCNICA] |
| F37-RN-005 | **Portão de alteração (D10)** obrigatório antes de qualquer escrita; se o portão recusar, nada é gravado nem auditado como aplicado | D10 [DEF] |

**D10 NÃO está implementado.** Existe o contrato do portão e duas implementações: `provisional-direct` (aplica direto, **declara `d10Compliant: false`**, só para desenvolvimento e testes) e `approval-required` (recusa toda alteração direta). O fluxo operacional (quem faz a segunda checagem, como aprova) depende de P-23 e P-35. **Falha fechada:** o portão que aplica direto só monta com ambiente explícito `development` ou `test`; `selectChangeGate` entrega o portão que recusa tudo a qualquer outro ambiente (produção, homologação, desconhecido ou ausente). Proteção append-only **no banco** (triggers, usuário de menor privilégio) aguarda o mecanismo de dados.

## F39 — Cadastro de colaboradores (núcleo)
Origem: F39 [DEF] "o DP cadastra, edita e desliga o colaborador (ativo, afastado, desligado), com matrícula, admissão, função, vínculo e unidade".

| ID | Regra | Origem |
|---|---|---|
| F39-RN-001 | Campos: matrícula, admissão, função, vínculo, unidade, situação. **Nenhum outro campo** (nome, CPF, empresa: P-17) | F39 [DEF] |
| F39-RN-002 | Identidade técnica opaca (gerada), independente da chave funcional | [DECISÃO TÉCNICA] |
| F39-RN-003 | Chave funcional de unicidade = **política injetada obrigatória** (matrícula? CPF? matrícula + empresa?) — sem padrão no código | P-24, P-32 |
| F39-RN-004 | Unidade obrigatória ou pendente = **política injetada obrigatória** | P-33, P-34 |
| F39-RN-005 | Situações: ativo, afastado, desligado | F39 [DEF] |
| F39-RN-006 | Desligar: ativo/afastado → desligado | F39 [DEF] ("desliga") |
| F39-RN-007 | Ativo ↔ afastado pela edição | **[ASSUNÇÃO FUNCIONAL TEMPORÁRIA]** (P-37) |
| F39-RN-008 | Desligado → outra situação (readmissão) e cadastro já desligado: **bloqueados como pendentes** | P-37 |
| F39-RN-009 | Admissão = data válida; função, vínculo e matrícula como texto (dado como está — D24) | F39; D24 |
| F39-RN-010 | Concorrência otimista; toda escrita com F35 + portão D10 + auditoria | F35, F37 |

Desligar usa a ação **editar** da matriz: **[ASSUNÇÃO FUNCIONAL TEMPORÁRIA]** (P-39). Data de desligamento: não existe no cadastro mínimo (P-38).

## F40 — Motor de importação (headless)
Origem: F40 [DEF] "Importador Excel/CSV com prévia, validação linha a linha (CPF, datas, duplicidade), relatório de erros e gravação só depois da conferência do DP; pode ser reexecutado sem duplicar"; Seção 11 "conferência por contagem e amostra feita pelo DP é obrigatória antes de gravar"; D24 (dado como está).

Fluxo: fonte estruturada → leitura → normalização → prévia → validação linha a linha → relatório de erros → conferência → gravação pelo caso de uso do módulo de destino.

| ID | Regra | Origem |
|---|---|---|
| F40-RN-001 | Entrada = **arquivo estruturado já convertido** (contrato do estágio de entrada). Conversão PDF → IA → CSV **não** faz parte do PeopleFlow nesta etapa; fonte declarada como conversão por IA é **recusada** até o registro LGPD (P-25, P-26) | D38; Seção 11 |
| F40-RN-002 | Fronteira: arquivo → **leitor (adaptador)** → tabela (cabeçalho + registros com a linha) → núcleo. O núcleo confere a forma da tabela e cuida de campos, normalização, CPF, datas, duplicidade, lote e idempotência. Leitor atual: CSV (vírgula ou ponto e vírgula, aspas, BOM). Excel: **pendente** (T-06) | F40; [DECISÃO TÉCNICA] |
| F40-RN-003 | Colunas obrigatórias faltando → arquivo recusado inteiro, com a lista das colunas | F40 |
| F40-RN-004 | Validação linha a linha: obrigatórios, datas (dd/mm/aaaa ou aaaa-mm-dd, data de calendário válida), CPF (dígitos verificadores) **só como validação**, sem virar chave nem ser gravado | F40; P-17 |
| F40-RN-005 | Duplicidade no arquivo (mesma chave) e linhas idênticas repetidas: apontadas com o número das linhas | F40 |
| F40-RN-006 | Registro já existente idêntico → ignorado (reexecução não duplica); existente com dados diferentes → erro (nada é alterado em silêncio) | F40; D10 |
| F40-RN-007 | Relatório de erros com linha, coluna e código; **nunca o valor** | P4 |
| F40-RN-008 | Nada é gravado sem a conferência: contagem declarada pelo DP igual ao total de linhas e amostra revisada | F40; Seção 11 |
| F40-RN-009 | Com linhas inválidas: grava só as válidas **ou** nada — **política injetada obrigatória** | P-36 |
| F40-RN-010 | Reexecução do mesmo arquivo já gravado não duplica (impressão digital + chave por linha) | F40 |
| F40-RN-011 | A gravação usa o caso de uso do módulo de destino (com F35, portão D10 e auditoria por registro); o portão recebe o identificador do lote para permitir aprovação por lote no futuro | D10; P-35 |

## F41 — Ponto de checagem eSocial (núcleo)
Origem: F41 [DEF] / D39: XML S-2200, S-2299 e S-1200 importados pelo DP; divergências "admitido sem S-2200, desligado sem S-2299, função, data ou salário diferentes"; "detecta depois do evento; não impede"; "dados salariais do S-1200 visíveis só ao perfil DP"; Seção 13: sem API do eSocial.

| ID | Regra | Origem |
|---|---|---|
| F41-RN-001 | Fronteira: XML → **leitor (adaptador)** → evento normalizado → núcleo (validação do evento + comparador). O núcleo não conhece XML e não confia no leitor. O leitor atual é **TESTE / PROTÓTIPO SINTÉTICO, NÃO APROVADO PARA XML REAL** (`APPROVED_FOR_REAL_ESOCIAL_XML = false`); o leitor real (parser consolidado: namespaces, limites, entidades externas desabilitadas, DOCTYPE proibido, tamanho máximo, erro seguro) é **[PENDENTE — PADRÃO DA CASA]** | [DECISÃO TÉCNICA]; [DECISÃO TÉCNICA DE SEGURANÇA] |
| F41-RN-002 | Eventos suportados: S-2200 (evtAdmissao), S-2299 (evtDeslig), S-1200 (evtRemun); outro evento → recusado | D39 |
| F41-RN-003 | Reimportar o mesmo evento (mesmo Id) não duplica | [DECISÃO TÉCNICA] |
| F41-RN-004 | Divergências: admitido sem S-2200; desligado sem S-2299; função diferente; data de admissão diferente; salário diferente | F41 [DEF] |
| F41-RN-005 | Correspondência XML × cadastro = **política injetada obrigatória** (P-45, depende de P-24) | — |
| F41-RN-006 | Salário: referência e rubricas que compõem o salário = **políticas injetadas**; sem elas, a comparação salarial fica **pendente** (não gera divergência) | P-28 |
| F41-RN-007 | Valores do S-1200 e divergências salariais **só** para o perfil oficial DP (F35-RN-009); nunca em erro ou log | F41; D39; P4 |
> **Correção de 13/10/2026 (P-72):** o F41-RN-007 e o F35-RN-009 liberavam o salário do S-1200 ao perfil oficial DP pela identidade técnica do seed — regra por perfil, **removida**. Nesta fase ninguém vê o valor; quando P-28 e P-48 forem decididas, o acesso virá de uma permissão na matriz.
| F41-RN-008 | A checagem não altera o cadastro | F41 [DEF] |
| F41-RN-009 | Assinatura digital do XML **não verificada** (resultado informa `signatureVerified: false`) | P-29 |

Data de desligamento divergente: **não comparável** enquanto o cadastro não tiver a data (P-38). Evento sem colaborador no cadastro e S-2299 de quem está ativo/afastado: **não classificados** pela baseline (P-46); devolvidos em listas próprias, nunca descartados.

## Segurança (transversal)
- Regra de negócio não confia no front-end: os casos de uso recebem só `{ userId }` e leem perfis no servidor.
- Dado salarial não retorna sem a permissão; erros com código/campo, sem valor; log técnico só com contagens.
- Nenhum dado real: fixtures sintéticos (CPFs com dígitos repetidos ou gerados no teste, nomes "Pessoa Sintética").

## Revisão independente (outro agente, que não escreveu o código)
Achados confirmados e corrigidos, cada um com teste de regressão:

| # | Achado | Correção |
|---|---|---|
| 1 | "Tudo ou nada" não era atômico (falha no meio do lote deixava linhas gravadas) | Transação obrigatória para "tudo ou nada" (T-04); transação em memória com rollback nos testes (F40-TC-018/019) |
| 2 | Duas confirmações simultâneas gravavam duas vezes | Posse da execução por compare-and-set dentro da transação (F40-TC-020) |
| 3 | Linhas "sem mudança" na prévia não eram revalidadas | Revalida tudo o que não era inválido (F40-TC-021) |
| 4 | Duas revogações simultâneas removiam os dois últimos administradores | Verificação dentro da transação serializada; serviço exige transação (F35-TC-016/017) |
| 5 | P-44 decidido em silêncio (comparava o cadastro inteiro) | `comparisonScope` obrigatório (F41-TC-011) |
| 6 | XML com referência a caractere inválido ou aninhamento profundo derrubava a importação | Caracteres XML 1.0 validados; profundidade máxima (F41-TC-012) |
| 7 | CSV aceitava texto depois da aspa de fechamento; CR sozinho não contava linha | Erro com a linha; contagem corrigida (F40-TC-022) |
| 8 | CPF aceitava texto em volta dos dígitos | Só 11 dígitos ou 000.000.000-00 |
| 9 | XML aceitava fechamento com outro prefixo | Fechamento compara o nome completo |
| 10 | Evento sem correspondência listado duas vezes; S-1200 sem itens descartado | Lista sem repetição; S-1200 sem itens listado (F41-TC-013) |
| 11 | Trilha de auditoria legível sem autorização | `audit-query-service` exige "auditoria × ver" (F37-TC-009) |

**Transação:** a administração de perfis e o importador "tudo ou nada" exigem transação (o mecanismo real é T-04). Nos testes, `src/server/adapters/memory/memory-transaction.js` serializa e desfaz (inclusive a auditoria da transação desfeita, como num banco).

## Revisão independente direcionada (fechamento arquitetural)
Escopo: união de permissões, regra "S-1200 só DP", proteção da auditoria, portão D10 de Development, fronteiras XML e CSV. Achados corrigidos, cada um com teste:

| # | Achado | Correção |
|---|---|---|
| 1 | `PF_ENV` ausente virava `development`, e a composição aceitaria o portão que aplica direto | `PF_ENV` obrigatório, sem padrão ([DECISÃO TÉCNICA DE SEGURANÇA]); o ambiente do portão vem da configuração validada |
| 2 | Leitor com `type` que muda entre leituras (getter) passava itens do S-1200 como S-2200 e o valor vazava para quem não é DP | Evento copiado (`structuredClone`) antes de validar, tipo lido uma vez; visão de quem não é DP por **lista de campos permitidos** por tipo |
| 3 | Seed aplicado duas vezes criava dois perfis com a identidade técnica do DP | Seed só em repositório sem perfis; `systemKey` única no repositório |
| 4 | Tabela do leitor com buracos, linhas negativas/repetidas ou linhas em branco inválidas passava | Cópia densa posição a posição; linhas físicas positivas e crescentes |
| — | Leitor XML sintético podia ser usado com dado real | Leitor não aprovado (`approvedForRealData !== true`) só monta em `development`/`test` |

Sem defeito: estratégia de vários perfis (injetada, rotulada, substituível), demais caminhos do salário do S-1200, projeção da auditoria, independência do núcleo em relação aos adaptadores.
