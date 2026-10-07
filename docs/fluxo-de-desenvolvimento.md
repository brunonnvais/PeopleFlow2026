# Fluxo de desenvolvimento

## Fluxo obrigatório por tarefa
especificação (v2.1) → backlog (v0.4 / backlog M0) → decisões (D1–D40, decisões em aberto) → **perguntas** (lacuna = pergunta registrada, nunca regra inventada) → implementação → testes automatizados → revisão independente → QA → homologação.

## Definição de pronto — proposta de adaptação ao cenário real
**[PROPOSTA] — não é [DEF] até aprovação do Antonio Tadeu.** A v2.1 (9.2) propõe: critério de aceite antes; teste automatizado da regra; revisão por outro desenvolvedor que não escreveu; homologação pelo piloto com dados reais; produção.

Cenário real: **Bruno Novais** (responsável/comandante), **Claude Code** (principal executor), **outras IAs** (revisão independente, QA, especialistas), **pilotos Ivonilda (RH) e Meire (DP)**.

| Etapa | Quem | Saída |
|---|---|---|
| 1. Critério de aceite escrito antes | Bruno + Claude Code | Critérios na tarefa |
| 2. Implementação | Claude Code | Código + testes |
| 3. Testes automatizados | Claude Code | `npm run ci` verde (rápidos, MySQL, E2E, lint, format, segredos, audit) |
| 4. Revisão independente | Outro agente/modelo, que não escreveu | Achados resolvidos ou justificados |
| 5. QA | Agente de QA / Bruno | Roteiro executado no navegador |
| 6. Aprovação | **Bruno** | Aceite humano |
| 7. Homologação com dados reais | Piloto (Ivonilda/Meire), em ambiente de teste controlado | Aceite do piloto (só após o registro LGPD) |
| 8. Produção | — | Entrega em uso |

Marco (M0–M3) só fecha quando o piloto **usa** a entrega (D37), não quando o código fica pronto.

## Regras de QA
- Roteiro com usuário, telas, dados fictícios disponíveis, comportamentos completos e o que depende de decisão.
- Celular (390×844) faz parte do QA desde a 1.0 (P2); homologação de campo na Ceagesp e Anhanguera.
- Falha intermitente é defeito até prova em contrário: reproduzir, instrumentar, provar causa, corrigir, automatizar.

## Git
- Commits pequenos e compiláveis; nada de reescrever histórico compartilhado; nenhum segredo.
- Comandos documentados em PowerShell.
