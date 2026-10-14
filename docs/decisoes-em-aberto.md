# Decisões em aberto e pendências — PeopleFlow (baseline v2.3)

Fonte: Especificação **v2.3** (Seção 10; vigente desde 14/10/2026 — `rebaseline-v2.3/01-mudancas-e-impacto.md`) e R0 (`rebaseline-v2.1/05` e `09`). Nenhuma decisão [EM ABERTO] é resolvida aqui; nenhuma [PROPOSTA] é tratada como [DEF].

## A. Decisões em aberto da v2.3
| ID | Tema | Situação na v2.1 | Afeta |
|---|---|---|---|
| D3 | Média de mercado | Fonte em aberto (Catho ou Salários.com); **campo preenchido manualmente até a decisão** | F02 (M1) |
| D5 | Regra de VA e refeição | A descrever (Ivonilda descreve, time da Meire revisa; prazo proposto 30/10) | Relatório VA/VT/refeição da 1.2 (D41) |
| D7 | Background check | Cargos, pesquisa, fornecedor, SLA | F13 (2.1) |
| D9 | Elegibilidade de benefícios | Após política de benefícios | F08 (2.3) |
| D24 | De-para da folha | Adiado; carga traz o dado como está | F40 |
| D26 | API de centros de custo | Contrato, frequência, prazo | F03 (M1) |
| D27 | API do P2P | Contrato | F06/F07 (M3) |
| D28 | Sistema de ponto | ControlID em implantação; layout não avaliado | F05 (M2) |
| D29 | Matriz de aprovadores | Validar Seção 9.1 | F32 (M1) |
| D30 | Back-end | **Node.js a confirmar** (tarefa 0.1) | Toda a stack |
| D32 | NR-1 | Responsável a definir | F27 |
| D36 | Equipe | Quais desenvolvedores e dedicação | Prazo |
| D40 | Central de Interações única | Time e prazo a definir; modelo 1B agora, 1C no destino, adaptador provisório | F32 (M1) |
| D46 | Emenda e 42–47 na Onda 1 | Decidido pelo Tadeu (14/10); **falta Bruno e Priscila confirmarem que cabe, com estimativa de horas**, e como ficam os testes de 04/11, 05/11 e 09/11 | Onda 1 (aceite 12/11) |
| D48 | Vínculo das pessoas à estrutura | Piloto até 04/11 (Ivonilda); prazo das demais áreas em aberto | 42, 45, 01, 30 |
| D49 | Divulgação do resumo da emenda | Canal em aberto (WhatsApp, intranet, e-mail) | 45 |
| D50 | Gestor único e delegação | Regras exatas em aberto (escopo, quem concede, vigência), a conferir com o modelo do Vértice | 47 |

## B. Pendências técnicas
| ID | Pendência | Situação |
|---|---|---|
| T-01 | Padrão do ImobGest | **Recebido em 08/10/2026** (`padrao-casa/`); classificação em `padrao-imobgest-pendente.md`. Itens sem resposta seguem pendentes |
| T-02 | Runtime definitivo | Padrão da casa: Node.js. Formalizar D30 com o Tadeu; versão não informada (mantém 24 LTS) |
| T-03 | Autenticação | **Implementada (M0-A3, ADR 0008)**: login próprio + JWT em cookie HttpOnly. Pendentes: Turnstile (chaves), gestão de usuários, recuperação de senha |
| T-04 | Acesso a dados e migrations | **Resolvida (M0-A2)**: Prisma 6.19.1 + migrations do Prisma, MySQL, transação serializável (ADR 0007) |
| T-05 | CI/CD de plataforma e deploy | Casa: deploy manual (Nginx + PM2 + Cloudflare Tunnel), sem pipeline. `npm run ci` local continua sendo o gate |
| T-06 | Leitura de Excel (.xlsx) no importador (F40) | Biblioteca ou padrão da casa; até lá só CSV |
| T-07 | Persistência do núcleo M0-B0 | **Resolvida (M0-A2)**: adaptadores Prisma (`src/server/adapters/prisma/`) com a mesma suíte de contrato; trilha append-only por trigger. Repositórios em memória ficam para os testes rápidos |
| T-08 | Nome "PeopleFlow" no INPI | **Não verificado** (apontado no material da identidade visual). Pendência registrada; **não bloqueia** o desenvolvimento |

