# PeopleFlow — Especificação Funcional

_Sistema de Gestão de Pessoas do Grupo Serbom · Versão 2.4 · 14/10/2026_

## 1. Propósito deste documento

Esta é a versão 2.4 da especificação funcional do PeopleFlow. Ela substitui a v2.3 (14/10/2026), que havia substituído a v2.2 (09/10/2026), que havia substituído a v2.1 (06/10/2026), que havia substituído a v2.0 (05/10/2026) e o Documento-Mestre v1.10 (02/10/2026). A v2.1 já definia: sistema separado, em JavaScript, construído pela equipe interna com apoio de IA; Fase 1 com entrega de fundação (cadastro de colaboradores, importador e carga inicial); ponto de checagem pelo XML do eSocial; Central de Interações caminhando para uma página única; e cada entrega só pronta quando os pilotos (RH e DP) a usam.

A v2.4 incorpora as respostas do Tadeu às 6 perguntas urgentes do Bruno (13/10/2026) e as decisões complementares de 14/10/2026:

- **Dupla checagem em toda alteração**; quem aprova o quê: o gestor aprova o que é da gestão (desligamento, cargo, centro de custo) e o RH aprova o resto (D51, Seção 6.9).
- **Carga inicial dos colaboradores**: PDF do Alterdata convertido por IA, tudo ou nada, conferência automática em 100% das linhas e conferência humana em 20% (todas corretas, senão confere todas), com registro de quem conferiu e aprovou; Meire e Ivonilda conferem uma o trabalho da outra (D52, Seção 6.8).
- **Acesso**: o TI cria o login (e-mail corporativo); o sistema envia e-mail com link e senha provisória; troca obrigatória no primeiro acesso, "esqueci a senha", senha forte e troca a cada 90 dias (política interna). Usuários: DP, RH, diretoria e gestores, no máximo 25 pessoas (D53, Seção 6.6).
- **Grupos de usuários como cadastro**; "ver salário" é permissão própria, dada a grupos; o administrador não vê salário por padrão (D54, funcionalidade 35, Seção 6.7).
- **Faixas salariais de referência como cadastro** (48): o salário base do S-1200 é comparado com faixas por percentil da tabela de cargos e salários (D55, Seção 6.7).
- **Chave de ligação**: CPF mais código da empresa; o CPF é guardado no cadastro (D55).
- **LGPD**: o mínimo (base legal, perfis com sigilo e trilha de auditoria) entra na Onda 1, porque o teste de 04/11 usa dados reais; o encarregado é o Antonio Tadeu (D56).
- **Onda 1 com as entregas 1.0 e 1.1; teste do time da Meire em 04/11 com dados reais** (D57).
- **Terminologia**: no PeopleFlow, a atribuição temporária de gestor se chama **procuração** (procurador), como no Vértice. A v2.3 dizia "delegação"; a funcionalidade 47 foi renomeada.

A v2.3 incorpora as decisões de 14/10/2026, a partir da planilha do AAV sobre a emenda de feriados e da pergunta dele sobre a árvore de hierarquias:

- **Emenda de feriados entra na Fase 1, na Onda 1** (antes estava fora do escopo). Origem: planilha "Sisteminha para Aprovações e Divulgação para Emenda de Feriados", enviada pelo AAV. O pacote da Onda 1 cresce e consome parte da margem de 20% a 30% informada pelo desenvolvimento; os aceites não mudam por decisão do Tadeu, e Bruno e Priscila ainda precisam confirmar que cabe (D46).
- **Calendário de feriados e dias emendados** como cadastro (43) e **tipos de efeito da emenda** também como cadastro, sem valores fixos no sistema (44) (D45).
- **Aprovações da emenda dentro da Central de Interações** (32), nunca em tela própria (D45, Seção 9.1).
- **Organograma gráfico em cascata**, com botões de expandir e retrair; nome da presidência até a liderança, abaixo só função/cargo e quantidade; toda caixa é atalho para os dados do colaborador ; cor da caixa por nível e etiqueta (tag) cadastrável quando o regime não for CLT (01, 46, Seção 6.1, D47).
- **Vínculo das pessoas à estrutura** (42): as pessoas vêm da folha, com centro de custo, empresa, departamento e turno; o que falta é o gestor de cada centro de custo/departamento, atribuição da Ivonilda (RH), na entrega 1.1: área piloto até 04/11, demais áreas em data a fixar (D48). Cada centro de custo tem um único gestor, com procuração temporária na ausência dele (47, D50).
- **Divulgação do resumo da emenda**: canal em aberto (D49).

A v2.2 incorporou as decisões de 09/10/2026, tomadas na revisão do cronograma com o desenvolvimento (Bruno e Priscila):

- **API de centros de custo no Vértice**, desenvolvida pela Alessandra (antes: equipe do Ativa 1.0). Contrato em 16/10 e endpoint testado em 23/10 (D26).
- **Cronograma da Fase 1** em 3 ondas, de 13/10/2026 a 26/01/2027, com aceites em 12/11, 10/12 e 26/01, testes por time e 2 dias úteis de correção e reteste depois do último teste de cada onda (Seção 12.3).
- **Relatório de VA, refeição e VT × presença antecipado** para a Onda 2 da Fase 1, antes previsto na entrega 2.3 (D5, D41).
- **Integração financeira do módulo C por API**, com o Vértice recebendo a liquidação; contrato com a Priscila, na Fase 2 (D42).
- **Equipe de construção nomeada**: Bruno (desenvolvedor), com apoio da Priscila (D36).
- **Dependências com responsável e prazo**: API de eventos do P2P (Jefferson), documentação do ControlID e arquivos de exemplo do FLIT (Fabiano, do DP) e decisão ControlID × FLIT (Tadeu) (D27, D28).

**Atenção:** a estimativa de horas, investimento e prazo da v2.0 continua sem valer (Seção 12.2). O prazo da Fase 1 agora vem do cronograma do desenvolvimento (Seção 12.3), não daquela estimativa. As Fases 2 e 3 seguem sem datas.

Regra de construção: só entra aqui o que está nas duas fontes oficiais (Seção 3) ou foi decidido por Antonio Tadeu [DEF]. O restante aparece identificado como proposta ou como decisão em aberto. O detalhe de campos, status e telas dos módulos do RH continua na Especificação Funcional da coordenação de RH; este documento consolida, prioriza e acrescenta o que veio do AAV e das decisões.

> A numeração de 01 a 38 é a mesma da apresentação de validação ao AAV e não mudou. As funcionalidades 39 a 41 (Grupo I) vieram das decisões de 06/10/2026, e as 42 a 48 (42 no Grupo A, 43 a 45 no Grupo J, 46 a 48 no Grupo I), das de 14/10/2026. Toda referência a funcionalidade, aqui e nos próximos documentos (protótipos, histórias, testes), usa esse número.

## 2. Convenções

| Marcação | Significado |
|---|---|
| [AAV] | Requisito do e-mail de Antonio Augusto Verucci (25/06/2026) ou da planilha da emenda de feriados (Seção 4.1). |
| [IVONILDA] | Requisito da Especificação Funcional elaborada pela coordenação de RH (set/2026). |
| [DEF] | Decisão tomada por Antonio Tadeu entre 22/09 e 14/10/2026. |
| [PROPOSTA] | Sugestão da equipe de Inovação — precisa de validação antes de virar requisito. |
| [EM ABERTO] | Decisão pendente, listada na Seção 10. |
| 01 a 48 | Número da funcionalidade. Os grupos A a J organizam as funcionalidades por assunto; as entregas 1.0 a 3.2 organizam a ordem de produção (Seção 12). |
| Ref. RH | Número do módulo correspondente na especificação da coordenação de RH (1 a 21, 2.1, 11.1), para rastreio. |
| Marco (M0 a M3) | Entrega da Fase 1 considerada pronta somente quando aceita e em uso pelos pilotos (Seção 9.2). |
| Onda (1 a 3) | Janela do cronograma da Fase 1 (Seção 12.3). A Onda 1 reúne as entregas 1.0 e 1.1; a Onda 2, a 1.2; a Onda 3, a 1.3. |
| Pilotos | Ivonilda (RH) e Meire (DP), com as suas equipes, que homologam cada entrega e depois replicam para o restante da área. |
| Vértice | Nome definido do ERP interno do Grupo Serbom (antes chamado de Ativa 2.0). "ERP atual" refere-se ao Ativa 1.0. |
| SAP SuccessFactors | Referência de boas práticas apenas. Não é fonte de requisito nem opção de compra. |

## 3. Fontes oficiais

| Fonte | Data | Conteúdo |
|---|---|---|
| E-mail "Sistema RH" — Antonio Augusto Verucci para Antonio Tadeu | 25/06/2026 | 6 diretrizes (Seção 4) e anexos com dados de entrada (Seção 5). |
| Planilha "Sisteminha para Aprovações e Divulgação para Emenda de Feriados" — Antonio Augusto Verucci | Analisada em 14/10/2026 | Modelo da emenda de feriados (tela de aprovação e resumo) e a pergunta sobre a árvore de hierarquias (Seção 4.1). |
| Perguntas urgentes para o Tadeu — Bruno Novais (13/10/2026) | Respondidas por Antonio Tadeu em 13 e 14/10/2026 | Decisões D51 a D57: aprovações, carga inicial, acesso, sigilo salarial, eSocial e cronograma (Seções 6.6 a 6.9). |
| Especificação Funcional "Sistema de Apoio às Demandas de RH" — coordenação de RH (Ivonilda) | Set/2026 | 21 módulos + 2.1 Uniforme + 11.1 Background Check, com perfis, campos, fluxos, status, regras, notificações e auditoria. É o detalhe funcional dos módulos do RH; este documento não o repete. |
| Decisões de Antonio Tadeu | 22/09 a 14/10/2026 | Registradas como [DEF] e consolidadas na Seção 10. |

Documentos derivados (não são fonte de requisito):

- **Backlog da Fase 1 v0.4** (06/10/2026): desdobra as entregas 1.0 a 1.3 em tarefas, prioridades, dependências e marcos, para abertura no ClickUp depois da validação do time.
- **Cronograma de entrega do desenvolvimento** (Bruno, 08/10/2026) e o **Cronograma da Fase 1 (versão para aprovação)** de 09/10/2026, que consolida os aceites reprogramados e as responsabilidades (Seção 12.3).

## 4. Diretrizes do AAV e onde cada uma entra

| # | Diretriz do AAV | Funcionalidade | Entrega |
|---|---|---|---|
| 1 | Cargos e salários completo: todos os cargos por departamento até gerente, mesmo sem ocupante, com salário praticado e média de mercado. | 02 (com 01) | 1.1 |
| 2 | Organograma por centro de custo, departamento e cargo, numerado no estilo do plano de contas (1, 1.1, 1.1.1…). | 01, 03 | 1.1 |
| 3 | Dias de férias a folgar, com aviso quando estiver vencendo o limite, inclusive férias "picadas". | 04 | 1.2 |
| 4 | Faltas identificadas no dia seguinte, com pedido de atestado; batidas de ponto inconsistentes. | 05, 06 | 1.2 e 1.3 |
| 5 | Input para Vale Alimentação; refeição e VT cruzados com presença. | 08, com 05 e 06 | Relatório na 1.2 (Onda 2); restante da 08 na 2.3 |
| 6 | Painel de quem não trabalha in loco (home office, trabalho externo). | 30, com 07 | 1.3 |

### 4.1 Pedido adicional do AAV: emenda de feriados e árvore de hierarquias

O AAV enviou a planilha "Sisteminha para Aprovações e Divulgação para Emenda de Feriados", com duas telas: a de aprovação (feriado, dia a emendar, Local, Atividade, aprovadores em 3 níveis, lista de colaboradores com função e o campo "Emendar", e totais) e o resumo consolidado por Local e Atividade, com a ideia de divulgar quando tudo estiver aprovado. Na planilha ele pergunta: "Já temos a árvore das hierarquias dos colaboradores?".

Onde cada parte entra:

| Parte da planilha | Onde entra | Entrega |
|---|---|---|
| Campos preenchidos pelo RH (feriado, dia a emendar) | 43 (calendário) e 45 (campanha) | 1.1 |
| Efeito da emenda no ponto | 44 (tipos de efeito, cadastro) | 1.1 |
| Formulário por gestor, com a equipe dele | 45, com a hierarquia de 42 e 01 | 1.1 |
| Aprovadores em 3 níveis, parametrizáveis | 32 e matriz de aprovadores (9.1); dentro da Central de Interações | 1.1 |
| Totais e percentuais | 45 | 1.1 |
| Resumo consolidado | 45 | 1.1 |
| Divulgação (WhatsApp, intranet, e-mail) | 45; canal em aberto (D49) | 1.1 |
| Árvore das hierarquias | 01 (gráfico) e 42 (gestores e vínculo) | 1.1 |

Resposta à pergunta sobre a árvore: a estrutura (centros de custo, posições e superior imediato) está no desenho, mas as pessoas ainda não estão dentro dela. O Funcionarios.xls não traz centro de custo nem gestor imediato (Seção 5). O gestor de cada centro de custo/departamento será informado pelo RH (Ivonilda) na entrega 1.1 (funcionalidade 42), e a árvore será exibida de forma gráfica, em cascata (funcionalidade 01).

## 5. Dados de entrada já disponíveis (anexos do AAV)

| Arquivo | O que contém | O que falta para o sistema |
|---|---|---|
| Política Salarial — Ceagesp 2026 (sem comissão) | Cargos por área, já numerados no padrão 1 / 1.1; salário CLT 2025 e CLT 2026; piso; reajuste de 6,64% (fev/2026). | Média de mercado; centro de custo. |
| Política Salarial — Anhanguera 2026 (sem comissão) | Mesma estrutura, numerada 2 / 2.1 (ex.: Condomínio Mobilidade). | Média de mercado; centro de custo. |
| Funcionarios.xls | 493 colaboradores em dois códigos de empresa (303 + 190): matrícula, nome, admissão, departamento, função. | Centro de custo, gestor imediato, unidade/filial explícita e tipo de contrato. |
| Escalas Serbom — Junho 2026 | Por unidade: departamento, escala (ex.: 12×36), turno, horário e quantidade de pessoas. Resumo: 301 pessoas na Ceagesp e 188 na Anhanguera por horário de entrada; 7 não registram ponto. | Vínculo escala ↔ colaborador (necessário para saber quem deveria estar presente em cada dia). |
| Cadastro de Centros de Custo 2026 — exportação do ERP, recebida em 22/09/2026 apenas para demonstrar a origem e a estrutura dos dados | 697 códigos no formato Empresa.Filial.Local.Atividade (ex.: 01.02.04.29 = Serbom Logística / filial 0002-20 / ANHANG G2 / CORP TI/PROJ); 473 ativos e 224 inativos; 19 empresas, 34 locais e 32 atividades. Cada código de Local e de Atividade tem um único nome em todas as empresas. | O cadastro completo está sendo concluído no Vértice, para estar pronto até 23/10/2026, data do endpoint (D26). Responsáveis e marcação de budget ficam fora do escopo neste momento. |
| Estrutura Operacional 12.01.26_V2 | Organograma em 2 slides, por empresa (VS Agropecuária, VS Empreendimentos, Centro Logístico VS Anhanguera, Serbom Logística, Corporativo/CSC, VS Empreendimentos Interior), com área e responsável. | Centro de custo, cargos por área e numeração hierárquica. |
| Sisteminha para Aprovações e Divulgação para Emenda de Feriados (xlsx) | Duas telas: aprovação por gestor (feriado, dia a emendar, Local, Atividade, aprovadores em 3 níveis, lista de colaboradores com função e campo Emendar, totais) e resumo consolidado por Local e Atividade, com a ideia de divulgar quando tudo estiver aprovado. | Calendário de feriados (43); efeito da emenda no ponto (44); gestor de cada centro de custo e equipe (42); canal de divulgação (D49). |

