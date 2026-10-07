# ADR 0002 — Node.js LTS provisório, sem framework

- **Classificação:** [ASSUNÇÃO TÉCNICA TEMPORÁRIA] — **não é [DEF]**
- **Situação:** Aceita para a M0-A1 (escolha do responsável entre alternativas apresentadas em 07/10/2026)

## Contexto
A v2.1 define "JavaScript no servidor" e mantém o Node.js [EM ABERTO] (P1, D30, tarefa 0.1). Uma fundação executável e testável exige um runtime. Ter Node instalado na máquina **não** significa Node aprovado.

## Decisão
- **Node.js LTS (24, `.nvmrc` e `engines`) + npm**, provisórios, para:
  - ferramentas (testes, lint, formatação, Playwright, varredura de segredos);
  - um esqueleto de servidor usando **somente a biblioteca padrão (`node:http`)**: sem framework de back-end, sem ORM, sem query builder.
- O servidor da fundação não tem regra de negócio nem API de módulo; serve o front-end, `/health/live`, cabeçalhos de segurança e log mascarado.
- Código do servidor fica pequeno e isolado (`src/server`), para ser reescrito/adaptado quando o padrão da casa for conhecido.

## Gatilho de revisão
Ao receber o modelo da Priscila (ou autorização explícita): confirmar Node.js e versão (ou trocar), escolher framework de back-end se o padrão tiver um, e então registrar a decisão definitiva.
