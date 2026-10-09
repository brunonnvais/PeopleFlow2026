# Plano curto — F35 Perfis de acesso: tela de administração (M0 / 1.0) — fase A

> **Situação:** PLANO **aprovado** pelo Bruno em 09/10/2026, com as decisões e os cuidados da seção 7. Branch: `feature/m0-f35-perfis`.

## 1. Por que esta tela agora
- **F35 [DEF]:** "Matriz perfil × módulo × ação (ver, criar, editar, aprovar, excluir, exportar); perfis ADMIN, RH, DP, GESTOR e COLABORADOR; o nível do perfil define o que cada um vê" — pré-requisito de todas as telas (Seção 8).
- **O núcleo já existe** (M0-B0, `access-admin-service`): criar perfil, ativar/inativar, conceder e retirar permissão, com
  portão D10 + auditoria e a proteção do último administrador (F35-RN-007). Esta fase só **expõe** isso por API e tela.
- **Mesmo modo do F39:** em desenvolvimento a alteração é gravada direto, com o aviso da D10 citando a P-23; fora de
  dev/teste o servidor recusa. Nada depende de P-58 nem do item 9.
- **Valor:** as decisões provisórias de acesso (P-51, P-56, P-40) passam a ser ajustáveis pela tela, sem código.

## 2. Escopo
**Fase A (esta branch) — perfis e matriz:**
- **Lista de perfis** (`/perfis`) com o grid F38: código, nome, situação (ativo/inativo), tipo (oficial do seed ou criado
  na aplicação). Busca e filtro por situação. Botão "Novo perfil" com a permissão de criar. **CSV** (F-07, ajuste do QA de 09/10/2026): mesmo padrão
  do F38 (busca e filtro, ";", UTF-8 com BOM, CRLF), com a ação "perfis × exportar"; no seed só o ADMIN (P-64 provisória).
- **Detalhe do perfil** (`/perfis/:id`): dados, **matriz** módulo × ação com caixas de seleção, ativar/inativar.
  Cada marcação/desmarcação é **uma alteração** (conceder/retirar) com o aviso da D10 e registro na auditoria; o
  histórico do perfil (F37) aparece para quem tem "auditoria × ver".
- **Novo perfil:** código (maiúsculas, números e "_", como o núcleo já exige) e nome. Perfil criado **nunca** recebe a
  identidade técnica dos oficiais (`systemKey`).
- Item de menu "Perfis de acesso" só com "perfis × ver" (hoje: ADMIN, assunção P-40).

**Fase B (depois, separada) — usuários:** criar login, senha inicial, ativar/inativar, atribuir perfis, vínculo com o
colaborador. **Depende das "Perguntas para o negócio" 1 a 3** (seção 6). O núcleo atual não tem gestão de usuários
(estava "pendente do padrão da casa"; com o login próprio — F-01 — passa a ser nosso).

