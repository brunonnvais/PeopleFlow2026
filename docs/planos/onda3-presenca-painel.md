# Onda 3 — Presença e painel do gestor (construção a partir de 09/12/2026)

> **Aceite da Onda 1:** dado pelo Tadeu em 09/12/2026 (mandou seguir para a Onda 2). **Bruno, 14/12:** as Ondas 2 e 3 **não
> estão paradas**: seguem sendo construídas com dados fictícios enquanto as respostas não chegam. Respostas do Tadeu de
> 10/12 aplicadas em 14/12 (abaixo). As perguntas ON3-1 a ON3-3 **não foram enviadas** (Bruno, 14/12): reclassificadas na
> seção AM de `docs/decisoes-em-aberto.md`.
>
> **Ordem de merge:** os 3 commits da `fix/gestor-sem-salario-equipe` (AG-6) estão **também** nesta branch, por cherry-pick
> em 14/12: 008d1f6 → 3a34758, cb72577 → 51da516, 2ed6073 → 0a36976. Se a fix entrar na develop antes, o Git reconhece
> as mesmas mudanças (o conteúdo é igual); se esta branch entrar antes, a fix fica sem nada novo e pode ser fechada. A
> `fix/gestor-sem-salario-equipe` não foi alterada.
>
> Branch `feature/onda3-presenca-painel` (worktree `C:\Projetos\wt-onda2`), a partir da `feature/onda2-ferias-ponto`
> (6929ee5). Escopo: v2.4, entrega 1.3 (06, 07, 30). ClickUp: lista "Onda 3 — Presença e painel do gestor (28/01 a 29/03)";
> construção até 18/01/2027; testes da Meire (DP), da Ivonilda (RH) e dos gestores/segurança. Regras: só dados fictícios;
> nada sobe no CT101 nesta etapa; nada de merge sem "Pode mergear". Bruno, 08/12: construir o que não depende de ninguém e
> mandar as perguntas todas juntas no fim.

## Escopo (v2.4)

| # | Funcionalidade | O que a v2.4 diz | Depende de |
|---|---|---|---|
| 06 | Presença física (P2P) | [DEF] Eventos de entrada e saída de todos os vínculos por barreira facial (pórtico, portaria interna/P2, recepção, sala ADM), na Anhanguera e na Ceagesp. CLT: presença, alerta antecipado de ponto e justificativa do gestor direto. PJ e terceiros: presença e controle de acesso, sem indicador de jornada. Não substitui o ponto oficial. Regra para registro incompleto. | D27 (decidida em 26/11, AK: API como entregue) |
| 07 | Pontos de acesso e presentes agora | [DEF] Cadastro das barreiras por tipo e unidade ("no site" × "no posto"). Painel em tempo real de quem está presente, também para emergências e evacuações. | Cadastro: ninguém. Painel: simulador até a leitura real (AK-6) |
| 30 | Painel do gestor | [DEF] Tempo real, com toda a hierarquia abaixo do gestor: vagas, pessoas por vínculo, ausências, desligamentos. [AAV] Quem trabalha fora do local, respeitando a privacidade. | Parte [DEF]: ninguém (dados que já existem). Parte [AAV]: D27 e regra |

## Andamento

| Bloco | O quê | Situação |
|---|---|---|
| O3-1 | Cadastro dos pontos de acesso (07) | **Pronto em 09/12** — abaixo |
| O3-2 | Painel do gestor (30): vagas, pessoas por vínculo, ausências, desligamentos da hierarquia | **Pronto em 09/12** (vagas com aviso, ON3-2) — abaixo |
| O3-3 | Leitura do P2P, ligação com o cadastro, presentes agora, presença × ponto (06, 07) | **Pronto em 09/12** com o simulador (dados fictícios) — abaixo. "Quem trabalha fora do local" (30 [AAV]) e a justificativa do gestor esperam a ON3-3 |
| O3-4 | Passagens sem ligação e ligação à mão pelo RH (06; AK-5) | **Pronto em 09/12** — abaixo |

### O3-1 — Cadastro dos pontos de acesso (07)

Novo cadastro do RH **"Pontos de acesso"** (`/cadastros-rh/pontos-acesso`), no padrão dos outros (ativo/inativo; outra
pessoa do RH aprova, P-125). Campos: nome, tipo da barreira (Pórtico, Portaria interna (P2), Recepção, Sala ADM), unidade
(Anhanguera, Ceagesp), "a passagem mostra que a pessoa está" (no site / no posto) e o código no P2P (opcional, até a D27).
Tipos e unidades vêm do texto da 06; a lista fechada é [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] (ON3-1). Nada de imagem, template ou
dado biométrico (P4). Matriz: "Pontos de acesso" × ver, editar, exportar (99 → 102 caixas), nenhum grupo nas sementes.

Testes: `tests/unit/core/onda3-o3-1-pontos-acesso.test.js` (PA-TC-001 a 003). Sem tabela nova (o cadastro usa `hr_records`).

### O3-2 — Painel do gestor (30)

