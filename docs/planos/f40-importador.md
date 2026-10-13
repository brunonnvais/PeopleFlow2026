# Plano do F40 — Importador e carga dos 493

> **Situação:** fase A (enviar o arquivo e ver a prévia, **sem gravar**) aprovada pelo Bruno em 09/10/2026, com as
> decisões e os cuidados das seções 3 e 4. A gravação da carga fica para a fase B (depende das respostas do Tadeu).
> O motor headless já existe (M0-B0, `docs/m0-b0-nucleo-headless.md`, F40-RN-001 a 011).

## 1. Regras decididas

### R1 — Matrícula repetida vai para o relatório de erros, nunca é resolvida sozinha (Bruno, 09/10/2026)
- Na importação dos 493, **qualquer matrícula repetida** — idêntica, **só com maiúsculas/minúsculas diferentes** ou **só com
  espaços nas pontas diferentes** — vai para o **relatório de erros da carga**, para **decisão humana**.
- Vale para repetição **dentro do arquivo** e **contra o que já está gravado**. Exceção decidida (P-65, seção 3): o
  colaborador já cadastrado **igual** (mesma matrícula, mesma grafia, mesmos dados) entra no relatório como **aviso**.
- **Nunca** há desempate automático. Isso vale também para **linhas idênticas repetidas**: todas as ocorrências vão para
  o relatório (antes o motor mantinha a primeira e apontava só as seguintes; corrigido na fase A). O desempate "fica com o menor id" da migração `20261009120000` foi só para tratar
  os dados fictícios de QA do banco de Development; **não se aplica à carga**.
