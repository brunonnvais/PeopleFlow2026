# Onda 2 — Férias e ponto, trilho B (construção a partir de 08/12/2026)

> **Aceite da Onda 1:** dado pelo Tadeu em 09/12/2026 (mandou seguir para a Onda 2). **Bruno, 14/12:** as Ondas 2 e 3 **não
> estão paradas**: seguem sendo construídas com dados fictícios enquanto as respostas não chegam.
>
> Branch `feature/onda2-ferias-ponto` (worktree `C:\Projetos\wt-onda2`), a partir da `develop` (743942b). Plano de origem:
> `docs/planos/1.2.10-e-onda-2-plano-07-12.md`, trilho B (na branch `deploy/servidor-lustoza`). Datas da Onda 2: ClickUp,
> 07/12/2026 a 27/01/2027. Regras: só dados fictícios; nada sobe no CT101 nesta etapa; nada de merge sem "Pode mergear".

## Escopo (v2.4 §6 Grupo B, entrega 1.2)

F04 férias, folgas e afastamentos; F05 frequência e ponto (AEJ da Portaria 671; ponte do FLIT); F08 só o relatório VA/VT ×
presença (D41). Aprovação (§9.1): Gestor (folga abonada) ou RH → DP, na Central.

## Andamento

| Bloco | O quê | Situação |
|---|---|---|
| B1 | Motor de ausências (núcleo, sem tela) | **Pronto em 08/12** — abaixo |
| B2 | Leitor AFD/AEJ (Portaria 671), só arquivos fictícios | **Pronto em 08/12** — abaixo |
| B2b | Adaptador RHiD somente leitura + simulador | **Pronto em 08/12** — abaixo (não ligado à composição) |
| B3 | Pedido de ausência e aprovação na Central | **Parte independente pronta em 08/12** — abaixo (regras ON2 em aberto) |
| B4 | Saldos de férias e alerta | **Parte independente pronta em 08/12** — abaixo (limite ON2-5 sem valor) |
| B5 | Linha do tempo (marcações + ausências), faltas e atrasos, justificativas, alertas do RH | **Pronto em 08/12** (só arquivo fictício) — abaixo |
| B6 | Ponte do FLIT | **Estrutura pronta em 09/12** (só CSV fictício; P-152 como parâmetro sem valor) — abaixo |
| B7 | VA/VT × presença | **Estrutura pronta em 09/12** (regra D5 como parâmetro sem valor, ON2-14) — abaixo |
| C3 | Calendário de ausências da equipe (teste da Onda 2: "solicitações e calendário de ausências") | **Pronto em 08/12** — aba Calendário em Férias e ausências |

### B1 — Motor de ausências

Só regras, em `src/server/core/absences/` (nenhuma tabela, tela, rota ou permissão nova; a solicitação e a aprovação na Central
são o B3).

| Arquivo | O que faz |
|---|---|
| `absence-types.js` | Tipo de ausência como cadastro (nome, descrição, exige anexo, usa saldo de férias, contagem corridos/úteis; ativo/inativo). Nenhum valor padrão: o RH escolhe cada Sim/Não. Ligar ao cadastro do RH (tela, módulo da matriz, quem mantém e aprova) fica para o B3, para não mexer em "Cadastros do RH" enquanto a 1.2.10/1.2.11 muda os formulários. |
| `absence-calendar.js` | Abrangência do colaborador pelo centro de custo (empresa, empresa.filial, Local — os mesmos códigos do cadastro de feriados, 43); feriados ativos que o alcançam; dias emendados aprovados para ele (formulário da emenda aprovado e Emendar = Sim, 45 passo 8), com o tipo de efeito guardado na campanha. |
| `absence-engine.js` | Período (datas inclusivas, até 366 dias); contagem detalhada (fim de semana, feriado, emendado, útil); dias que valem pelo tipo; sobreposição com outra ausência do mesmo colaborador (bloqueia); feriado e dia emendado no período (aviso); anexo PDF/JPG/PNG pelo conteúdo, tamanho como política, sem guardar o nome do arquivo; férias só com saldo (sem saldo carregado = recusa); limite de acúmulo como política obrigatória. |

