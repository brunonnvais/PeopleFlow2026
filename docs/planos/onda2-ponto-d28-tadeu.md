# Ponto na Onda 2: arquivo do RHiD (ControlID) ou API do FLIT

*Para a decisão do Tadeu em 06/11/2026 (D28) · preparado pelo Bruno em 04/11*

**O que a especificação já diz (v2.4):** o ponto oficial chega por arquivo ou API; o alvo é o **AEJ** da Portaria 671; o
FLIT entra só como ponte (PDF → IA → CSV), porque será trocado pelo ControlID. Sem decisão até 06/11, a Onda 2 fica só
com o FLIT.

**O que chegou (Fabiano, 03/11):** dois arquivos **AFD** do RHiD no padrão da Portaria 671, assinados digitalmente: 31
pessoas de 16 a 31/10 e 1 pessoa (aplicativo) de 16/09 a 15/10. Trazem CPF e horários das batidas; não trazem nome.

| | A. Arquivo do RHiD (ControlID) | B. API do FLIT |
|---|---|---|
| Custo | Nenhum (o arquivo já sai do RHiD) | Comprar a API (valor e prazo desconhecidos) |
| Prazo para a Onda 2 (11/11) | Possível: layout de norma e exemplos em mãos | Incerto: contrato e documentação |
| Futuro | É o sistema que fica | Investimento num sistema que sai |
| Conformidade | Arquivo legal, assinado, com conferência de integridade | Formato do fornecedor |
| Limite | O AFD traz só as batidas; falta e jornada vêm no AEJ | Depende do que a API entregar |

**Recomendação: A, sem comprar a API do FLIT.** O importador lê o arquivo do RHiD, com prévia, validação e conferência da
assinatura. Quem ainda não migrou segue pela ponte do FLIT até o fim da implantação. Pedir ao Fabiano o **AEJ** do RHiD:
sem ele, a Onda 2 entrega batidas e batidas inconsistentes, e as faltas esperam.

**As 5 decisões do Tadeu:**

| # | Decisão | Opções |
|---|---|---|
| 1 | Fonte do ponto na Onda 2 (D28) | ☐ ControlID/RHiD (recomendado) ☐ Só FLIT |
| 2 | API do FLIT | ☐ Não contratar (recomendado) ☐ Contratar |
| 3 | Até quando o FLIT convive (fim da implantação do ControlID) | Data: \_\_\_\_/\_\_\_\_/\_\_\_\_ |
| 4 | Onda 2 só com as batidas (AFD) enquanto o AEJ não chega; faltas depois | ☐ Aceito ☐ Não aceito |
| 5 | LGPD "Ponto" (CPF e horários): base legal, retenção e quem vê, antes de qualquer arquivo real | Base: \_\_\_\_ Retenção: \_\_\_\_ Quem vê: \_\_\_\_ |

**Riscos:** o RHiD pode não exportar o AEJ (pergunta ao Fabiano); o campo do CPF de um dos arquivos foge um pouco da norma
(o importador aceita); a ponte do FLIT vira ponto único de falha se a implantação atrasar.

> **Atualização (Bruno, 10/12):** o RHiD exporta o AEJ completo (P-150a respondida). As faltas e a jornada vêm do próprio AEJ, e a decisão 4 caiu (P-150b). Detalhe na seção AL de `docs/decisoes-em-aberto.md`.

Decisão: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_ Antonio Tadeu · Data: \_\_\_\_/\_\_\_\_/2026
