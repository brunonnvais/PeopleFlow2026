# PeopleFlow — Planejamento da Fase 1: integrações por contrato

*16/10/2026 · do Bruno para o Antonio Tadeu, com cópia para a Priscila · base: Especificação Funcional v2.4 (Seção 7,
7.1, P5; D26, D27, D28) e a estimativa de 16/10 (`estimativa-onda1-16-10.md`).* Cobre as três integrações da Fase 1 que
dependem de terceiros: **API de centros de custo** (Vértice), **ponto pelo AEJ** (Portaria 671) e **P2P** (eventos de
acesso).

## Resposta curta

- **Abordagem: contrato antes, simulador junto.** Cada integração começa por um **contrato documentado** (P5) e um
  **simulador** que respeita o contrato. Assim o PeopleFlow é construído e testado sem esperar o terceiro. Quando o sistema
  real chega, só se liga o adaptador e se roda o mesmo teste de contrato contra ele.
- **Estimativa** (mesmo método e fator da estimativa de 16/10: ritmo observado × 0,0915, com margem ×2): **15 a 31 horas**
  para as três integrações. Os detalhes estão na seção 3.
- **O risco continua nas datas dos terceiros.** O caminho crítico mais curto é o da **API de centros de custo**, que
  precisa estar testada **até 23/10** para o teste da Ivonilda em 05/11.
- **Regra (v2.4, Seção 11):** se o terceiro atrasar, o teste daquela data acontece com o **simulador** (dados fictícios),
  sem mover o aceite do que foi construído.

## 1. Como cada integração é construída

| Elemento | O que é | Por quê |
|---|---|---|
| **Contrato** | Documento em `docs/contratos/` com operações, campos, códigos de erro, paginação, autenticação e exemplos. Versionado | P5: trocar o sistema de origem não obriga a refazer o PeopleFlow |
| **Adaptador** | Uma interface no servidor com duas implementações: a **real** (fala com o terceiro) e o **simulador** | Regras de negócio nunca dependem do formato do terceiro |
| **Simulador** | Gera dados e eventos **fictícios** dentro do contrato, inclusive os casos ruins (duplicado, fora de ordem, campo faltando, indisponibilidade) | Constrói e testa sem esperar; é o plano B dos testes com piloto |
| **Teste de contrato** | O mesmo conjunto de testes roda contra o simulador e, depois, contra a homologação do terceiro | Mostra objetivamente se o terceiro cumpre o combinado |
| **Registro de sincronização** | Cada leitura ou recebimento registra quantidade, alterações, falhas e duração, visível ao administrador | Seção 7.1 ("segurança e rastreio") e P5 |

## 2. Fatias por integração

Tamanhos da escala da estimativa de 16/10: P = 4–8 h, M = 8–16 h, G = 16–32 h, GG = 32–56 h (horas da escala; a coluna
"principal" da seção 3 aplica o fator).

### 2.1 API de centros de custo (03; Seção 7.1; D26) — Onda 1, teste de 05/11

**Reunião de 16/10 (R-05):** o centro de custo vem **só do Vértice**, e o inativo lá **não aparece** no PeopleFlow.

- O plano já cobria a origem única: cópia somente leitura, carregada só pela API, sem cadastro manual.
- Também cobria o recebimento do inativo, que vem como INATIVO e nunca é excluído.
- Faltava dizer que o inativo some das telas: está agora na CC3.
- **Em aberto:** o que acontece com pessoas ou posições ligadas a um centro de custo que for inativado (P-118).

| # | Fatia | Tam. | Entregável e critério de pronto | Depende de |
|---|---|---|---|---|
| CC1 | Contrato + adaptador + simulador | P | Contrato da Seção 7.1 escrito como documento técnico (filtro por situação e por "alterados desde", dicionários de Empresa, Filial, Local e Atividade); simulador com centros de custo fictícios, inclusive inativos | — (começa já) |
| CC2 | Sincronização incremental e conciliação diária | M | Lê "alterados desde" a cada hora e faz a conciliação completa uma vez por dia; nunca exclui (inativo vem como INATIVO); código nunca reaproveitado; registro de cada sincronização | CC1 |
| CC3 | Cópia somente leitura na tela | M | Lista padrão (F38) e uso pelo registro de gestores (b1) e, depois, pelo organograma (01). **Só centros de custo ativos aparecem** em listas, filtros e escolhas (reunião de 16/10, R-05; 03: só ativos recebem posições). O inativo fica guardado na cópia, só para o histórico e os vínculos antigos | CC2 |
| CC4 | Ligação com a homologação do Vértice | P | Credencial de sistema; o teste de contrato passa contra o endpoint real; carga do cadastro completo | **Endpoint testado e cadastro completo (Alessandra, 23/10)** |

