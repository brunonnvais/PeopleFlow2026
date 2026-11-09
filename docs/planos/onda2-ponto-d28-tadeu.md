# Ponto na Onda 2: arquivo do RHiD (ControlID) ou API do FLIT

*Para a decisão do Tadeu (D28) · preparado pelo Bruno em 04/11, revisado em 09/11*

**O que a especificação já diz (v2.4):** o ponto oficial chega por arquivo ou API; o alvo é o **AEJ** da Portaria 671; o
FLIT entra só como ponte (PDF → IA → CSV), porque será trocado pelo ControlID. Sem decisão, a Onda 2 fica só com o
FLIT.

**O que chegou:**
- **Fabiano, 03/11:** AFD do RHiD (REP-A), 16 a 31/10, 31 pessoas; e AFD do REP-P do FLIT, 16/09 a 15/10, 1 pessoa.
- **Fabiano, 04/11:** AFD e AEJ do FLIT, 1 pessoa, de 19 a 23/10; e AEJ do RHiD, 1 pessoa, que declara 16 a 31/10, mas
  traz batidas e ausência só de 21 e 22/10.
- **Maria Clara, 04/11:** AFD do REP-A de 16/10 a 03/11; AEJ só com o cadastro; mov_dp de outubro.
- **Maria Clara, 06/11:** AFD do REP-P no leiaute 671, 2.267 batidas de 138 pessoas, de 16 a 31/10; AEJ com 27 vínculos no cadastro.

| | A. Arquivo do RHiD (ControlID) | B. API do FLIT |
|---|---|---|
| Custo | Nenhum (o arquivo já sai do RHiD) | Comprar a API (valor e prazo desconhecidos) |
| Prazo para a Onda 2 | Viável: leiaute de norma e exemplos em mãos; o importador ainda será construído, prazo a combinar após a decisão | Incerto: contrato e documentação |
| Futuro | É o sistema que fica | Investimento num sistema que sai |
| Conformidade | Arquivo legal e assinado (permite conferir a integridade) | Formato do fornecedor |
| Limite | O AFD traz só as batidas; falta e jornada vêm no AEJ | Depende do que a API entregar |

**Recomendação: A, sem comprar a API do FLIT.** O importador (a construir) vai ler o arquivo do RHiD, com prévia, validação e
conferência da assinatura. Quem ainda não migrou seguirá pela ponte do FLIT (também a construir) até o fim da implantação. Falta o **AEJ** do RHiD com todos os
dias de 16 a 31/10 (estamos confirmando com a Maria Clara): sem ele, a Onda 2 entregará as batidas e as inconsistências de batida, e as faltas esperam.

**As 5 decisões do Tadeu:**

| # | Decisão | Opções |
|---|---|---|
| 1 | Fonte do ponto na Onda 2 (D28) | ☐ ControlID/RHiD (recomendado) ☐ Só FLIT |
| 2 | API do FLIT | ☐ Não contratar (recomendado) ☐ Contratar |
| 3 | Até quando o FLIT convive (fim da implantação do ControlID) | Data: \_\_\_\_/\_\_\_\_/\_\_\_\_ |
| 4 | Onda 2 só com as batidas (AFD) enquanto o AEJ não chega; faltas depois | ☐ Aceito ☐ Não aceito |
| 5 | LGPD "Ponto" (CPF e horários): base legal, retenção e quem vê, antes de qualquer arquivo real | Base: \_\_\_\_ Retenção: \_\_\_\_ Quem vê: \_\_\_\_ |

**Riscos:** as batidas do período completo estão nos AFD (16 a 31/10). O AEJ de 06/11 traz jornada, ausências e batidas só de
21 e 22/10, embora declare 16 a 31/10; estamos confirmando com a Maria Clara a opção de exportação do RHiD. O campo do CPF de um dos arquivos foge um pouco da norma
(o importador terá de aceitar); a ponte do FLIT vira ponto único de falha se a implantação atrasar.

Decisão: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_ Antonio Tadeu · Data: \_\_\_\_/\_\_\_\_/2026

## Validação com arquivos reais (04 e 06/11)

*Só totais; nenhum arquivo real entrou no PeopleFlow. A amostra de 04/11 da manhã é de **1 pessoa**; os arquivos da Maria Clara (04/11 à tarde e 06/11) cobrem de 27 a 138 pessoas. Eles comprovam o formato, não as
regras de cálculo.*

