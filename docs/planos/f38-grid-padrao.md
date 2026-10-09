# Plano — F38 Padrão de grids da casa (M0 / entrega 1.0)

> **Situação:** PLANO **aprovado com ajustes** pelo Bruno em 08/10/2026 (ajustes 1 a 8 incorporados abaixo). Sem código e sem
> branch até o merge da M0-A2/M0-A3. Visual: **identidade do PeopleFlow, tema escuro** (F-10); comportamento do grid conforme o guia da casa (seção 10).

## 1. Origem (o que é requisito e o que é proposta)

| Fonte | Texto | Classificação |
|---|---|---|
| v2.1, F38 | "Em toda listagem, cada coluna é classificável e, quando aplicável, tem filtro próprio. Reaproveita a biblioteca de componentes do ImobGest." | [DEF] |
| v2.1, Seção 8 | "Perfis (35), auditoria (37) e grids (38) são pré-requisito de todas as telas, inclusive do cadastro." | [DEF] |
| v2.1, F35 / D25 | Matriz perfil × módulo × ação (ver, criar, editar, aprovar, excluir, **exportar**); "o nível do perfil define o que cada um vê, inclusive salários" | [DEF] (forma do "nível" em aberto: P-41) |
| v2.1, P2 / D31 | Web adaptada ao celular desde a 1.0 | [DEF] |
| Backlog v0.4, 0.3 | "Biblioteca de componentes reaproveitada do ImobGest; toda listagem com colunas classificáveis e filtros; layout adaptado ao celular" | derivado |
| F-07 (Bruno, 08/10) | Busca com lupa e exportação CSV obrigatórias em toda listagem; CSV exige "exportar" (F35) e **nunca exporta coluna que o usuário não pode ver**; exporta as colunas visíveis com os filtros aplicados | decisão do responsável |
| Guia da casa, seções 10 e 14 | Cabeçalho escuro (#111827), divisores horizontais, hover de linha, ações em linha de tamanho consistente, paginação 5/10/25 alinhada à direita, filtros sempre visíveis, "Copiar / CSV" em azul; no celular, tabela vira blocos com `data-label` | padrão da casa |
| Priscila (08/10) | **Não existe biblioteca de componentes publicada**: o ImobGest usa Material UI + componentes próprios em React | fato |
| Protótipo .NET (ADR 0014, B1–B16) | Lições: chave de coluna em lista permitida, `LIKE` com escape no MySQL, desempate estável, estados, filtro só com "Filtrar"/Enter, URL como estado, resposta obsoleta descartada | referência (regras valem; código não é portado) |

**Consequência de "reaproveitar a biblioteca do ImobGest":** como não há biblioteca publicada e o front-end é JavaScript puro (F-02), o reaproveitamento é do **padrão visual e de comportamento do guia**, não de código. **[DIVERGÊNCIA DOCUMENTAL] DV-R15** (`rebaseline-v2.1/05-divergencias-documentais.md`), na lista "Para ciência do Tadeu" (ajuste 1).

## 2. Escopo proposto da entrega F38

1. **Núcleo (`src/server/core/grid/`)**, puro: catálogo de colunas por listagem, validação da consulta, cálculo das colunas visíveis pelo perfil, projeção das linhas, montagem do CSV.
2. **Porta de consulta paginada** com adaptador em memória e Prisma/MySQL, com testes de contrato compartilhados (como no M0-B0).
3. **Contrato HTTP de listagem e de exportação** (seção 4), aplicado a um **primeiro consumidor real** (P-50).
4. **Componente de grid em JavaScript puro** (`src/web/js/components/grid.js`) no visual do guia: tabela no desktop, cartões no celular, busca, filtros, ordenação, paginação, estados e botão CSV.

Fora do escopo: edição em linha, seleção múltipla, colunas que o usuário esconde/reordena, "Copiar" para a área de transferência (P-53), exportação para Excel (.xlsx) e PDF.

## 3. Critérios de aceite (F38-AC)

### Ordenação, filtro, busca e paginação
| ID | Critério | Origem |
|---|---|---|
| F38-AC-01 | Toda coluna exibida é classificável (crescente/decrescente) pelo cabeçalho; o cabeçalho indica a ordem atual (`aria-sort` + ícone). Coluna de ações não é coluna de dado | F38 [DEF] |
| F38-AC-02 | A ordenação é feita **no servidor** sobre todas as linhas filtradas (não só a página), com desempate estável pelo identificador | F38; ADR 0014 |
| F38-AC-03 | Cada coluna declara no catálogo se tem filtro e de que tipo ("quando aplicável"): **texto** (contém), **lista** (um ou mais valores do catálogo, ex.: situação) ou **data** (de/até, inclusive). A decisão por coluna é tomada na história de cada tela | F38 [DEF]; [PROPOSTA TÉCNICA] tipos |
| F38-AC-04 | **Busca com lupa** em campo único acima do grid, aplicada às colunas marcadas como pesquisáveis; combina com os filtros (E lógico) | F-07 |
| F38-AC-05 | Busca e filtros de texto **só aplicam com "Filtrar" ou Enter** (nunca ao digitar ou ao sair do campo); filtros de lista aplicam na seleção | lição B8 |
| F38-AC-06 | Busca e filtro de texto ignoram maiúsculas/minúsculas e acentos ("jose" encontra "José"); `%`, `_` e `!` digitados são texto literal. **Usa a collation do próprio MySQL (`utf8mb4_0900_ai_ci`), sem lógica própria** (seção 4.4) | [PROPOSTA TÉCNICA]; B1; ajuste 3 |
| F38-AC-07 | Paginação no servidor com tamanhos **5, 10 e 25** (guia); padrão **25** [PROPOSTA TÉCNICA]; mostra "X–Y de N"; "Limpar filtros" volta à página 1 | guia, seção 10 |
| F38-AC-08 | Estado completo na URL (página, tamanho, ordem, busca, filtros): link copiado, refresh, voltar/avançar reproduzem a mesma lista | B9–B11 |
| F38-AC-09 | Resposta atrasada de uma consulta anterior nunca sobrescreve a atual (versão de requisição) | B10 |

### Estados
| ID | Critério | Origem |
|---|---|---|
| F38-AC-10 | **Carregando:** estado "carregando" visível com o **spinner da marca** (F-10) e lista atual inerte (sem cliques) até a resposta; sem camada transparente invisível interceptando cliques | B12, B13; F-10 |
| F38-AC-11 | **Vazio sem cadastro** ("Nenhum colaborador cadastrado.") ≠ **vazio por filtro** ("Nenhum resultado para os filtros aplicados." + "Limpar filtros") | ADR 0014 |
| F38-AC-12 | **Erro:** mensagem explícita e ação "Tentar novamente" que de fato refaz a consulta; nada de dados antigos apresentados como atuais | B12, B14 |
| F38-AC-13 | **Negado (403):** mensagem de acesso negado, sem nenhuma linha nem cabeçalho de coluna. Na M0, GESTOR e COLABORADOR **não veem o item de menu** da lista de colaboradores e recebem **403 na API** (nunca lista vazia) — P-51 | F35; P4; ajuste 6 |
| F38-AC-14 | **Página além do fim** (ex.: link antigo): mensagem e ação "Ir para a última página" | [PROPOSTA TÉCNICA] |

### Permissão e sigilo
| ID | Critério | Origem |
|---|---|---|
| F38-AC-15 | Listar exige módulo × **ver**; exportar exige módulo × **exportar**, verificado **no servidor** (o botão some sem a permissão, mas a proteção é a do servidor) | F35 [DEF]; F-07 |
| F38-AC-16 | Coluna sem permissão **não sai do servidor**: não vem no JSON, no CSV, nos metadados de coluna nem no HTML; a consulta ao banco nem a seleciona | F35/D25; F-07 |
| F38-AC-17 | Ordenar, filtrar ou buscar por coluna sem permissão é recusado **como coluna desconhecida** (400 igual): ordenar por salário sem poder vê-lo revelaria a ordem dos salários | [DECISÃO TÉCNICA DE SEGURANÇA] |
| F38-AC-18 | O escopo de linhas vem da identidade da sessão, nunca de parâmetro do navegador | P4 |

### Exportação CSV
| ID | Critério | Origem |
|---|---|---|
| F38-AC-19 | Botão "CSV" em azul (guia) exporta **todas as linhas que atendem à busca e aos filtros**, na ordem atual, com as colunas visíveis ao usuário — não só a página | F-07 (P-52 confirma) |
| F38-AC-20 | O CSV abre corretamente no Excel em português (acentos, colunas separadas) e é protegido contra injeção de fórmula **só nos campos de texto** (número e data saem como estão) | [PROPOSTA TÉCNICA] (seção 5); ajuste 2 |
| F38-AC-21 | Acima de **10.000 linhas**, a exportação é recusada **antes** de gerar e a tela mostra mensagem clara: "A exportação teria N linhas; o limite é 10.000. Use a busca ou os filtros para reduzir a lista." | ajuste 8 |

### Celular e acessibilidade
| ID | Critério | Origem |
|---|---|---|
| F38-AC-22 | Até 768 px a tabela vira **cartões** com rótulo em cada valor; sem rolagem horizontal a 390×844; alvos de toque ≥ 44 px | P2; guia, seção 14 |
| F38-AC-23 | No celular, ordenação por seletor ("Ordenar por" + direção); busca sempre visível; filtros em painel "Filtros (n)"; paginação "Anterior / Próxima" + "Página X de Y" | [PROPOSTA TÉCNICA] |
| F38-AC-24 | Teclado: tudo operável sem mouse; foco visível; o total de resultados é anunciado (região `aria-live`) após cada consulta | acessibilidade básica (guia) |

## 4. Contrato da API de listagem [PROPOSTA TÉCNICA]

### 4.1 Requisição
```
GET /api/<recurso>?pagina=1&tamanho=25&ordem=nome&direcao=asc&busca=texto
                 &filtro.situacao=ativo&filtro.situacao=afastado
                 &filtro.admissao.de=2024-01-01&filtro.admissao.ate=2024-12-31
```
| Parâmetro | Regra | Padrão |
|---|---|---|
| `pagina` | inteiro ≥ 1 | 1 |
| `tamanho` | 5, 10 ou 25 | 25 |
| `ordem` | chave de coluna **visível e classificável** do catálogo | coluna padrão do catálogo |
| `direcao` | `asc` ou `desc` | `asc` |
| `busca` | texto, 1–100 caracteres após `trim` (NFC) | — |
| `filtro.<coluna>` | texto (1–100 caracteres) ou valor da lista do catálogo (repetível, até 20 valores) | — |
| `filtro.<coluna>.de` / `.ate` | data `AAAA-MM-DD` válida; `de` ≤ `ate` | — |

- Nomes em pt-BR na URL (é a URL que o usuário vê e copia); chaves técnicas em inglês no código.
- **Parâmetro desconhecido, repetido indevidamente ou inválido → 400** (estrito: erro de digitação não vira "filtro ignorado" em silêncio).
- Colunas e ordenação **nunca** viram SQL interpolado: o catálogo mapeia chave → coluna do banco (lista permitida).

### 4.2 Resposta 200
```json
{
  "colunas": [
    { "chave": "nome", "rotulo": "Nome", "tipo": "texto", "classificavel": true, "filtro": "texto", "principal": true },
    { "chave": "situacao", "rotulo": "Situação", "tipo": "lista", "classificavel": true, "filtro": "lista",
      "opcoes": [{ "valor": "ativo", "rotulo": "Ativo" }, { "valor": "afastado", "rotulo": "Afastado" }] },
    { "chave": "admissao", "rotulo": "Admissão", "tipo": "data", "classificavel": true, "filtro": "data" }
  ],
  "itens": [{ "id": "…", "nome": "…", "situacao": "ativo", "admissao": "2024-03-01" }],
  "pagina": 1, "tamanho": 25, "total": 493,
  "ordem": { "coluna": "nome", "direcao": "asc" },
  "podeExportar": true
}
```
- `colunas` vem do servidor **já filtrado pelas permissões** de quem pede: o front-end nunca decide sigilo.
- `principal` marca a coluna que vira título do cartão no celular.
- `podeExportar` só controla o botão; o servidor verifica de novo na exportação.
- `total` = contagem exata (volume atual: centenas a poucos milhares de linhas).

### 4.3 Erros
| Status | Quando | Corpo |
|---|---|---|
| 400 | Parâmetro inválido, coluna desconhecida **ou sem permissão** (mesma resposta) | `{ "error": "mensagem natural", "campo": "ordem" }` |
| 401 | Sem sessão | padrão do login (F-01) |
| 403 | Sem módulo × ver (ou × exportar no CSV) | `{ "error": "Acesso negado." }`, sem dado |
| 413 | Exportação acima do limite | `{ "error": "A exportação tem N linhas; o limite é L. Refine os filtros." }` |
| 500 | Falha inesperada | genérico, com `X-Correlation-Id` (nada de SQL ou valores) |

### 4.4 Persistência (MySQL)
- Desempate estável por `id` em toda ordenação; `LIMIT/OFFSET` (adequado ao volume; paginação por cursor só se necessário).
- Busca insensível a acento e caixa **pela collation do MySQL, sem lógica própria** (ajuste 3). **Verificado no MySQL 8.4.11 (08/10/2026)** com literais:

  | Valor | Termo | `utf8mb4_0900_bin` | `utf8mb4_0900_ai_ci` |
  |---|---|---|---|
  | José | jose | não | **sim** |
  | JOSÉ DA CONCEIÇÃO | conceicao | não | **sim** |
  | Ângela / São Paulo / Müller | angela / sao paulo / muller | não | **sim** |
  | ação | ACAO | não | **sim** |
  | 50% / a_b | `50!%` / `a!_b` (escapados) | — | **sim** (literal) |
  | axb | `a!_b` | — | não (o `_` escapado não é curinga) |

  As colunas do banco usam `utf8mb4_0900_bin` (chaves sensíveis a caixa, decisão anterior). Duas formas, ambas só com recurso do MySQL — a escolha fica para a implementação, com teste em MySQL real: (a) colunas **pesquisáveis que não são chave** (ex.: nome) declaradas com `utf8mb4_0900_ai_ci` na migration, o que permite usar índice; (b) `COLLATE utf8mb4_0900_ai_ci` na comparação. Sempre com `LIKE … ESCAPE '!'` e escape de `!`, `%` e `_` (lição B1).
- Índices nas colunas classificáveis de cada listagem, definidos na história de cada tela.

## 5. Exportação CSV

**Endpoint:** `GET /api/<recurso>/exportar.csv` com os **mesmos parâmetros** de busca, filtro e ordem (sem `pagina`/`tamanho`).

**Como o CSV evita expor coluna sem permissão:**
1. O serviço calcula as colunas visíveis **uma única vez**, pela identidade da sessão, com a mesma função usada na listagem (uma só regra, não duas).
2. A consulta ao banco seleciona **só** essas colunas (o dado sigiloso nem é lido).
3. O montador do CSV recebe só a projeção já filtrada; não recebe o catálogo completo.
4. Testes cobrem: perfil sem a coluna sensível → cabeçalho e linhas sem ela; tentativa de forçar a coluna por parâmetro → 400.

**Formato [PROPOSTA TÉCNICA]:** UTF-8 **com BOM**, separador **ponto e vírgula**, CRLF, aspas quando necessário (o Excel em pt-BR abre direto); datas `dd/mm/aaaa`; cabeçalho com os rótulos das colunas; nome `peopleflow-<recurso>-AAAA-MM-DD.csv`; cabeçalhos `Content-Disposition: attachment`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`.

**Injeção de fórmula (ajuste 2):** em **campos de texto**, célula que começa com `=`, `+`, `-`, `@`, tabulação (`	`) ou retorno (``) recebe um apóstrofo na frente (recomendação OWASP) — dado digitado não vira fórmula no Excel. **Número e data saem sem apóstrofo** (senão "-5" vira texto no Excel); o tipo vem do catálogo da coluna, nunca de adivinhar pelo conteúdo.

**Listas grandes:**
- Conta antes de gerar; acima do **limite de 10.000 linhas (aprovado)** recusa com 413 e a tela mostra a mensagem do F38-AC-21, sugerindo filtrar. Hoje são 493 colaboradores: o limite protege contra crescimento e uso indevido.
- Gera **em lotes** (ex.: 500 linhas por consulta, ordenadas pelo mesmo critério com desempate por `id`) e escreve em fluxo na resposta: memória limitada, sem montar o arquivo inteiro.
- Cada exportação gera evento no log técnico (quem, qual lista, quantas linhas, **sem** valores de filtro de texto) [DECISÃO TÉCNICA DE SEGURANÇA]. Se a exportação deve entrar na trilha F37 é a pergunta P-54.

**Limitação conhecida (aceita pelo Bruno em 09/10/2026):** a exportação lê em lotes de 500 linhas, não numa leitura única. Se alguém cadastrar ou alterar colaboradores durante a exportação, o arquivo pode refletir a mudança no meio (linha a mais, a menos ou repetida na fronteira de um lote). Também o arquivo é montado inteiro no navegador antes de salvar (até ~1 MB no limite de 10.000 linhas). Revisar se o volume ou o uso mudarem.

**Download no navegador:** link comum para o endpoint (GET). O cookie `SameSite=Strict` impede que outro site dispare a exportação com a sessão do usuário.

## 6. Comportamento no celular (≤ 768 px)

```
┌──────────────────────────────┐
│ [🔍 Buscar…        ] [Filtrar]│  busca sempre visível
│ [Filtros (2) ▾]  [CSV]        │  painel de filtros recolhível; CSV se pode exportar
│ Ordenar por [Nome ▾] [A→Z ▾]  │
├──────────────────────────────┤
│ Maria Ficticia               │  coluna "principal" = título
│ Matrícula   000123           │  rótulo: valor (data-label)
│ Situação    Ativo            │
│ Admissão    01/03/2024       │
│ [Visualizar]                 │  ações em largura total, 44 px
├──────────────────────────────┤
│ …                            │
├──────────────────────────────┤
│ [‹ Anterior] Pág. 1/20 [Próxima ›] │
└──────────────────────────────┘
```
- É a **mesma resposta da API** e o mesmo HTML com CSS diferente (sem segunda chamada nem segundo componente).
- Estados (carregando, vazios, erro, negado) idênticos ao desktop, ocupando a largura do conteúdo.

## 7. Testes previstos

### Unitários (núcleo e HTTP)
- Validação da consulta: cada limite da seção 4.1 (página, tamanho, direção, busca vazia/longa, datas inválidas e `de` > `ate`, valores fora da lista, parâmetro desconhecido ou repetido).
- Coluna sem permissão: ordenar/filtrar/buscar por ela → **mesmo** 400 de coluna desconhecida.
- Colunas visíveis por perfil (união de perfis, P-47 já adotado); projeção nunca contém coluna oculta.
- CSV: BOM, separador, aspas, quebra de linha dentro da célula, injeção de fórmula, datas, cabeçalho só com colunas visíveis, limite (413 antes de gerar).
- HTTP: 401 sem sessão, 403 sem ver, 403 no CSV com ver e sem exportar, metadados de colunas por perfil, cabeçalhos do CSV.

### Contrato (memória e Prisma, mesmos casos)
- Ordenação asc/desc com desempate estável; filtros de texto/lista/data; busca combinada com filtros; paginação e total; página além do fim.
- Acentos e caixa ("jose" × "José"); `%`, `_`, `!` como texto literal.

### Integração (MySQL 8.4 real)
- `LIKE … ESCAPE '!'` com `COLLATE utf8mb4_0900_ai_ci`; datas `DATE` nos limites do intervalo; tentativa de injeção em `ordem`/`filtro.*`; exportação em lotes com 5.000 linhas sintéticas (memória e ordem corretas).

### E2E (Edge, banco descartável)
- Clique no cabeçalho ordena, atualiza a URL e o `aria-sort`; busca e filtro só com Enter/"Filtrar".
- Refresh, voltar/avançar e link copiado mantêm a lista; resposta atrasada simulada não sobrescreve a atual.
- Carregando (lista inerte), vazio sem cadastro × vazio por filtro, erro simulado (503) com "Tentar novamente", negado.
- 390×844: cartões com rótulos, sem rolagem horizontal, alvos ≥ 44 px, ordenação por seletor.
- CSV: download com o conteúdo esperado; botão ausente e 403 sem "exportar"; coluna sensível ausente.
- Operação completa só por teclado.

Dados sempre sintéticos; testes só nos bancos `pf_test_*`.

## 8. Perguntas e decisões

### Decididas na revisão (Bruno, 08/10/2026)
| ID | Decisão | Como entra no código |
|---|---|---|
| P-50 | **Primeira lista = colaboradores (F39).** | Primeiro consumidor do contrato HTTP e do componente |
| P-51 | **[DECISÃO PROVISÓRIA até o organograma (1.1)]** Na M0, **ADMIN, RH e DP** veem a lista de colaboradores. GESTOR e COLABORADOR **não veem o item de menu** e recebem **403 na API** (nunca lista vazia). | Por **dados**, nunca por `if perfil`: "colaboradores × ver" para **ADMIN, RH e DP** — ADMIN e RH novos no seed (P-51), DP já no seed (F39: o DP cadastra, edita e desliga). GESTOR/COLABORADOR ficam sem a permissão: o autorizador nega (403) e o menu, montado pelas permissões do usuário, não mostra o item |

### Provisórias adotadas (ajuste 7) — valem até decisão contrária
| ID | Pergunta | Proposta provisória adotada |
|---|---|---|
| P-52 | CSV: todas as linhas filtradas ou só a página? Limite? | **Todas as linhas filtradas**, na ordem atual; **limite de 10.000** (aprovado no ajuste 8) |
| P-53 | O "Copiar" do guia ("Copiar / CSV") entra? | **Fora**; só CSV (F-07) |
| P-54 | Exportação na trilha F37 ou só log técnico? | **Log técnico** (quem, qual lista, quantas linhas, sem valores de filtro de texto); trilha F37 só se decidido |
| P-55 | Formato do CSV | **Ponto e vírgula + UTF-8 com BOM + CRLF** (Excel pt-BR) |
| P-56 | Quem recebe "colaboradores × exportar" no seed? | **[DECISÃO PROVISÓRIA] (Bruno):** só o **DP**, até decisão do Tadeu/RH; ADMIN e RH veem a lista, mas não exportam |

### Ainda abertas
| ID | Pergunta | O que trava | Proposta enquanto não decide |
|---|---|---|---|

| P-41 | (já aberta) D25: "nível de sigilo" é escala ou permissão por dado? | Colunas sensíveis no grid (ex.: salário em F02, entrega 1.1). **Não trava a M0**: o cadastro F39 não tem campo sigiloso | Colunas sensíveis com módulo próprio (como `audit-sensitive`) |
| P-49 | (já aberta) Contexto de empresa na sessão | Filtro implícito por empresa nas listas | Sem filtro implícito; "empresa" como coluna filtrável se entrar no cadastro (P-17) |

## 9. Ordem de implementação (após o merge da M0-A2/M0-A3)
1. Núcleo: catálogo, validação, visibilidade, projeção, CSV — com testes unitários.
2. Porta paginada: memória + Prisma, testes de contrato e de integração em MySQL.
3. HTTP: listagem e exportação do primeiro consumidor (P-50), com testes.
4. Componente web: tabela, cartões, estados, URL — E2E.
5. Revisão dirigida (sigilo, injeção, escape, celular) e relatório.