## 3. Regras (já no núcleo; nada novo)
- Autorização no servidor: ver = "perfis × ver"; criar = "perfis × criar"; ativar/inativar e matriz = "perfis × editar".
- **Último administrador:** a tela mostra a recusa do servidor ("A alteração deixaria o sistema sem nenhum usuário ativo
  capaz de administrar perfis.") ao inativar o perfil ou retirar a permissão que deixaria ninguém administrando.
- Perfil inativo não concede nada; usuário com vários perfis = **união** (assunção P-47). Mudança vale na próxima ação
  (sem cache).
- **A matriz só mostra as ações que cada módulo usa de fato no código** ([DECISÃO TÉCNICA], derivada do código, sem
  regra nova) — evita 42 caixas, muitas sem efeito (16 caixas desde o QA de 09/10/2026; eram 15):

  | Módulo | Ações na matriz |
  |---|---|
  | Perfis de acesso | ver, criar, editar, exportar |
  | Cadastro de colaboradores | ver, criar, editar, exportar |
  | Auditoria | ver |
  | Valores sensíveis da auditoria | ver (marcado como **sensível**; ver pergunta 4) |
  | Parametrização | ver, editar |
  | Importador de planilhas | ver, criar |
  | Checagem eSocial | ver, criar |

  "Aprovar" e "excluir" não aparecem: nenhum caso de uso os usa ainda (a aprovação depende da D10/F32).
- Tudo auditado; nenhum texto diz que a D10 foi cumprida.

## 4. API
| Método e caminho | Uso | Permissão |
|---|---|---|
| `GET /api/perfis` | lista (grid F38) | perfis × ver |
| `GET /api/perfis/:id` | detalhe + matriz (módulos, ações possíveis, marcadas) | perfis × ver |
| `POST /api/perfis` | criar | perfis × criar |
| `PUT /api/perfis/:id/situacao` `{ ativo, versao }` | ativar/inativar | perfis × editar |
| `PUT /api/perfis/:id/permissoes` `{ permissoes: [{ modulo, acao }], versao }` | grava a matriz **de uma vez** (seção 7) | perfis × editar |
| `GET /api/perfis/:id/historico` | histórico (F37) | perfis × ver + auditoria × ver |

Permissão antes de qualquer validação (403), erros com campo, 409 para versão desatualizada e para a D10 recusada,
`semMudanca` quando nada muda (como no F39).

## 5. Testes previstos
- **Unitários (HTTP):** os 5 perfis (só ADMIN administra hoje); criar com código inválido/repetido; conceder e retirar;
  último administrador recusado (inativar e retirar); perfil inativo deixa de conceder na próxima requisição; ações fora
  da matriz recusadas; portão D10 que recusa; log sem valores.
- **Integração (MySQL):** conceder/retirar grava permissão **e** trilha na mesma transação; duas retiradas simultâneas
  não removem juntas os últimos administradores (serializável).
- **E2E (Edge):** ADMIN cria um perfil, concede "colaboradores × ver", um usuário de teste com esse perfil passa a ver a
  lista; inativar o perfil tira o acesso; tentar tirar o último administrador mostra a recusa; RH/DP sem o item de menu
  e 403; 390×844 (matriz em cartões por módulo, sem rolagem horizontal).

## 6. Perguntas para o negócio (para encaminhar)
1. **Quem cuida dos acessos?** Hoje, provisoriamente, o perfil ADMIN cria perfis e define o que cada perfil pode fazer.
   *Pergunta pronta:* "Quem deve ter o poder de criar perfis e definir o que cada perfil pode ver e fazer no PeopleFlow?
   Só a TI, ou também alguém do RH?" (P-40)
2. **Como as pessoas recebem o acesso (fase B)?** *Pergunta pronta:* "Quem cria o login de cada pessoa (por exemplo, da
   Meire no piloto)? Como a senha inicial chega até ela? Ela deve trocar a senha no primeiro acesso? E quem a ajuda se
   esquecer a senha (não temos envio de e-mail no PeopleFlow)?"
3. **Usuário e colaborador (fase B):** *Pergunta pronta:* "O login de um colaborador precisa ficar ligado ao cadastro
   dele (para, no futuro, ele ver os próprios dados)? Gestores e o pessoal do RH/DP também são colaboradores
   cadastrados?" (regra do projeto: Pessoa ≠ Usuário ≠ Colaborador; nada é ligado sem decisão)
4. **Dados sensíveis:** *Pergunta pronta:* "Quem pode ver os valores sensíveis (por exemplo, salários) quando eles
   aparecerem no histórico de alterações?" (P-48; hoje ninguém)
5. **Vários perfis:** *Pergunta pronta:* "Se uma pessoa tiver dois perfis (por exemplo, DP e GESTOR), ela pode fazer tudo
   o que qualquer um dos dois permite?" (P-47; hoje sim, provisório)
6. **Confirmar as decisões provisórias de acesso** (P-51, P-56, P-40): "ADMIN, RH e DP veem a lista de colaboradores;
   só o DP exporta; ADMIN e DP veem o histórico — está certo?" (P-56 e P-40 já estão na pauta do Tadeu, itens 11 e 12; P-51 ainda não)