Perguntas: ON2-1 a ON2-5 em `docs/decisoes-em-aberto.md` (seção ON2).

Testes: `tests/unit/core/onda2-b1-ausencias.test.js`, AUS-TC-001 a AUS-TC-013.

### B2 — Leitor AFD/AEJ e importação das marcações

Em `src/server/core/time-clock/` (núcleo), com tabelas e repositórios. **Não ligado**: sem rota, tela, executor na composição
nem grupo com a permissão (vem com o B5, depois do registro LGPD do ponto, P-151).

| Parte | Arquivo | O que faz |
|---|---|---|
| Leitor AFD | `afd-reader.js` | Posições fixas do Anexo V: cabeçalho (302), marcação tipo 3 (REP-C/REP-A) e tipo 7 (REP-P, 137, com hash), tipos 2/4/5/6 só contados (o tipo 5 traz o nome e nunca sai do leitor), trailer conferido, linha da assinatura, NSR crescente, CPF de 12 posições (também "11 dígitos + espaço", visto no exemplo de 03/11). Erros com linha e motivo, nunca o conteúdo. |
| Leitor AEJ | `aej-reader.js` | Campos "|" do Anexo VI: cabeçalho 01, REP 02, vínculo 03 (nome descartado), marcação 05 (E/S/D, fonte, horário contratual; o motivo vira só "tem motivo"), matrícula 06, ausência/banco 07 (códigos como vieram), trailer 99 conferido. |
| Importação | `punch-import.js` | Prévia sem gravar; empresa pelo empregador do cabeçalho (CNPJ completo ou CPF; nunca pela raiz); vínculo CPF + empresa (D55); CPF sem colaborador → "not-found" com CPF mascarado na prévia (ON2-6); tudo ou nada; chave por marcação (AFD: REP + NSR; AEJ: REP + CPF + horário) → reimportar não duplica e o já gravado não muda; envio vira pedido na fila, etapa do DP, quem enviou não aprova (ON2-7); a prévia é refeita na aprovação; trilha só com totais; arquivo real só com o registro LGPD (P-151). |
| Tabelas | migração `20261208090000_time_punches` | `time_punch_files` (arquivo em espera e totais) e `time_punches` (chave sha256). Só acréscimo; sem colunas de nome, foto, biometria ou motivo. Também recebe as marcações do RHiD (B2b): uma tabela para as duas fontes, em vez da `rhid_punches` do plano de 07/12. [DECISÃO TÉCNICA] |
| Matriz | `catalog.js` | Módulo "Ponto (importação de marcações) × criar" (F05). Os testes-guarda da matriz passaram de 80 para 81 caixas e aceitam F05 (Onda 2 aprovada em 07/12). |

**[PENDÊNCIA TÉCNICA] AEJ3 — conferir com a norma e com os exemplos reais antes do primeiro arquivo real:** tamanho do tipo 3 (50 ou 46), do trailer do AFD (64 pela leitura da norma; a validação de 04/11 anotou 81 — o leitor aceita maior e usa os seis primeiros totais), algoritmo do CRC-16 e composição do hash do tipo 7 (hoje só o formato é conferido), ordem dos campos do AEJ, verificação da assinatura (.p7s; hoje só a presença da linha). Sugestão: um script de conferência que lê o arquivo real **na máquina do Bruno** e imprime só totais e códigos de erro (nunca CPF nem horário), como na validação de 04/11.

Testes: rápidos `tests/unit/core/onda2-b2-ponto-arquivo.test.js` (PT-TC-001 a 008 e 010 a 014) e o contrato em memória `tests/unit/onda2-time-punch-store.test.js`; MySQL 8.4 `tests/integration/onda2-time-punch-store.test.js` (contrato, PT-TC-020 importação sem repetir, PT-TC-021 sem colunas proibidas).

### B2b — Adaptador do RHiD somente leitura, com simulador (padrão do P2P)

Núcleo em `src/server/core/rhid/`, adaptadores em `src/server/adapters/rhid/`. **Não está ligado à composição**: nada lê o
RHiD até a credencial própria da Control iD e o registro LGPD do ponto (P-151). A leitura real só entra com o B5.

