# Plano curto — F37 Consulta da auditoria: "Histórico de alterações" do colaborador (M0 / 1.0)

> **Situação:** PLANO **aprovado** pelo Bruno em 09/10/2026, com os ajustes da seção 7 e a decisão P-40 (a).

## 1. Por que esta tela agora
| Candidata | Depende de respostas do Tadeu? | Situação |
|---|---|---|
| **F37 — consulta da trilha** | **Não** depende de P-23, P-58 nem do item 9: é **só leitura** (a D10 trata de alterações). Precisa só de uma decisão provisória sua: **quem vê** (P-40) | Trilha já gravada por toda alteração do F39; projeção com máscara já existe (`audit-query-service`) |
| F35 — tela de perfis | Toda alteração de perfil passa pela D10 → em produção fica travada pela **P-23**, como o F39 | Núcleo pronto |
| F40 — importador | **Item 9 (P-36)**, P-24/P-32, P-33/P-34, P-17, LGPD (P-25 a P-27) | Motor pronto; carga real bloqueada |
| F41 — eSocial XML | P-17/P-45 (como casar o XML com o cadastro sem CPF), P-28 | Núcleo pronto (XML sintético) |
| F36 — parametrização | Catálogo da 1.0 **vazio** de propósito (P-42) | Nada a parametrizar ainda |

Valor para o piloto: a tela do F39 já diz "Alteração gravada e registrada na auditoria." — o DP passa a **ver** esse registro.

## 2. Escopo (fase A, esta branch)
- **"Histórico de alterações"** no detalhe do colaborador (`/colaboradores/:id`): lista das alterações daquele colaborador, da mais recente para a mais antiga.
- Cada item: **data e hora** (dd/mm/aaaa hh:mm, horário de Brasília), **quem** (login, nunca id técnico — lição B15), **o que** em pt-BR (Cadastro, Alteração, Desligamento — seção 7) e **o que mudou**: campo → antes → depois, com os **rótulos** da tela ("Situação: Ativo → Afastado"; datas dd/mm/aaaa; vazio = "—").
- **Fora** (fase B, branch própria depois): tela geral "Auditoria" com o grid F38 (filtros por período, usuário, operação e tipo; busca com lupa exige definir **o que** se busca — ex.: a matrícula, que hoje está dentro do JSON — decisão técnica a propor). Também fora: exportar a trilha.

## 3. Regras (já no núcleo; nada novo)
- Ver a trilha exige **"auditoria × ver"** (F35, no servidor). Valores sensíveis chegam **mascarados** sem **"valores sensíveis da auditoria × ver"** (P-48; nenhum perfil tem — e o F39 não tem campo sensível).
- O registro canônico não muda; a tela é só **apresentação amigável** (B15). Append-only continua garantido no banco.
- A tela **não** diz "aprovado" nem "conferido" em nenhum item (D10 não cumprida).

## 4. Quem vê a trilha — P-40 **[DECISÃO PROVISÓRIA do Bruno, 09/10/2026; pendente de confirmação do Tadeu]**
**ADMIN e DP** veem o histórico: "auditoria × ver" no **seed** (perfis são dados; nenhum `if` de perfil). RH, GESTOR e
COLABORADOR recebem 403 na API e **não veem a seção** no detalhe (o RH continua vendo o detalhe, sem o histórico).

## 5. API
`GET /api/colaboradores/:id/historico?pagina=N` (20 por página, a mais recente primeiro) → `{ itens: [{ quando, quandoIso, quem, operacao, aplicadaDireto, mudancas: [{ campo, antes, depois }] }], total, temMais }`
- Autorização: "colaboradores × ver" **e** "auditoria × ver" (as duas, no servidor). Sem uma delas: 403.
- Itens do colaborador pelo índice já existente (`entity_type`, `entity_id`), **paginados no servidor** (20 por vez; "Carregar mais").
- **Quem alterou = o login gravado no momento da alteração** (passa a ser gravado no contexto da trilha). Alterações antigas, de antes desta mudança, não têm o login gravado: mostram o login atual marcado "(login atual)"; sem usuário → "usuário não identificado". **Nunca** um id.

## 6. Testes previstos
- **Unitários (núcleo/HTTP):** apresentação (rótulos, datas, situação em pt-BR, mudanças só dos campos alterados, sem id técnico); 403 sem uma das permissões; sensível mascarado; ordem decrescente.
- **Integração (MySQL):** cadastrar → editar → desligar pela API e o histórico mostra as 3 operações com as mudanças certas.
- **E2E (Edge):** DP vê o histórico depois de editar; RH (sem permissão, se a decisão for (a)) não vê a seção; 390×844 em uma coluna, sem rolagem horizontal.

## 7. Ajustes da revisão (09/10/2026)
- Rota própria do histórico, autorizada no servidor ("colaboradores × ver" + "auditoria × ver"); teste de integração com os **5 perfis**.
- **Nunca** mostrar a chave interna: a matrícula é a digitada; o sufixo "#duplicada-<id>" da migração não aparece em lugar nenhum (o histórico só mostra os campos da tela, por lista permitida).
- Operações: **"Cadastro"** (mostra os valores iniciais), **"Alteração"** (só os campos que mudaram, de → para), **"Desligamento"**; rótulos da tela; vazio = "—".
- Valores formatados como na tela: datas dd/mm/aaaa; situação com o rótulo (Ativo/Afastado/Desligado), nunca o valor técnico.
- Data e hora no fuso **America/Sao_Paulo**, dd/mm/aaaa hh:mm.
- D10: cada item pode indicar **"Aplicada direto (dupla checagem ainda não implementada)"**; nunca "aprovada".
- Sem registros: **"Nenhuma alteração registrada."**; colaborador sem trilha (ex.: seed antigo) não quebra a tela.
- 20 mais recentes e **"Carregar mais"** (44 px), paginado no servidor.
- Lista semântica, legível por leitor de tela; a 390×844 uma coluna, sem rolagem horizontal, o de → para empilhado.
- E2E: DP edita um colaborador fictício e vê o item novo no topo; RH abre o mesmo detalhe e não vê a seção.

## 8. Pendências anotadas no QA (09/10/2026, não bloqueiam)
- **"quem" na API:** hoje vem a string pronta "dp.ficticio (login atual)". Preferível devolver `login` e um indicador (ex.:
  `loginGravado: false`) e montar o texto na tela. Fazer quando a rota do histórico for mexida de novo.
- **Carga inicial (F40):** a trilha da importação deve aparecer como "Carga inicial" com o login de quem executou e o nome
  do arquivo (`docs/planos/f40-importador.md`, R2).
- **Salvar sem mudança** (resolvido no QA): não grava, não cria trilha e não muda a versão; a tela diz "Nenhuma alteração
  para salvar.". "Sem mudança nos campos da tela." fica só para entradas antigas ou mudança interna.
