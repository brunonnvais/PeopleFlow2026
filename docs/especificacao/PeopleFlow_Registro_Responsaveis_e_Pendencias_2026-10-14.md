# PeopleFlow — Registro de Responsáveis e Pendências

_Atualizado em 14/10/2026, com as decisões D51 a D58 da Especificação Funcional v2.4. Substitui a versão de 09/10/2026, que fica registrada nas seções 5 e 6._

## 1. Datas da Fase 1 (aceitas pelo desenvolvimento)

Fase 1: 13/10/2026 a 26/01/2027. Aceites: **12/11** (Onda 1), **10/12** (Onda 2) e **26/01** (Onda 3). Testes mantêm as datas do cronograma de 08/10; há 2 dias úteis de correção e reteste depois do último teste de cada onda. O pacote de cada onda não mudou. 25/01 é feriado municipal em São Paulo: se valer para a equipe, o aceite final vai para 27/01.

## 2. Dependências externas

| Demanda | Responsável | Prazo | Status | Necessária para |
|---|---|---|---|---|
| API de centros de custo no Vértice: contrato do endpoint | Alessandra | 16/10 | A confirmar com ela | Onda 1 (teste da Ivonilda em 05/11) |
| Endpoint testado e cadastro completo no Vértice (697 códigos, 473 ativos) | Alessandra | 23/10 | A confirmar; "em conclusão" não é "pronto" | Onda 1 |
| Contrato da API de eventos do P2P | Jefferson | 13/11 | A confirmar | Onda 3 (início em 10/12) |
| API do P2P em homologação com eventos de teste | Jefferson | 04/12 | A confirmar | Onda 3 |
| Documentação de integração do ControlID | Fabiano (DP), cobrança do Tadeu | 30/10 | A confirmar | Onda 2 (início em 11/11) |
| Arquivos de exemplo, inclusive o atual do FLIT | Fabiano | 06/11 | A confirmar | Onda 2 |
| Decisão ControlID × FLIT | Tadeu | 06/11 | Sem decisão, a Onda 2 fica só com FLIT | Onda 2 |
| Descrição da regra de VA, refeição e VT (D5) | Ivonilda descreve; time da Meire revisa | 30/10 | A confirmar | Onda 2 (relatório) |
| Contrato da integração financeira (módulo C), por API; o Vértice recebe a liquidação | Priscila | Fase 2 | Definido, não negociável (D42) | Entrega 2.2 |

Alessandra, Jefferson e Fabiano são do time do Tadeu: os prazos são negociáveis. Tadeu envia o cronograma a eles depois de fechado.

## 3. Aceites e envios

| Quem | Situação |
|---|---|
| Bruno e Priscila | Aceite dado em 09/10/2026 |
| Alessandra, Jefferson, Fabiano | Tadeu envia o PDF do cronograma e pede a confirmação dos prazos |
| Meire e Ivonilda | Confirmar datas de teste (04/11 e 05/11; 03/12 e 04/12; 18/01 e 19/01) e a descrição da regra de VA (30/10) |
| AAV | Validação da estrutura em 09/11; aceite do cronograma pela Diretoria (apresentação executiva v2.2) |

## 4. Pontos de atenção

1. **Treinamento dos pilotos e virada para produção:** o cronograma exige o treinamento para declarar "100% entregue" e não há data nem item. Decisão do Tadeu: manter, com alerta. Sugestão: fixar a data do treinamento ainda na Onda 1.
2. **Cadastro de centros de custo no Vértice:** sem ele completo, o endpoint de 23/10 não serve a Onda 1. Pedir confirmação à Alessandra.
3. **Correção sobreposta à construção:** a correção de cada onda coincide com o início da seguinte (11/11 e 10/12). O mesmo desenvolvedor corrige e constrói; os 2 dias não são folga total.
4. **Estimativa antiga superada:** horas e prazo da v2.0 (9 a 14 meses de comparação) não valem; o cronograma implica cerca de 3,5 meses para a Fase 1 com 2 pessoas. A Diretoria vai comparar. Falta o custo interno.
5. **Parametrização pelo RH (36):** não aparece no cronograma do Bruno; perguntar se está na Onda 1. (14/10: grupos de usuários, calendário, tipos de efeito e faixas salariais são cadastros e entram na Onda 1; ver seção 7.)
6. **Média salarial (D3):** o cronograma a lista como exigida até a Onda 1; perguntar ao Bruno se bloqueia de fato.
7. **Dedicação** do Bruno e da Priscila (D36) ainda não informada.
8. **LGPD e UX** embutidos no desenvolvimento, sem item próprio (D44). Atualização de 14/10 (D56): o mínimo de LGPD (base legal, perfis com sigilo, trilha de auditoria) passa para a Onda 1, porque o teste de 04/11 usa dados reais.