## C. Divergências documentais (v2.1 prevalece)
Lista completa em `rebaseline-v2.1/05-divergencias-documentais.md` (DV-R01 a DV-R20). As que tocam a M0: **DV-R01 (D10)** — não reduzir a dupla checagem a "dado sensível"; **DV-R06** definição de pronto continua [PROPOSTA]; **DV-R09** salário do S-1200 por permissão concedida ao DP, nunca regra pelo nome do perfil.

## D. Perguntas antes de cada parte da M0
Lista completa em `rebaseline-v2.1/09-perguntas-antes-da-reescrita.md` (P-01 a P-31).

## E. Perguntas funcionais do núcleo headless (M0-B0)
O agente não resolveu nenhuma no código; as decisões provisórias registradas aqui são do Bruno (ex.: P-40, P-44). Onde a resposta muda comportamento, o código exige a **política explícita** (sem padrão) ou bloqueia a operação como pendente. Detalhe em `m0-b0-nucleo-headless.md`.

| ID | Pergunta | Efeito no código enquanto aberta |
|---|---|---|
| P-17 | CPF pertence ao cadastro persistido do F39? E nome e código de empresa (os 493 vêm em dois códigos de empresa)? | Cadastro só com matrícula, admissão, função, vínculo, unidade e situação. CPF só é **validado** na importação, não é gravado (Mesma pergunta que a P-17 no doc 09, `rebaseline-v2.1/09-perguntas-antes-da-reescrita.md`.) O nome também é a P-58. **v2.3 (E8):** a folha traz empresa, centro de custo, departamento e turno de cada pessoa, e a carga deve trazê-los: ver P-77. |
| P-24 | Chave funcional do colaborador: matrícula, CPF ou combinação? | Chave = política injetada obrigatória; identidade técnica opaca (Mesma pergunta que a P-24 no doc 09, `rebaseline-v2.1/09-perguntas-antes-da-reescrita.md`.) |
| P-32 | Matrícula é única globalmente ou por empresa? | Idem P-24 |
| P-33 | Como preencher "unidade" na carga inicial, se o relatório disponível não a traz? | Política injetada |
| P-34 | Unidade pode ficar pendente durante a carga? | Política injetada obrigatória (`unitRequired`) |
| P-23 | Quem executa a segunda checagem D10 no cadastro de colaborador? | Portão D10 existe; fluxo não implementado; nada declarado como D10 cumprido (Mesma pergunta que a P-23 no doc 09, `rebaseline-v2.1/09-perguntas-antes-da-reescrita.md`.) |
| P-35 | Na carga dos 493, D10 aprova linha a linha, por lote ou a importação completa? | O portão recebe o identificador do lote; decisão pendente |
| P-36 | Com linhas inválidas, a importação grava as válidas ou nada? | Política injetada obrigatória (`commitPolicy`) |
| P-37 | Transições de situação: ativo ↔ afastado pela edição? Readmissão de desligado? Cadastro já como desligado? | Ativo ↔ afastado = [ASSUNÇÃO FUNCIONAL TEMPORÁRIA]; o resto bloqueado como pendente |
| P-38 | O cadastro guarda data (e motivo) do desligamento? (F41 compara "data") | Sem campo; comparação de data de desligamento não realizada |
| P-39 | "Desligar" usa a ação Editar da matriz ou uma ação própria? | Editar = [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] |
| P-40 | Matriz inicial: quem administra perfis (ADMIN?), quem vê a auditoria, quem vê o cadastro (P-21)? | Seed só com o que tem texto; ADMIN em perfis = [ASSUNÇÃO FUNCIONAL TEMPORÁRIA]. **Auditoria — [DECISÃO PROVISÓRIA do Bruno, 09/10/2026; pendente de confirmação do Tadeu]: ADMIN e DP veem a trilha ("auditoria × ver" no seed)**; RH, GESTOR e COLABORADOR não veem. Valores sensíveis: ninguém (P-48). Cadastro: P-51 |
| P-41 | D25: "nível de sigilo" é uma escala de níveis por perfil ou permissões por dado sensível? | Nada implementado como D25. A regra antiga do S-1200 ("só ao perfil oficial DP", pela identidade técnica do seed) foi **removida** (P-72): nesta fase ninguém vê o valor; o acesso futuro virá de uma permissão da matriz (P-28, P-48, P-22) |
| P-42 | Quais parâmetros (F36) pertencem à 1.0? | Catálogo vazio; motor testado com definições sintéticas **Absorvida pela P-73** (pergunta vigente: quais cadastros o RH mantém na M0). |
| P-43 | Conferência do F40: tamanho/critério da amostra; contagem comparada com qual total do Alterdata? | Exige contagem declarada = total de linhas e confirmação da amostra |
| P-44 | F41: "admitido sem S-2200" vale para todo o cadastro ou só admissões a partir de uma data (ex.: entrada em uso)? | Conjunto comparado = política injetada obrigatória (`comparisonScope`). **[DECISÃO PROVISÓRIA do Bruno, QA do F41 de 13/10/2026]:** na fase A (só development/test) vale a **política de teste**: só os colaboradores **citados nos arquivos do envio**. A regra definitiva continua em aberto |
| P-28 | F41: comparar "salário diferente" com o quê (F39 não tem salário)? Quais rubricas do S-1200 formam o salário? | Referência e rubricas = políticas injetadas; sem elas, comparação salarial pendente (Mesma pergunta que a P-28 no doc 09, `rebaseline-v2.1/09-perguntas-antes-da-reescrita.md`.) |
| P-45 | F41: correspondência entre o XML e o cadastro (matrícula? CPF? empresa?) | Política injetada obrigatória (depende de P-24) |
| P-29 | F41: versão do leiaute; validar a assinatura do XML? | Assinatura não verificada; resultado informa `signatureVerified: false` (Mesma pergunta que a P-29 no doc 09, `rebaseline-v2.1/09-perguntas-antes-da-reescrita.md`.) |
| P-46 | F41: evento sem colaborador correspondente no cadastro (ex.: S-2200/S-2299 de quem não está no PeopleFlow) e S-2299 para quem está ativo/afastado no cadastro são divergências? | Não viram divergência; aparecem em listas próprias (`unmatchedEvents`, `pendingClassification`) para não serem descartados |
| P-47 | F35: quando um usuário tem vários perfis, as permissões são: (A) união; (B) maior privilégio; (C) perfil principal; (D) outra regra? | União = [ASSUNÇÃO FUNCIONAL TEMPORÁRIA], estratégia injetada e substituível (`unionOfActiveProfiles`) |
| P-48 | F37: quem pode ver os valores sensíveis (antes/depois) na leitura da trilha de auditoria? (relacionado à D25) | Registro canônico guarda os valores; leitura mascara sem a permissão "valores sensíveis da auditoria", que nenhum perfil inicial tem |
| P-49 | Contexto de empresa na sessão: o PeopleFlow terá empresa selecionada no login/token (como o ImobGest, `empresa_id`/`empresa_sigla`)? Relaciona-se com P-17 e P-32 (493 colaboradores em dois códigos de empresa) | Sem contexto de empresa na sessão; nada modelado |