### 5.1 Diagnóstico do cruzamento das bases

| Verificação | Resultado |
|---|---|
| Campo "Departamento" da folha | 50 valores que misturam área, cliente/operação e turno (ex.: "HIROTA 2º TURNO", "CONGELADO 3º TURNO") e até situação ("AFASTADOS", "PROCESSO - PENSÃO VITALÍCIA"). Não serve como departamento do organograma sem uma tabela de-para. |
| Função da folha × cargo das políticas | Das 493 pessoas, 366 (74%) têm cargo correspondente depois de padronizar abreviações; 52 (11%) provavelmente têm o mesmo cargo com outra grafia (ex.: "OP. DE EMPILHADEIRA SENIOR" × "OPERADOR DE EMPILHADEIRA SÊNIOR"); 75 (15%), em 48 funções distintas, não tiveram correspondência automática — parte ainda é grafia, parte é cargo ausente da política (ex.: Bombeiro Civil, Técnico de Segurança do Trabalho, aprendizes, níveis "A/B/Master"). Exige revisão manual. |
| Cobertura "até gerente" pedida pelo AAV | As políticas têm 409 linhas de cargo, quase todas nos níveis Júnior/Pleno/Sênior, mas só 2 cargos de gerente (Gerente Operacional; Gerente de Expedição/Almoxarifado) e nenhum de diretor. As áreas corporativas não estão cobertas até o nível de gerente. |
| Reajuste 2025 → 2026 | Uniforme: 6,64% em todos os cargos com as duas colunas preenchidas. |
| Filial × Local no centro de custo | Filial é a entidade legal (CNPJ); Local é o lugar físico. Há centros de custo da filial 0001-40 em locais da Anhanguera e da filial 0002-20 na Ceagesp, ou seja, as duas dimensões são independentes. |
| Departamento da folha × Atividade do ERP | Rascunho de de-para: 202 pessoas (41%) em departamentos com Atividade equivalente; 226 (46%) em departamentos de operação por cliente/turno, inferidos como ARMAZENAGEM; 51 (10%) ambíguos (Limpeza, Portaria, Manutenção, Almoxarifado…); 14 (3%) em "departamentos" que são situação (Afastados, Pensão). A folha não informa o Local; o Local de cada pessoa será definido no próprio PeopleFlow. |
| Nomenclatura entre as bases | O mesmo setor aparece com nomes diferentes (ex.: "CONDO MOBILIDADE" na folha, "2.1 - CONDOMÍNIO MOBILIDADE / CCO" na política, "CONDOMÍNIO MOBILIDADE / DOUGLAS" no organograma). |
| Gestor imediato e vínculo à estrutura | O Funcionarios.xls analisado não traz centro de custo nem gestor imediato; a folha de pagamento traz centro de custo, empresa, departamento e turno (Tadeu, 14/10), então o relatório da carga deve incluí-los. Nenhuma das bases informa o gestor nem o Local. A árvore de hierarquias só existe depois que o gestor de cada centro de custo/departamento for informado (42). |

> Leitura: a numeração que o AAV sugeriu já existe nas políticas salariais e pode ser a espinha dorsal do organograma e do módulo de cargos. Mas as três bases usam nomes diferentes para as mesmas coisas, a folha não tem centro de custo nem gestor, e 1 em cada 4 funções não casa com a política. O cadastro de centros de custo do ERP é a base mais confiável das quatro e é a âncora da estrutura (Seção 5.2). O de-para da folha é definição de cadastro e foi adiado (D24). Esse diagnóstico pesa na carga inicial dos 493 colaboradores (funcionalidade 40): a importação grava o que vem do Alterdata e não resolve sozinha a divergência de departamento e função.

### 5.2 Modelo de estrutura

| # | Regra | Situação |
|---|---|---|
| E1 | O PeopleFlow mantém uma cópia do cadastro de centros de custo do ERP (código Empresa.Filial.Local.Atividade, nomes e status) e estrutura o organograma a partir dela. | Definido por Antonio Tadeu (22/09/2026) |
| E2 | O dono do cadastro de centros de custo é sempre o ERP (a partir de 09/10/2026, o Vértice). No PeopleFlow a cópia é somente leitura: nenhum centro de custo é criado, editado ou inativado ali; toda mudança nasce no ERP e chega ao PeopleFlow pela integração. | Definido por Antonio Tadeu (22/09/2026); fonte no Vértice em 09/10/2026 |
| E2.1 | A cópia é carregada e atualizada exclusivamente por integração via API entre o PeopleFlow e o ERP — não há importação por planilha, nem na carga inicial. | Definido por Antonio Tadeu (22/09/2026) |
| E2.2 | Somente centros de custo com status ATIVO recebem posições. | Definido por Antonio Tadeu (22/09/2026) |
| E2.3 | Quando o ERP inativa um centro de custo que tem posições vinculadas, o PeopleFlow bloqueia novas movimentações nele e sinaliza as posições ao RH para realocação. | [PROPOSTA] |
| E3 | Superior imediato é um campo próprio da posição, independente do centro de custo. Centro de custo diz para onde vai o custo; superior diz a quem a pessoa responde. | [PROPOSTA] |
| E4 | Filial = empregador (CNPJ); Local = onde a pessoa trabalha (base para escala e ponto); Atividade = área funcional. | [PROPOSTA] |
| E5 | Turno e cliente atendido (ex.: "HIROTA 2º TURNO") são atributos da posição ou da escala, não departamentos. | [PROPOSTA] |
| E6 | Situações como "Afastados" ou "Pensão vitalícia" são status do colaborador, não áreas. | [PROPOSTA] |
| E7 | As 32 Atividades do ERP podem ser agrupadas em macro-áreas (Corporativo, Condomínio, Operação Logística, Imobiliário, Engenharia, Agro) apenas para navegação do organograma. | [PROPOSTA] — dicionário na planilha de de-para |
| E8 | A folha de pagamento traz empresa, centro de custo, departamento e turno de cada pessoa. A carga (40) deve trazer esses campos (o Funcionarios.xls analisado não os trazia, então o relatório da folha usado na carga precisa incluí-los). O que a folha não traz é o gestor de cada centro de custo/departamento: o RH o informa no PeopleFlow, na entrega 1.1 (funcionalidade 42). | [DEF] Antonio Tadeu (14/10/2026); dono: Ivonilda (RH) (D48) |
| E9 | Cada centro de custo/departamento tem um, e somente um, gestor, sempre atribuído; nunca dois. Esse gestor define o formulário da emenda (45), o aprovador padrão (9.1) e a árvore (01). Na ausência dele vale a atribuição temporária (procuração) da funcionalidade 47. O superior imediato individual (E3) não é necessário para isso. | [DEF] Antonio Tadeu (14/10/2026) |

## 6. Escopo funcional — 48 funcionalidades

Resumo de cada funcionalidade, com origem, referência ao módulo do RH e entrega em que vai para produção. Campos, status e telas dos itens de origem RH seguem a especificação da coordenação de RH.

### Grupo A — Estrutura organizacional

| Nº | Funcionalidade | Origem | Ref. RH | Entrega | Descrição |
|---|---|---|---|---|---|
| 01 | Organograma por centro de custo, em modelo gráfico | AAV + RH | 7 | 1.1 | [DEF] Estrutura definida exclusivamente pela alocação de cada posição no centro de custo (Seção 5.2). Exibido como árvore gráfica em cascata, com botões de expandir e retrair em cada nível. Da presidência até a liderança a caixa mostra o nome; abaixo, só função/cargo e a quantidade quando o cargo se repete. Toda caixa é atalho para os dados do colaborador (Seção 6.1). Cor da caixa por nível; etiqueta (tag) quando o regime de contratação não for CLT (46, D47). Posição vaga em destaque; ações do gestor (nova posição, posição ímpar, desligamento, sanção). Organograma geral visível a todos; detalhe conforme o nível do perfil (35). |
| 02 | Cargos e salários | AAV | — | 1.1 | Departamento \| Cargo \| Salário praticado \| Média de mercado, com todos os cargos até gerente, mesmo vagos. Média de mercado com fonte em aberto (D3); preenchida manualmente até a decisão, sem bloquear a entrega. Sigilo pelo nível do perfil (35). |
| 03 | Cópia dos centros de custo do ERP | DEF | — | 1.1 | [DEF] Cópia somente leitura do cadastro Empresa.Filial.Local.Atividade, carregada e atualizada só por API do Vértice (Seção 7.1). O ERP é sempre o dono; só centros de custo ativos recebem posições. |
| 42 | Gestor por centro de custo/departamento e vínculo das pessoas à estrutura | DEF | — | 1.1 | [DEF] Tela e carga em lote para informar o responsável (gestor) de cada centro de custo/departamento e, quando a folha não trouxer, o centro de custo de cada colaborador. É o que preenche a árvore e dá ao sistema o gestor de cada um. Detalhe na Seção 6.1. Dono: Ivonilda (RH); prazo em aberto (D48). |

### Grupo B — Jornada, presença e benefícios

| Nº | Funcionalidade | Origem | Ref. RH | Entrega | Descrição |
|---|---|---|---|---|---|
| 04 | Férias, folgas e afastamentos | AAV + RH | 3 | 1.2 | Férias, afastamento médico, folga abonada, licenças, day off; anexo obrigatório; checagem de sobreposição. [DEF] Férias só com saldo; limite parametrizável de dias acumulados; alerta dos dias pendentes de gozo. Regras em cadastro com status ativa/inativa. Saldos iniciais vêm de planilha do DP, pelo importador (40). [DEF 14/10] Feriados do calendário (43) e dias emendados aprovados (45) entram na contagem de dias e na checagem de sobreposição. |
| 05 | Frequência e ponto | AAV + DEF | — | 1.2 | [DEF] Ponto oficial (CLT) recebido por importação de arquivo ou API, conforme o sistema de ponto (D28). O alvo é o layout AEJ da Portaria MTP 671/2021. Hoje o sistema é o FLIT, que será trocado pelo ControlID (em implantação): o FLIT entra como ponte (PDF → IA → CSV, com prévia e validação). Fechamento semanal. Faltas no D+1 com pedido de atestado; batidas inconsistentes. Base para VA, refeição e VT × presença. [DEF 14/10] Feriados do calendário (43) e dias emendados aprovados (45) não geram falta; o efeito no ponto vem do tipo de efeito escolhido (44). |
| 06 | Presença física (P2P) | DEF | — | 1.3 | [DEF] Eventos de entrada e saída de todos os vínculos por barreira facial (pórtico, portaria interna/P2, recepção, sala ADM), na Anhanguera e na Ceagesp. CLT: presença, alerta antecipado de ponto e justificativa do gestor direto. PJ e terceiros: presença e controle de acesso, sem indicador de jornada. Não substitui o ponto oficial. Regra para registro incompleto. |
| 07 | Pontos de acesso e presentes agora | DEF | — | 1.3 | [DEF] Cadastro das barreiras por tipo e unidade, para distinguir "está no site" de "está no posto". Painel em tempo real de quem está presente, também usado em emergências e evacuações. |
| 08 | Benefícios | AAV + RH | 2 | 1.2 (relatório) e 2.3 | Adesão e alteração de VT, planos médico e odonto, seguro de vida, Totalpass e auxílio-creche, com assinatura DocuSign (2.3). [AAV] Regras de VA, refeição e VT × presença (D5, D9). [DEF 09/10] O relatório de VA, refeição e VT × presença foi antecipado para a Onda 2 da Fase 1 (entrega 1.2) e depende da descrição da regra D5; o restante do módulo segue na 2.3 (D41). [DEF 14/10] O relatório considera o calendário (43) e o efeito dos dias emendados (44). |
| 09 | Requisição de uniforme | RH | 2.1 | 2.3 | RH aprova; almoxarifado recebe aviso, entrega e anexa comprovante. |

### Grupo C — Ciclo do colaborador

| Nº | Funcionalidade | Origem | Ref. RH | Entrega | Descrição |
|---|---|---|---|---|---|
| 10 | Vagas | RH | 12 | 2.1 | Gestor solicita; RH ou Diretoria aprova o headcount; publicação na intranet. [DEF] Candidatos internos (intranet, cadastro manual, banco do site) e externos (Pandapé). |
| 11 | Perfil da vaga com IA | DEF | 12 | 2.1 | [DEF] Descrição, requisitos, competências e atividades sugeridos por IA generativa; RH revisa e aprova antes de publicar (Seção 7.2). |
| 12 | Admissão digital | RH | 11 | 2.1 | Inicia com candidato aprovado no Pandapé (API); formulário por link com aceite LGPD; DP valida; checklist de onboarding; acompanhamento em 45 e 90 dias. [DEF] Documentos parametrizáveis por cargo. Até a 2.1, a admissão é registrada pelo DP no cadastro de colaboradores (39). |
| 13 | Background check | RH | 11.1 | 2.1 | Pesquisa após aprovação, com consentimento; admissão liberada só com "Concluída – Apta" ou parecer do RH. Regras por cargo em aberto (D7), com passagem obrigatória pelo Jurídico. |
| 14 | Meu Perfil | RH | 1 | 2.1 | Colaborador pede alteração cadastral com comprovante; RH aprova; DP lança manualmente no Alterdata. [DEF] Dupla checagem (37). |
| 15 | Gestão de ativos | RH | 19 | 2.1 | Entrega e devolução de notebook, celular, crachá, chaves e uniforme; alimenta admissão e demissão. |
| 16 | Demissões | RH + DEF | 10 | 2.1 | Gestor → RH → DP; checklist de ativos e acessos obrigatório; posição volta a vaga; alerta de prazo da rescisão; pesquisa de desligamento. [DEF] Bloqueio automático do acesso no P2P ao concluir o desligamento ou encerrar PJ e terceiro. Até a 2.1, o desligamento é registrado pelo DP no cadastro de colaboradores (39), sem o fluxo completo e sem o bloqueio automático no P2P. |

### Grupo D — Terceiros, PJ e pagamentos

| Nº | Funcionalidade | Origem | Ref. RH | Entrega | Descrição |
|---|---|---|---|---|---|
| 17 | Empresas terceiras | RH | 4 | 2.2 | Fornecedor se cadastra via link; RH → Jurídico → DP validam; alerta de vencimento de certidões. |
| 18 | Funcionários terceiros | RH | 5 | 2.2 | Cadastrados pela empresa terceira, sempre vinculados a uma empresa ativa (17). |
| 19 | Funcionários PJ | RH | 6 | 2.2 | Cadastro via link; RH e DP validam para liberar pagamento e acesso. |
| 20 | Pagamentos e reembolsos | DEF | — | 2.2 | [DEF] Pagamento de PJ, reembolsos e rateio por centro de custo, com aprovação por alçada e liquidação no Vértice, por API (D42). Regras detalhadas a especificar. |

### Grupo E — Jurídico e compliance

| Nº | Funcionalidade | Origem | Ref. RH | Entrega | Descrição |
|---|---|---|---|---|---|
| 21 | Jurídico trabalhista | RH | 8 | 2.4 | Processos por filial; troca de documentos com o escritório; agenda de audiências com lembretes parametrizáveis. |
| 22 | Sanções | RH | 9 | 2.4 | Relato do gestor ou do Canal de Ética → RH avalia → DP elabora → gestor aplica → feedback obrigatório em 15 dias. [DEF] Sanções concorrentes só sinalizadas. |
| 23 | Canal de ética e denúncias | RH | 18 | 3.1 | Denúncia anônima ou identificada; comitê apura com sigilo; arquiva ou encaminha para Sanções (22). |
| 24 | LGPD — portal do titular | RH | 21 | 2.4 | Registro de consentimentos; solicitações do titular com prazo legal; exclusão respeitando a guarda obrigatória. |