## 5. Decisões do dia (09/10/2026)

- Não aumentar o pacote das ondas; somar 2 dias úteis de correção e reteste e reprogramar os aceites (D43).
- Relatório de VA/VT/refeição na Onda 2 da Fase 1 (D41).
- Integração financeira por API, não negociável (D42).
- API de centros de custo no Vértice, Alessandra (D26).
- Treinamento e virada mantidos como estão, com alerta (D44).

## 6. Pendências abertas em 14/10/2026

| Pendência | Responsável | Prazo | Necessária para |
|---|---|---|---|
| Confirmar que o pacote da Onda 1 cabe sem mover os aceites, com estimativa de horas | Bruno e Priscila | 16/10 (proposta) | Aceites 12/11, 10/12 e 26/01 |
| Confirmar o mínimo de LGPD na Onda 1 | Bruno e Priscila | 16/10 (proposta) | Teste de 04/11 com dados reais |
| Serviço de e-mail do TI (link, senha provisória, "esqueci a senha") | TI | 30/10 (proposta) | Login dos usuários em 04/11 |
| Conferir como funciona a procuração do Vértice (D50) | Bruno e Priscila, com a Alessandra | A definir | Procuração do gestor de centro de custo |
| Membros iniciais do grupo "ver salário" | Tadeu | 30/10 (proposta) | Teste de 04/11 |
| Valores iniciais das faixas salariais, do calendário e dos tipos de efeito | RH com o DP; Jurídico valida tipos de efeito | 30/10 (proposta) | Testes de 04/11 e 05/11 |
| Conversão do PDF do Alterdata e conferência cruzada da carga | Meire e Ivonilda | Antes de 04/11 | Carga inicial |
| Gestor por centro de custo na área piloto | Ivonilda | 04/11 | Teste da Ivonilda em 05/11 |
| Gestor por centro de custo nas demais áreas | A definir | Sem data (D48) | Onda 1 completa |
| Canal de divulgação da emenda | AAV | A definir (D49) | Onda 1 |
| Aprovador da inclusão do perfil Gestor de área (proposta: AAV) e data de revisão do acesso a RH | Tadeu e AAV | Antes de 04/11 | Perfil Gestor de área (D58) |

## 7. Decisões de 14/10/2026

- Emenda de feriados na Onda 1, consumindo parte da margem de 20% a 30% do Bruno; aceites mantidos (D46).
- Gestor único por centro de custo, com procuração temporária na ausência (D47 a D50).
- Dupla checagem em toda alteração; o gestor aprova o que é da gestão e o RH aprova o resto (D51).
- Carga inicial: PDF do Alterdata convertido por IA; tudo ou nada; conferência automática em 100% e humana em 20%; Meire e Ivonilda se conferem (D52).
- Acesso: até 25 usuários; login criado pelo TI; e-mail com link e senha provisória; troca a cada 90 dias por política interna (D53).
- Grupos de usuários e "ver salário" como cadastro (D54); faixas salariais por percentil como cadastro (D55).
- LGPD mínima na Onda 1; o representante legal da LGPD (encarregado formal) é o Tadeu, e o acúmulo de papéis é mantido por decisão dele, com o risco aceito (D56).
- Onda 1 = entregas 1.0 e 1.1; teste de 04/11 com dados reais (D57).
- Perfil Gestor de área, separado do administrador, com acesso temporário a RH durante a implementação e validação (D58).