| Arquivo | Formato | O que traz (só totais) |
|---|---|---|
| AEJ do RHiD (manhã) | Portaria 671 | 1 pessoa; declara 16 a 31/10, mas traz 5 batidas e 1 ausência (sem minutos) **só de 21 e 22/10**; jornada contratual |
| AEJ do FLIT | Portaria 671 | 1 pessoa, 19 a 23/10: 20 batidas e jornada contratual; sem ausências nem banco de horas |
| AFD do FLIT | Portaria 671 (REP-P) | 1 pessoa, 19 a 23/10: 20 batidas; mesmo leiaute do AFD do REP-P do FLIT de 03/11 |
| AEJ do RHiD (Maria Clara, 04/11) | Portaria 671 | 29 vínculos, 16/10 a 03/11: **só o cadastro**; sem jornada, batidas, matrícula nem ausências |
| AFD do REP-A (Maria Clara, 04/11) | **Portaria 1510** (leiaute antigo, com PIS) | 31 pessoas, 16/10 a 03/11: 968 batidas; de 16 a 31/10, 890 batidas de 31 pessoas, os mesmos totais do AFD do REP-A de 03/11 |
| AFD do REP-P (Maria Clara, 06/11) | Portaria 671 | 138 pessoas, 16 a 31/10: 2.267 batidas e 72 registros de cadastro de empregado; 29 das 31 pessoas do REP-A estão nele |
| AEJ do RHiD (Maria Clara, 06/11) | Portaria 671 | 27 vínculos no cadastro e 8 horários contratuais; declara 16 a 31/10, mas traz 87 batidas (21 vínculos) e 32 ausências (25 vínculos), **só de 21 e 22/10** (as batidas do período completo estão nos AFD); ausências sem minutos; sem banco de horas nem matrícula |
| Arquivo do FLIT para o Alterdata (mov_dp) | Leiaute do Alterdata (movimento por funcionário), 86 caracteres | 414 linhas, 1 empresa, 169 funcionários, competência 01 a 31/10; 5 eventos (067, 100, 397, 398, 401); a quantidade vem só no campo de valor (faltas, horas e dias úteis zerados); PIS em 3 pessoas |

**Já comprovado:**
- **As batidas do período completo (16 a 31/10) vieram nos AFD**: 890 batidas de 31 pessoas no REP-A (AFD do Fabiano de
  03/11; os mesmos totais no AFD da Maria Clara de 04/11) e 2.267 batidas de 138 pessoas no REP-P (Maria Clara, 06/11).
- **O RHiD exporta o AEJ com jornada contratual, batidas** (entrada, saída, desconsiderada, com motivo) **e ausências**:
  comprovado em 06/11 (27 vínculos no cadastro; batidas de 21 e ausências de 25 deles), por enquanto só de 21 e 22/10.
- **O RHiD exporta o AFD nos dois leiautes**: 671 (com CPF) e 1510 (com PIS), com os mesmos totais de 16 a 31/10.
- **O FLIT também exporta AFD e AEJ** no padrão da Portaria 671: quem ainda está no FLIT poderá entrar por arquivo (com o importador), sem
  comprar a API.
- **Mesmo leiaute**: os dois AFD do FLIT (03/11 e 04/11) e o REP-P do RHiD de 06/11 têm batidas de 137 caracteres
  (leiaute 671; cabeçalho do FLIT versão 003, do RHiD versão 004).
- Os arquivos vêm assinados e os totais declarados no fim de cada AEJ conferem com o conteúdo.

**O que falta:**
- O **AEJ de 16 a 31/10 com todos os dias**, para a jornada e as ausências: o de 06/11 declara 16 a 31/10, mas traz
  batidas e ausências só de 21 e 22/10 (as batidas do período completo já vieram nos AFD). Estamos confirmando com a
  Maria Clara a opção de exportação do RHiD. Faltam também os minutos das ausências, o banco de horas e a matrícula
  (registro 06).
- Que o AFD seja exportado **sempre no leiaute 671**, combinado com o Fabiano e a Maria Clara.
- Uma **chave comum por pessoa**: o AFD 671 e o AEJ usam CPF e cruzam (23 dos 27 vínculos do AEJ estão no REP-P); o
  mov_dp usa o código do funcionário e só 3 PIS, e não cruza com nenhum dos dois (0). O cadastro do PeopleFlow precisa
  ligar CPF, PIS e o código do funcionário.
- A **escala por dia** (folga, DSR, revezamento): o AEJ traz um único horário por pessoa.
- As **regras de cálculo**: tolerância, hora extra, adicional noturno e banco de horas da convenção coletiva.
- **Quem exporta e com que frequência** (hoje a exportação é manual).
- A **convivência FLIT × RHiD**: a mesma pessoa tem batidas nos dois sistemas em 2 dias; é preciso dizer qual vale.
- A confirmação do fornecedor do FLIT sobre o campo "motivo" do AEJ do FLIT (vem em batidas originais).
- A **tabela dos 5 códigos de evento** do mov_dp e a unidade do campo de valor (horas ou dinheiro), **só como
  referência** para validar o cálculo, sem integração com o Alterdata.

Nenhum arquivo real é carregado no PeopleFlow antes do registro LGPD "Ponto" (decisão 5).