## E2. Perguntas do plano do F38 (grids) — 08/10/2026
Plano: `docs/planos/f38-grid-padrao.md` (aprovado com ajustes).

| ID | Pergunta | Situação |
|---|---|---|
| P-50 | Primeira lista do grid na M0 | **Decidida (Bruno):** colaboradores (F39) |
| P-51 | Escopo de linhas por perfil (GESTOR só a própria equipe? COLABORADOR?) | **[DECISÃO PROVISÓRIA até o organograma (1.1)] (Bruno, 08/10/2026):** na M0, **ADMIN, RH e DP** veem a lista de colaboradores; GESTOR e COLABORADOR sem o item de menu e com **403 na API** (nunca lista vazia). Implementação por permissões (dados), nunca por `if perfil`: "colaboradores × ver" para ADMIN e RH (novo no seed) e para o DP (já no seed, F39: o DP cadastra, edita e desliga) |
| P-52 | CSV: todas as linhas filtradas ou só a página? | **Provisória adotada:** todas as filtradas; limite de 10.000 linhas (aprovado), com mensagem sugerindo filtrar |
| P-53 | "Copiar" do guia entra? | **Provisória adotada:** fora; só CSV |
| P-54 | Exportação na trilha F37 ou só log técnico? (LGPD) | **Provisória adotada:** log técnico (quem, lista, quantidade; sem valores de filtro) |
| P-55 | Formato do CSV | **Provisória adotada:** ponto e vírgula + UTF-8 com BOM + CRLF (Excel pt-BR) |
| P-56 | Quem recebe "colaboradores × exportar" no seed? | **[DECISÃO PROVISÓRIA] (Bruno, 08/10/2026):** só o **DP**, até decisão do Tadeu/RH. ADMIN e RH veem a lista, mas não exportam |