| Parte | Arquivo | O que faz |
|---|---|---|
| Contrato | `rhid-contract.js` | Lista fechada do que pode ser chamado (login, equipamentos, funcionários, tipos e leitura das justificativas, AFD 671). Qualquer outra rota, método ou corpo é recusado **antes da rede**; `/person/withtemplates`, `getpicture` diferente de `false` e parâmetros de template/foto também. Do funcionário só entram id, CPF (o número da API volta a 11 dígitos), matrícula e situação. Janelas de até 90 dias. |
| Adaptador | `rhid-api-source.js` | Login por e-mail e senha → JWT só no header; um novo login no 401; chamadas espaçadas (1,1 s); 429 → espera com Retry-After; trilha de cada chamada só com método, rota, status e duração; erros citam a variável, nunca a senha nem o token. |
| Simulador | `simulated-rhid-transport.js` | Dados fictícios (2 equipamentos, 7 marcações, 2 justificativas). Devolve de propósito nome, foto, templates e senha do funcionário, que o adaptador tem de descartar. Escritas → 405 e ficam registradas (os testes conferem que são zero). |
| Leitura | `rhid-reader.js` | Por equipamento, incremental pelo maior NSR gravado; o AFD passa pelo leitor do B2 e vai para `time_punches` com a mesma chave do arquivo (tela e API nunca duplicam); tudo ou nada por equipamento. Justificativas por id (a releitura só atualiza o que mudou). Trilha da leitura (`rhid_read_runs`) com passos, totais e códigos de erro; status ok/parcial/falha. Origem real sem P-151: não começa. |
| Configuração | `config-rhid.js` | `PF_RHID_SOURCE` (vazia/nenhuma = desligada; `simulador` só fora de produção; `api`), `PF_RHID_URL` (https, sem usuário/senha/parâmetros), `PF_RHID_EMAIL`, `PF_RHID_SENHA` (só no .env), `PF_RHID_DOMINIO` opcional. Entradas vazias no `.env.example`. |
| Tabelas | migração `20261208100000_rhid_read` | `rhid_read_runs` e `rhid_justifications`. Só acréscimo; sem colunas de nome, foto, biometria, senha ou token. |