### Grupo F — Desenvolvimento e comunicação

| Nº | Funcionalidade | Origem | Ref. RH | Entrega | Descrição |
|---|---|---|---|---|---|
| 25 | Avaliação de desempenho e PDI | RH | 15 | 3.2 | Ciclo com autoavaliação, avaliação do gestor, calibração, metas e PDI; escala e competências definidas pelo RH. |
| 26 | Treinamentos (LMS) | RH | 16 | 3.2 | Trilhas e treinamentos obrigatórios (NRs); atribuição automática; certificado; controle de vencimento. |
| 27 | Pesquisa de clima e eNPS | RH | 17 | 3.1 | Pesquisas com anonimato e mínimo de respostas por recorte. Pode apoiar a NR-1 se o tema ficar com o PeopleFlow (D32). |
| 28 | Feedback entre colegas | RH | 13 | 3.1 | Reconhecimento registrado no perfil, com cópia ao RH e ao gestor. [DEF] Com moderação do RH. |
| 29 | Central de comunicados | RH | 20 | 2.4 | Comunicados por público-alvo, com confirmação de leitura quando exigida. |

### Grupo G — Gestão e indicadores

| Nº | Funcionalidade | Origem | Ref. RH | Entrega | Descrição |
|---|---|---|---|---|---|
| 30 | Painel do gestor | AAV + RH | 14 | 1.3 | [DEF] Tempo real, com toda a hierarquia abaixo do gestor: vagas, pessoas por vínculo, ausências, desligamentos. [AAV] Quem trabalha fora do local, respeitando a privacidade. |
| 31 | People analytics | RH | 14 | 3.2 | Visão do RH: turnover, absenteísmo, tempo de casa, sanções, treinamentos e clima, por unidade e área. |

### Grupo H — Plataforma (vale para todo o sistema)

| Nº | Funcionalidade | Origem | Ref. RH | Entrega | Descrição |
|---|---|---|---|---|---|
| 32 | Central de Interações e aprovações | DEF | — | 1.1 | [DEF] Fila única do usuário no padrão do ImobGest e do Vértice (mesma UX/UI, já em produção nos dois). Hoje o PeopleFlow publica os itens de aprovação na Central existente por API e recebe o resultado (modelo 1B); o destino é uma Central única para Vértice, ImobGest, PeopleFlow e outros (modelo 1C), com API a construir por time ainda não definido (D40). Enquanto isso, um adaptador de aprovações dentro do PeopleFlow (fila interna provisória com aviso por e-mail) mantém as entregas andando e é trocado pela Central quando ela existir. No cronograma do desenvolvimento, a Onda 1 prevê uma Central de Interações própria inicialmente. Matriz de aprovadores por processo, centro de custo e valor (Seção 9.1). Entra na primeira entrega: organograma e cargos sem aprovação não servem para gestão. [DEF 14/10] A aprovação da emenda de feriados (45) também passa pela Central, sem tela própria. |
| 33 | Conceder procuração | DEF | — | 1.1 | [DEF] O aprovador concede poderes provisórios durante ausências, com validade máxima parametrizável (90 dias no Vértice), trilha de auditoria e bloqueio de dados sensíveis para o procurador. |
| 34 | Motor de tarefas e prazos | DEF | — | 2.1 | Prazos automáticos: 45/90 dias, feedback de sanção, certidões, férias pendentes, treinamentos, LGPD, justificativas de ponto. |
| 35 | Grupos de usuários, perfis de acesso e sigilo | DEF | — | 1.0 | [DEF] Matriz grupo × módulo × ação (ver, criar, editar, aprovar, excluir, exportar). Os grupos de usuários são cadastro: o administrador cria os grupos, define as permissões de cada um e coloca as pessoas neles; uma pessoa pode estar em mais de um grupo. Grupos iniciais sugeridos: ADMIN, RH, DP, GESTOR e DIRETORIA [PROPOSTA]. "Ver salário" é permissão própria, separada do grupo: ver o salário do eSocial (S-1200), ver o salário praticado em cargos e salários (02) e exportar; cada uma é dada a grupos diferentes. Sem exceção por usuário avulso. O ADMIN não vê salário por padrão. Mudar quem está em um grupo com permissão de salário passa pela dupla checagem (37) e todo acesso a salário fica na trilha de auditoria. Detalhe na Seção 6.7. Está na entrega 1.0 porque o cadastro de colaboradores já precisa dele. |
| 36 | Parametrização pelo RH | DEF | — | 1.0 | Prazos, regras, tipos de ausência, elegibilidade, documentos por cargo e lembretes em cadastros com status ativo/inativo, sem depender de desenvolvimento. Versão básica na 1.0; amplia-se a cada entrega. O cronograma do desenvolvimento não cita este item: confirmar que está na Onda 1. |
| 37 | Dupla checagem e auditoria | DEF | — | 1.0 | [DEF] Toda alteração de dado passa por dupla checagem e aprovação e fica registrada com usuário, data e valores antes e depois (D10). [DEF 14/10] A dupla checagem vale para toda alteração de dado. Quem aprova: Seção 6.9. |
| 38 | Padrão de grids da casa | DEF | — | 1.0 | [DEF] Em toda listagem, cada coluna é classificável e, quando aplicável, tem filtro próprio. Reaproveita a biblioteca de componentes do ImobGest. O cronograma do desenvolvimento acrescenta exportação CSV padronizada, busca com lupa e filtros por coluna em todas as listagens. |

### Grupo I — Base de cadastro e conferência (novo na v2.1)

| Nº | Funcionalidade | Origem | Ref. RH | Entrega | Descrição |
|---|---|---|---|---|---|
| 39 | Cadastro de colaboradores | DEF | — | 1.0 | [DEF] Cadastro mínimo mantido no PeopleFlow: o DP cadastra, edita e desliga o colaborador (ativo, afastado, desligado), com matrícula, admissão, função, vínculo e unidade. Admissões e desligamentos passam a ser mantidos aqui. Os fluxos completos (admissão digital, demissão com checklist e bloqueio no P2P) continuam na entrega 2.1 (12, 16). É o núcleo (P3) a que as demais funcionalidades se ligam. [DEF 14/10] O regime de contratação vem do cadastro de etiquetas (46) e pode ser usado como filtro nas consultas. [DEF 14/10] Chave de ligação com o eSocial e com a carga: CPF mais código da empresa (a mesma pessoa pode ter vínculo nas duas empresas). O CPF é guardado no cadastro, com acesso restrito (35). |
| 40 | Importador de planilhas e carga inicial | DEF | — | 1.0 | [DEF] Importador Excel/CSV com prévia, validação linha a linha (CPF, datas, duplicidade), relatório de erros e gravação só depois da conferência do DP; pode ser reexecutado sem duplicar. Usado na carga inicial dos 493 colaboradores (relatórios do Alterdata em PDF, convertidos por IA em CSV ou Excel; o sistema lê Excel direto, sem exigir CSV). Regras de conferência e aprovação na Seção 6.8, nos saldos de férias (04) e no arquivo de ponto (05). |
| 41 | Ponto de checagem eSocial | DEF | — | 1.0 | [DEF] Como não há integração com o Alterdata, o DP baixa os XML do portal do eSocial depois que o Alterdata fecha e envia a folha (rotina que o DP já executa) e os carrega no PeopleFlow (S-2200 admissão, S-2299 desligamento, S-1200 remuneração). O sistema lista as divergências com o cadastro: admitido sem S-2200, desligado sem S-2299, função, data ou salário diferentes. A checagem detecta a divergência depois do evento; não a impede. [DEF 14/10] Do S-1200 conta só o salário base, comparado com as faixas salariais de referência (48), que dependem da tabela de cargos e salários (02, entrega 1.1): a comparação de salário só roda depois de 02 e 48. A ligação com o cadastro é por CPF mais código da empresa. O salário só aparece a grupos com a permissão "ver salário" (35). |
| 46 | Etiquetas de regime de contratação | DEF | — | 1.1 | [DEF] Cadastro parametrizável pelo RH (36) das etiquetas (tags) de regime de contratação (ex.: PJ, terceiro, estagiário, aprendiz). O regime do colaborador (39) é escolhido dessa lista, sem segunda fonte. CLT é o padrão e não mostra etiqueta; quando o regime for outro, a etiqueta aparece na caixa do organograma (01) e no cadastro. A etiqueta é critério de filtro em relatórios, consultas e painéis (08, 30, 39 e demais), inclusive na própria árvore. Detalhe na Seção 6.1 (G7, G11). |
| 47 | Procuração temporária de gestor | DEF | — | 1.1 | [DEF] Cada centro de custo/departamento tem sempre um gestor. Na ausência dele, o gestor ou o RH atribui um substituto por período, no conceito da concessão de procuração do Vértice e da Central de Interações. O procurador recebe os itens do gestor na Central (32), o formulário da emenda (45) e o painel (30). Detalhe na Seção 6.5. |
| 48 | Faixas salariais de referência | DEF | — | 1.1 | [DEF] Cadastro parametrizável pelo RH (36) das faixas por percentil usadas para comparar o salário base do S-1200 com a tabela de cargos e salários (02). Detalhe na Seção 6.7. |

### Grupo J — Calendário e emenda de feriados (novo na v2.3)

| Nº | Funcionalidade | Origem | Ref. RH | Entrega | Descrição |
|---|---|---|---|---|---|
| 43 | Calendário de feriados e dias emendados | AAV + DEF | — | 1.1 | [DEF] Cadastro parametrizável pelo RH (36): feriados por abrangência e dias emendados. Alimenta faltas (05), férias (04), o relatório de VA/VT (08) e a emenda (45). Detalhe na Seção 6.2. |
| 44 | Tipos de efeito da emenda | DEF | — | 1.1 | [DEF] Cadastro parametrizável que define como o dia emendado entra no ponto e no saldo. O sistema não traz valores fixos. Detalhe na Seção 6.3. |
| 45 | Emenda de feriados | AAV + DEF | — | 1.1 | [AAV] [DEF] O RH abre a campanha; cada gestor recebe o formulário com os seus colaboradores e marca quem emenda; aprovação gestor → RH → diretor dentro da Central de Interações (32); resumo consolidado e divulgação. Detalhe na Seção 6.4. |

### 6.1 Organograma gráfico, responsáveis e vínculo das pessoas à estrutura (funcionalidades 01, 42 e 46)

Objetivo: ter a estrutura organizacional (centros de custo, departamentos, posições e responsáveis) com as pessoas dentro, exibida como uma árvore gráfica que se abre e se fecha. Referência de comportamento: organograma em caixas ligadas por linhas, da presidência para baixo, enviado pelo Tadeu em 14/10/2026. A imagem é um modelo genérico, não o layout final.

Esquema do comportamento:

```
Presidência — Nome Sobrenome                          [−]
 ├─ Diretoria A — Nome Sobrenome                      [−]
 │   ├─ Gerente — Nome Sobrenome                      [+]   (fechado)
 │   └─ Gerente — Nome Sobrenome                      [−]
 │       └─ Coordenador — Nome Sobrenome              [−]   ← até aqui, nome
 │           ├─ Auxiliar administrativo × 3                 ← só cargo e quantidade;
 │           │                                                 clique abre a lista
 │           └─ Analista × 1                                ← clique abre os dados da pessoa
 └─ Diretoria B — Nome Sobrenome                      [+]
```

| ID | Regra da árvore (01) | Situação |
|---|---|---|
| G1 | Tela única com a árvore em caixas ligadas por linhas, da presidência para baixo. Cada caixa é uma posição, ocupada ou vaga. | [DEF] |
| G2 | Toda caixa que tem subordinados tem botão de expandir e retrair (+/−), que abre ou fecha o nível abaixo em cascata. Botões gerais "expandir tudo" e "retrair tudo". Estado inicial: aberta até o nível de corte da liderança. | [DEF]; estado inicial [PROPOSTA] |
| G3 | Da presidência até a liderança, a caixa mostra o nome da pessoa, a função/cargo e a numeração hierárquica (1, 1.1, 1.1.1…). Posição vaga aparece em destaque, sem nome. | [DEF] |
| G4 | Abaixo da liderança, a caixa mostra só a função/cargo e a quantidade quando o cargo se repete sob o mesmo superior (ex.: "Operador de empilhadeira × 12"). Sem nome na caixa. | [DEF] |
| G5 | Toda caixa é atalho. Clicar em caixa com nome abre os dados do colaborador (cadastro, 39). Clicar em caixa com quantidade abre a lista dessas pessoas, e clicar numa delas abre os dados; com quantidade 1, abre direto. O que aparece segue o perfil e o sigilo (35, D25): quem não pode ver um dado não o vê, e o salário não aparece na árvore. | [DEF] |
| G6 | Nível de corte da liderança (até onde a caixa mostra o nome): configuração do sistema, ajustável pelo RH (36), sem valor fixo no código. Valor inicial sugerido: até coordenador, no padrão numérico do plano de contas (1 presidente, 1.1 diretor, 1.1.1 gerente, 1.1.1.1 coordenador). | [DEF] configuração (14/10); valor inicial [PROPOSTA] |
| G7 | Cor da caixa: por nível hierárquico, como no modelo de referência, com legenda na tela. Quando o regime de contratação não for CLT, a caixa mostra a etiqueta (tag) do regime (46). | [DEF] (D47) |
| G11 | A etiqueta de regime também serve de filtro na própria árvore (ex.: mostrar só PJ). | [PROPOSTA] |
| G8 | Busca por nome ou cargo que abre o caminho na árvore até o resultado. | [PROPOSTA] |
| G9 | Exportar a árvore visível como imagem ou PDF, com o logo do Grupo Serbom e o rodapé padrão. | [PROPOSTA] |
| G10 | Organograma geral visível a todos; o detalhe segue o nível do perfil (D20, D25). | [DEF] |

Responsáveis e vínculo das pessoas (42):

| ID | Item | Regra | Situação |
|---|---|---|---|
| A1 | O que é | Tela e carga em lote opcional para informar o responsável (gestor) de cada centro de custo/departamento (03) e, quando a folha não trouxer, o centro de custo de cada colaborador. É o que preenche a árvore. | [DEF] |
| A2 | Por que na 1.1 | O formulário da emenda (45), o aprovador padrão da Central (9.1), o painel do gestor (30) e a árvore (01) dependem de saber o gestor e a equipe. A carga (40) não traz o responsável. | [DEF] |
| A3 | Como | Responsável por centro de custo: tela e importador (planilha centro de custo → CPF do responsável). Pessoa → centro de custo, empresa, departamento e turno: vêm da folha pela carga (40), com prévia e validação; ajustes pela tela. | Tela [DEF]; lote [PROPOSTA] |
| A4 | Validações | Todo centro de custo ATIVO com pessoas tem responsável; o responsável é colaborador ativo; sem ciclo na árvore; cargo existente em cargos e salários (02) ou sinalizado para revisão (26% das funções da folha não casam automaticamente, Seção 5.1). Não pode haver dois gestores no mesmo centro de custo/departamento: o sistema bloqueia o segundo e exige a troca, com data e histórico. | [PROPOSTA] |
| A5 | Acompanhamento | Painéis "centros de custo sem responsável" e "colaboradores sem centro de custo", por empresa e atividade. | [PROPOSTA] |
| A6 | Aprovação | O vínculo inicial é conferido pelo RH e pelo DP, como a carga (40). Mudanças posteriores seguem a dupla checagem e aprovação (37, D10). | [PROPOSTA] |
| A7 | Dono e prazo | Dono: Ivonilda (RH), com o DP. Prazo: uma área piloto até 04/11, véspera do teste da Ivonilda; as demais áreas, em data a fixar. | Dono e piloto [DEF]; demais áreas [EM ABERTO] (D48) |

