# b6 — Grupos de usuários (35, v2.4 6.7; D54, D58)

Plano curto. Item 2 da entrega 1.0 com dados reais (mandato de 15/10/2026). Base: main em `fcfc312` (b2 aprovado).

## O que entra
- **"Perfis de acesso" passam a se chamar "Grupos de usuários"** em toda a interface, nas mensagens, no CSV
  (`peopleflow-grupos-AAAA-MM-DD.csv`) e nos endereços (`/grupos`, `/api/grupos`). Os endereços antigos `/perfis…`
  levam ao novo.
- **A trilha de auditoria não muda:** por dentro, o módulo continua `access-profiles`, a entidade da trilha continua
  `access-profile` e as tabelas continuam as mesmas ([DECISÃO TÉCNICA]). O histórico já gravado continua aparecendo no
  grupo (teste com item gravado antes da troca de nome). Só o texto mostrado muda; a trilha nunca é reescrita.
- **Grupos iniciais** (seed; grupos são dados, nunca enum): ADMIN, RH, DP, GESTOR, **DIRETORIA** e **GESTOR DE ÁREA**
  (código `GESTOR_AREA`). O **COLABORADOR sai**: não é mais criado. Num banco que já o tem (desenvolvimento), ele é
  **inativado, não apagado**, para a trilha continuar íntegra. A decisão é do Bruno (15/10/2026), dentro da [PROPOSTA]
  de grupos iniciais da v2.4. Até 25 usuários (D53: DP, RH, diretoria, gestores).
- **"Ver salário"** é permissão própria na matriz (S1 [DEF]): módulo "Salário" × ver. **Nenhum grupo a recebe no seed:**
  os membros iniciais são definidos pelo Tadeu antes de 04/11 (S6 [DEF]). Hoje nenhuma tela mostra salário (F41
  descarta o valor, P-72). A permissão passa a valer quando o salário aparecer (b8 e 1.1, funcionalidade 48).
- **"Ver CPF"** já existe ("CPF do colaborador × ver", b2) e continua dada a grupos.
- **O ADMIN não vê salário** (S4, [PROPOSTA] adotada pelo Bruno; provisório). Regra de segregação, sem nome de grupo
  no código: **quem administra grupos ("Grupos de usuários × editar") não recebe "Salário × ver".** A tela recusa salvar
  um grupo com as duas, e o autorizador nega o salário a quem tiver as duas, mesmo somando grupos (P-87).

## Permissões dos grupos novos (assunções, com origem)
| Grupo | Permissões | Origem |
|---|---|---|
| DIRETORIA | Colaboradores × ver (CPF mascarado) | P-85 ([ASSUNÇÃO FUNCIONAL TEMPORÁRIA]) |
| GESTOR DE ÁREA | Colaboradores × ver; CPF × ver; Auditoria × ver; Importador × ver; Checagem eSocial × ver (dados do DP); Parametrização × ver (RH, temporário) | S7, S8 [DEF]; mapeamento P-86 |
| ADMIN, RH, DP, GESTOR | Como hoje | F35, P-40, P-51, P-56, P-64, P-83 |

Não estão aqui (outros itens): a aprovação pela dupla checagem da troca de membros e da inclusão do Gestor de área
(S5, S9) entra no **b1**. O cadastro de usuários e de quem está em cada grupo entra no **b5**.

## Testes
Unidade: seed (grupos novos, sem COLABORADOR), segregação (matriz recusada; autorizador nega somando grupos), textos
"grupo", histórico antigo legível. HTTP: `/api/grupos`, CSV, endereço antigo. E2E: tela "Grupos de usuários",
menu, matriz com "Salário". Usuários fictícios: `diretoria.ficticio` e `gestor-area.ficticio` no lugar de
`colaborador.ficticio` (inativado no banco de desenvolvimento).
