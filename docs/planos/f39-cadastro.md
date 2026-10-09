# Plano curto — F39 Cadastrar, editar e desligar colaborador (M0 / entrega 1.0)

> **Situação:** PLANO **aprovado** pelo Bruno em 09/10/2026, com as decisões abaixo. Branch: `feature/m0-f39-cadastro`.
>
> **Decisões da revisão:** (1) editar colaborador desligado: **mantido** como o núcleo já faz (corrige os outros campos sem mudar a situação) — a v2.1 não proíbe e bloquear seria regra inventada; pergunta **P-61** para o Tadeu/RH. (2) D10 na tela e políticas de teste de P-24/P-34 só em dev/teste: **aprovados como propostos**.

## 1. Origem e escopo
- **v2.1, F39 [DEF]:** "Cadastro mínimo mantido no PeopleFlow: o DP cadastra, edita e desliga o colaborador (ativo, afastado, desligado), com matrícula, admissão, função, vínculo e unidade. Admissões e desligamentos passam a ser mantidos aqui. Os fluxos completos (admissão digital, demissão com checklist e bloqueio no P2P) continuam na entrega 2.1 (12, 16)."
- **Já existe (M0-B0, aprovado):** regras e casos de uso no núcleo (`collaborator-service.js`: cadastrar, editar, desligar), com F35 + portão D10 + auditoria F37 e concorrência otimista. **Este trabalho não cria regra nova:** expõe esses casos de uso por API e tela, a partir da lista do F38.
- **Fora:** admissão digital (F12) e demissão com checklist (F16), da 2.1; importação (F40); nome, CPF e empresa (P-17, P-58); tela de auditoria.

## 2. Campos — só os da v2.1
| Campo | Tipo | Validação (já no núcleo) | Pergunta aberta |
|---|---|---|---|
| Matrícula | texto | obrigatório; até 200 caracteres; espaços normalizados; único pela **chave funcional** | P-24, P-32 (o que é único: matrícula? matrícula + empresa?) |
| Admissão | data | obrigatória; data de calendário válida (dd/mm/aaaa) | **P-59**: data futura sem regra (hoje aceita) |
| Função | texto | obrigatório; até 200; texto como está (D24) | (P-20 do backlog: livre ou ligada a cargo — F02 é da M1) |
| Vínculo | texto livre | obrigatório; até 200 | **P-60** (lista fechada?); sem lista inventada |
| Unidade | texto | obrigatória **ou** pode ficar pendente = política | P-33, P-34 |
| Situação | lista | ativo, afastado, desligado (F39 [DEF]) | P-37 (transições) |

**Nenhum outro campo** (F39-RN-001). Sem "nome" até a resposta da **P-58**; sem CPF e empresa até a **P-17**.

## 3. Comportamento
- **Cadastrar** (DP): situação inicial **ativo ou afastado**. Cadastro já como desligado = bloqueado como pendente (P-37).
- **Editar** (DP): todos os campos, com a versão lida (concorrência otimista: "o registro foi alterado por outra pessoa"). Ativo ↔ afastado pela edição = **[ASSUNÇÃO FUNCIONAL TEMPORÁRIA]** (P-37). Desligado → outra situação (readmissão) = **pendente** (P-37), com mensagem. Editar os **outros** campos de um desligado (sem mudar a situação) é permitido, como o núcleo já faz (decisão 1; P-61).
- **Desligar** (DP): ação própria, com confirmação ("Desligar o colaborador F-0001?"). Usa a ação **editar** da matriz (**[ASSUNÇÃO FUNCIONAL TEMPORÁRIA]** P-39). **Sem data nem motivo** (P-38).
- **Permissões (servidor):** cadastrar/editar/desligar só com "colaboradores × criar/editar" (seed: só o DP, F39). ADMIN e RH veem a lista e o detalhe **somente leitura** (P-51). GESTOR e COLABORADOR: 403. Os botões aparecem pelas permissões de `/api/usuarios/me`; a proteção é a do servidor (inclusive por URL/ID direto).
- **Políticas obrigatórias do núcleo (P-24, P-34):** o caso de uso de escrita **não monta** sem elas. Proposta:
  - Development/Test: políticas **de teste** declaradas (chave = matrícula; unidade opcional), como no seed fictício — **[ASSUNÇÃO TÉCNICA TEMPORÁRIA]**, nunca decisão;
  - qualquer outro ambiente: **sem política → escrita indisponível** (falha fechada), com a mensagem "Cadastro indisponível: decisão pendente (P-24/P-34)".

## 4. Como a D10 aparece na tela (sem declarar cumprida)
D10 [DEF]: "Qualquer alteração exige dupla checagem e aprovação." Quem faz a segunda checagem está **em aberto (P-23)**. O portão já existe e **nenhuma implementação cumpre D10** (`d10Compliant: false`).