Tela **Painel do gestor** (`/painel-gestor`, no topo do menu; API `GET /api/painel-gestor`), sempre da hierarquia de quem
está logado (P4). **Hierarquia:** a regra já decidida para o "nível acima" (P-78, C4.4-5: gestor do centro de custo em que a
pessoa está, vínculo L8), lida ao contrário: os centros do gestor → as pessoas → os usuários ligados a elas → os centros
deles, sem repetir (ciclos param). Calculado a cada abertura ("tempo real").

| Bloco do painel | De onde vem |
|---|---|
| Números: pessoas, afastados, ausentes hoje, pedidos na fila, desligados | Cadastro de colaboradores (39) e ausências (B3) |
| Pessoas por vínculo | Regime do cadastro (CLT ou etiqueta do RH, 46): ativos e afastados |
| Ausentes hoje / próximas (7 dias) / pedidos na fila | Ausências aprovadas e pedidos pendentes na Central (04) |
| Desligamentos | Desligados da hierarquia, com o dia da trilha (F37), os 10 mais recentes |
| Vagas | **Sem número:** o quadro aprovado de posições ainda é fictício (organograma; posições na 2.1) → aviso na tela (ON3-2) |
| Centros de custo | Os do gestor e os de baixo, com o nível e quantas pessoas |

"Quem trabalha fora do local" ([AAV]) espera o P2P (D27) e a regra de privacidade (ON3-3). Matriz: "Painel do gestor" × ver
(102 → 103 caixas), nenhum grupo nas sementes; sugestão para a homologação: GESTOR.

Testes: `tests/unit/core/onda3-o3-2-painel-gestor.test.js` (PG-TC-001 hierarquia em três níveis com ciclo; PG-TC-002 painel;
PG-TC-003 desligamentos e permissão). Sem tabela nova.

### O3-3 — Presença pelo P2P (06, 07)

**Decisão do Bruno (09/12):** não esperar o Jefferson. Vale a decisão de 26/11 (seção AK, branch `docs/p2p-decisao-api`):
a API segue como entregue (AK-1: v1, só leitura, dados reais, sem ambiente de teste), chave por e-mail (AK-2), matrícula
repetida desempatada pelo local (AK-5) e leitura de dado real só depois de o encarregado aprovar o tratamento na tela
(AK-6). O adaptador, o simulador e as tabelas vieram da `feature/p2p-adaptador` por cherry-pick (2eec160, sem mexer naquela
branch); a migração `20261126090000_p2p_access_events` é a mesma.

| Parte | O que faz |
|---|---|
| Leitura (`p2p-sync-service.js`) | "Ler agora" e leitura agendada (a cada `PF_P2P_INTERVALO_MINUTOS`). Janela: da última leitura boa, com 24 h de folga para o evento gravado atrasado, até agora; na primeira, `PF_P2P_DIAS_INICIAIS` dias. Uma por vez; cada leitura no registro (quantidades e falhas, nunca a chave) |
| Trava LGPD (AK-6) | Novo item do registro LGPD "Eventos de acesso (P2P)", exigido só para a origem `api`. Sem a base legal confirmada pelo encarregado, nem a agendada nem o "Ler agora" chamam a API. O simulador não depende do registro (fictício) |
| Ligação (AK-5, `p2p-linking.js`) | Matrícula do evento × cadastro (não desligados). Uma só → ligada. Mais de uma → desempata pela unidade do ponto de acesso do RH (O3-1, código no P2P) ou pelo local do evento; senão "ambígua". Visitante e sem matrícula: "não encontrada". [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] o campo do desempate (a unidade do cadastro). A ligação automática é derivada: não passa pela fila nem pela trilha ([DECISÃO TÉCNICA]) |
| Presentes agora (07) | `/presenca/agora`: quem tem a última passagem liberada do dia como entrada; números (presentes, no site, no posto, visitantes, sem ligação), por unidade, lista no grid F38 com CSV (emergência e evacuação) só com a permissão própria "Presentes agora × exportar" — RH, DP, Gestão de pessoas (Tadeu e AAV; Bruno, 14/12) e Segurança (Tadeu, 10/12; ON3-4) — e cada exportação na auditoria (quem, quando, lista e quantidade). Visitante sem nome; sem ligação, só a matrícula. Registro incompleto = parâmetro "Presença — horas até considerar uma entrada sem saída" sem valor (ON3-3) |
| Presença × ponto (06) | `/presenca/ponto`: só CLT; por pessoa e dia, primeira entrada e última saída no P2P × primeira e última marcação (B5). Situações: confere, horário diferente (só com a tolerância, parâmetro sem valor, ON3-3), passagem sem marcação, marcação sem passagem, sem arquivo de ponto. Todos (RH/DP) ou a hierarquia abaixo (gestor, mesma regra do painel) |
| Leitura do P2P (tela) | `/presenca/leitura`: origem, trava LGPD, passagens por situação da ligação, "Ler agora" e as últimas leituras |
| Desenvolvimento | Com `PF_P2P_SOURCE=simulador`, só em desenvolvimento e teste, o simulador ganha hoje e ontem fictícios com as matrículas do cadastro de desenvolvimento (`simulated-p2p-day.js`). Na homologação, com dado real, isso não acontece |

