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

**Riscos:** a amostra de 04/11 é de 1 pessoa (o AEJ completo ainda não chegou); o campo do CPF de um dos arquivos foge um pouco da norma
(o importador aceita); a ponte do FLIT vira ponto único de falha se a implantação atrasar.

Decisão: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_ Antonio Tadeu · Data: \_\_\_\_/\_\_\_\_/2026

## Validação com arquivos reais (04/11)

*Só totais; nenhum arquivo real entrou no PeopleFlow. A amostra de 04/11 da manhã é de **1 pessoa** (quem exportou as
próprias batidas); os arquivos da Maria Clara (04/11 à tarde) cobrem 29 a 31 pessoas. Eles comprovam o formato, não as
regras de cálculo.*

| Arquivo | Formato | O que traz (só totais) |
|---|---|---|
| AEJ do RHiD (manhã) | Portaria 671 | 1 pessoa, 16 a 31/10: 5 batidas, jornada contratual e 1 ausência (sem minutos) |
| AEJ do FLIT | Portaria 671 | 1 pessoa, 19 a 23/10: 20 batidas e jornada contratual; sem ausências nem banco de horas |
| AFD do FLIT | Portaria 671 (REP-P) | 1 pessoa, 19 a 23/10: 20 batidas; mesmo leiaute do AFD do RHiD de 03/11 |
| AEJ do RHiD (Maria Clara) | Portaria 671 | 29 vínculos, 16/10 a 03/11: **só o cadastro**; sem jornada, batidas, matrícula nem ausências |
| AFD do REP-A (Maria Clara) | **Portaria 1510** (leiaute antigo, com PIS) | 31 pessoas, 16/10 a 03/11: 968 batidas; de 16 a 31/10, 890 batidas de 31 pessoas, os mesmos totais do AFD de 03/11 |
| Arquivo do FLIT para o Alterdata (mov_dp) | Largura fixa (86 caracteres), sem leiaute | 414 linhas e 5 códigos de evento; nenhuma data nas linhas |

**Já comprovado:**
- **O RHiD exporta o AEJ**, com jornada contratual, tipo de cada batida (entrada, saída, desconsiderada) e ausências.
- **O RHiD exporta o AFD nos dois leiautes**: 671 (com CPF) e 1510 (com PIS), com os mesmos totais de 16 a 31/10.
- **O FLIT também exporta AFD e AEJ** no padrão da Portaria 671: quem ainda está no FLIT pode entrar por arquivo, sem
  comprar a API.
- O AFD do FLIT e o do RHiD (671) têm o **mesmo leiaute**: um único importador serve aos dois.
- Os arquivos vêm assinados e os totais declarados no fim de cada AEJ conferem com o conteúdo.

**O que falta:**
- O **AEJ completo do RHiD** de 16 a 31/10, das 31 pessoas do AFD de 03/11, com jornada, batidas, matrícula e ausências
  com minutos e banco de horas. O AEJ da Maria Clara veio só com o cadastro.
- Que o AFD seja exportado **sempre no leiaute 671**, combinado com o Fabiano e a Maria Clara.
- Uma **chave comum por pessoa**: o AEJ usa CPF, o AFD do REP-A usa PIS e o mov_dp usa um código próprio. Hoje nenhum
  cruzamento entre os três é possível; o cadastro do PeopleFlow precisa ligar CPF, PIS e matrícula.
- A **escala por dia** (folga, DSR, revezamento): o AEJ traz um único horário por pessoa.
- As **regras de cálculo**: tolerância, hora extra, adicional noturno e banco de horas da convenção coletiva.
- **Quem exporta e com que frequência** (hoje a exportação é manual).
- A **convivência FLIT × RHiD**: a mesma pessoa tem batidas nos dois sistemas em 2 dias; é preciso dizer qual vale.
- A confirmação da ControlID sobre o campo "motivo" do AEJ do FLIT (vem em batidas originais).
- O **leiaute do mov_dp** e a tabela dos 5 códigos de evento, **só como referência** para validar o cálculo, sem
  integração com o Alterdata.

Nenhum arquivo real é carregado no PeopleFlow antes do registro LGPD "Ponto" (decisão 5).