### 2.2 Ponto pelo AEJ (05; Portaria 671; D28) — Onda 2, início em 11/11

O AEJ (Arquivo Eletrônico de Jornada) tem leiaute definido em anexo da Portaria MTP nº 671/2021. **A versão do leiaute e o
arquivo que o fornecedor realmente gera precisam ser confirmados** com a documentação do ControlID e com os arquivos de
exemplo (inclusive o atual do FLIT).

| # | Fatia | Tam. | Entregável e critério de pronto | Depende de |
|---|---|---|---|---|
| AEJ1 | Leitor do AEJ + gerador de AEJ fictício | M | Leitor dos registros do leiaute da Portaria 671 (atrás de interface, como o leitor de planilha); gerador de arquivos fictícios para os testes, inclusive com erros | — (começa já, pelo texto da Portaria) |
| AEJ2 | Importação com prévia e sem duplicar | M | Mesmo motor do importador (prévia, relatório de erros, tudo ou nada); vínculo da pessoa pelo CPF + empresa (D55); reimportar o mesmo arquivo não duplica marcações | AEJ1 |
| AEJ3 | Conferência com arquivos reais de exemplo | P | O leitor aceita os arquivos de exemplo do fornecedor escolhido; diferenças do leiaute registradas e tratadas. **Arquivo real só depois do registro LGPD completo (b7)** | **Documentação ControlID (30/10), exemplos (06/11) e decisão ControlID × FLIT (06/11)** |

Fora deste planejamento (é regra da funcionalidade 05, não integração): apuração de faltas no D+1 e reflexos em VA, VT e
refeição (D5).

### 2.3 P2P — eventos de acesso e bloqueio (05, 06, 07, 16; D27) — Onda 3, início em 10/12

**Nunca** imagem facial, modelo ou vetor biométrico: só o **evento de acesso** (P4). O aviso de privacidade deve citar o
uso dos registros pelo PeopleFlow (Seção 11).

| # | Fatia | Tam. | Entregável e critério de pronto | Depende de |
|---|---|---|---|---|
| P2P1 | Proposta de contrato do PeopleFlow para o P2P | P | Documento para acordo com o Jefferson. Eventos com identificador único, pessoa, barreira, sentido (entrada/saída), data e hora e resultado. Bloqueio e desbloqueio com confirmação. Forma de entrega (aviso do P2P ou consulta periódica) e reenvio | — (entregar ao Jefferson **até 30/10**) |
| P2P2 | Simulador de eventos | M | Gera fluxo de eventos fictícios por pessoa e barreira, com repetição, fora de ordem, pessoa desconhecida e queda de conexão; permite "rodar um dia" acelerado | P2P1 |
| P2P3 | Recepção de eventos e "quem está agora" | G | Recebe sem duplicar (identificador do evento), guarda só o evento, mostra a presença atual; registro de cada recebimento | P2P2 |
| P2P4 | Bloqueio no desligamento | M | O desligamento aprovado (16; b1) pede o bloqueio ao P2P, com confirmação, nova tentativa e alerta se não confirmar | P2P2 |
| P2P5 | Ligação com a API do P2P | P | O teste de contrato passa contra a API v1 entregue (unidade 27 de produção, dados reais; não há base com eventos de teste) | **API entregue; usada como entregue (AK-1, Bruno 26/11)** e item do P2P aprovado pelo encarregado na tela Segurança › LGPD (AK-6) |

## 3. Estimativa (mesmo fator da estimativa de 16/10)

| Integração | Escala (conservador) | Ritmo observado (× 0,0915) | **Principal (× 0,0915 × 2)** | Quando é preciso |
|---|---|---|---|---|
| API de centros de custo (CC1–CC4) | 24 – 48 h | 2,2 – 4,4 h | **4,4 – 8,8 h** | Pronta para o teste de 05/11 (véspera 04/11) |
| Ponto pelo AEJ (AEJ1–AEJ3) | 20 – 40 h | 1,8 – 3,7 h | **3,7 – 7,3 h** | Onda 2 (início 11/11; aceite 10/12) |
| P2P (P2P1–P2P5) | 40 – 80 h | 3,7 – 7,3 h | **7,3 – 14,6 h** | Onda 3 (início 10/12; aceite 26/01) |
| **Total** | **84 – 168 h** | **7,7 – 15,4 h** | **15,4 – 30,7 h** | |

