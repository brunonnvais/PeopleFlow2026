> **Origem:** documento da R0, escrito em 07/10/2026 no repositório do PROTÓTIPO .NET (`C:\Projetos\PeopleFlow`, branch `rebaseline/peopleflow-v2.1`). Caminhos de código, testes e ADRs citados aqui referem-se àquele repositório (tag `prototype/v2.0-dotnet-sprint3-approved`), não a este.

# 02 — Impacto sobre o código atual (protótipo .NET)

O código .NET 10 / Blazor / EF Core é agora **PROTÓTIPO EXECUTÁVEL / REFERÊNCIA FUNCIONAL E TÉCNICA** da baseline v2.0. Não é convertido nem traduzido classe a classe. Nenhuma funcionalidade nova entra nele sem autorização explícita.

Referências Git:
- `prototype/v2.0-dotnet-sprint3-approved` → `419804c` (Sprint 3 / F01 aprovado).
- Branch `rebaseline/peopleflow-v2.1` parte de `f23bc18` (= aprovado + 3 correções pedidas no início do Sprint 4: rótulo "ID de correlação", tempos do SignalR configuráveis, registro do encerramento do Sprint 3). Sem código de F02.
- Branch `wip/f02-v2.0-interrompido` → `77f60b4` (F02 interrompido; não continuar). A `main` também contém os 5 commits de F02 (não houve reescrita de histórico).

Legenda: **[REUTILIZAR COMO REGRA]** regra de negócio/segurança a reimplementar igual · **[REUTILIZAR COMO TESTE/ESPECIFICAÇÃO]** cenários e casos de teste a portar · **[REUTILIZAR COMO UX]** comportamento de tela · **[REIMPLEMENTAR]** precisa existir na nova stack · **[DESCARTAR]** específico de .NET/Blazor · **[INVESTIGAR]** depende do padrão do ImobGest ou de decisão.

| Parte do protótipo | Situação na v2.1 | Classificação | Observação |
|---|---|---|---|
| Camadas Domain/Application/Infrastructure/Web | Princípio continua (regras no servidor, integrações atrás de adapter) | [REUTILIZAR COMO REGRA] + [INVESTIGAR] | Estrutura de pastas segue o padrão do ImobGest |
| Blazor Interactive Server, circuito, reconexão (ADR 0006, 0021, 0022) | Não se aplica (JS puro) | [DESCARTAR] (mecanismo) + [REUTILIZAR COMO REGRA] (lições) | Lições valem: estado navegável na URL; nada clicável sem handler; detectar conexão morta e avisar; nunca perder ação em silêncio (ver doc 08) |
| EF Core, migrations EF, `IDbContextFactory` | Não se aplica | [DESCARTAR] (ferramenta) / [INVESTIGAR] (padrão de migrations do ImobGest) | O esquema MySQL atual serve de referência de modelo |
| F35 — perfis dinâmicos, matriz perfil × módulo × ação, `EnsureAsync` em todo caso de uso, último administrador, nível de sigilo | Vigente (agora M0, perfis iniciais definidos) | [REUTILIZAR COMO REGRA] + [REUTILIZAR COMO TESTE] + [REIMPLEMENTAR] | Perfis ADMIN/RH/DP/GESTOR/COLABORADOR viram seeds; **nunca enum** |
| F35 — autenticação de desenvolvimento por cookie | Autenticação única (P4) a definir com o padrão da casa | [DESCARTAR] + [INVESTIGAR] | Autenticação do ImobGest |
| F36 — catálogo em código + valor no banco, concorrência, auditoria | Vigente (versão básica na M0); "cadastros com status ativo/inativo editáveis pelo RH" | [REUTILIZAR COMO REGRA] + [REUTILIZAR COMO TESTE] + [REIMPLEMENTAR] | v2.1 amplia F36 para cadastros (tipos, regras), não só parâmetros escalares |
| F37 — trilha append-only, before/after, máscara de sensíveis, triggers no MySQL, usuário de menor privilégio, `IChangeApprovalGate` | Vigente (M0) | [REUTILIZAR COMO REGRA] + [REUTILIZAR COMO TESTE] + [REIMPLEMENTAR] | Scripts SQL de triggers e de usuário de menor privilégio são reaproveitáveis quase como estão; D10 continua pendente (doc 05) |
| F37 — tela de auditoria com nomes amigáveis | Vigente | [REUTILIZAR COMO UX] | Mapa de rótulos é especificação de UX |
| F38 — `GridRequest`/`GridResult`, filtros/ordenação/paginação no servidor, estados (carregando/vazio/erro/negado), cartões no celular, Filtrar/Enter | Vigente (M0); deve usar biblioteca do ImobGest | [REUTILIZAR COMO REGRA] + [REUTILIZAR COMO UX] + [INVESTIGAR] | Componentes do ImobGest substituem os componentes Blazor |
| F03 — sincronização idempotente, execução única, checkpoint, conciliação, histórico, simulador | Vigente na M1 (1.1), D26 em aberto | [REUTILIZAR COMO REGRA] + [REUTILIZAR COMO TESTE] + [REIMPLEMENTAR] (na M1) | Não portar na M0 |
| F01 — Position × Occupancy, centro ativo, E3 técnico, deep links, centros vazios, inativação, não encontrado | Vigente na M1; **ocupação passa a depender do F39** | [REUTILIZAR COMO REGRA] + [REUTILIZAR COMO UX] + [REUTILIZAR COMO TESTE] (na M1) | Ocupante deixa de ser texto fictício: será o colaborador do F39 |
| F02 (WIP interrompido) | Vigente na M1, com D3 = **preenchimento manual** e backlog citando importação das políticas | [INVESTIGAR] | Sigilo no servidor e "salário nunca no payload" são [REUTILIZAR COMO REGRA]; decisões de origem do salário precisam ser revistas com a v2.1 |
| Seeds de desenvolvimento (usuários fictícios) | Princípio vigente (dados fictícios) | [REUTILIZAR COMO REGRA] | Perfis iniciais oficiais agora existem |
| Testes: unitários (xUnit), componente (bUnit), MySQL (Testcontainers), E2E (Playwright + Edge) | Princípio vigente; ferramentas a alinhar com a nova stack | [REUTILIZAR COMO TESTE/ESPECIFICAÇÃO] | ~250 cenários viram especificação executável a portar; Playwright tem versão Node nativa |
| `TestDatabaseGuard` (bancos `pf_it_*`/`pf_e2e_*`) | Vigente | [REUTILIZAR COMO REGRA] | Repetir na nova stack desde o dia 1 |
| ADRs 0001–0022, convenções, decisões em aberto, rastreabilidade | Contexto histórico | [REUTILIZAR COMO REGRA] (decisões de segurança e lições) / histórico | Cada ADR marcado como aplicável ou não (doc 08) |
| Scripts `deploy/mysql/` (triggers de auditoria, usuário de menor privilégio) | Vigente | [REUTILIZAR COMO REGRA] | SQL independe da linguagem |

## Consequências imediatas
1. O protótipo fica congelado. Correções nele só com autorização explícita.
2. Nada da nova stack começa antes de confirmar o padrão do ImobGest (tarefa 0.1).
3. O banco de Development atual (`peopleflow_dev`) contém a migration de F02 (`AddJobs`), aplicada quando o WIP rodou. É ambiente de protótipo; não foi alterado de forma destrutiva.