Matriz (103 → 111 caixas): "Leitura do P2P" × ver, criar; "Presentes agora" × ver, exportar; "Presença × ponto (todos)" e
"… da minha equipe" × ver, exportar. Nas sementes, só "Presentes agora" (RH, DP, Gestão de pessoas e Segurança; Tadeu, 10/12). Menu:
grupo novo "Presença".

Fica para depois da ON3-3: justificativa do gestor (Central + RH valida), "quem trabalha fora do local" no painel, alerta
antecipado do dia (o ponto ainda chega por arquivo).

**NSI-13 (16/12) — alerta antecipado do dia:** a Presença × ponto aceita hoje (botão "Hoje (alerta antecipado)"). Hoje é só
alerta: os dias com diferença mostram "Dia em andamento" e a justificativa só abre no dia seguinte. As marcações de hoje vêm da
leitura do RHiD (NSI-12); sem ela, hoje aparece "Sem arquivo de ponto". AP-1 decidida (Bruno, 16/12): só na tela, a qualquer hora; o painel do gestor fica para depois. "Quem
trabalha fora do local" continua aberta (AM-15 (c); Bruno, 16/12). Teste: `onda3-justificativa-p2p.test.js` (PJ-TC-010).

Testes: `tests/unit/core/onda3-o3-3-presenca.test.js` (PR-TC-001 a 007), contrato do repositório P2P (novo caso, memória e
MySQL), `tests/unit/p2p-adaptador.test.js` (P2P-TC-001 a 014, vindos da branch do adaptador),
`tests/integration/p2p-store.test.js` e `tests/integration/onda3-presenca-http.test.js` (PR-TC-020).

### O3-4 — Passagens sem ligação (AK-5)

Tela **Passagens sem ligação** (`/presenca/pendencias`, grupo Presença): as passagens de colaborador (nunca visitante) sem
ligação, por matrícula e local, com a situação ("Ambígua": a matrícula existe em mais de um colaborador e o local não
desempatou; "Não encontrada": a matrícula não está no cadastro), quantas passagens, quantos colaboradores têm a matrícula,
primeira e última, e se já há pedido na fila. **Ligar** (só as ambíguas, só a um dos colaboradores com aquela matrícula) vira
pedido; **outra pessoa do RH aprova** (D10, D51; mesma etapa dos cadastros do RH, P-125). Aprovado, liga as passagens daquela
matrícula naquele local e passa a valer para as próximas leituras ([ASSUNÇÃO FUNCIONAL TEMPORÁRIA] valer para as próximas do
mesmo local; registrada como item de cadastro `p2p-person-links`, sem tela própria). A "não encontrada" se resolve
completando o cadastro (a próxima leitura liga). Matriz: "Passagens sem ligação (P2P)" × ver, editar (111 → 113 caixas).

Testes: PR-TC-008 (unitário) e o trecho de pendências do PR-TC-020 (HTTP, MySQL).

## Respostas do Tadeu de 10/12 (aplicadas em 14/12)

| O quê | Como ficou |
|---|---|
| Grupo "Visualiza salário" | Aprovado: grupo oficial com "Salário da minha equipe × ver"; o GESTOR não vê salário por ser gestor (AG-6). Alcance (P-153) [A CONFIRMAR COM O TADEU] |
| Ponto e atestado | Gestor: o próprio departamento; RH, DP e o grupo **"Gestão de pessoas — Tadeu e AAV"** (Bruno, 14/12; a Diretoria voltou ao que era): todos. Só ver. CID e anexo do atestado: só RH e DP, permissão "Ver CID e anexo do atestado" [A CONFIRMAR COM O TADEU]; **o titular abre o dele** (Bruno, 14/12; LGPD art. 18, II); toda abertura vai para a trilha de acesso a dado restrito (tela LGPD) |
| Exportar "Presentes agora" | RH, DP, Gestão de pessoas (Tadeu e AAV) e Segurança (grupo novo: só ver e exportar essa lista), com auditoria |
| Tipo dos grupos novos | Na tela Grupos, "Visualiza salário", "Segurança" e "Gestão de pessoas" aparecem como **"Decisão do Tadeu, 10/12"** (não "Oficial (da especificação)") |
| Subida da 1.3.0 no CT101 | Migração `20261214090000_grupos_tadeu_10_12` (cria os 3 grupos **sem membros** e as permissões; tira o salário da equipe do GESTOR). Roteiro: `docs/homologacao/roteiro-subida-1.3.0-ct101.md`. **Não subiu** |
| Aprovações | Conforme o grupo; quem pede não aprova (D51), como já era |

Testes: TD-TC-060/061 (MySQL, só dados fictícios). Matriz: + "Ver CID e anexo do atestado" × ver (114 → 115 caixas).
No CT101, os grupos e as permissões entram pela migração da 1.3.0 (sem membros); as pessoas, pela tela Grupos, com pedido e aprovação.

## Perguntas da Onda 3 (não enviadas; reclassificadas em 14/12, seção AM)

Registradas em `docs/decisoes-em-aberto.md`, seção ON3.