## E2.1. Perguntas e decisões provisórias dos QAs da M0 (09 a 13/10/2026) — para o Tadeu/RH
Registradas pelo Bruno nos QAs do F38, F39, F35, F40 e F41. **Nenhuma foi decidida pelo agente**; as decisões provisórias são do Bruno, pendentes do Tadeu.

| ID | Pergunta | Situação atual no sistema |
|---|---|---|
| P-58 | A lista não tem coluna **"Nome"**. A v2.1 (F39) descreve o cadastro mínimo com matrícula, admissão, função, vínculo e unidade, sem citar nome. Sem nome o RH dificilmente identifica as pessoas. **O nome faz parte do cadastro? Há restrição de LGPD na listagem?** (relaciona-se com P-17) | Sem campo nome (cadastro só com os campos da v2.1). Nada inventado Ligada à **P-17** (campos mínimos: nome, CPF, empresa), que inclui o nome. |
| P-59 | O cadastro deve aceitar **admissão com data futura**? | **Sem regra**: hoje aceita qualquer data válida. O seed fictício foi corrigido para não ter datas futuras (não confundir os pilotos) |
| P-60 | O campo **vínculo** é texto livre ou uma lista fechada? A v2.1 só cita CLT, PJ e Terceiro (F01, como cor no organograma). Terceiros (F18) e PJ (F19) têm cadastros próprios em outras entregas | **Texto livre** (obrigatório, até 200 caracteres). **Não existe lista fixa no sistema.** O seed fictício usa só CLT, PJ e Terceiro Ligada à **P-18** (doc 09: vínculo só CLT ou também PJ/terceiro). **v2.3 (46, entrega 1.1):** o regime do colaborador vem do cadastro de etiquetas do RH, "sem segunda fonte"; CLT é o padrão e não mostra etiqueta. Até a 1.1 continua texto livre. |
| P-61 | Colaborador **desligado** pode ter dados corrigidos (matrícula, admissão, função, vínculo, unidade)? **Quem pode?** | **[DECISÃO PROVISÓRIA — Bruno, pendente do Tadeu] (09/10/2026):** **permitido ao DP**, sem mudar a situação, como o núcleo já faz: a v2.1 não proíbe e bloquear seria regra inventada. Pauta do Tadeu, item 8 |
| P-62 | **Formato da matrícula**: a v2.1 não define. Letras maiúsculas e minúsculas são a mesma matrícula? Zeros à esquerda contam ("0123" = "123")? Que caracteres são aceitos? Matrícula se repete entre as duas empresas (P-32)? | **[DECISÃO PROVISÓRIA — Bruno, pendente do Tadeu] (QA de 09/10/2026):** a unicidade **não diferencia maiúsculas/minúsculas nem espaços nas pontas** (garantia no banco: collation `utf8mb4_0900_as_ci` na chave, migração 20261009120000); a matrícula é exibida como digitada. **Nada mais** foi definido: zeros à esquerda contam, qualquer caractere é aceito (até 200). **Na carga (F40):** matrícula repetida, inclusive só por maiúsculas ou espaços, vai para o relatório de erros para decisão humana, nunca é resolvida automaticamente (`docs/planos/f40-importador.md`, R1) Pauta do Tadeu, "Só confirmar". |
| P-63 | **Perfis oficiais** (ADMIN, RH, DP, GESTOR, COLABORADOR): podem ser **renomeados**? Podem ser **inativados**? A v2.1 (F35) só os nomeia | **[DECISÃO PROVISÓRIA do Bruno, 09/10/2026]:** nesta fase nenhum perfil é renomeado; o **ADMIN oficial não pode ser inativado** (identificado pela identidade técnica do seed); os demais oficiais podem ser inativados, desde que continue existindo quem administre perfis |
| P-64 | **Quem pode baixar a lista de perfis de acesso em planilha (CSV)?** O F-07 pede CSV em todo grid, respeitando a permissão de exportar | **[DECISÃO PROVISÓRIA do Bruno, QA de 09/10/2026]:** só o **ADMIN** (ação "exportar" no módulo de perfis, concedida no seed só ao ADMIN). Pauta do Tadeu, item 20 |
| P-65 | **Importação (F40): matrícula igual à de um colaborador já cadastrado, com os mesmos dados.** Erro (R1) ou aviso (F40-RN-006, reexecução não duplica)? | **[DECISÃO PROVISÓRIA do Bruno, 09/10/2026]:** **aviso** no relatório, "Já cadastrado, igual: não será importado de novo.", **sem contar como erro**. Variação só de maiúsculas/minúsculas contra o banco continua **erro** ("Matrícula já cadastrada com outra grafia"). Pauta do Tadeu, item 23 |
| P-66 | **Formato aceito pelo importador nesta fase (F40).** | **[DECISÃO PROVISÓRIA — Bruno] (09/10/2026):** nesta fase **só CSV** (UTF-8, separador ";"); leitura de Excel fica para depois (T-06). A pergunta de fundo — quem gera o arquivo e em que formato — é a **P-76** |
| P-67 | **Importação (F40): linhas idênticas repetidas no mesmo arquivo.** Uma delas fica valendo? | **[DECISÃO PROVISÓRIA do Bruno, QA de 13/10/2026]:** **todas as ocorrências** vão para o relatório de erros ("Linha repetida: idêntica a outra linha do arquivo."); nenhuma fica valendo sozinha (R1: nunca há desempate automático) |
| P-68 | **Importação (F40): quem baixa o CSV do relatório da prévia?** O módulo do importador não tem a ação "exportar" | **[DECISÃO PROVISÓRIA do Bruno, QA de 13/10/2026]:** quem tem **"Importador de planilhas — criar"** (o relatório é da própria prévia) |
| P-69 | **Importação (F40): quem vê uma prévia?** | **[DECISÃO PROVISÓRIA do Bruno, QA de 13/10/2026]:** **só quem enviou o arquivo**; para outra pessoa, mesmo com a permissão, a prévia "não existe" (404) |
| P-70 | **Importação (F40): a prévia exige ver o cadastro?** A comparação com o que já está gravado lê os colaboradores | **[DECISÃO PROVISÓRIA do Bruno, QA de 13/10/2026]:** sim, a prévia exige também **"Cadastro de colaboradores — ver"** (sem ela, 403). O DP tem as duas |
| P-71 | **Checagem eSocial (F41): o relatório mostra os valores divergentes** (função/data do cadastro e do XML)? | **[DECISÃO PROVISÓRIA do Bruno, QA do F41 de 13/10/2026]:** não. O relatório mostra a **matrícula do cadastro** (para localizar o colaborador) e o tipo da divergência; nunca CPF, valores do XML ou valores do S-1200 (mesmo padrão do F40: relatório sem valores de células) |
| P-72 | **Correção (13/10/2026): salário do S-1200 por perfil.** O núcleo do M0-B0 liberava o salário ao **perfil oficial DP** pela identidade técnica do seed (`s1200-salary-policy.js`) — regra por perfil, contrária a "perfis são dados" | **Decisão do Bruno (aprovação do F41 fase A):** regra **removida**. Nesta fase **ninguém** vê o valor (nem o DP): é descartado logo após a leitura; a comparação de salário fica "pendente (P-28)". Quando P-28 e P-48 forem decididas, o acesso virá de uma **permissão na matriz** (ex.: "Valores sensíveis — ver"). Substitui o F35-RN-009 e o trecho "só para o perfil oficial DP" do F41-RN-007 (`docs/m0-b0-nucleo-headless.md`) A v2.3 (41, D39) mantém "salário do S-1200 só ao perfil DP": DV-R21. |
| P-73 | **F36: quais cadastros o RH mantém na M0?** A v2.1 não nomeia parâmetros da M0; a tarefa 0.5 do backlog fala em "cadastros com status ativo/inativo editáveis pelo RH" | Sem resposta: o catálogo de parâmetros continua vazio (nada inventado). Ligada ao item 7 da pauta (vínculo como lista do RH) e à P-33 (unidade). Pauta do Tadeu, item 7 Absorve a P-42. **v2.3: respondida em parte** — calendário (43), tipos de efeito (44) e etiquetas de regime (46) são cadastros do RH, na 1.1; o restante continua aberto. |
| P-74 | **Como cada pessoa recebe o acesso?** Quem cria o login (ex.: da Meire no piloto)? Como a senha inicial chega até ela? Troca obrigatória no primeiro acesso? Quem ajuda quem esquecer a senha (o PeopleFlow não envia e-mail)? | Sem resposta: **trava a fase B do F35** (gestão de usuários) e o acesso real dos pilotos; hoje só existem os usuários fictícios. Pauta do Tadeu, item 15 |
| P-75 | **O login de um colaborador fica ligado ao cadastro dele?** (para, no futuro, ele ver os próprios dados). Gestores e o pessoal do RH/DP também são colaboradores cadastrados? | Sem resposta: **trava a fase B do F35**; nenhum vínculo entre login e cadastro foi modelado (usuário ≠ colaborador). Pauta do Tadeu, item 16 |
| P-76 | **Arquivo da carga dos 493: quem gera e em que formato?** O arquivo de origem é Funcionarios.xls (Excel). O DP consegue salvar como CSV UTF-8, ou o Alterdata exporta direto em CSV? (ligada à P-66, à T-06 e à P-25) | Em aberto. Enquanto isso vale a P-66 (só CSV). Pauta do Tadeu, item 24 **v2.3: respondida em parte** — CSV é o formato da carga ("fixar o CSV como formato de carga; evitar leitura de PDF"); quem gera o arquivo continua aberto. |
| P-77 | **Campos da folha na carga (v2.3, E8):** empresa, centro de custo, departamento e turno entram no cadastro (39) já na carga da 1.0 ou só com a funcionalidade 42 (1.1)? E o "departamento" da folha, que mistura área, cliente e turno (Seção 5.1) e cujo de-para foi adiado (D24): grava como veio? | Em aberto. O cadastro e o importador não têm esses campos. Pauta do Tadeu, item 35 |
| P-78 | **Aprovador padrão (v2.3):** a Seção 9.1 diz "superior imediato, buscado no organograma"; a regra E9 (14/10) diz que o gestor do centro de custo define o aprovador padrão e que o superior imediato não é necessário. Qual vale? | Em aberto (DV-R23). Nada construído (1.1). Pauta do Tadeu, item 36 |
| P-79 | **Delegação temporária de gestor (47) × conceder procuração (33):** são a mesma funcionalidade ou duas? Ambas na 1.1, no mesmo conceito do Vértice | Em aberto (DV-R24; D50). Nada construído. Pauta do Tadeu, item 37 |

