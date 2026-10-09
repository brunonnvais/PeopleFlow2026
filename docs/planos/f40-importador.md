# Plano do F40 — Importador e carga dos 493 (RASCUNHO: regras já decididas)

> **Situação:** rascunho. O plano completo do F40 ainda não foi escrito nem aprovado. Aqui ficam as regras já decididas
> pelo Bruno, para não se perderem. O motor headless já existe (M0-B0, `docs/m0-b0-nucleo-headless.md`, F40-RN-001 a 011).

## Regras decididas

### R1 — Matrícula repetida vai para o relatório de erros, nunca é resolvida sozinha (Bruno, 09/10/2026)
- Na importação dos 493, **qualquer matrícula repetida** — idêntica, **só com maiúsculas/minúsculas diferentes** ou **só com
  espaços nas pontas diferentes** — vai para o **relatório de erros da carga**, para **decisão humana**.
- Vale para repetição **dentro do arquivo** e **contra o que já está gravado**.
- **Nunca** há desempate automático. O desempate "fica com o menor id" da migração `20261009120000` foi só para tratar
  os dados fictícios de QA do banco de Development; **não se aplica à carga**.
- Ligações: **P-62** (formato da matrícula; unicidade sem diferenciar maiúsculas e espaços, decidida no QA do F39) e
  **item 9 da pauta do Tadeu / P-36** (carga "tudo ou nada" × "grava as certas"): a linha repetida entra no relatório
  nos dois casos; o que muda é se as demais linhas são gravadas.

### R2 — Na trilha, a carga aparece como "Carga inicial", nunca como cadastro manual de uma pessoa (Bruno, 09/10/2026)
- Cada colaborador gravado pela importação registra na auditoria a **origem "Carga inicial"** (ou "Importação"), com o
  **login de quem executou** e o **nome do arquivo** (e o identificador do lote), para o histórico (F37) mostrar
  "Carga inicial · arquivo X · por fulano", e **não** "Cadastro por dp.ficticio".
- O seed fictício de desenvolvimento atribui o "Cadastro" dos 60 fictícios ao dp.ficticio: aceitável só para dados de QA.
- O motor já passa o identificador do lote ao portão e à trilha (`batchId` no contexto); falta gravar a origem e o nome
  do arquivo e o histórico apresentá-los.

### Lacuna a corrigir na implementação do F40 (encontrada em 09/10/2026)
- **Hoje** o motor compara as chaves **do mesmo arquivo** de forma **exata** (`flagDuplicates` em
  `core/import/import-engine.js`): "QA-1" e "qa-1" no mesmo arquivo **não** aparecem como repetidas na prévia (o banco
  recusaria a segunda só na gravação).
- **Contra o gravado** já funciona: a busca usa a collation do banco (sem diferenciar maiúsculas) e a variação cai em
  "existe com dados diferentes" no relatório.
- **Correção prevista:** comparar as chaves do arquivo com a mesma regra do banco (sem diferenciar maiúsculas; espaços
  nas pontas já são removidos), com teste de contrato memória × MySQL, para que a prévia mostre a repetição antes da
  conferência do DP.

## Ainda em aberto (travam a carga real)
P-24/P-32 (chave), P-33/P-34 (unidade), P-17 (CPF), P-36 (tudo ou nada), P-35 (D10 na carga), P-25/P-26/P-27 (LGPD da
IA, ferramenta e retenção), P-58 (nome). Nenhum dado real antes do registro LGPD.