- **Development/Test** (portão provisório que aplica direto): aviso fixo no formulário e na confirmação, antes de salvar:
  > "Ambiente de desenvolvimento: a alteração é gravada direto. **A dupla checagem e aprovação (D10) ainda não está implementada** — o fluxo está em definição (P-23). Toda alteração fica registrada na auditoria."

  Depois de salvar: "Alteração gravada e registrada na auditoria." **Nunca** "aprovada" nem "conferida".
- **Produção/homologação** (portão que recusa tudo): o formulário mostra o aviso "Esta alteração exige dupla checagem e aprovação antes de ser aplicada. O fluxo de aprovação ainda não está disponível." e o servidor recusa (nada é gravado).
- O modo vem do servidor (ex.: `GET /api/colaboradores/:id` ou `/api/usuarios/me` informam `d10: { cumprida: false, modo: "aplica-direto-desenvolvimento" | "recusa" }`), nunca de suposição do navegador.

**Consequência a decidir com o Tadeu (risco para fechar a M0):** enquanto a P-23 não for respondida, **nada do F39 pode ser gravado em produção** — a Meire não consegue manter admissões e desligamentos no piloto. O marco M0 só fecha com o piloto usando.

## 5. API (padrão da casa, `/api/`)
| Método e caminho | Uso | Erros |
|---|---|---|
| `GET /api/colaboradores/:id` | detalhe (ver) | 401, 403, 404 |
| `POST /api/colaboradores` | cadastrar | 400 (campo), 403, 409 (chave duplicada), 422 (pendente P-37), 409 D10 recusada |
| `PUT /api/colaboradores/:id` | editar, com `versao` | 400, 403, 404, 409 (concorrência ou D10), 422 (P-37) |
| `POST /api/colaboradores/:id/desligar` | desligar, com `versao` | 403, 404, 409, 422 |

Escrita só JSON e mesma origem (proteção CSRF já existente). Mensagens do núcleo, sem valores digitados.

## 6. Telas
- **Lista (F38):** botão "Novo colaborador" (verde, só com criar) e, por linha/cartão, "Visualizar" (ciano) que abre o detalhe.
- **Detalhe/edição** `/colaboradores/:id` (título sem a matrícula nem o id na aba): campos em uma coluna no celular, alvos de 44 px; "Editar" e "Desligar" (vermelho) só com editar; ADMIN/RH em somente leitura.
- **Novo** `/colaboradores/novo`: mesmo formulário.
- Erros por campo, mensagem única que some ao corrigir (lição B7), validação no servidor; um clique = uma gravação (botão desabilitado enquanto envia); volta à lista mantendo os filtros.

## 7. Testes previstos
- **Unitários (HTTP):** 401/403/404; DP cria, edita, desliga; ADMIN/RH 403 na escrita e 200 no detalhe; GESTOR 403; versão desatualizada → 409; chave duplicada → 409; readmissão → 422; produção sem política → indisponível; portão que recusa → 409 sem gravar; nada de valor digitado no log.
- **Integração (MySQL):** criar/editar/desligar grava cadastro **e** trilha na mesma transação; falha do portão não grava nada.
- **E2E (Edge):** DP cadastra pela lista e volta com o filtro; edita; desliga com confirmação; aviso D10 visível antes de salvar; RH vê sem botões; GESTOR sem acesso; conflito de versão em duas abas; celular 390 px sem rolagem.

## 8. Perguntas que afetam o F39
| ID | Pergunta | Trava o quê | Enquanto isso |
|---|---|---|---|
| P-17 / P-58 | Nome, CPF e empresa no cadastro? LGPD na listagem? | Utilidade da lista para o RH; carga dos 493 (F40) | Só os campos da v2.1 |
| P-24 / P-32 | Chave funcional (matrícula? + empresa?) | Escrita fora de Development/Test | Política de teste só em dev/test; produção indisponível |
| P-33 / P-34 | Unidade na carga; pode ficar pendente? | Escrita fora de dev/test; importação | Política de teste (opcional) só em dev/test |
| P-37 | Transições (ativo ↔ afastado; readmissão; cadastro já desligado) | Edição de situação | Ativo ↔ afastado = assunção; o resto bloqueado como pendente |
| P-38 | Data e motivo do desligamento | Desligar com data; F41 comparar datas | Desligar sem data |
| P-39 | Desligar = editar ou ação própria na matriz? | Permissão do desligar | Editar (assunção) |
| P-23 | Quem faz a dupla checagem D10? | **Qualquer gravação em produção** | Portão recusa fora de dev/test; aviso na tela |
| P-59 | Admissão futura? | Validação da admissão | Aceita (sem regra) |
| P-60 | Vínculo: texto livre ou lista? | Campo vínculo | Texto livre |
| P-61 | Colaborador desligado pode ter dados corrigidos? Quem pode? | Edição de desligado | Permitido ao DP (outros campos, sem mudar a situação), como o núcleo já faz |