## E3. Perguntas para a Priscila (padrão da casa) — contraste do guia (08/10/2026) — **ENCERRADAS pela F-10**
**Encerradas em 08/10/2026:** com a F-10 o visual não segue mais o guia da casa, então estas perguntas deixaram de valer. Mantidas só como histórico. **Não existe P-57 "pai":** a pergunta já foi aberta dividida em P-57a a P-57d (um par de cores cada).
Com o guia integral (F-09), as cores ficam exatamente como no guia. Estes pares reprovam o AA da WCAG 2.x (texto normal ≥ 4,5:1; componente de interface ≥ 3:1):

| ID | Par do guia | Contraste | Pergunta |
|---|---|---|---|
| P-57a | Texto branco sobre o ciano de visualizar #2B9DB0 | 3,20:1 | O ImobGest aceita esse contraste ou usa texto escuro? No PeopleFlow está com texto #0F172A (5,57:1) — F-08 |
| P-57b | Texto branco sobre o azul de filtro/CSV #2196F3 | 3,12:1 | Idem; no PeopleFlow está com texto #0F172A (5,71:1) — F-08 |
| P-57c | Texto branco sobre "Acessar" #FF0000 | 4,00:1 | Mantido como no guia (passa só para texto grande ≥ 18,66 px em negrito; o botão usa ~15 px em negrito). Pode escurecer (o hover #D81B1B dá 5,13:1)? |
| P-57d | Página #0F172A × Header/Sidebar #1C1F26 | 1,08:1 | A separação entre página e Header/Sidebar fica quase invisível (e página × card #1E293B = 1,22:1). O ImobGest usa sombra/borda para separar? Mantido como no guia (sombra do Header apenas) |