### 6.2 Calendário de feriados e dias emendados (funcionalidade 43)

Cadastro de feriados:

| Campo | Regra |
|---|---|
| Nome | Texto livre. |
| Data e dia da semana | A data é informada; o dia da semana é calculado. |
| Tipo | Também cadastro (ex.: nacional, estadual, municipal, da empresa), sem lista fixa no sistema. |
| Abrangência | Empresa, filial ou Local. Feriado municipal vale só para o Local do município. |
| Status | Ativo ou inativo (padrão dos cadastros do RH). |

Cadastro de dias emendados (nasce da campanha, 45):

| Campo | Regra |
|---|---|
| Feriado de origem | Ligado a um feriado do calendário. |
| Data a emendar e dia da semana | Sugeridos pelo sistema (dia útil entre o feriado e o fim de semana) e ajustáveis pelo RH; o dia da semana é calculado. |
| Abrangência | Empresa, filial, Local ou Atividade. |
| Tipo de efeito | Do cadastro de tipos de efeito (44). |
| Por colaborador | Emendar (Sim ou Não) e a situação da aprovação, vindos da campanha. |

| ID | Regra | Situação |
|---|---|---|
| C1 | O RH mantém o calendário pela parametrização (36), com ativa/inativa e auditoria (37). | [DEF] |
| C2 | Carga inicial dos feriados nacionais do ano por importador (40) ou digitação. | [PROPOSTA] |
| C3 | Quem usa o calendário: faltas no D+1 e batidas (05), em que feriado e dia emendado aprovado não geram falta; férias (04), na contagem e na sobreposição; relatório de VA/VT (08); calendário de ausências e painel do gestor (30), para saber quem não é esperado no dia. | [DEF] |

### 6.3 Tipos de efeito da emenda (funcionalidade 44)

A planilha do AAV não diz o que a emenda significa para o ponto. Decisão do Tadeu (14/10/2026): isso é um cadastro, não uma regra fixa no sistema. O sistema não traz valores prontos como "abonada", "compensação" ou "desconto de férias"; o RH cria os tipos que a empresa adota.

| Campo do tipo de efeito | Regra | Situação |
|---|---|---|
| Nome e descrição | Texto livre. | [DEF] |
| Gera falta no ponto | Sim ou Não. | [PROPOSTA] |
| Desconta VA, VT e refeição | Sim ou Não. | [PROPOSTA] |
| Debita do saldo de férias | Sim ou Não, e quantos dias. | [PROPOSTA] |
| Exige compensação | Sim ou Não, e o prazo em dias para compensar. | [PROPOSTA] |
| Status | Ativo ou inativo. | [DEF] |

| ID | Regra | Situação |
|---|---|---|
| T1 | A campanha (45) escolhe um tipo de efeito. Ele vale para todos os colaboradores com Emendar = Sim naquela campanha. | [DEF] |
| T2 | O sistema aplica as marcas do tipo ao ponto (05), às férias (04) e ao relatório de VA/VT (08). Quando o tipo exige compensação, registra a pendência para consulta; o aviso automático de prazo vem do motor de tarefas (34, entrega 2.1). | [PROPOSTA] |
| T3 | Os valores iniciais são definidos pelo RH, com o DP. Eles têm consequência trabalhista (banco de horas, acordo coletivo, desconto de férias), então o Jurídico valida antes do primeiro uso. | [PROPOSTA] |
| T4 | Alterar um tipo já usado não muda as campanhas passadas: a campanha guarda o tipo como estava quando foi aberta. | [PROPOSTA] |

### 6.4 Emenda de feriados (funcionalidade 45)

Origem: planilha do AAV, com a tela de aprovação (campos em laranja preenchidos pelo RH, campos em azul preenchidos por cada gestor) e o resumo consolidado.

| Passo | Quem | O que acontece |
|---|---|---|
| 1. Abrir a campanha | RH | Escolhe o feriado no calendário (43: nome, tipo, data e dia da semana); a data a emendar e o dia da semana são calculados; escolhe o tipo de efeito (44), o escopo (Local e Atividade, ou todos) e o prazo de resposta. O sistema valida que o feriado existe, que a data a emendar é dia útil e que não há campanha repetida para o mesmo feriado e escopo. |
| 2. Disparar aos gestores | Sistema | Cria um item na Central de Interações para cada gestor do escopo, com o formulário. O gestor é identificado pela hierarquia (42, responsável pelo centro de custo/departamento) e vê só a sua equipe. |
| 3. Preencher | Gestor | Cabeçalho: feriado, tipo, data, dia, data a emendar, dia, Local, Atividade e os aprovadores (Gestor, RH, Diretor). Lista: colaborador, função/cargo e Emendar (Sim ou Não). O gestor consta na própria lista, como no modelo do AAV. Todos precisam ter Sim ou Não para enviar. |
| 4. Calcular | Sistema | Total de colaboradores, quantos trabalharão, quantos emendarão e o percentual de cada. Verificação interna (total − trabalharão − emendarão = 0), calculada e não exibida; se for diferente de zero, bloqueia o envio. |
| 5. Aprovar | Gestor → RH → Diretor | Aprovação em cadeia dentro da Central de Interações (32). A cadeia é configurável na matriz de aprovadores (9.1), por Local e Atividade, com a possibilidade de incluir mais aprovadores. Ações da Central: aprovar, questionar, revisar e reprovar, com prazo e escalonamento. A aprovação automática do solicitante que também é aprovador vale para o gestor no passo 1; RH e diretor continuam aprovando. Não existe tela de aprovação própria. Se o gestor ou outro aprovador estiver com procuração vigente (47), o item vai para o procurador. |
| 6. Gerar o resumo | Sistema | Quando todas as aprovações estiverem concluídas, gera o "Resumo de quem trabalhará e emendará": Local, Atividade, Gestor, Diretor, Colaborador, Função/Cargo e Emendar; total por Atividade e do Grupo todo; quantos trabalharão e quantos emendarão, com os percentuais. Enquanto houver pendência, o RH acompanha o andamento por gestor. |
| 7. Divulgar | Sistema | Publica o resumo pelo canal decidido (D49): grupo de WhatsApp da liderança, página da intranet, ou envio por WhatsApp e e-mail aos gestores. Só depois de todas as aprovações. |
| 8. Aplicar o efeito | Sistema | Os colaboradores aprovados com Emendar = Sim geram dias emendados no calendário (43), com o tipo de efeito (44) aplicado ao ponto (05), às férias (04) e ao relatório de VA/VT (08). |

Observações:

- Na planilha-modelo, o rótulo "Total q Trabalharão" do Resumo mostra quem emenda. O sistema calcula e rotula corretamente os dois totais (Trabalharão e Emendarão).
- Perfis: o RH abre a campanha; o gestor preenche a sua equipe; o diretor aprova; o ADMIN parametriza (35). Tudo fica na trilha de auditoria (37).
- O canal de divulgação está em aberto (D49). Não há integração com WhatsApp prevista no cronograma.

### 6.5 Procuração temporária de gestor (funcionalidade 47)

Regra de 14/10/2026 [DEF]: cada centro de custo/departamento tem sempre um gestor. Na ausência dele, a gestão passa a um substituto por atribuição temporária, no mesmo conceito da concessão de procuração do Vértice e da Central de Interações, que já preveem isso.

| ID | Regra | Situação |
|---|---|---|
| PC1 | O gestor ausente atribui a outro colaborador a gestão do seu centro de custo/departamento por um período, com data de início e de fim. Quando o gestor não puder fazer (ex.: afastamento), o RH atribui. | Princípio [DEF]; quem concede [PROPOSTA] |
| PC2 | Escopo: tudo o que cabe ao gestor (aprovações na Central, formulário da emenda, painel do gestor) ou só alguns tipos de aprovação. | [PROPOSTA] |
| PC3 | Ao fim da data o poder volta ao titular automaticamente. Pode ser encerrada antes. Não existe procuração sem fim. | [PROPOSTA] |
| PC4 | Férias aprovadas (04) e ausências (05) do gestor sugerem a procuração. Sem procuração cadastrada, o item escalona pelas regras da Central (32). | [PROPOSTA] |
| PC5 | O procurador não aprova o que ele mesmo solicitou. Não há procuração em círculo. A procuração não amplia o acesso do procurador a dados sigilosos além do perfil dele (35, D20, D25), exceto o item a aprovar. | [PROPOSTA] |
| PC6 | Trilha de auditoria (37): quem deu a procuração, a quem, o período e o que foi aprovado em nome de quem. | [PROPOSTA] |
| PC7 | Reaproveitar o conceito, e se possível o componente, da concessão de procuração que já existe no Vértice e na Central. As regras exatas do Vértice precisam ser conferidas com o desenvolvimento. | [EM ABERTO] (D50) |

### 6.6 Acesso, login e senha (funcionalidade 35)

Quem usa o sistema: DP, RH, diretoria e gestores, no máximo 25 pessoas. Os 493 colaboradores não são usuários nesta fase.

| ID | Regra | Situação |
|---|---|---|
| L1 | O TI cria o login de cada usuário. O RH e o DP não criam login; o grupo de acesso é atribuído conforme a Seção 6.7. | [DEF] |
| L2 | O usuário de login é o e-mail corporativo, padrão para todos. | [DEF] |
| L3 | Ao criar o usuário, o sistema envia um e-mail com o link de acesso ao PeopleFlow e a senha provisória. A senha provisória e o link têm validade curta, e a senha precisa ser trocada no primeiro acesso. O PeopleFlow ainda não envia e-mail: o envio é requisito a desenvolver e depende de um serviço de e-mail fornecido pelo TI (D53). | Envio e troca [DEF]; validade curta [PROPOSTA] |
| L4 | Troca de senha obrigatória no primeiro acesso. | [DEF] |
| L5 | Opção "esqueci a senha" na tela de login, pelo mesmo envio de e-mail. | [DEF] |
| L6 | Senha forte: letra maiúscula, minúscula, caractere especial e número, com tamanho mínimo. Tamanho mínimo: a definir (proposta: 12 caracteres). | Composição [DEF]; tamanho [PROPOSTA] |
| L7 | Troca obrigatória da senha a cada 90 dias, por política interna da Serbom. O NIST SP 800-63B-4 recomenda contra as duas regras (rodízio periódico e composição); a decisão de manter é do Tadeu e está registrada na Seção 11. | [DEF] |
| L8 | O login de cada usuário fica ligado ao cadastro dele como colaborador (39). | [DEF] |
| L9 | Segundo fator de autenticação para os grupos com permissão de salário ou de exportar dados. | [PROPOSTA] |

### 6.7 Grupos de usuários, sigilo salarial e faixas salariais (funcionalidades 35 e 48)

**Quem vê salário (pergunta 6.3 do Bruno).** A regra é por grupo de usuários, e o grupo é cadastro (funcionalidade 35).

| ID | Regra | Situação |
|---|---|---|
| S1 | "Ver salário" é permissão própria, dada a grupos. Estar no DP ou no RH não dá acesso a salário por si só. | [DEF] |
| S2 | Permissões de salário distintas: ver o salário do S-1200; ver o salário praticado em cargos e salários (02); exportar salário. | [PROPOSTA] |
| S3 | Sem exceção por usuário avulso: quem precisa de acesso entra no grupo. | [PROPOSTA] |
| S4 | O ADMIN (TI) administra os grupos, mas não vê salário por padrão. | [PROPOSTA] |
| S5 | Mudança de membros de um grupo com permissão de salário passa pela dupla checagem (37) e todo acesso a salário fica na trilha de auditoria. | [PROPOSTA] |
| S6 | Os membros iniciais do grupo de salário são definidos pelo Tadeu antes de abrir o sistema com dados reais (04/11). | [DEF] |
| S7 | Perfil GESTOR DE ÁREA, acima dos grupos operacionais e separado do ADMIN: dá visão dos dados de TI/Projetos e do DP, e de RH enquanto durar a implementação. Não administra o sistema (não cria login nem grupo) e entra no grupo de salário por inclusão explícita, não por hierarquia. Titular inicial: Antonio Tadeu (gerente de TI e DP). | [DEF] |
| S8 | O acesso do GESTOR DE ÁREA a RH é temporário, durante implementação, desenvolvimento e validação. Por ser cadastro, é retirado depois, por mudança de permissão (sem desenvolvimento). Data de revisão: antes do Go-Live da Onda 3. | [DEF]; data [PROPOSTA] |
| S9 | A inclusão ou mudança do próprio titular do perfil GESTOR DE ÁREA é aprovada por outra pessoa (proposta: AAV), pela dupla checagem (37). Ninguém aprova o próprio acesso. | [PROPOSTA] |

**Faixas salariais de referência (48).** Decisão do Tadeu: o critério de comparação do salário é um cadastro, sem valor fixo no sistema.

| Campo da faixa | Regra | Situação |
|---|---|---|
| Nome e descrição | Texto livre. | [DEF] |
| Base de cálculo | Salário praticado dos ocupantes do cargo, ou média de mercado (D3). | [PROPOSTA] |
| Percentil inferior e superior | Por exemplo, P25 e P75 (quartis). | [PROPOSTA] |
| Tolerância | Margem em percentual além dos limites, antes de sinalizar. | [PROPOSTA] |
| Aplica-se a | Cargo, departamento ou todos. | [PROPOSTA] |
| Status | Ativo ou inativo. | [DEF] |

| ID | Regra | Situação |
|---|---|---|
| F1 | Na checagem do eSocial (41), o salário base do S-1200 é comparado com a faixa do cargo da pessoa. Fora da faixa, a checagem aponta divergência. | [DEF] comparar com faixa; sinalizar abaixo do limite inferior e acima do superior [PROPOSTA] |
| F2 | Cargo com poucos ocupantes não tem percentil confiável: nesse caso a faixa usa o mínimo e o máximo da tabela de cargos (02). | [PROPOSTA] |
| F3 | Os valores iniciais das faixas são definidos pelo RH com o DP, antes do teste de 05/11. | [PROPOSTA] |
| F4 | A comparação só roda depois que a tabela de cargos e salários (02, entrega 1.1) existir. Até lá, a checagem do eSocial (1.0) não compara salário. | [DEF] |

### 6.8 Carga inicial: conferência e aprovação (funcionalidade 40)