Premissas iguais às de 16/10: Bruno com apoio de IA, 30 h por semana, sem reforço; as horas incluem construção, testes
automatizados, revisão, QA no navegador e uma rodada de correção. **Não incluem** o trabalho dos terceiros (Alessandra,
Fabiano, Jefferson, TI), as horas dos pilotos nem a apuração do ponto (regra da funcionalidade 05).

**Onde isso cabe:** a API de centros de custo já está dentro da estimativa da Onda 1 de 16/10 (item c1, 16–32 h da escala).
Este documento detalha o item em fatias e acrescenta o simulador. O AEJ e o P2P entram nas Ondas 2 e 3 e somam ao que lá
for estimado.

## 4. Dependências de terceiros — o que precisa chegar, e até quando

| Dependência | Responsável | Prazo proposto (v2.4) | **Precisa chegar até** | Para qual fatia / teste | Se atrasar |
|---|---|---|---|---|---|
| Contrato da API de centros de custo (Seção 7.1) confirmado | Alessandra | 16/10 | **16/10** (hoje: confirmar se chegou) | CC1–CC2 | Seguimos com o contrato da Seção 7.1 e o simulador |
| Endpoint em homologação testado e cadastro completo no Vértice (D26) | Alessandra | 23/10 | **23/10** (sem folga) | CC4 → teste de 05/11 (Ivonilda) e 09/11 (gestores) | Teste de 05/11 com centros de custo do simulador |
| Credencial de sistema para a API | Alessandra / TI | junto com o endpoint | **23/10** | CC4 | Idem |
| Documentação de integração do ControlID | Fabiano (DP) | 30/10 | **30/10** | AEJ1 (conferir a versão do leiaute) | AEJ1 segue pelo texto da Portaria 671 |
| Arquivos de exemplo, inclusive o atual do FLIT | Fabiano (DP) | 06/11 | **06/11** | AEJ3 | AEJ3 fica para depois da escolha; Onda 2 testa com AEJ fictício |
| Decisão ControlID × FLIT (D28) | Antonio Tadeu | 06/11 | **06/11** | AEJ3 → Onda 2 | Idem |
| Proposta de contrato do PeopleFlow entregue ao P2P | Bruno | — | **30/10** | P2P1 | — (é nosso) |
| Contrato do P2P acordado (D27) | Jefferson | 13/11 | **Entregue:** API v1 (seção AK) | P2P3–P2P4 | — |
| ~~Endpoint do P2P em homologação com eventos de teste~~ | Jefferson | 04/12 | **Não haverá** (AK-1, Bruno 26/11): a API lê a unidade 27 de produção | P2P5 | Testes automatizados seguem com o simulador (P2P2), sempre com dado fictício |
| Aviso de privacidade citando o uso dos eventos do P2P | Antonio Tadeu (encarregado) | — | Continua exigido (v2.4); **deixou de ser condição para ler evento real** (AK-1) | — | A leitura só começa com o item do P2P aprovado pelo encarregado na tela Segurança › LGPD (AK-6) |

"Precisa chegar até" segue a mesma regra de 16/10: a véspera do teste menos os dias úteis para integrar e testar.

## 5. Ordem proposta

1. **Agora (Onda 1):** CC1 e CC2 com o simulador. CC3 assim que a cópia tiver dados. CC4 em 23/10, quando a homologação
   do Vértice estiver pronta. Em paralelo, entregar a proposta de contrato do P2P (P2P1) até 30/10.
2. **Onda 2 (a partir de 11/11):** AEJ1 e AEJ2 com arquivos fictícios. AEJ3 depois de 06/11 (exemplos e decisão).
3. **Onda 3 (a partir de 10/12):** P2P2 a P2P4 com o simulador. P2P5 contra a API v1 entregue (AK-1). Antecipação aprovada
   (AK-4, 26/11): antes de 04/12, só o adaptador, o simulador e as tabelas, sem ligar na 8443; o resto depois do aceite.
4. **Refazer esta conta em 23/10**, junto com a revisão da estimativa de 16/10, com as horas reais da semana.