## 7. Decisões e cuidados da revisão (09/10/2026)
- **Matriz com 16 caixas (eram 15; o QA de 09/10/2026 incluiu "perfis × exportar" para o CSV da lista), vinda do catálogo do código:** cada módulo declara no catálogo (`core/access/catalog.js`) as
  ações que algum caso de uso usa; uma ação nova passa a aparecer na matriz quando um caso de uso passar a usá-la (e for
  declarada no catálogo junto). Nada de lista fixa na tela.
- **Nunca ficar sem administrador** (no servidor, com teste de integração): vale para inativar o perfil, para retirar
  a permissão de administrar perfis do último perfil ativo que a tem e para o próprio ADMIN tirar de si o acesso.
  "Administrar perfis" = **ver e editar** perfis (sem "ver" a pessoa não chega à tela). Recusa: **"Pelo menos um perfil
  ativo precisa administrar perfis."** (a verificação exige também um usuário ativo nesse perfil).
- **Efeito imediato:** a permissão é conferida no servidor a cada requisição (nunca guardada no cookie). Testes: tirar
  "exportar" do DP → a próxima chamada do CSV do dp.ficticio dá 403 sem novo login; inativar um perfil → os usuários dele
  perdem o acesso na próxima requisição.
- **Nome do perfil único** sem diferenciar maiúsculas e sem espaços nas pontas (mesma lição da matrícula), com garantia
  no banco e teste.
- **Perfis oficiais do seed** (ADMIN, RH, DP, GESTOR, COLABORADOR): a v2.1 não diz se podem ser renomeados ou inativados
  → pergunta **P-63**. Até a resposta: **nesta fase nenhum perfil é renomeado** (código e nome ficam como criados);
  **o perfil oficial ADMIN não pode ser inativado** [DECISÃO PROVISÓRIA do Bruno] (identificado pela identidade técnica
  do seed, nunca pelo texto); os demais oficiais podem ser inativados, sempre com a regra do administrador.
- **Matriz gravada de uma vez:** marcar/desmarcar e depois "Salvar alterações", **numa transação só**, com controle de
  versão do perfil (409 se outra pessoa alterou). Na auditoria, **um item por permissão** concedida ou retirada; o
  histórico mostra "Colaboradores · exportar: de Não → para Sim". Salvar sem mudança: "Nenhuma alteração para salvar."
  (regra do F37: não grava nem cria trilha).
- **D10:** aviso igual ao do F39 (cita a P-23, nunca "aprovada"); fora de dev/teste o servidor recusa (com teste).
- **Acessibilidade e celular:** cada caixa com rótulo completo ("Colaboradores — exportar"), agrupadas por módulo
  (fieldset/legend), alvos de 44 px; a 390×844 a matriz vira lista por módulo, sem rolagem horizontal.
- **Permissões:** só quem administra perfis vê o menu e as telas; os demais recebem 403 na API e não veem o item. Teste
  com os 5 perfis.

## Ajustes do QA de 09/10/2026 (antes do merge)
1. **Uma só região de status** (componente compartilhado `components/form-status.js`, F39 e F35): o aviso de sucesso
   e os erros ficam no mesmo lugar; cada novo envio limpa a região; só um elemento anuncia (role="status" ou "alert").
2. **CSV da lista de perfis** (F-07) com "perfis × exportar"; seed: só o ADMIN (P-64 provisória).
3. Histórico: "Inativação" e "Ativação" como operação (coerente com o "Desligamento" do F39).
4. Depois de gravar um perfil, a tela relê `/api/usuarios/me` e redesenha o menu.
5. Diálogo de inativar: "Quem usa este perfil perde, na próxima ação, as permissões que vêm só dele."
6. Permissão sensível marcada: aviso "Permissão sensível: quem pode ver valores sensíveis ainda não foi definido
   (P-48)." Só aviso; não cria regra.