| ID | Regra | Situação |
|---|---|---|
| C1 | Fonte: relatórios do Alterdata em PDF, que o DP gera. A conversão para planilha é feita por IA (Claude), sob aprovação do Antonio Tadeu. O sistema lê Excel direto. | [DEF] |
| C2 | Campos que a carga precisa trazer: CPF, código da empresa, matrícula, nome, admissão, função, centro de custo, departamento e turno. A chave é CPF mais código da empresa. | [DEF] |
| C3 | Tudo ou nada: se houver erro no arquivo, o sistema não grava nada até o arquivo inteiro estar certo. | [DEF] |
| C4 | Conferência automática do sistema, em 100% das linhas: datas inválidas, campos vazios, CPF inválido e matrícula repetida. Matrícula repetida sempre vai para decisão de uma pessoa, nunca é resolvida sozinha. | [DEF]; CPF inválido [PROPOSTA] |
| C5 | Conferência humana contra o PDF de origem, em 20% das linhas. A amostra é aleatória e dividida entre as duas empresas na proporção de cada uma (303 e 190). Todas as linhas da amostra precisam estar corretas; se alguma estiver errada, confere todas. | [DEF] 20% e regra de tolerância zero; amostra aleatória por empresa [PROPOSTA] |
| C6 | Aprovação do arquivo inteiro, de uma vez, depois das duas conferências. | [DEF] |
| C7 | Quem gera e quem aprova: a Meire (DP) gera e a Ivonilda (RH) confere e aprova; quando a Ivonilda gera, a Meire confere e aprova. Ninguém aprova o próprio arquivo. | [DEF] |
| C8 | Registro de cada carga: quem gerou, quem conferiu, quem aprovou, data, tamanho da amostra, resultado, linhas corrigidas e versão do arquivo. | [DEF] (a conferência e o registro precisam constar); campos [PROPOSTA] |
| C9 | Uso da IA: ferramenta e responsável registrados (LGPD), com regra de retenção dos dados. A aprovação do uso é do Antonio Tadeu, que é o encarregado. | [DEF]; retenção [EM ABERTO] |
| C10 | Reenviar o arquivo não duplica quem já entrou. | [DEF] |

### 6.9 Aprovação das alterações de dados (funcionalidade 37, D10)

| ID | Regra | Situação |
|---|---|---|
| A1 | A dupla checagem vale para toda alteração de dado, não só dado sensível. | [DEF] |
| A2 | Quando o DP cadastra, corrige ou desliga um colaborador, o gestor aprova o que é da gestão (desligamento, cargo e centro de custo) e o RH aprova o resto (dados cadastrais e pessoais). | [DEF] |
| A3 | Enquanto o centro de custo não tiver gestor atribuído (fora da área piloto, até a Seção 6.1 ser concluída), o RH aprova. | [PROPOSTA] |
| A4 | Na carga inicial, a aprovação segue a Seção 6.8 (C7). | [DEF] |
| A5 | O gestor ausente tem procurador (47): a aprovação vai para o procurador. | [DEF] |

## 7. Integrações

| Sistema | Papel | Situação |
|---|---|---|
| ERP — cadastro de centros de custo | Fonte mestre; API alimenta a cópia somente leitura (03), base do organograma (01). | Definida em 09/10/2026: **API no Vértice**, desenvolvida pela Alessandra. Contrato (Seção 7.1) até 16/10; endpoint em homologação e testado até 23/10; cadastro completo no Vértice até 23/10. Prazos propostos, a confirmar com ela (D26). Termo "Contrato ERP" do cronograma do desenvolvimento = este contrato. |
| ERP — financeiro | Liquidação de pagamentos de PJ e reembolsos; rateio por centro de custo (20). | Definida: o **Vértice recebe a liquidação, por API** (não é gravação direta no banco; decisão de 09/10/2026). Contrato com a Priscila, na Fase 2 (D42). |
| Central de Interações (ImobGest e Vértice) | Fila de aprovações e procuração (32, 33). | Definida: o PeopleFlow publica os itens por API e recebe o resultado (modelo 1B); depois, Central única (1C). [EM ABERTO] time e prazo da API da Central única (D40). Adaptador provisório no PeopleFlow enquanto isso. [DEF 14/10] A emenda de feriados (45) usa a mesma Central, com um item de aprovação por formulário de gestor. |
| Divulgação do resumo da emenda | Publicar o resumo da emenda de feriados (45). | [EM ABERTO] Grupo de WhatsApp da liderança, página da intranet, ou envio por WhatsApp e e-mail aos gestores; prós e contras a discutir com o AAV (D49). Não há integração com WhatsApp no cronograma. |
| P2P | Online nos dois sentidos: eventos de entrada e saída por pessoa e barreira (05, 06, 07); bloqueio de acesso no desligamento (16). | Definida: API a desenvolver pela equipe do P2P, com o Jefferson como responsável. Contrato até 13/11; endpoint em homologação com eventos de teste até 04/12. Prazos propostos, a confirmar (D27). |
| Sistema de registro de ponto | Ponto oficial para faltas, VA, refeição e VT (05). | Hoje FLIT; ControlID em implantação. Importação de arquivo, de preferência o AEJ da Portaria 671. Fabiano (DP) traz a documentação de integração do ControlID até 30/10 e arquivos de exemplo, inclusive o atual do FLIT, até 06/11; Tadeu decide ControlID × FLIT até 06/11 (D28). |
| eSocial (portal) | Ponto de checagem do cadastro (41). | Definida (D39): importação de XML baixado pelo DP; não há API. A rotina de download já existe no DP. |
| Pandapé | Candidatos externos aprovados; dispara admissão e background check (10, 12, 13). | Definida: API. Documentação ainda não recebida. |
| DocuSign | Assinatura eletrônica em benefícios, ativos, sanções, demissões e admissão. | Definida: API, já usada na casa. |
| API Anthropic (Claude) | IA generativa para o perfil da vaga (11). | Definida. Modelo na Seção 7.2. |
| Fornecedor de background check | Recebe a solicitação e devolve o resultado (13). | [EM ABERTO] (D7). |
| Pesquisa salarial de mercado | Coluna "média de mercado" (02). | [EM ABERTO] Catho ou Salários.com (D3). |
| Alterdata | Folha e cadastro oficial do DP. | Definida: não há integração (D2). Carga inicial por relatórios (40), com CSV como formato; admissões e desligamentos mantidos no PeopleFlow (39) e lançados manualmente pelo DP na folha; conferência depois do fato pelo XML do eSocial (41). |

### 7.1 Contrato mínimo da API de centros de custo [PROPOSTA]

Contrato estável, independente de qual ERP estiver por trás. Hoje a fonte é o Vértice; se o ERP mudar de novo, basta o novo sistema expor o mesmo contrato, sem refazer o PeopleFlow.

| Item | Proposta |
|---|---|
| Operação principal | Consulta de centros de custo com filtro por status e por "alterados desde" (data/hora), para sincronização incremental. |
| Campos por centro de custo | Código completo (Empresa.Filial.Local.Atividade); código e nome da Empresa; código, nome e CNPJ da Filial; código e nome do Local; código e nome da Atividade; status (ATIVO/INATIVO); data/hora da última alteração. |
| Consultas auxiliares | Listas de Empresas, Filiais, Locais e Atividades (dicionários), para montar filtros e a navegação do organograma. |
| Sincronização | PeopleFlow consulta alterações periodicamente (ex.: a cada hora) e faz uma conciliação completa diária para corrigir qualquer perda. Opcional: o ERP avisa o PeopleFlow a cada alteração. |
| Regras | Somente leitura; nunca exclui registros — centro de custo desativado vem como INATIVO; código nunca é reaproveitado para outro centro de custo. |
| Segurança e rastreio | Acesso autenticado por credencial de sistema; registro de cada sincronização (quantidade recebida, alterações, falhas) visível ao administrador. |

### 7.2 IA no perfil da vaga — modelo e regras [PROPOSTA]

| Item | Proposta |
|---|---|
| Modelo padrão | Claude Sonnet 5 (API Anthropic): bom equilíbrio entre qualidade de texto, raciocínio sobre requisitos e custo por uso — adequado a uma tarefa de redação estruturada feita algumas vezes por semana. |
| Alternativas | Claude Opus 5.5 para cargos de liderança ou perfis complexos, quando o RH quiser uma análise mais profunda (custo maior por uso). Claude Haiku 4.5 apenas para tarefas curtas e repetitivas (ex.: padronizar títulos de vagas). |
| Troca de modelo | O nome do modelo fica em parâmetro de configuração (funcionalidade 36), para trocar de versão sem alterar código. |
| O que a IA recebe | Somente dados da vaga: cargo, centro de custo, atividades, requisitos informados pelo gestor, descrição do cargo e faixa da política salarial (funcionalidade 02). Nunca dados de candidatos ou colaboradores. |
| O que a IA devolve | Rascunho de descrição, requisitos obrigatórios e desejáveis, competências, atividades e perguntas de triagem. |
| Controle humano | Todo texto gerado é rascunho: RH revisa e aprova antes de publicar na intranet ou enviar ao Pandapé. Registrar o que foi gerado e o que foi alterado. |
| Cuidados | Instruções fixas para evitar requisitos discriminatórios (idade, gênero, estado civil, aparência etc.) e para respeitar a estrutura de cargos da casa. Confirmar nos termos comerciais da Anthropic as regras de uso e retenção dos dados enviados pela API. |

## 8. Dependências entre funcionalidades

- O cadastro de colaboradores (39) e o importador (40) vêm primeiro: organograma (01), férias (04), ponto (05), presença (06) e painel (30) dependem de existir o colaborador no sistema. A checagem eSocial (41) depende do cadastro (39).
- Perfis (35), auditoria (37) e grids (38) são pré-requisito de todas as telas, inclusive do cadastro.
- O organograma (01) é estruturado pela cópia dos centros de custo (03) e ocupado por admissão (12), PJ (19) e terceiros (18); demissões (16) devolvem a posição como vaga.
- Vagas (10) só existem com headcount aprovado e ficam ligadas a uma posição do organograma (01).
- A Central de Interações (32) depende do organograma (01) para achar o superior imediato e dos perfis (35); atende todos os fluxos de aprovação, pelo adaptador provisório até a Central única existir (D40).
- Gestão de ativos (15) gera o checklist da admissão (12) e bloqueia a finalização das demissões (16).
- Frequência e ponto (05) e presença física (06) dependem do organograma (01) para achar o gestor direto e dos eventos do P2P; alimentam benefícios (08), férias (04) e o painel do gestor (30). Demissões (16) acionam o bloqueio no P2P.
- O relatório de VA, refeição e VT × presença (08), antecipado para a Onda 2, depende da descrição da regra (D5) e da frequência e ponto (05).
- Canal de ética (23) pode originar sanções (22). Treinamentos (26) entram no onboarding da admissão (12).
- Pagamentos e reembolsos (20) usam a cópia dos centros de custo (03) e os cadastros de PJ (19).
- Painel do gestor (30) e people analytics (31) consomem os demais módulos sem digitação duplicada.
- LGPD (24) é transversal: o aceite existe em todo formulário externo (12, 13, 17, 18, 19).
- O vínculo do gestor (42) vem antes de tudo o que depende de gestor e hierarquia: formulário da emenda (45), aprovador padrão da Central (32), painel do gestor (30) e árvore gráfica (01). Sem ele, o PeopleFlow tem a estrutura e as pessoas, mas não sabe quem é o gestor de cada uma.
- A procuração (47) acompanha a Central (32): sem ela, a aprovação fica parada quando o gestor está ausente.
- As etiquetas de regime (46) vêm antes dos filtros de relatórios e consultas (08, 30, 39) e do organograma (01).
- O calendário (43) e os tipos de efeito (44) vêm antes da emenda (45). A emenda alimenta o ponto (05), as férias (04) e o relatório de VA/VT (08).

## 9. Requisitos de plataforma

| ID | Requisito | Descrição |
|---|---|---|
| P1 | Tecnologia | [DEF 06/10] Sistema separado do Vértice e do ImobGest. Front-end em JavaScript puro (sem framework) com CSS; back-end em JavaScript no servidor (Node.js — [EM ABERTO] confirmar na tarefa 0.1 do backlog); banco MySQL. Reaproveita a biblioteca de componentes do ImobGest. O Vértice continua em C# / Blazor. Regras de negócio sempre no servidor. Padrão único para o back-end e o banco; exceção só por decisão registrada. |
| P2 | Acesso pelo celular | [DEF] Versão web adaptada ao celular, sem app a instalar, para as telas do colaborador e do gestor (férias, Meu Perfil, comunicados, aprovações, presentes agora). Motivo: a maior parte do quadro é operacional e não trabalha diante de um computador. Mantido como requisito desde a entrega 1.0; homologação com teste de campo na Ceagesp e na Anhanguera, em celulares comuns e rede móvel. |
| P3 | Perfil do colaborador como núcleo | Cadastro central (39) ao qual todas as funcionalidades se ligam (histórico de sanções, treinamentos, ativos, feedback, avaliações). |
| P4 | Segurança e LGPD | Autenticação única, autorização por perfil (35) em toda ação, trilha de auditoria (37), acesso restrito a dados sensíveis (atestados, background check, denúncias, salário do S-1200). Do P2P vem apenas o evento de acesso, nunca o dado biométrico. Segurança vale desde a Onda 1. [DEF 14/10] Como o teste de 04/11 usa dados reais, o mínimo de LGPD entra na Onda 1 (base legal, perfis com sigilo e trilha de auditoria); o restante da LGPD fica nas Ondas 2 e 3. |
| P5 | Integrações por contrato estável | Toda integração usa API com contrato documentado e registro de cada sincronização, para que a troca de um sistema de origem não obrigue a refazer o PeopleFlow. Integração com o Vértice sempre por API, nunca por gravação direta no banco. |
| P6 | Construção e definição de pronto | [DEF 06/10] Equipe interna de desenvolvimento com apoio de IA, em entregas pequenas e utilizáveis pelos pilotos. Regras na Seção 9.2. |

### 9.1 Aprovações (funcionalidades 32 e 33)

Todas as aprovações do PeopleFlow passam por um único motor, com a mesma experiência do Vértice e do ImobGest — o colaborador e o gestor aprendem uma vez e usam igual em todos os sistemas da casa. No curto prazo o PeopleFlow publica os itens na Central existente (modelo 1B). No destino, a Central será uma página única para Vértice, ImobGest, PeopleFlow e outros (modelo 1C), com API a construir por um time ainda não definido (D40). Para o PeopleFlow não ficar parado esperando essa API, as aprovações nascem atrás de um adaptador interno, que começa com uma fila simples e aviso por e-mail e é trocado pela Central quando ela estiver pronta. Regra de 14/10/2026: nenhuma aprovação do PeopleFlow tem tela própria fora da Central de Interações. Vale também para a emenda de feriados (45). [DEF]

| Item | Regra |
|---|---|
| Matriz de aprovadores | Cadastro parametrizável por processo (tipo de solicitação) × centro de custo × faixa de valor, com a ordem de aprovação. Sem depender de desenvolvimento para mudar quem aprova. |
| Aprovador padrão | Quando a matriz não definir outro, o primeiro aprovador é o superior imediato, buscado no organograma. |
| Alçadas por valor | Processos com valor (reembolsos, pagamento de PJ, aumento de quadro) sobem de alçada conforme a faixa: aprovação rápida, em cadeia ou estendida até a Diretoria. |
| Ações | Aprovar; Questionar (pergunta a qualquer usuário, com anexo, sem tirar o item da fila); Revisar (volta ao solicitante e reinicia o ciclo); Reprovar (motivo obrigatório, escolhe para quem volta e quais aprovações são desfeitas, ou encerra). |
| Automatismos | Aprovação automática do solicitante que também é aprovador; avanço automático de etapa quando o último aprovador aprova; criação automática da próxima ação (ex.: enviar para assinatura no DocuSign). |
| Prazos | Prazo de resposta por etapa, com lembrete e escalonamento ao nível acima quando vencido — ponto que ainda falta na Central atual e que o PeopleFlow já deve nascer com. |
| Visual da fila | Padrão da casa: pendente, visto, aprovado e devolvido por cor da linha; clique leva direto ao documento. |
| Auditoria | Toda ação registrada com usuário, data e hora: aprovação, aprovação automática, procuração, questionamento, resposta, revisão e reprovação. |