**[PENDÊNCIA TÉCNICA] Nomes de campo da API:** a Control iD não publica o Swagger (o endereço base responde "metadata
publishing disabled"). Os nomes que o resumo do plano não traz estão todos em `RHID_FIELDS`, marcados com "?", para conferir
num lugar só quando chegar a credencial (junto com as 12 perguntas do plano, enviadas à Control iD em 10/12, chamado CIDINT-4490).

Testes: rápidos `tests/unit/core/onda2-b2b-rhid.test.js` (RHID-TC-001 a 009) e o contrato em memória
`tests/unit/onda2-rhid-store.test.js`; MySQL 8.4 `tests/integration/onda2-rhid-store.test.js` (contrato, RHID-TC-020 leitura
completa e releitura sem repetir, RHID-TC-021 sem colunas proibidas). O contrato de marcações ganhou `maxNsr`.

### B3 — Pedido de ausência e aprovação na Central

| Parte | Arquivo | O que faz |
|---|---|---|
| Tipos | `absence-types.js`, `hr-register-definitions.js` | Tipos de ausência nos "Cadastros do RH" (`/cadastros-rh/tipos-ausencia`): exige anexo, usa o saldo de férias, contagem (corridos ou úteis) e **quem aprova primeiro** (gestor ou RH, ON2-8). Nenhuma escolha vem marcada. Outro RH aprova, como nos outros cadastros. |
| Pedido | `absence-service.js` | Quem pede: "Férias e ausências × criar" (todos) ou "… da minha equipe × criar" (os centros de custo de que é gestor); o escopo vem da identidade, nunca do navegador. Prévia (dias contados, feriados e emendas como aviso, erros, saldo). Envio vira pedido na Central: primeira etapa pelo tipo, depois o DP; quem pede não aprova (D51). A avaliação roda de novo na aprovação. Sobreposição com as aprovadas **e com os pedidos ainda na fila**. |
| Anexo | `absence-service.js`, `absence-routes.js` | Enviado antes do pedido (bytes), PDF/JPG/PNG pelo conteúdo, até 10 MB (ON2-2); o nome do arquivo não é guardado; o conteúdo nunca vai para o pedido. Baixam (Tadeu, 10/12; desde 14/12): só quem tem "Ver CID e anexo do atestado" (RH e DP, [A CONFIRMAR COM O TADEU]) e alcança a ausência ou o pedido (ON2-9). |
| Central | `approval-presenter.js` | O pedido aparece com colaborador, centro de custo, tipo, período, dias contados, feriados no período, saldo e o anexo só como tipo e tamanho. |
| Tela | `pages/absences.js` (menu Pessoas) | Abas "Pedidos e ausências" (`/ferias-ausencias`) e "Saldos de férias" (`/ferias-ausencias/saldos`), as duas no grid padrão (F38: busca, filtros, ordem, página; cartões no celular); cada lista tem o próprio endereço porque o estado do grid fica na URL. "Abrir pedido" leva à Central. Novo pedido em `/ferias-ausencias/novo`, no formulário em blocos da 1.2.10 (Quem e o quê, Período com os dias contados, Anexo; rodapé Voltar, Conferir os dias, Enviar). A carga da planilha fica na aba de saldos. O aviso da tela não cita pessoas nem códigos de pergunta (Bruno, 08/12): "Algumas regras de férias e ausências ainda estão em definição com o RH e o DP." |
| Tabelas | migração `20261208110000_absences` | `absences` (aprovadas), `absence_attachments`, `vacation_balances`. Só acréscimo; sem nome de arquivo, texto livre nem CPF. |
| Matriz | `catalog.js` | Tipos de ausência (ver, editar, exportar), Férias e ausências (ver, criar), … da minha equipe (ver, criar), Saldos de férias (ver, criar): 81 → 90 caixas. Desde 14/12 (Tadeu, 10/12) as sementes dão o **ver** das ausências (gestor: o próprio departamento; RH, DP e Diretoria: todos); pedir e os saldos continuam sem grupo (ON2-11). |

### B4 — Saldos de férias e alerta

| Parte | Arquivo | O que faz |
|---|---|---|
| Carga | `vacation-balance-service.js` | Planilha CSV ou Excel (CPF, Empresa, Saldo (dias), Data de referência — ON2-10) com prévia linha a linha, CPF mascarado na tela, colaborador por CPF + empresa (D55), tudo ou nada, repetido é erro; um pedido com etapa do DP; a mesma planilha de novo não muda nada. |
| Saldo | idem | Disponível = referência − ausências aprovadas que usam o saldo − pedidos desse tipo ainda na fila (reservados). Sem saldo carregado, o pedido de férias é recusado ([DEF] "férias só com saldo"). |
| Alerta | `parameter-definitions.js` | Parâmetro "Férias — limite de dias acumulados (alerta)" **sem valor** (ON2-5): sem ele, a tela diz "sem limite definido" e nenhum alerta é calculado. Com o valor (pela tela Parâmetros, com aprovação), mostra quem passa do limite. |

**Decisões do Bruno (08/12):**
- **CSV:** as duas listas ficam **sem exportar** por enquanto (os módulos não têm a ação "exportar"; `podeExportar: false`).
- **Permissões sugeridas para a homologação** (concedidas pelo Bruno na tela Grupos, com aprovação; nada nas sementes):
  - **RH:** Férias e ausências (ver, criar), Tipos de ausência (ver, editar), Saldos de férias (ver, criar): o RH **carrega** os saldos.
  - **DP:** Férias e ausências (ver), Saldos de férias (ver): o DP **só aprova** a carga e os pedidos na Central.
  - **Gestor:** Férias e ausências da minha equipe (ver, criar).
- **A unificar depois do merge da 1.2.10 na develop:** o formulário em blocos usa as classes da 1.2.10 (`.pf-ficha`, `.pf-bloco`, `.pf-grade--form`…) e a faixa do menu lateral até o fim da página, que ainda não estão na develop. Por ora, cópia idêntica em `src/web/css/padrao-1210-provisorio.css` (arquivo à parte, para não conflitar no `base.css`). Depois do merge: apagar o arquivo e o `<link>` em `index.html`.

**Para a revisão com o RH/DP:**
- No novo pedido, depois de "Conferir os dias", a linha de detalhe "Corridos / fim de semana / feriados / emendados / úteis" **fica ou sai?** Hoje aparece abaixo de "Dias contados" (`src/web/js/pages/absences.js`). Decidir na revisão; sem mudança até lá.

Testes: rápidos `tests/unit/core/onda2-b3b4-ausencias.test.js` (AUS-TC-020 a 027; 027 = grids); MySQL 8.4 `tests/integration/onda2-ausencias-http.test.js` (AUS-TC-060 fluxo completo pela API, AUS-TC-061 sem colunas proibidas).

### B5 — Ponto: linha do tempo, ocorrências e justificativas

Tela **Pessoas › Ponto e ocorrências** (`/ponto`), com três abas: Ocorrências, Linha do tempo e Importar arquivo.

| Parte | Arquivo | O que faz |
|---|---|---|
| Linha do tempo | `time-clock/timeline.js` | Dia a dia: marcações (horário de Brasília, [ASSUNÇÃO TÉCNICA TEMPORÁRIA]), ausência aprovada, feriados, dia emendado (com o tipo de efeito: "gera falta" Sim/Não, 44) e se o dia está coberto por arquivo importado. Com o AEJ (10/12): o horário contratual do dia (tipo 04) e as ausências apontadas (tipo 07). Até 62 dias. |
| Ocorrências | idem | **Marcações ímpares** (sempre). **Falta** (10/12): tipo 07 código 2 do AEJ, só no D+1, sem ausência aprovada, feriado ou emenda que abona. **Dia de trabalho**: dia com horário pelo AEJ (ou falta apontada); DSR e folga de feriado (códigos 1 e 4) não são dia de trabalho. **Atraso**: cada entrada comparada com a entrada do par de mesma ordem do horário; atrasa quando uma passa da tolerância por marcação ou a soma passa da tolerância do dia (só as entradas contam, [ASSUNÇÃO FUNCIONAL TEMPORÁRIA]). Vínculo do 03 sem marcação é só "sem marcação no período", nunca falta. Quem só tem FLIT ou AFD fica sem falta e sem dia de trabalho. |
| Parâmetros | `parameter-definitions.js` | "Ponto — tolerância de atraso por marcação (minutos)" (valor inicial 5) e "Ponto — tolerância de atraso por dia (minutos)" (valor inicial 10) — Bruno, 10/12. Saíram "dias de trabalho" e "horário de entrada": a jornada vem do AEJ (ON2-12). |
| Justificativa | `time-record-service.js` | Motivo do novo cadastro do RH **"Motivos de justificativa do ponto"** (lista vazia; outro RH aprova). Vai à Central com etapa do **DP** (ON2-13, assunção); a ocorrência é conferida de novo na aprovação. Sem texto livre. Falta por doença continua sendo pedido de ausência (B3). |
| Importação | `time-record-routes.js` | Liga a importação do B2: prévia (só totais; CPF nunca inteiro), envio → DP aprova. **Só origem "fictício"**; arquivo real responde 422 até o registro LGPD do ponto (P-151). |
| Matriz | `catalog.js` | Ponto e ocorrências (todos) × ver, criar; … da minha equipe × ver, criar; Motivos de justificativa × ver, editar, exportar: 90 → 97 caixas. Desde 14/12 (Tadeu, 10/12) as sementes dão o **ver**: RH, DP e Diretoria (todos), GESTOR (a equipe); pedir a justificativa, nenhum grupo. |
| Tabela | migração `20261209090000_time_justifications` | Só acréscimo; uma justificativa por colaborador, dia e ocorrência. |
| Jornada do AEJ | migração `20261210090000_aej_journal` | `time_journal_days` (horário do dia pela 1ª entrada) e `time_aej_absences` (tipo 07), gravadas na mesma transação da importação. Só acréscimo. |

**Correção do B2 (achada ao ligar):** a empresa do arquivo era procurada num formato de cadastro antigo; agora usa o de "Empresas do grupo" (1.1-A14: estabelecimento CNPJ completo ou CPF do empregador). Os testes do B2/B2b passaram ao formato real.

**Permissões sugeridas para a homologação (B5):** RH: importação (criar), Ponto e ocorrências (ver, criar), Motivos (ver, editar); DP: Ponto e ocorrências (ver) e aprova na Central; Gestor: … da minha equipe (ver, criar).

Testes: rápidos `tests/unit/core/onda2-b5-ponto-ocorrencias.test.js` (PTO-TC-001 a 009), PT-TC-020 a 022 (leitor do AEJ: tipos 04, 06 e 07), contrato do repositório (memória e MySQL) e F36-TC-020; MySQL 8.4 `tests/integration/onda2-ponto-http.test.js` (PTO-TC-060 fluxo completo pela API, PTO-TC-061 sem colunas proibidas).

### Calendário de ausências da equipe (C3)

Aba **Calendário** em Férias e ausências (`/ferias-ausencias/calendario?mes=aaaa-mm`; API `GET /api/ausencias/calendario`):
ausências aprovadas, pedidos na fila, dias emendados e feriados do mês, só das pessoas no escopo de quem vê (RH: todos;
gestor: os centros de custo de que é gestor). Computador: grade pessoa × dia; celular: agenda em cartões. Testes: AUS-TC-028
(rápido) e a checagem do calendário em `onda2-ausencias-http.test.js` (MySQL).

### B6 — Ponte do FLIT (só a estrutura)

| Parte | Arquivo | O que faz |
|---|---|---|
| Leitor | `time-clock/flit-bridge-reader.js` | Lê o CSV que a ponte (PDF → IA → CSV) produz: primeira linha `cpf;data;hora`, CPF com ou sem pontuação, dia dd/mm/aaaa, hora hh:mm de Brasília; aceita BOM (UTF-8 ou lido como latin1). Erro por linha, sem eco do conteúdo. **[PROPOSTA TÉCNICA]** o modelo do CSV é nosso. |
| Importação | `time-clock/punch-import.js` | Mesmo fluxo do AFD/AEJ (prévia, tudo ou nada, DP aprova, sem duplicar). O CSV não traz o empregador: a **empresa é escolhida na tela**. Chave da marcação: empresa + CPF + instante. Só com a origem "fictício" (ou FLIT, depois da P-151). |
| Parâmetro | `parameter-definitions.js` | "Ponto — último dia aceito do FLIT (dd/mm/aaaa)": **sem valor** (P-152); com valor, marcação depois dele bloqueia o arquivo. |
| Tela e API | `time-records.js`, `time-record-routes.js` | Importar arquivo aceita `.csv` e tem o campo "Empresa do grupo" (`GET /api/ponto/empresas`, mesma permissão da importação). |

A etapa de IA (PDF → CSV) **não existe**: depende da ON2-15 (exemplo do PDF, ferramenta, D52) e do registro LGPD do ponto (P-151).

### B7 — Relatório de VA, refeição e VT × presença (só a estrutura)

Tela **Departamento Pessoal › VA, refeição e VT × presença** (`/beneficios/presenca?mes=aaaa-mm`; API
`GET /api/beneficios/presenca` e `.csv`). Por colaborador e mês, conta os dias da **mesma linha do tempo do ponto**
(`time-clock/timeline-reader.js`, extraído do B5): dias com marcação, dias de trabalho, faltas, dias de ausência, feriados,
dias emendados e dias sem arquivo de ponto. A regra D5 são três parâmetros **sem valor** ("Benefícios — dias que dão
direito a VA / refeição / VT", ON2-14, duas opções [ASSUNÇÃO FUNCIONAL TEMPORÁRIA]); sem valor, a coluna do benefício não
aparece e a tela avisa. A comparação com a cobrança do fornecedor (R-06, P-119) não está aqui. Matriz: "Relatório de VA,
refeição e VT × presença" × ver, exportar (97 → 99 caixas), nenhum grupo nas sementes. Sugestão para a homologação: DP ver e
exportar.

Testes B6/B7: rápidos `tests/unit/core/onda2-b6b7-flit-beneficios.test.js` (FLT-TC-001 a 005, BEN-TC-001 a 003) e F36-TC-021;
MySQL 8.4 `onda2-ponto-http.test.js` (PTO-TC-062: CSV do FLIT pela API → DP aprova; relatório com e sem a regra).

## Aguardando terceiros (Ondas 2 e 3)

> **Bruno, 14/12:** as perguntas "a enviar" foram **enviadas em 10/12**, agrupadas por pessoa: Tadeu (4 confirmações), Ivonilda
> (funções repetidas), Meire (VA/VT/refeição, PJ, salário, férias), Maria Clara (AEJ e dispensa de ponto) e Control iD
> (CIDINT-4490). A do FLIT **caiu** (Control iD instalada). As respostas do Tadeu de 10/12 foram aplicadas em 14/12 (AL-11).
>
> **Bruno, 10/12:** situação atualizada (seção AL de `docs/decisoes-em-aberto.md`). O leiaute do mov_dp veio pelo link da Alterdata (Maria Clara, 06/11) e saiu da lista.
>
> **Bruno, 08/12:** a Onda 2 não para; constrói-se tudo o que der e as perguntas (ON2-1 a ON2-15, P-151 e P-152) vão todas juntas no fim (enviadas em 10/12).
>
> Espelho da seção de mesmo nome em `docs/status-implementacao.md` (que só existe na branch do servidor). Juntar quando as
> branches se encontrarem.

| O quê | Com quem (situação do envio) | Desde | O que destrava |
|---|---|---|---|
| ~~Marcações e ausências reais (B5): AEJ completo do RHiD (P-150a) ou "só AFD" (P-150b)~~ — **respondida em 10/12:** o RHiD exporta o AEJ completo; faltas e jornada vêm do AEJ (P-150b caiu). Leitor ajustado (seção AL). AEJ de 16 a 30/11 recebido em 10/12, sem o tipo 02: aceito com aviso; P-150 fechada (AL-9) | — | 04/11 | — |
| Registro LGPD do ponto (P-151): dado real de ponto, CPF de quem não está no cadastro, leitura do RHiD real | **Tadeu: quem vê respondido em 10/12 (aplicado em 14/12); base legal e retenção, aguardando** | 04/11 | Arquivo real (B2), RHiD real (B2b), B5 |
| ~~Ponte do FLIT (B6): itens 2–3 da D28 (API do FLIT; fim da convivência, P-152), exemplo do PDF, IA com dado real e LGPD (ON2-15)~~ — **caiu (Bruno, 14/12): a Control iD foi instalada** | — | 09/11 | Importação do FLIT para quem ainda não migrou |
| Relatório VA/VT/refeição (B7): regra D5 (ON2-14), origem da cobrança (P-119), D9 | **Meire (dona da D5 desde 10/12; perguntada em 10/12, aguardando)** | 30/10 (novo prazo no ClickUp: 18/12) | F08 (relatório) |
| Credencial da Control iD (usuário de integração só de leitura) e as perguntas (validade do token, ambiente de teste, limite de chamadas, fuso, paginação e filtro por data de alteração, person.id estável e desligados, registro de acesso e LGPD) | **Control iD (enviado em 10/12, chamado CIDINT-4490; aguardando)** | 07/12 | Adaptador RHiD contra a API real (até lá, simulador); nomes de campo de `RHID_FIELDS` |
| Planilha de saldos iniciais de férias | Meire (DP) | a confirmar | Carga dos saldos (B4) com dado real |
| ON2-1 contagem corridos/úteis; ON2-3 tipos que usam saldo; ON2-4 sobreposição; ON2-5 limite de acúmulo e alerta | **Meire (enviada em 10/12, aguardando)** | 08/12 | Tirar a marca de assunção do motor (B1) e dos pedidos (B3); limite e alerta dos saldos (B4) |
| ON2-2 tipos que exigem anexo e formatos (o tamanho já foi decidido: 10 MB, Bruno, 08/12) | **Meire (enviada em 10/12, aguardando)** | 08/12 | Lista final de formatos |
| ON2-6 CPF sem colaborador no arquivo; ON2-7 quem importa e quem aprova o ponto | **Meire (enviada em 10/12, aguardando)**; guardar CPF depende da retenção da P-151 (Tadeu, aguardando) | 08/12 | Importação de ponto em uso (B2) |
| ~~AEJ de 16 a 30/11 × cadastro~~ — **feita em 10 e 11/12** (só totais, seção AL, AL-2). Fora do AEJ: 00001 1 (departamento de afastados), 00002 15 (10 departamentos, a maior parte corporativos), 00005 (VS AGROPECUARIA LTDA) 8 de 8. No AEJ sem marcação no período: 00001 37, 00002 36. 6 CPFs do AEJ da 00001 estão na 00002 no cadastro | Bruno | 10/12 | Conferência por unidade dos fora do AEJ; P-152 |
| Acesso do colaborador (P-158) e escopo do pedido da Ivonilda de 03/12 | Tadeu / TI | 03/12 | Solicitação pelo próprio colaborador (B3) |
| ON2-8 quem aprova primeiro cada tipo; ON2-10 layout da planilha de saldos; ON2-11 quem pede (quem vê: Tadeu, 10/12) | **Meire (enviada em 10/12, aguardando)** | 08/12 | Tirar a assunção do B3/B4 e conceder as permissões |
| ON2-9 anexo de ausência como dado de saúde (quem vê, retenção) | **Tadeu: quem vê respondido em 10/12 (aplicado em 14/12; CID e anexo só RH e DP [A CONFIRMAR COM O TADEU]); retenção, aguardando** | 08/12 | Anexo real no B3 |
| ON3-3 presença pelo P2P (item 7 do Tadeu, versão de 09/12): entrada sem saída, tolerância, fora do local, justificativa do gestor, retenção e quem vê os eventos | **Tadeu, com Meire e Ivonilda (enviada em 10/12, aguardando)** | 09/12 | Regras do O3-3 com valor; "fora do local" no painel; justificativa na Central; P2P com dado real (AK-6) |
| ~~ON3-4 quem pode exportar "Presentes agora"~~ — **decidida (Tadeu, 10/12), feita em 14/12:** RH, DP, Diretoria (Tadeu e AAV) e Segurança (grupo novo), com auditoria | — | 09/12 | — |
| ON3-1 pontos de acesso (lista das barreiras, "no site" × "no posto"); ON3-2 painel do gestor (vagas, quem mais vê, tipo da ausência) | **Ivonilda (ON3-1); Ivonilda e Tadeu (ON3-2) — enviadas em 10/12, aguardando** | 09/12 | Lista final das barreiras; vagas e alcance do painel |
| ON2-12 o resto da jornada (sábado, turno, ausência × marcação); ON2-13 justificativa de ocorrência (quem justifica, quem aprova, motivos) | **Meire (enviada em 10/12, aguardando)** | 08/12 | Atraso e justificativa sem assunção |
| AEJ e dispensa de ponto: os 15 da 00002 fora do AEJ são cargo de confiança? e a VS Agropecuária (AL-2, AL-10) | **Maria Clara (enviada em 10/12, aguardando)** | 10/12 | Marcar os dispensados pela tela |
| Alcance do "Visualiza salário" (P-153: só a equipe ou todos) e CID e anexo do atestado só RH e DP (AL-11) | **Tadeu [A CONFIRMAR]** | 10/12 | Regra final de salário e do atestado |
| ~~Tadeu — 4 confirmações enviadas em 10/12: grupo "Visualiza salário" (P-153), LGPD do ponto e do atestado (P-151, ON2-9), quem exporta "Presentes agora" (ON3-4), aprovação por grupos~~ — **respondidas em 10/12, aplicadas em 14/12 (AL-11)** | — | 10/12 | Regras finais de salário, ponto, atestado, exportação e aprovação |
| Funções repetidas (`funcoes-repetidas-para-RH-DP-07-12.xlsx`, fora do Git), reenviada em 10/12 | **Ivonilda (aguardando)** | 07/12 | Tabela de funções sem repetição |
| PJ e terceiros: complemento (colunas amarelas da planilha de 26/11), no mínimo os gestores dos PJ; a lista veio em 12/11 | **Meire (enviada em 10/12, aguardando; o prazo de 11/12 passou)** | 26/11 | Ficha dos PJ e gestor por ficha |