## F. Decisões do responsável (Bruno Novais, 08/10/2026) sobre o padrão da casa
Decisões técnicas do responsável pelo projeto. Não são [DEF] do Tadeu; as que tocam a v2.1 estão registradas como divergência para ciência dele.

| ID | Decisão | Registro |
|---|---|---|
| F-01 | **Cada plataforma com seu login**: o PeopleFlow tem login próprio (usuário/senha), sem SSO e sem compartilhar a base de usuários do ImobGest | DV-R14 |
| F-02 | **Opção (A)** no front-end: JavaScript puro reproduzindo o padrão visual do ImobGest (guia), sem React/MUI | DV-R12 |
| F-03 | JWT em **cookie HttpOnly, Secure, SameSite**, validade curta e proteção CSRF, em vez de `localStorage` (recomendação de segurança aceita) | [DECISÃO TÉCNICA DE SEGURANÇA] |
| F-04 | Contexto de empresa na sessão: **sem resposta** | P-49 |
| F-05 | ~~**Identidade visual do PeopleFlow — opção (A)**~~ **SUBSTITUÍDA pela F-09 (08/10/2026).** Texto original, só como histórico (08/10/2026): marca do PeopleFlow sobre a estrutura do guia da casa. Condições: Petróleo #0E7C86 só como **fundo** de destaque (item ativo da Sidebar, botões de destaque), sempre com texto branco (4,95:1); Petróleo **nunca** como texto/link sobre fundo escuro (3,35:1, reprova AA) — texto/link de destaque sobre fundo escuro usa Menta #5ED3C0 (9,12:1); Sora e DM Sans hospedadas no próprio servidor (CSP); **não usar** `viadoc.svg` (ViaDoc fora do escopo, Seção 13); logo horizontal com texto convertido em curvas antes do uso; cores semânticas dos botões do guia mantidas (verde confirma, vermelho exclui, ciano visualiza, azul filtro/CSV). Aplicação só depois de aprovada a lista de mudanças em `tokens.css` | `avaliacao-cronograma-e-identidade.md` §2; T-08 |
| F-06 | **Onda 1 = só a M0 completa** (08/10/2026). A M1 começa quando a API de centros de custo do ERP (D26) existir | `avaliacao-cronograma-e-identidade.md` §1 **SUBSTITUÍDA pela D46 da v2.3 (Tadeu, 14/10/2026):** a Onda 1 reúne as entregas 1.0 e 1.1, mais 42 a 47 e o organograma gráfico (DV-R16 resolvida) |
| F-07 | **Exportação CSV + busca com lupa obrigatórias e padronizadas em toda listagem**, como parte do padrão do grid (F38) (08/10/2026). Base: o guia do ImobGest já tem "Copiar / CSV" nas listagens, a F38 manda reaproveitar a biblioteca do ImobGest e a F35 tem a ação "exportar". A exportação exige a permissão "exportar" do módulo (F35) e respeita o sigilo: **nunca exporta coluna que o usuário não pode ver**; exporta as colunas visíveis com os filtros aplicados | F38, F35 |
| F-08 | **Restaurada pela F-10 (08/10/2026)** — vale de novo como aplicada e testada em `b22180a` + `77f9e4d`: fundo Tinta #12202B (inclusive no login); Petróleo #0E7C86 só como fundo com texto branco (hover #0B666E, 6,69:1); Menta #5ED3C0 para texto/link de destaque sobre escuro; Coral e Aço só no símbolo/spinner; Sora e DM Sans no próprio servidor; "Acessar" em Petróleo; favicon `peopleflow-icone-app.svg`; spinner da marca no estado "carregando"; borda de 1 px #3A5162 no Header, Sidebar e cards. Ciano #2B9DB0 e azul #2196F3 com **texto Tinta** (5,17:1 e 5,30:1; hover #1998A8 4,81:1 e #42A5F5 6,26:1); foco #2EA8FF (≥ 5,69:1). Logo: o da F-09 (texto em curvas) | `avaliacao-cronograma-e-identidade.md` §2.4; F-10 |
| F-09 | **SUBSTITUÍDA pela F-10 (08/10/2026)**, exceto o logo com o texto em curvas, que continua. Texto original, só como histórico: ~~**Guia da casa INTEGRAL**~~ (08/10/2026; substitui a F-05): paleta, tipografia (Segoe UI, Roboto, Helvetica Neue, sans-serif), componentes e login **exatamente como o guia** (login: página #121212, card #1E1E1E, "Acessar" #FF0000, hover #D81B1B; app: página #0F172A, Header/Sidebar #1C1F26, card #1E293B, ativo #E30613, foco #2EA8FF, bordas só as do guia #444/#555). **Da identidade nova, só o logo:** logo horizontal com o texto convertido em curvas (contornos das fontes da marca, Sora/DM Sans OFL, só na conversão; as fontes não são usadas na interface) — versão completa no login e compacta, sem "GESTÃO DE PESSOAS", no Header; ícone de app como favicon. **Não usar:** spinner, ícones de módulos, `viadoc.svg`. Exceção mantida: F-08 (texto escuro no ciano e no azul). Contrastes do guia que reprovam o AA viram perguntas à Priscila (P-57) | guia da casa; P-57 |
| F-10 | **Identidade do PeopleFlow, tema escuro; o guia da casa deixa de valer para o VISUAL** (decisão do **Antonio Tadeu**, 08/10/2026; substitui a F-09). O padrão **técnico** da casa (Express, Prisma, MySQL etc.) continua igual. Visual = F-08 restaurada: tokens da opção A (Tinta, Petróleo só como fundo com texto branco, Menta para destaque sobre escuro, Coral/Aço só no símbolo/spinner), Sora (títulos/marca) e DM Sans (interface) servidas pelo próprio servidor (.woff2 + OFL), spinner da marca, **ícones dos módulos** (15, em `src/web/img/icones/`), borda #3A5162, botões semânticos com texto Tinta no ciano e no azul. **Proibido:** `viadoc.svg` (teste automatizado impede). **Logo:** horizontal com o texto em curvas — completo no login, compacto no Header. **Mantido do que veio depois:** Header sem quebra a 360/390 px com alvos de 44 px, menu do celular com fundo escurecido e nome no topo, teste dos 5 usuários | Tadeu; F-08 |

## G. Pedidos da v2.3 ao desenvolvimento (Bruno e Priscila) — 14/10/2026
| ID | Pedido | Situação |
|---|---|---|
| V-01 | **D46 / passo 12:** confirmar que 42 a 47 e o organograma gráfico (01) cabem na Onda 1 sem mover o aceite de 12/11, com estimativa de horas, e como ficam os testes de 04/11, 05/11 e 09/11 | Pendente |
| V-02 | **Passo 6:** confirmar a parametrização (36) na Onda 1; se a média salarial (D3) realmente bloqueia a Onda 1; a dedicação de cada um (D36) | Pendente |
| V-03 | **Passo 18 / D50:** conferir como funciona a concessão de procuração do Vértice e propor as regras da delegação de gestor (47) | Pendente |