- Ligações: **P-62** (formato da matrícula) e **item 9 da pauta do Tadeu / P-36** (carga "tudo ou nada" × "grava as
  certas"): a linha repetida entra no relatório nos dois casos; o que muda é se as demais linhas são gravadas.

### R2 — Na trilha, a carga aparece como "Carga inicial", nunca como cadastro manual de uma pessoa (Bruno, 09/10/2026)
- Cada colaborador gravado pela importação registra na auditoria a **origem "Carga inicial"**, com o **login de quem
  executou** e o **nome do arquivo** (e o identificador do lote), para o histórico (F37) mostrar
  "Carga inicial · arquivo X · por fulano", e **não** "Cadastro por dp.ficticio". Entra na **fase B** (com a gravação).

## 2. Fase A — escopo
O DP envia um arquivo CSV de colaboradores; o sistema lê, valida linha a linha e mostra a **prévia** e o **relatório**
(erros e avisos). **Nada é gravado em colaboradores.** No lugar do botão de gravar, a tela mostra:

> "A gravação da carga está desligada. Falta decidir o que fazer com as linhas com erro (pauta do Tadeu, item 9 / P-36)
> e quem confere e aprova a carga (P-23/P-35). Nada foi gravado."

No servidor, **a rota de gravação não existe** nesta fase. A conferência por contagem e amostra (F40-RN-008) entra na
fase B, junto com a gravação.

### Barreiras de dados reais (LGPD)
- **Só em development/test.** Nos demais ambientes a importação responde **503** ("registro LGPD da carga pendente,
  P-25/P-26"), como as políticas de teste do F39.
- **Origem fixa "Dados sintéticos de teste"**; as origens reais continuam recusadas pelo núcleo.
- **Arquivos fictícios gerados pelo projeto** (`npm run import:exemplos`) na pasta **`exemplos-importacao/`**, que está no
  `.gitignore`; a varredura de segredos do `ci` **também lê essa pasta**. Matrículas "FIC-…". Os arquivos válidos vêm
  **sem a coluna CPF** (um CPF de dígito válido gerado ao acaso pode ser de uma pessoa real); o CPF só aparece no
  cenário de erro, com dígito inválido.
- As prévias ficam em `import_executions` com as linhas normalizadas: **só dado fictício nesta fase.** A **retenção
  (P-27) e a limpeza das prévias são obrigatórias antes do primeiro arquivo real.**

### Fluxo e telas (DP)
1. Menu **"Importar colaboradores"** → `/importacoes/colaboradores` (permissão "Importador de planilhas — criar"; o seed
   dá ao DP). Escolha do arquivo (`.csv`), aviso fixo "somente arquivos fictícios até o registro LGPD", botão "Ver prévia".
2. **Prévia** (`/importacoes/:id`): totais (linhas lidas, novas, já cadastradas iguais, com erro, linhas em branco, colunas ignoradas); uma
   **amostra** com as 20 primeiras linhas válidas (para conferir a leitura; não é uma listagem, por isso não segue o grid); o **relatório** (linha, coluna, tipo erro/aviso, motivo — **nunca o valor da célula**),
   no grid F38, com CSV (F-07) e cartões no celular.
3. A tela explica a numeração: **"Linha 1 = cabeçalho; linha 2 = primeira linha de dados (como no Excel)."**
4. Aviso da gravação desligada (acima).

**Quem tem só "Importador — ver"** (nenhum perfil do seed hoje): vê o item de menu e, na tela, só o aviso
"Nesta fase só existe a prévia, que exige a permissão Importador de planilhas — criar." A API de prévia e a do
relatório respondem 403. Sem nenhuma das duas: sem menu, tela "sem permissão" e 403.

### API
- `POST /api/importacoes/colaboradores/previa` — corpo **binário** (`text/csv` ou `application/octet-stream`, até
  **1 MB**), nome do arquivo no cabeçalho `X-Nome-Arquivo` (codificado com `encodeURIComponent`). Responde totais,
  prévia, colunas ignoradas e o id da prévia.
- `GET /api/importacoes/:id` — resumo da prévia (a tela da prévia tem endereço próprio: refresh e voltar/avançar
  funcionam, lição B9).
- `GET /api/importacoes/:id/relatorio?(parâmetros do grid F38)` e `GET /api/importacoes/:id/relatorio.csv`.
  Só a pessoa que gerou a prévia a consulta ([DECISÃO TÉCNICA DE SEGURANÇA]: outra pessoa recebe 404).
- Em todas: permissão "Importador — criar" conferida **antes de ler o corpo** (403 antes de 415/413/400).

### Mudanças no núcleo
- A política de gravação do lote (P-36) passa a ser exigida **só na gravação**; a prévia funciona sem ela.
- Comparação da chave dentro do arquivo com a regra do banco (sem diferenciar maiúsculas, acentos diferenciados —
  `utf8mb4_0900_as_ci`), com teste de contrato memória × MySQL.
- Contra o banco: variação só de maiúsculas → erro próprio "Matrícula já cadastrada com outra grafia
  (maiúsculas/minúsculas)."; idêntico → aviso "Já cadastrado, igual: não será importado de novo." (P-65).
- Grid: tipo de coluna "número" (para a coluna Linha ordenar como número).

## 3. Decisões do Bruno (09/10/2026)
1. **P-65 [DECISÃO PROVISÓRIA]:** matrícula igual à de um colaborador já cadastrado, com os mesmos dados → **aviso** no
   relatório, "Já cadastrado, igual: não será importado de novo.", **sem contar como erro** (F40-RN-006). Variação só de
   maiúsculas/minúsculas contra o banco continua **erro**. Pauta do Tadeu, item 23.
2. **P-66:** só **CSV** nesta fase; **Excel fica para depois** (T-06). Pauta do Tadeu, item 24: quem gera o arquivo da
   carga e em que formato (ligado à T-06 e à P-25).

3. **P-67 a P-70 [DECISÕES PROVISÓRIAS, QA de 13/10/2026]:** todas as ocorrências de linha idêntica repetida vão
   para o relatório (P-67); CSV do relatório com "Importador — criar" (P-68); prévia visível só para quem enviou, 404
   para os demais (P-69); a prévia exige também "Cadastro de colaboradores — ver" (P-70).
4. **Mensagens (QA de 13/10/2026):** matrícula repetida no arquivo → "Matrícula repetida em outra linha do arquivo
   (linhas 2, 3)."; se só mudam maiúsculas ou espaços, "… com outra grafia (linhas 2, 3)."; coluna do relatório
   "matrícula" (também na outra grafia contra o banco). Coluna obrigatória faltando: a lista aparece uma vez só.

## 4. Cuidados técnicos (QA do plano, 09/10/2026)
| # | Cuidado | Como |
|---|---|---|
| 3 | Fórmulas nos CSVs exportados | Célula de texto que começa com `=`, `+`, `-`, `@`, tab ou CR sai com `'` na frente. Vale para o CSV do relatório (que repete nomes de colunas do arquivo enviado) e para os CSVs de colaboradores (F38) e perfis (F35). Testes com `=1+1` e `@SOMA` |
| 4 | Codificação conferida no servidor | UTF-8 estrito, com ou sem BOM; senão **400** "Salve o arquivo como CSV UTF-8." A tela também confere, mas o servidor nunca confia nela |
| 5 | Separador | Aceita **`;`** (Excel em pt-BR). Cabeçalho com `,` e sem `;` → recusa: "O arquivo usa vírgula como separador. Salve como CSV com ponto e vírgula (;)". Aspas: campo entre aspas pode conter `;`, aspas duplicadas (`""`) e quebra de linha; texto depois da aspa de fechamento é erro; aspas sem fechamento é erro |
| 6 | Limites | 1 MB (413); até **10.000 linhas de dados** (400 com o total); arquivo vazio ou só com cabeçalho → 400 |
| 7 | Numeração das linhas | A do Excel: linha 1 = cabeçalho, linha 2 = primeira de dados; uma quebra de linha dentro de aspas não muda a numeração (o Excel mostra o registro numa linha só); linhas em branco contam |
| 8 | Nome do arquivo | Texto não confiável: só o nome (sem caminho), sem caracteres de controle, até 120 caracteres; exibido sempre como texto (escapado); no log vai o nome já tratado |
| 9 | Só "Importador — ver" | Seção 2 ("Quem tem só…"); testes com os 5 perfis e com um perfil só com "ver" |
| 10 | Prévias em `import_executions` | Só dado fictício; retenção (P-27) e limpeza obrigatórias antes do primeiro arquivo real |
| 11 | Arquivos gerados | `exemplos-importacao/` no `.gitignore`; a varredura de segredos do `ci` cobre a pasta |

## 5. Pendências por pergunta da pauta
| Pauta | O que fica pendente |
|---|---|
| 1 (P-23/P-35) quem aprova | Gravação da carga e aprovação do lote |
| 2 (P-24/P-32) chave | Chave = matrícula só pela política de teste; campo empresa não existe; fora de dev/teste o importador fica desligado |
| 3 (P-33/P-34) unidade | Coluna unidade opcional pela política de teste |
| 4 (P-17) CPF | CPF só validado; não é gravado nem é chave |
| 5 (P-37/P-38) desligados na carga | Situação "desligado" aceita (provisório); sem data e motivo do desligamento |
| 6 (P-58) nome | A coluna "nome" é ignorada e listada como coluna a mais |
| 7 (P-60) vínculo | Texto livre |
| 9 (P-36) linhas com erro | **Gravação desligada** |
| 10 (P-25/26/27) IA, LGPD, retenção | Nenhum arquivo real; só dev/teste; retenção das prévias a definir |
| 15 e 16 usuários | Não bloqueiam (usa o dp.ficticio); o login real da Meire fica pendente |
| 21 e 22 cronograma | A fase A atende a janela de 29/10 só com dados fictícios (opção (a) do item 22) |
| 23 (P-65) já cadastrado igual | Aviso provisório |
| 24 (P-66) formato do arquivo | Só CSV UTF-8 com ";"; Excel (T-06) depois |
| R2 "Carga inicial" | Só com a gravação (fase B) |

## 6. Testes
- **Unitários:** leitor (`;`, vírgula recusada, aspas, quebra dentro de aspas, numeração do Excel), UTF-8 estrito,
  limites, nome do arquivo, cada erro, repetições (arquivo e banco), aviso do já cadastrado, política só na gravação,
  origem real recusada, fórmulas nos três CSVs, permissões com os 5 perfis e o perfil só com "ver".
- **Integração (MySQL):** contrato da comparação da chave contra a collation real; repetição contra o banco; 503 fora
  de dev/teste; o número de colaboradores não muda.
- **E2E:** o DP envia os cenários e vê totais, relatório e CSV; aviso de gravação desligada; demais perfis 403 e sem
  menu; 390 px sem rolagem horizontal.