Fluxos de aprovação do PeopleFlow (aprovadores padrão; ajustáveis na matriz):

| Processo | Sequência | Origem |
|---|---|---|
| Alteração de dados (Meu Perfil) | RH aprova → DP valida e lança (dupla checagem) | IVONILDA + DEF |
| Benefícios e uniforme | RH aprova → DP processa / Almoxarifado entrega | IVONILDA |
| Férias e afastamentos | Gestor (folga abonada) ou RH → DP; férias só com saldo | IVONILDA + DEF |
| Justificativa de ponto (P2P × ponto) | Gestor direto justifica → RH valida | DEF |
| Emenda de feriados | RH abre a campanha → gestor preenche e envia → RH → Diretor; cadeia ajustável na matriz por Local e Atividade; aprovação dentro da Central | AAV + DEF |
| Nova posição / posição ímpar | Gestor solicita → RH → Diretoria | IVONILDA |
| Abertura de vaga (headcount) | Gestor → RH → Diretoria, conforme alçada | IVONILDA + AAV |
| Perfil da vaga com IA | RH revisa e aprova antes de publicar | DEF |
| Admissão e background check | DP valida documentos; RH emite parecer quando há pendência | IVONILDA |
| Empresas terceiras | RH → Jurídico → DP | IVONILDA |
| Funcionários terceiros e PJ | RH → DP | IVONILDA |
| Pagamentos de PJ e reembolsos | Gestor → Financeiro, com alçada por valor; liquidação no Vértice, por API | DEF (D23, D42) |
| Sanções | RH avalia → DP elabora → gestor aplica → RH finaliza e aprova o feedback de 15 dias | IVONILDA |
| Demissões | Gestor → RH → DP; TI e Facilities confirmam o checklist | IVONILDA |
| Feedback entre colegas | Moderação do RH | DEF |
| Avaliação de desempenho | Calibração gestor + RH | IVONILDA |
| Canal de Ética | Comitê de ética decide encaminhamento | IVONILDA |

### 9.2 Forma de construção e definição de pronto (P6)

