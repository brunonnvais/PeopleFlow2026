# Roteiro de reteste do PeopleFlow — Onda 2 (férias e ponto) — 26/01/2027 — dados fictícios

*Modelo de 17/12/2026. O Bruno preenche a tabela da seção 2 até 23/01, com o que foi anotado nos testes de 15/01 (Meire),
18/01 (Ivonilda) e 20/01 (gestores) e corrigido depois.*

Este roteiro serve para **refazer só o que falhou**. Em cada linha da tabela há:

- **Item:** o passo do roteiro de origem (ex.: "Meire 4.3").
- **Falha original:** o que aconteceu no teste, como a pessoa anotou.
- **Correção:** o que mudou no sistema (em palavras simples) e em que versão.
- **Resultado:** quem refez marca **Passou** ou **Falhou** e, se falhou, o que aconteceu.

Quem refaz cada item é **quem anotou a falha** (ou o Bruno, com o mesmo perfil de usuário, quando a pessoa não puder).

## 0. Antes de começar

| | |
|---|---|
| **Endereço do sistema** | O mesmo dos testes de 15, 18 e 20/01: `https://peopleflow-teste.serbom.com.br` (instância dos **pilotos**, só com **dados fictícios**, separada do 8443). O **Bruno** confirma na véspera — **não depende de nós, aguardando o Henrique** publicar o endereço |
| **Versão** | A versão com as correções é informada pelo Bruno no dia: \_\_\_\_\_\_\_\_ |
| **Dados do teste** | Todos inventados, como nos testes anteriores. Se um item precisar de dado novo (ex.: outro pedido de ausência), o Bruno prepara antes |
| **Quem participa** | Meire, Ivonilda e os gestores, só nos itens deles. O Bruno acompanha |
| **Tempo previsto** | Depende da quantidade de itens (cerca de 5 minutos por item) |

## 1. Como refazer

1. Abra o roteiro de origem no passo indicado na coluna **Item** e refaça **o passo todo** (não só a parte que falhou).
2. Confira o resultado esperado do roteiro de origem e o que a coluna **Correção** diz que mudou.
3. Marque **Passou** ou **Falhou**. Se falhou, escreva o que aconteceu, sem CPF nem salário (use a matrícula fictícia).
4. Se a correção quebrou outra coisa que antes funcionava, anote na seção 3.

## 2. Itens a refazer

| # | Item (roteiro e passo) | Falha original | Correção (o que mudou e versão) | Resultado |
|---|---|---|---|---|
| R-01 | | | | ☐ Passou ☐ Falhou — |
| R-02 | | | | ☐ Passou ☐ Falhou — |
| R-03 | | | | ☐ Passou ☐ Falhou — |
| R-04 | | | | ☐ Passou ☐ Falhou — |
| R-05 | | | | ☐ Passou ☐ Falhou — |
| R-06 | | | | ☐ Passou ☐ Falhou — |
| R-07 | | | | ☐ Passou ☐ Falhou — |
| R-08 | | | | ☐ Passou ☐ Falhou — |
| R-09 | | | | ☐ Passou ☐ Falhou — |
| R-10 | | | | ☐ Passou ☐ Falhou — |

**Itens que não foram corrigidos a tempo** (vão para o termo de aceite como "ficou para depois", com motivo e dono):

| Item | Falha original | Motivo de não corrigir agora | Dono |
|---|---|---|---|
| | | | |
| | | | |

## 3. Passos que dependem de resposta (não são reteste)

Estes passos estavam marcados "não testar ainda" nos roteiros. **Só entram no reteste se a resposta tiver chegado e a mudança
tiver sido feita até 23/01**; senão, vão para o termo de aceite como "ficou para depois".

| Passo de origem | Depende de | Chegou? |
|---|---|---|
| Meire 5.7, Ivonilda 3 (motivos) e 7.8, Gestores 3.5 — justificar ocorrência do ponto | Decisão do Bruno: quem justifica e quem valida (AM-12) | ☐ Sim ☐ Não |
| Meire 7.5 — colunas de VA, refeição e VT | Regra D5 (Meire) | ☐ Sim ☐ Não |
| Ivonilda 8.2 — abrir o anexo e ver a trilha LGPD | Botão de abrir o anexo na tela (não construído) | ☐ Sim ☐ Não |
| Gestores 2.6 — saldos de férias da equipe | Decisão do Bruno (AM-10) | ☐ Sim ☐ Não |
| Gestores 7.4 — alcance do "Visualiza salário" | Confirmação do Tadeu (P-153) | ☐ Sim ☐ Não |
| Marcar os dispensados de registro de ponto reais | Resposta da Maria Clara | ☐ Sim ☐ Não |
| Meire 2.8 — saldos pelo relatório de férias do Alterdata | Relatório da Meire (pedido em 10/12) | ☐ Sim ☐ Não |
| Meire 8 — ficha dos PJ e gestor de cada PJ | Complemento da planilha de 26/11 (Meire) | ☐ Sim ☐ Não |
| Gestores 3.6 — painel do gestor | Decidido em 16/12: fica para depois (vai ao termo como "ficou para depois") | — |

## 4. Algo novo que apareceu no reteste

| Item (ex.: R-03) | O que você fez | O que aconteceu | O que esperava | Tem print? |
|---|---|---|---|---|
| | | | | |
| | | | | |

Mande este documento preenchido para o Bruno pelo e-mail da empresa **no próprio dia 26/01** (o aceite é em 27/01).

---

*Para a equipe: cópia de segurança antes e depois. Cada linha da seção 2 tem um teste automático que cobre a correção (citar o
ID do teste na coluna Correção, ex.: AUS-TC-0xx). Item que falhar de novo no reteste vai para o termo de aceite como "ficou
para depois", nunca é corrigido às pressas no mesmo dia.*