| Item | Regra |
|---|---|
| Quem constrói | [DEF] Equipe interna de desenvolvimento, com apoio de IA, em vez de contratar desenvolvedores externos. Bruno é o desenvolvedor, com apoio da Priscila (que também atua no C# do Vértice). A Alessandra faz a API de centros de custo no Vértice; a equipe do P2P (Jefferson) faz a API de eventos. [EM ABERTO] dedicação de cada um. |
| Como entrega | [DEF] Em partes pequenas, cada uma utilizável pelo time de RH e DP desde o começo. As tarefas dependentes e precedentes foram desenhadas com esse critério: o que vem antes libera uso real do que vem depois, em vez de esperar a fase inteira. A Fase 1 tem cronograma por ondas (Seção 12.3). |
| Pilotos | [DEF] Ivonilda (RH) e Meire (DP), com as suas equipes, homologam cada entrega e depois replicam para o restante da área. O AAV valida só a estrutura da entrega 1.1 (09/11, na Onda 1). |
| Definição de pronto | [PROPOSTA] Uma tarefa só termina quando: (1) o critério de aceite foi escrito antes; (2) a regra de negócio tem teste automatizado; (3) outro desenvolvedor, que não escreveu o código, revisou; (4) o piloto homologou em ambiente de teste com dados reais; (5) só então vai para produção. |
| Marcos | [PROPOSTA] Marco = entrega aceita e em uso pelo piloto, não código pronto. M0 = 1.0 (fundação e cadastro); M1 = 1.1 (estrutura e aprovações); M2 = 1.2 (férias e ponto); M3 = 1.3 (presença e painel). Dependências externas tratadas como marcos próprios: API de centros de custo (D26), Central única (D40), API de eventos do P2P (D27) e documentação do ControlID (D28). |
| Horas dos pilotos | [PROPOSTA] Reservar de 4 a 6 horas por semana de cada piloto enquanto houver marco ativo (Seção 12.1). Sem esse tempo, nenhum marco chega a "em uso". |
| Gestão | Backlog no ClickUp (Space, pasta e lista PEOPLE FLOW), tarefas com prioridade; responsáveis apenas os desenvolvedores e o Antonio Tadeu. Aberto somente depois da validação do documento de backlog pelo time. |

## 10. Decisões

> Situação em 14/10/2026. Em aberto: D3, D5 (descrição), D7, D9, D26 (contrato e prazos), D27 (contrato), D28, D29, D32, D40, D46 (confirmação do desenvolvimento), D48 (demais áreas), D49 (canal de divulgação), D50 (regras da procuração), D53 (serviço de e-mail do TI), D55 (valores das faixas) e D52 (retenção dos dados da IA, C9); D24 adiada. D26 bloqueia a cópia dos centros de custo (Onda 1, teste do time da Ivonilda em 05/11), D28 o importador de ponto definitivo (Onda 2, início em 11/11), D27 a presença física (Onda 3, início em 10/12), D5 o relatório de VA/VT/refeição (Onda 2) e D40 a Central única (mitigado pelo adaptador provisório).

| ID | Tema | Decisão / situação | Status |
|---|---|---|---|
| D1 | Fonte de ponto | Exportação em TXT ou API, conforme o sistema de ponto adotado (não só Alterdata). P2P como alerta antecipado. | Definido |
| D2 | Integração Alterdata | Não há integração — é impossível. Lançamentos manuais pelo DP. Em 06/10 ficou esclarecido que também não existe integração nativa para admissão e desligamento: o ponto de checagem é o XML do eSocial (D39). | Definido |
| D3 | Média de mercado | Em estudo: Catho ou Salários.com. Campo preenchido manualmente até lá; não trava a entrega 1.1. O cronograma do desenvolvimento lista a decisão como exigida até a Onda 1: alinhar com o Bruno se ela realmente bloqueia. | Em aberto |
| D4 | Centro de custo e gestor | Estrutura pela cópia do cadastro de centros de custo do ERP (Seção 5.2). | Definido |
| D5 | Regra de VA e refeição | A regra já existe e precisa ser descrita (quando não paga VA; refeição × presença; VT × presença; exceções). Ivonilda (RH) descreve e o time da Meire (DP) revisa, porque o DP executa a regra; confirmar restrições de convenção coletiva e política de benefícios. Prazo proposto: 30/10. Bloqueia o relatório de VA/VT/refeição da Onda 2 (D41). | Em aberto (descrição) |
| D6 | Regras de férias | Parametrizáveis, em cadastro de regras com status ativa/inativa; solicitação só com saldo; limite de dias acumulados; alerta de dias pendentes. | Definido |
| D7 | Background check | Cargos, tipo de pesquisa, fornecedor e SLA. | Em aberto |
| D8 | Assinatura eletrônica | API DocuSign. | Definido |
| D9 | Elegibilidade de benefícios | Será incluída após o fechamento da política de benefícios. | Em aberto |
| D10 | Alteração de dados | Qualquer alteração exige dupla checagem e aprovação. | Definido |
| D11 | Sanções concorrentes | Apenas sinalizar. | Definido |
| D12 | Lembretes de audiência | Parametrizáveis. | Definido |
| D13 | Documentos admissionais | Lista parametrizável e personalizada por cargo. | Definido |
| D14 | Vagas | Candidatos internos (intranet, cadastro manual, banco do site) e externos (Pandapé). | Definido |
| D15 | Feedback entre colegas | Com moderação do RH. | Definido |
| D16 | Painel | Tempo real; gestor vê toda a hierarquia abaixo. | Definido |
| D17 | Avaliação de desempenho | De acordo; escala e competências definidas pelo RH. | Definido |
| D18 | Clima / eNPS | De acordo; periodicidade e mínimo de respostas definidos pelo RH. | Definido |
| D19 | Canal de Ética | De acordo; comitê e sigilo conforme descrito. | Definido |
| D20 | Organograma geral | Visível a todos; detalhe conforme nível do perfil (D25). | Definido |
| D21 | Pandapé | Contratação confirmada; integração via API (documentação a receber). | Definido |
| D22 | Trabalho externo | Painel respeita a privacidade. | Definido |
| D23 | Pagamentos e reembolsos | Entram no escopo (funcionalidade 20), com liquidação no ERP. Detalhe da integração na D42. | Definido |
| D24 | De-para da folha | Adiado: é definição de cadastro, não de estrutura; não impacta agora. A carga inicial (40) traz o dado como está no Alterdata. | Adiado |
| D25 | Sigilo de cargos e salários | Nível de sigilo atribuído ao perfil de usuário; o perfil determina o que pode ser visto. | Definido |
| D26 | API de centros de custo | [Revisada em 09/10] ERP é o dono; API sem planilha; **desenvolvida no Vértice pela Alessandra** (antes: equipe do Ativa 1.0). Prazos propostos: contrato (Seção 7.1) em 16/10; endpoint em homologação e testado em 23/10. O cadastro completo está sendo concluído no Vértice para essa data. "Contrato ERP" no cronograma do desenvolvimento é este contrato. Falta: Alessandra confirmar os prazos e o cadastro estar completo (697 códigos, 473 ativos). | Em aberto (prazos a confirmar) |
| D27 | API do P2P | Equipe do P2P desenvolve (definido em 06/10); Jefferson é o responsável. Prazos propostos: contrato em 13/11; endpoint em homologação com eventos de teste em 04/12. Falta: contrato; eventos expostos (pessoa, ponto de acesso, data/hora, entrada ou saída — nunca dado biométrico); latência do online; operação de bloqueio de acesso no desligamento; regra de registro incompleto. | Em aberto (contrato) |
| D28 | Sistema de ponto | Hoje FLIT; ControlID em implantação. O importador mira o layout AEJ da Portaria MTP 671/2021, com o FLIT como ponte (PDF → IA → CSV, com prévia e validação). [Revisada em 09/10] O layout do ControlID passa a ser levantado: Fabiano (DP) entrega a documentação de integração até 30/10 e os arquivos de exemplo, inclusive o atual do FLIT, até 06/11; Tadeu decide ControlID × FLIT até 06/11 (sem decisão, a Onda 2 fica só com FLIT). | Em aberto (decisão até 06/11) |
| D29 | Matriz de aprovadores | Validar a Seção 9.1 (aprovadores e faixas de valor por processo e centro de custo). A forma de compartilhar a Central passou para a D40. | Em aberto |
| D30 | Tecnologia | [Revisada em 06/10] JavaScript puro no front-end, JavaScript no servidor e MySQL, reaproveitando os componentes do ImobGest; sistema separado do Vértice, que segue em Blazor. Supera a decisão de 05/10 (Blazor com MySQL), cujo argumento era evitar uma segunda tecnologia: a casa já mantém o ImobGest em JavaScript e o time e a Central pronta estão nessa base. Pendente: confirmar Node.js no back-end. | Definido (back-end a confirmar) |
| D31 | Acesso pelo celular | Versão web adaptada ao celular; app nativo não previsto. Mantido como requisito. | Definido |
| D32 | NR-1 — riscos psicossociais | Fiscalização em vigor desde 26/05/2026. Definir se o tema fica com o PeopleFlow (antecipando a pesquisa de clima, 27) ou com a Segurança do Trabalho. | Em aberto |
| D33 | Ordem de entrega | Projeto em 3 fases e 10 entregas em produção; a Fase 1 começa pela fundação e cadastro (1.0) e segue por estrutura e aprovações (1.1), férias e ponto (1.2) e presença e painel (1.3). Em 09/10 a Fase 1 foi organizada em 3 ondas (D43). Ordem da Fase 2 revisável ao fim da Fase 1. | Definido (a validar com o AAV) |
| D34 | Aprovações na primeira entrega | Central de Interações (32) e procuração (33) entram na entrega 1.1, pelo adaptador provisório se a Central única ainda não existir. | Definido |
| D35 | Custo-hora de referência | R$ 122,33 por hora, valor do contrato atual de desenvolvimento do Vértice. Referência histórica da v2.0: não se aplica à equipe interna, cujo custo ainda precisa ser apurado. | Superado |
| D36 | Forma de construção | Equipe interna com apoio de IA, em vez de desenvolvedores externos, entregando em partes utilizáveis pelos pilotos (Seção 9.2). [Atualizada em 09/10] Bruno (desenvolvedor), com apoio da Priscila. Dedicação de cada um: a confirmar. | Definido (dedicação a confirmar) |
| D37 | Pilotos e marcos | Pilotos: Ivonilda (RH) e Meire (DP), com as suas equipes. Marco = entrega aceita e em uso pelo piloto. Horas dos pilotos a validar com as duas. | Definido (horas a validar) |
| D38 | Cadastro e carga inicial | Os 493 colaboradores entram por relatórios do Alterdata (PDF → IA → CSV) e importador com prévia, validação e conferência do DP antes de gravar. Admissões e desligamentos passam a ser mantidos no PeopleFlow. Ferramenta de IA e regra de retenção dos dados: a registrar (Seção 11). | Definido |
| D39 | Checagem eSocial | XML S-2200, S-2299 e S-1200 baixados do portal do eSocial pelo DP, depois do envio feito pelo Alterdata, e importados no PeopleFlow para apontar divergências com o cadastro. Detecta depois do evento. Salário do S-1200 só para o perfil DP. A rotina de download já existe no DP. | Definido |
| D40 | Central de Interações única | Hoje o PeopleFlow publica na Central existente (1B); depois, uma página única para Vértice, ImobGest, PeopleFlow e outros (1C). A API será construída por um time ainda não definido; o dono da decisão é o Antonio Tadeu. Até lá, adaptador provisório no PeopleFlow. | Em aberto (time a definir) |
| D41 | Relatório VA/VT/refeição na Fase 1 | [09/10/2026] O relatório de VA, refeição e VT × presença foi antecipado, de propósito, para a Onda 2 da Fase 1 (entrega 1.2); antes estava na 2.3 (Fase 2). Confirmado pelo Bruno. Depende da descrição da regra (D5). O restante de Benefícios (08) segue na 2.3. | Definido |
| D42 | Integração financeira do módulo C | [09/10/2026] Pagamentos de PJ, reembolsos e rateio por centro de custo (20): o **Vértice recebe a liquidação, por API** (não por gravação direta no banco; não negociável). Contrato com a Priscila, que também atua no C# do Vértice. Item da Fase 2, sem prazo na Fase 1. | Definido (contrato a escrever na Fase 2) |
| D43 | Cronograma e regras de teste da Fase 1 | [09/10/2026] Três ondas, de 13/10/2026 a 26/01/2027. Os testes por time mantêm as datas do cronograma de 08/10 (Meire, depois Ivonilda, depois gestores e AAV); depois do último teste de cada onda há 2 dias úteis de correção e reteste; os aceites passam a 12/11, 10/12 e 26/01 (aceitos pelo Bruno e pela Priscila em 09/10/2026). O pacote de cada onda não muda. O dia 25/01 é feriado municipal na capital: se valer para a equipe, o aceite final vai para 27/01. Detalhe na Seção 12.3. | Definido (aceito pelo desenvolvimento em 09/10) |
| D44 | UX, segurança, LGPD, treinamento e virada para produção | [09/10/2026] Considerados dentro do desenvolvimento, sem item próprio no cronograma. Segurança vale desde a Onda 1 e LGPD nas Ondas 2 e 3. [Atualizado em 14/10 (D56): o mínimo de LGPD entra na Onda 1.] Mantido assim, ciente o Tadeu, com alerta: o cronograma do desenvolvimento exige o treinamento dos pilotos para declarar 100% entregue, e não há data para ele. | Definido (com alerta) |
| D45 | Emenda de feriados, calendário e efeitos | [14/10/2026] A emenda de feriados (45), pedida pelo AAV, entra na Fase 1. O calendário de feriados e dias emendados (43) e os tipos de efeito (44) são cadastros parametrizáveis pelo RH, sem valores fixos no sistema. As aprovações da emenda acontecem dentro da Central de Interações (32), sem tela própria. Detalhe na Seção 6. | Definido |
| D46 | Emenda na Onda 1 | [14/10/2026] Tadeu decidiu incluir as funcionalidades 42 a 48 e o organograma gráfico (01) na Onda 1, consumindo parte da margem de 20% a 30% do cronograma do desenvolvimento, sem mover os aceites (12/11, 10/12 e 26/01). Risco registrado na Seção 11. Falta Bruno e Priscila confirmarem que cabe, com estimativa de horas, e como ficam os testes de 04/11, 05/11 e 09/11. | Definido (confirmação do desenvolvimento em aberto) |
| D47 | Organograma gráfico em cascata | [14/10/2026] Árvore gráfica com expandir e retrair; nome da presidência até a liderança; abaixo, função/cargo e quantidade; toda caixa abre os dados do colaborador (Seção 6.1). Cor da caixa por nível. Etiqueta (tag) de regime quando o regime não for CLT: cadastro do RH (46), usada como filtro em relatórios, consultas e na própria árvore. O nível de corte da liderança é configuração do sistema (valor inicial sugerido: até coordenador). | Definido |
| D48 | Vínculo das pessoas à estrutura | [14/10/2026] As pessoas vêm da folha (o número varia), com centro de custo, empresa, departamento e turno. O que falta é o gestor de cada centro de custo/departamento, atribuição da Ivonilda (RH), no PeopleFlow, na entrega 1.1. Prazo: uma área piloto até 04/11, véspera do teste da Ivonilda. Em aberto: o prazo das demais áreas. | Definido (demais áreas em aberto) |
| D49 | Divulgação do resumo da emenda | Canal: grupo de WhatsApp da liderança, página da intranet (prós e contras a discutir, segundo o AAV), ou envio por WhatsApp e e-mail aos gestores. | Em aberto |
| D50 | Gestor único e procuração | [14/10/2026] Cada centro de custo/departamento tem sempre um, e somente um, gestor atribuído. Na ausência dele há atribuição temporária (procuração), no conceito da concessão de procuração do Vértice e da Central de Interações (47, Seção 6.5). Em aberto: as regras exatas (escopo, quem concede, vigência), a conferir com o desenvolvimento e com o modelo do Vértice. | Definido (regras em aberto) |
| D51 | Aprovação das alterações | [14/10/2026] Dupla checagem em toda alteração de dado. Alterações do DP: o gestor aprova o que é da gestão (desligamento, cargo, centro de custo) e o RH aprova o resto. Carga inicial: a Meire gera e a Ivonilda aprova, e o contrário também (Seção 6.9). | Definido |
| D52 | Carga inicial: conferência | [14/10/2026] PDF do Alterdata convertido por IA; tudo ou nada; aprovação do arquivo inteiro; conferência automática em 100% e conferência humana em 20% (todas corretas, senão confere todas); registro de quem conferiu e aprovou (Seção 6.8). O DP gera o arquivo; o sistema lê Excel direto. | Definido |
| D53 | Acesso e senha | [14/10/2026] O TI cria o login; usuário é o e-mail corporativo; e-mail com link e senha provisória; troca no primeiro acesso; "esqueci a senha"; senha forte; troca a cada 90 dias (política interna). Até 25 usuários: DP, RH, diretoria e gestores. O serviço de e-mail do TI é requisito a desenvolver (Seção 6.6). | Definido (serviço de e-mail em aberto) |
| D54 | Grupos de usuários e sigilo salarial | [14/10/2026] Grupos de usuários são cadastro; "ver salário" é permissão própria dada a grupos; o administrador não vê salário por padrão; membros iniciais definidos pelo Tadeu antes de 04/11 (funcionalidade 35, Seção 6.7). | Definido |
| D55 | Salário do eSocial e chave | [14/10/2026] Compara-se só o salário base do S-1200 com faixas salariais de referência por percentil, em cadastro (48). A chave de ligação é CPF mais código da empresa, e o CPF é guardado no cadastro. Em aberto: os valores iniciais das faixas. | Definido (valores das faixas em aberto) |
| D56 | LGPD na Onda 1 e encarregado | [14/10/2026] O mínimo de LGPD (base legal, perfis com sigilo e trilha de auditoria) entra na Onda 1, porque o teste de 04/11 usa dados reais. O representante legal da LGPD (encarregado formal) é o Antonio Tadeu, que também aprova o uso da IA na carga. O acúmulo de papéis é mantido por decisão dele, risco aceito. | Definido |
| D57 | Onda 1 e teste de 04/11 | [14/10/2026] A Onda 1 inclui as entregas 1.0 e 1.1. O teste do time da Meire é em 04/11, com dados reais, depois de resolvidas as decisões D51 a D56. | Definido |
| D58 | Perfil Gestor de área | [14/10/2026] Perfil próprio, separado do ADMIN, com visão de TI/Projetos, DP e, temporariamente, RH (implementação e validação); entra no grupo de salário por inclusão explícita; não administra o sistema; sua inclusão é aprovada por outra pessoa (Seção 6.7, S7 a S9). | Definido; aprovador (AAV) e data de revisão em proposta |

## 11. Pontos de atenção

- Estimativa superada: horas, investimento e prazo da v2.0 não valem mais (Seção 12.2). A apresentação de validação ao AAV usou esses números e a comparação com o mercado; precisa ser atualizada antes de ser reapresentada, inclusive o slide de "o que entra e do que depende" da Fase 1, que ainda mostra a API de centros de custo na equipe do Ativa 1.0, as funcionalidades 35 a 38 na entrega 1.1 e a Central cedida pelo Vértice.
- Equipe interna não é custo zero: o desenvolvimento deixa de ser pago a terceiros, mas consome horas dos desenvolvedores, que hoje atendem outras demandas (a Priscila também atua no C# do Vértice). Sem dedicação definida (D36), o custo interno precisa ser apurado para a comparação com a Seção Anexo ser honesta.
- Central de Interações única (D40): é o item de maior risco do projeto. Atende três sistemas com prazos diferentes e não tem time nem dono técnico. O adaptador provisório protege o PeopleFlow, mas a decisão de quem constrói precisa sair antes da entrega 1.1.
- Treinamento dos pilotos e virada para produção sem item no cronograma (D44): o aceite final de 26/01 fica sem critério de pronto verificável. É risco aceito, registrado como alerta.
- Correção sobreposta à construção: a janela de 2 dias úteis de correção de cada onda coincide com o início da seguinte (Onda 1 aceita em 12/11, com a Onda 2 começando em 11/11; Onda 2 aceita em 10/12, com a Onda 3 começando em 10/12). O mesmo desenvolvedor corrige e constrói ao mesmo tempo; os 2 dias não são folga total.
- Cadastro de centros de custo no Vértice (D26): o endpoint de 23/10 não tem o que servir se o cadastro (697 códigos, 473 ativos) não estiver completo. "Em conclusão" não é "pronto": a Alessandra precisa confirmar.
- Ponto de checagem eSocial: o XML chega depois que o DP já lançou o evento na folha; a checagem detecta divergência, não impede. Dados do S-1200 são salariais e ficam restritos ao perfil DP. Como a admissão e o desligamento são digitados duas vezes (PeopleFlow e Alterdata), recomenda-se medir as horas mensais do DP nesse lançamento, para avaliar uma integração futura.
- Carga inicial por IA: os relatórios do Alterdata em PDF têm dado pessoal e salarial. Antes da carga, registrar a ferramenta de IA (Claude), o responsável pela aprovação do uso (Antonio Tadeu) e a regra de retenção (LGPD). A IA pode errar um dígito sem avisar; por isso a conferência humana de 20% das linhas, com tolerância zero, e o registro de quem conferiu e aprovou são obrigatórios antes de gravar (Seção 6.8). A carga continua sendo conferida e aprovada por duas pessoas diferentes.
- Ponto por arquivo: preferir o AEJ (Arquivo Eletrônico de Jornada) da Portaria MTP 671/2021, layout padronizado por norma. A conversão PDF → IA → CSV do FLIT serve de ponte; como rotina recorrente (fechamento semanal) vira ponto único de falha, e o ControlID, quando implantado, deve exportar o arquivo padrão.
- Horas dos pilotos: Ivonilda e Meire precisam de tempo reservado para homologar, assim como as suas equipes. Estimativa preliminar de ordem de grandeza (Seção 12.1), a validar com as duas. A Meire é o gargalo provável, na carga inicial (1.0) e nos saldos de férias e ponto (1.2).
- Dados do P2P e LGPD: a face é dado biométrico sensível. A integração traz só o evento de acesso, e o aviso de privacidade deve citar o uso dos registros pelo PeopleFlow. No cronograma original, a LGPD só entraria nas Ondas 2 e 3, e a Onda 1 já carrega os colaboradores e os salários: por isso o mínimo (base legal, perfis com sigilo e trilha de auditoria) entra na Onda 1 (D56).
- IA no perfil da vaga: texto gerado sempre revisado pelo RH; nenhum dado pessoal enviado ao modelo.
- Background check: pela tese do TST (IRR Tema 1), exigir antecedentes criminais só é legítimo quando previsto em lei, pela natureza do cargo ou por fidúcia especial. A regra por cargo passa pelo Jurídico antes do desenvolvimento (D7).
- NR-1: a gestão de riscos psicossociais está em fiscalização desde 26/05/2026; sem responsável definido (D32), o tema fica descoberto.
- Acesso pelo celular: só cumpre o objetivo se homologado em campo, com usuários da operação.
- Dependências de outras equipes: API de centros de custo (Vértice, Alessandra), API do P2P (Jefferson), documentação do ControlID (Fabiano, DP), integração financeira (Priscila, Fase 2) e API da Central única (time a definir). Os prazos de Alessandra, Jefferson e Fabiano são propostas ainda não confirmadas por eles.
- Onda 1 mais pesada (D46): a margem de 20% a 30% foi informada pelo Bruno como proteção do cronograma. Usá-la na Onda 1 deixa o primeiro aceite (12/11) sem folga, justamente na onda que já depende da Alessandra (23/10), da Central de Interações (D40) e da carga dos 493. Se qualquer um desses atrasar, o aceite de 12/11 se move ou algo sai do pacote. As horas do desenvolvimento para os itens novos ainda não foram estimadas.
- Responsáveis das demais áreas sem prazo (D48): o dono é a Ivonilda e o piloto vai até 04/11, mas, sem data para as demais áreas, o formulário da emenda, o aprovador padrão, o painel e a árvore ficam sem gestor. É trabalho do RH, não do desenvolvimento, e compete com a carga inicial e com os testes de 04/11 e 05/11. A folha traz centro de custo, empresa, departamento e turno; o relatório usado na carga precisa incluir esses campos. Gestor único (D50): se um centro de custo reúne turnos com chefias diferentes, um gestor só pode não refletir a operação. A procuração (47) cobre ausência, não chefia de turno. Uma procuração esquecida abre acesso indevido: por isso exige vigência e trilha de auditoria.
- Emenda e Central (D40): a emenda depende da Central de Interações e roda pelo adaptador provisório até a Central única existir.
- Efeito da emenda: os tipos (44) são cadastro, mas os valores iniciais têm consequência trabalhista (banco de horas, acordo coletivo, desconto de férias). O Jurídico valida antes do primeiro uso.
- Divulgação (D49): o resumo lista nomes de quem folga. Um grupo de WhatsApp é um canal fora do controle do sistema e sem trilha de auditoria; avaliar com o AAV os prós e contras e a LGPD antes de escolher.
- Acúmulo de papéis (D56): o Tadeu é o encarregado da LGPD, aprova o uso da IA na carga e é o patrocinador do projeto. O papel do encarregado tem regras de conflito de interesse (Res. CD/ANPD 18/2024). Decisão do Tadeu em 14/10: o acúmulo de papéis é mantido, sem consulta ao Jurídico por ora; o risco fica registrado e aceito. Mitigação: a conferência e a aprovação da carga ficam com a Meire e a Ivonilda, e todo acesso a salário fica na trilha de auditoria.
- Senha (L7): a troca a cada 90 dias com regras de composição é política interna da Serbom; o NIST SP 800-63B-4 recomenda contra rodízio periódico e regras de composição (prefere tamanho mínimo, lista de senhas bloqueadas e segundo fator). Decisão do Tadeu: manter. O segundo fator para quem vê salário ou exporta dados está como proposta (L9).
- Serviço de e-mail (D53): o PeopleFlow não envia e-mail hoje. O envio do link, da senha provisória e do "esqueci a senha" depende de um serviço de e-mail do TI e é requisito a desenvolver, com prazo antes de 04/11.
- Teste de 04/11 com dados reais (D57): exige o mínimo de LGPD, o serviço de e-mail, o grupo de salário com membros definidos, a carga conferida e os gestores da área piloto. Se um desses faltar, o teste cai para dados fictícios ou muda de data.
- Faixas salariais (F2): cargos com poucos ocupantes não têm percentil confiável; a faixa cai para o mínimo e o máximo da tabela de cargos.

## 12. Ordem de entrega

Cada entrega vai para produção quando termina; a seguinte não espera a fase inteira. Uma entrega só é marco quando está aceita e em uso pelos pilotos (Seção 9.2). A Fase 1 tem cronograma (Seção 12.3); as Fases 2 e 3 seguem sem datas.

| Entrega | Marco | Funcionalidades | Piloto | Depende de |
|---|---|---|---|---|
| 1.0 Fundação e cadastro de colaboradores | M0 | 35, 36, 37, 38, 39, 40, 41 · repositório, ambientes e instruções para a IA · carga inicial dos 493 | Time da Meire e time da Ivonilda | Definição da stack; relatórios do Alterdata (CSV) |
| 1.1 Estrutura e aprovações | M1 | 01 (gráfico), 02, 03, 32, 33, 42, 43, 44, 45, 46, 47, 48 · matriz de aprovadores | Time da Ivonilda (AAV valida a estrutura) | D26 (API de centros de custo no Vértice, Alessandra); D40 (Central única, com adaptador provisório); D29; D48 (prazo do vínculo dos gestores); D49 (canal de divulgação; não bloqueia o restante) |
| 1.2 Jornada: férias e ponto | M2 | 04, 05 · relatório de VA/VT/refeição (parte da 08, D41) | Time da Meire | Saldos de férias em planilha do DP; D28 (ponto); D5 (regra de VA) |
| 1.3 Presença e painel do gestor | M3 | 06, 07, 30 | Times da Meire e da Ivonilda | D27 (API do P2P, Jefferson) |
| 2.1 Ciclo do colaborador | — | 10, 11, 12, 13, 14, 15, 16, 34 | — | API do Pandapé; D7 |
| 2.2 Terceiros, PJ e pagamentos | — | 17, 18, 19, 20 | — | Integração financeira com o Vértice, por API (D42) |
| 2.3 Benefícios e uniforme | — | 08 (exceto o relatório de VA/VT/refeição), 09 | — | Política de benefícios (D9); DocuSign |
| 2.4 Jurídico, compliance e comunicação | — | 21, 22, 24, 29 | — | Nenhuma externa |
| 3.1 Ética, clima e reconhecimento | — | 23, 27, 28 | — | Fases anteriores estáveis; D32 |
| 3.2 Desempenho, treinamentos e analytics | — | 25, 26, 31 | — | Conteúdo dos treinamentos |

### 12.1 Horas dos pilotos na Fase 1 [PROPOSTA]

Ordem de grandeza por complexidade, a validar com Ivonilda e Meire. Não é compromisso delas.

| Piloto | Horas na Fase 1 | Ritmo | Onde pesa |
|---|---|---|---|
| Ivonilda (RH) | 60 a 95 h | 4 a 6 h por semana enquanto houver marco ativo | Estrutura, cargos e salários, matriz de aprovadores (1.1); gestores, etiquetas, calendário, tipos de efeito e emenda (1.1); regra de VA (D5) |
| Meire (DP) | 110 a 170 h | 4 a 6 h por semana enquanto houver marco ativo | Carga inicial e checagem eSocial (1.0); saldos de férias e ponto (1.2); revisão da regra de VA (D5) |

Na 1.1, as horas da Ivonilda e da Meire crescem com o vínculo dos gestores (42), o calendário e os tipos de efeito (43, 44) e a campanha da emenda (45). A faixa acima é da v2.2 e precisa ser reestimada com as duas.

### 12.2 Referência histórica: estimativa da v2.0 (superada)

Estimativa de 05/10/2026, feita para 4 desenvolvedores dedicados (560 h/mês), Blazor, custo-hora externo de R$ 122,33 e reuso de componentes do Vértice. Não considera as funcionalidades 39 a 41, a equipe interna nem o custo interno. Fica registrada só para consulta; não deve ser usada como prazo nem como orçamento.

| Fase | Horas (v2.0) | Investimento (v2.0) | Prazo (v2.0) |
|---|---|---|---|
| Fase 1 | 2.560 – 3.850 | R$ 313 – 471 mil | 4,5 a 7 meses |
| Fase 2 | 2.620 – 3.840 | R$ 321 – 470 mil | 4,5 a 7 meses |
| Fase 3 | 1.140 – 1.650 | R$ 139 – 202 mil | 2 a 3 meses |
| Projeto (38 funcionalidades) | 6.320 – 9.340 | R$ 773 mil – 1,14 mi | 11,5 a 16,5 meses |

Para ter dimensão do efeito da mudança de equipe: as mesmas horas da Fase 1 da v2.0 (2.560 a 3.850) com 2 desenvolvedores a 140 horas produtivas por mês cada (280 h/mês) levariam de 9 a 14 meses. É uma conta de comparação, não uma estimativa: supõe dedicação integral, produtividade igual à da v2.0 e fica de fora a fundação (1.0). O cronograma do desenvolvimento (Seção 12.3) prevê a Fase 1 em cerca de 3,5 meses; a diferença para a conta acima precisa ser entendida antes de o AAV comparar os dois números.

Premissas da v2.0 que continuam valendo: horas incluem 20% de testes integrados e 15% de validação; ficam fora licenças (Pandapé, DocuSign, IA, pesquisa salarial), infraestrutura, conteúdo de treinamentos, migração de dados e saneamento de cadastros; sustentação de cerca de 1 desenvolvedor por ano após a produção; precisão de ordem de grandeza (±30%).

### 12.3 Cronograma da Fase 1 (09/10/2026, atualizado em 14/10/2026)

Fase 1: 13/10/2026 a 26/01/2027, em 3 ondas, com aceite em 12/11, 10/12 e 26/01. Dias úteis: segunda a sexta, sem os feriados nacionais (12/10, 02/11, 20/11, 25/12 e 01/01). O desenvolvimento (Bruno) informou que o cronograma já embute margem de 20% a 30% e considera feriados e folgas de fim de ano.

| | Onda 1 | Onda 2 | Onda 3 |
|---|---|---|---|
| Período | 13/10 a 12/11 | 11/11 a 10/12 | 10/12 a 26/01 |
| Entregas | 1.0 e 1.1: base técnica, acessos e perfis; carga dos 493 colaboradores; checagem eSocial; centros de custo e posições; organograma; cargos e salários; matriz e fluxo inicial de aprovação; vínculo dos gestores aos centros de custo; organograma gráfico em cascata; calendário de feriados e dias emendados; tipos de efeito; emenda de feriados (campanha, formulário por gestor e aprovação na Central) | 1.2: regras e saldos de férias; solicitações e aprovações; calendário e alertas; importador FLIT/ControlID; faltas e batidas inconsistentes; relatório VA/VT/refeição (regra D5 aprovada) | 1.3: eventos do P2P e pontos de acesso; presença consolidada; divergência ponto × P2P; painel "presentes agora"; painel do gestor; revisão de integrações e segurança |
| Time da Meire (DP) | 04/11: carga, cadastro, auditoria e eSocial | 03/12: férias, saldos, importação de ponto e faltas | 18/01: conciliação, presenças e rotinas do DP |
| Time da Ivonilda (RH) | 05/11: estrutura, cargos, centros de custo, aprovadores, gestores por centro de custo, etiquetas de regime, calendário, tipos de efeito e campanha da emenda | 04/12: fluxo do RH, alertas e justificativas | 19/01: alertas, aprovações e regras do RH |
| Gestores e AAV | 09/11: organograma gráfico, primeira aprovação e formulário da emenda (o AAV valida a estrutura) | 07/12: solicitações e calendário de ausências | 21/01: painéis, presença e simulação de emergência (gestores e Segurança) |
| Correção e reteste | 10/11 e 11/11 | 08/12 e 09/12 | 22/01 e 25/01 |
| Aceite | 12/11 | 10/12 | 26/01 |

Regras de teste e correção:

1. Os testes mantêm as datas do cronograma de 08/10, um time por vez.
2. O time seguinte começa só com os erros do anterior registrados.
3. Depois do último teste de cada onda há 2 dias úteis de correção e reteste antes do aceite (no cronograma de 08/10 eram 0 ou 1). Por isso cada aceite avança 1 a 2 dias úteis: 10/11 → 12/11, 09/12 → 10/12 e 22/01 → 26/01.

O pacote de cada onda não muda, então a construção não perde dias; a folga é paga com o término da Fase 1, que vai de 22/01 para 26/01. As datas de aceite foram aceitas pelo Bruno e pela Priscila em 09/10/2026. O dia 25/01 é feriado municipal na capital: se valer para a equipe, o aceite final vai para 27/01.

**Mudança de 14/10/2026 (D46).** O pacote da Onda 1 passou a incluir o vínculo das pessoas à estrutura (42), o organograma gráfico em cascata (01), o calendário de feriados e dias emendados (43), os tipos de efeito (44), a emenda de feriados (45), as etiquetas de regime (46) e a procuração de gestor (47). Os aceites e as datas de teste não mudam por decisão do Tadeu. A construção extra consome parte da margem de 20% a 30% que o desenvolvimento informou, e Bruno e Priscila ainda não confirmaram. Motivo da decisão do Tadeu: o desenvolvimento precisa existir cedo para ser testado e validado, mesmo que o primeiro feriado emendável seja o Corpus Christi (27/05/2027, quinta). Se não couber sem mover os aceites, a decisão volta ao Tadeu: mover o aceite da Onda 1, tirar um item do pacote ou reforçar a equipe.

Dependências externas e responsáveis (prazos propostos, a confirmar por cada responsável):

| Demanda | Responsável | Prazo proposto | Necessária para |
|---|---|---|---|
| API de centros de custo do Vértice: contrato do endpoint e endpoint em homologação, testado; cadastro completo no Vértice | Alessandra | Contrato: 16/10. Endpoint testado: 23/10 | Onda 1: centros de custo e posições (teste do time da Ivonilda em 05/11) |
| API de eventos do P2P: contrato e endpoint em homologação com eventos de teste | Jefferson | Contrato: 13/11. Endpoint em homologação: 04/12 | Onda 3: presença e divergência ponto × P2P (início em 10/12) |
| Documentação de integração do ControlID e arquivo de exemplo do FLIT | Fabiano (DP), com cobrança do Tadeu | Documentação: 30/10. Arquivos de exemplo: 06/11 | Onda 2: importador de ponto (início em 11/11) |
| Decisão: adotar o ControlID ou manter só o FLIT no escopo da Onda 2 | Tadeu | 06/11 | Onda 2: escopo do importador |
| Descrição da regra de VA, refeição e VT (D5) | Ivonilda (RH) descreve; time da Meire (DP) revisa | 30/10 | Onda 2: relatório VA/VT/refeição |
| Gestor de cada centro de custo/departamento (42) | Ivonilda (RH), com o DP | Área piloto até 04/11; demais áreas em data a fixar | Onda 1: teste dos gestores (09/11), formulário da emenda e árvore gráfica |
| Valores iniciais do calendário de feriados e dos tipos de efeito (43, 44) | Ivonilda (RH), com o DP; validação do Jurídico | Proposta: 30/10 | Onda 1: teste do time da Ivonilda (05/11) |
| Carga inicial: conversão do PDF, conferência e aprovação (6.8) | Meire e Ivonilda (conferência cruzada); Tadeu aprova o uso da IA | Proposta: 30/10 | Onda 1: teste do time da Meire (04/11) |
| Serviço de e-mail do TI para o envio de link e senha (6.6) | TI | Proposta: 30/10 | Onda 1: login dos usuários |
| Membros do grupo "ver salário" (35) e valores iniciais das faixas salariais (48) | Tadeu (membros); RH com o DP (faixas) | Proposta: 30/10 | Onda 1: teste de 04/11 e checagem de salário do eSocial |
| Canal de divulgação do resumo da emenda (D49) | Tadeu, com o AAV | Proposta: antes do teste de 09/11 | Onda 1: fim do fluxo da emenda |
| Contrato da integração financeira do módulo C (por API, no Vértice) | Priscila | Fase 2 | Entrega 2.2 |

## 13. Fora do escopo desta versão

- Integração automática com o Alterdata (D2) e com o eSocial por API. A checagem do cadastro pelo XML do eSocial (41) é importação de arquivo baixado pelo DP. O eSocial não recebe batidas de ponto e não serve de fonte para faltas.
- Construção da API da Central de Interações única (D40): é dependência externa do PeopleFlow, a cargo de time a definir.
- Aplicativo nativo para celular (o acesso pelo celular é pela web adaptada, P2).
- Gestão de riscos psicossociais da NR-1 (GRO/PGR), até a definição de D32.
- Teste de perfil comportamental e conteúdo dos treinamentos do LMS.
- Responsáveis e marcação de budget por centro de custo.
- ViaDoc, Saldo & Folgas no formato anterior e Atividades Recorrentes, do kickoff de junho/2026. A Emenda de Feriados saiu desta lista em 14/10/2026 (D45).

## 14. Próximos passos

1. Fechar o cronograma da Fase 1 com Bruno e Priscila (datas de aceite: 12/11, 10/12 e 26/01) e depois enviar o documento para o "de acordo" de Alessandra, Jefferson, Fabiano, Meire, Ivonilda e AAV.
2. Alessandra confirmar o contrato (16/10), o endpoint testado (23/10) e o cadastro completo de centros de custo no Vértice (D26).
3. Jefferson confirmar o contrato (13/11) e o endpoint em homologação (04/12) da API do P2P (D27).
4. Fabiano trazer a documentação do ControlID (30/10) e os arquivos de exemplo (06/11); Tadeu decidir ControlID × FLIT até 06/11 (D28).
5. Ivonilda descrever a regra de VA existente e o time da Meire revisar, até 30/10 (D5).
6. Bruno e Priscila confirmarem: parametrização pelo RH (36) na Onda 1; se a média salarial (D3) realmente bloqueia a Onda 1; e dedicação de cada um (D36).
7. Nomear o time e o responsável pela API da Central única (D40), antes da entrega 1.1.
8. Validar com a Ivonilda e a Meire as horas reservadas para homologação (Seção 12.1).
9. Registrar a ferramenta de IA e a regra de retenção usadas na carga inicial (LGPD); obter a documentação da API do Pandapé; definir o responsável pela NR-1 (D32).
10. Atualizar a apresentação de validação ao AAV: novos números e cronograma, forma de construção, API de centros de custo no Vértice e o slide "o que entra e do que depende" da Fase 1.
11. Validar o documento de backlog da Fase 1 (v0.4) com os desenvolvedores, a Ivonilda e a Meire; depois abrir o ClickUp.
12. Bruno e Priscila confirmarem que as funcionalidades 42 a 48 e o organograma gráfico (01) cabem na Onda 1 sem mover os aceites, com a estimativa de horas (D46).
13. A Ivonilda informar os gestores da área piloto até 04/11 e fixar a data das demais áreas (D48); incluir centro de custo, empresa, departamento e turno no relatório da folha usado na carga.
14. Ivonilda e o DP preencherem o calendário de feriados e os tipos de efeito iniciais; o Jurídico validar (43, 44).
15. Decidir com o AAV o canal de divulgação do resumo da emenda (D49) e responder a ele sobre a árvore de hierarquias (Seção 4.1).
16. Validar com a Ivonilda e o AAV o protótipo da árvore gráfica e do formulário da emenda antes da construção.
17. Atualizar o Gantt, o registro de responsáveis, o ClickUp e a apresentação executiva com o novo pacote da Onda 1.
18. Conferir com o desenvolvimento como funciona a concessão de procuração do Vértice e definir as regras da procuração de gestor (D50).
19. Responder ao Bruno as 6 perguntas urgentes, com as decisões D51 a D58.
20. TI: disponibilizar o serviço de e-mail para o envio de link e senha provisória (6.6).
21. Tadeu: definir os membros iniciais do grupo "ver salário"; RH e DP: preencher os valores iniciais das faixas salariais (6.7).
22. Meire e Ivonilda: combinar a conversão e a conferência cruzada da carga (6.8) antes de 04/11.
23. Acúmulo de papéis do Tadeu (encarregado, patrocinador, aprovador da IA, acesso amplo a salário e RH): mantido por decisão dele em 14/10; risco aceito e registrado. Reavaliar se a ANPD ou a Diretoria questionarem.

## Anexo — Referência de mercado

Resumo da análise apresentada ao AAV na v2.0. Os valores não comparam o mesmo escopo: nenhuma opção de mercado cobre as integrações com P2P, Vértice e ERP. A linha do PeopleFlow usa os números da v2.0 (desenvolvimento externo) e precisa ser refeita com a equipe interna.

| Opção | Custo anual | 5 anos | Escopo |
|---|---|---|---|
| Sólides — proposta (Profiler Gestão Professional + LMS, 700 colaboradores) | R$ 144 mil | R$ 0,69 mi | Desempenho, LMS, clima, recrutamento, perfil comportamental — equivale a cerca de 18% das horas do PeopleFlow |
| Convenia — Integrado + ponto (tabela pública) | R$ 168 mil | R$ 0,84 mi | Cadastro, férias, benefícios, portal, ponto |
| SAP SuccessFactors — Professional (lista EUA, US$ 18 por colaborador) | R$ 0,83 mi | R$ 4,2 mi + implantação | Suíte de RH, sem integrações da Serbom |
| TOTVS RH | Sob consulta | — | Sem preço público |
| PeopleFlow — desenvolvimento (números da v2.0, a refazer) | R$ 0,21 mi (sustentação) | R$ 1,6 a 2,0 mi | As funcionalidades 01 a 38 da v2.0, com P2P, Vértice e ERP |

Aderência: o PeopleFlow é forte onde o mercado não vende pronto (controle de jornada e presença, terceiros e PJ, aprovações e auditoria) e mais fraco onde o mercado já é bom e barato (desenvolvimento, treinamentos, folha). Por isso a Fase 3 pode ser reavaliada entre construir e contratar quando chegar sua vez.

---
Material Desenvolvido por Antonio Tadeu - Out/2026
