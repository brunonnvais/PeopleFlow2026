> **Origem:** documento da R0, escrito em 07/10/2026 no repositório do PROTÓTIPO .NET (`C:\Projetos\PeopleFlow`, branch `rebaseline/peopleflow-v2.1`). Caminhos de código, testes e ADRs citados aqui referem-se àquele repositório (tag `prototype/v2.0-dotnet-sprint3-approved`), não a este.

# 08 — Reuso do protótipo .NET (conhecimento, não código)

O protótipo (tag `prototype/v2.0-dotnet-sprint3-approved`) é referência. **Reutilizar = levar a regra, o cenário de teste, a UX ou a lição — não traduzir classes.** O novo sistema não pode reaprender bugs já encontrados.

## 1. Regras a reimplementar igual [REUTILIZAR COMO REGRA]

| Área | Regra comprovada no protótipo | Onde está a referência |
|---|---|---|
| F35 | Perfis são dados; matriz perfil × módulo × ação; ações válidas por módulo; **toda** operação verifica permissão no servidor antes de executar; negação não expõe dado; escopo vem da identidade autenticada, nunca de ID do navegador | ADR 0013; `tests/PeopleFlow.Tests/F35/AuthorizationTests.cs` |
| F35 | Último administrador: o sistema nunca fica sem usuário ativo capaz de editar perfis; bloqueio desfaz dados **e** auditoria; perfil inativo não concede nada; permissão removida vale na próxima operação | `AdministrationSafetyTests.cs`; `AccessControlMySqlTests.cs` |
| F35/D25 | Sigilo por nível no servidor: valor sensível nem é consultado/enviado sem o nível; [ASSUNÇÃO] maior nível entre perfis ativos | ADR 0013; `ConfidentialityTests.cs` |
| F36 | Catálogo de definições em código + valor/situação no banco; validação de tipo/faixa no servidor; concorrência otimista; histórico pela auditoria; nada de parâmetro "por precaução" | ADR 0017; `ParameterTests.cs` |
| F37 | Auditoria na mesma transação da alteração; before/after; campos sensíveis mascarados; campos técnicos excluídos; trilha **append-only reforçada por triggers no MySQL**; usuário da aplicação com menor privilégio (não altera nem apaga a trilha) | ADR 0015; `deploy/mysql/app-user-least-privilege.sql`; `AuditAppendOnlyDatabaseTests.cs` |
| F37/D10 | Portão único de alteração (`IChangeApprovalGate`) chamado por toda escrita; hoje "aplica direto" — **nunca chamar isso de cumprimento de D10** | ADR 0015 |
| F38 | Filtro, ordenação e paginação no servidor; chaves de coluna em lista permitida (nunca SQL interpolado); `LIKE` com escape (no MySQL, escape `!`, não `\`); estados carregando/vazio/erro/negado; lista vazia "por filtro" ≠ "sem cadastro"; cartões no celular | ADR 0014; `GridComponentTests.cs` |
| F03 | Cópia somente leitura; execução única por índice único (trava em banco); idempotência; checkpoint pertencente à sincronização, avançado na mesma transação, nunca recua, consulta inclusiva com sobreposição; conciliação completa corrige perdas; histórico de execuções; falha não aplica nada | ADR 0018/0019; `CostCenterSyncMySqlTests.cs`, `SynchronizationCheckpointMySqlTests.cs` |
| F01 | Posição ≠ ocupação (vínculo separado com histórico; no máximo uma ocupação vigente por índice); só centro ATIVO recebe posição (validado no servidor); centro inativado mantém posições; centro ativo sem posição aparece; FKs RESTRICT; E3 só técnico (ciclos) | ADR 0020; `PositionTests.cs`, `OrganizationMySqlTests.cs` |
| Segurança de testes | Teste automatizado nunca usa banco de Development; host de teste aborta antes de migrar se o banco não for de teste | `TestDatabaseGuard`; `TestDatabaseGuardTests.cs` |
| Segredos | Nenhuma senha no Git; senhas de teste geradas por execução | ADR 0009; `E2EServer.cs` |

## 2. Bugs e armadilhas já encontrados (não repetir)
| # | Problema encontrado | Lição para a nova stack |
|---|---|---|
| B1 | `LIKE ... ESCAPE '\'` inválido no MySQL | Usar escape `!` (ou o padrão do driver) e testar em MySQL real |
| B2 | Driver lia `DATE` de forma errada (DateOnly) | Testar leitura/escrita de datas no MySQL real, não só em banco em memória |
| B3 | "Checkpoint perdido" após restart era, na verdade, execução anterior sem checkpoint + mensagem ruim | Histórico deve explicar por que a consulta foi completa |
| B4 | Adapter escolhia a primeira implementação registrada, ignorando a substituição | Composição explícita; testes do host real |
| B5 | Seletor não voltava ao estado inicial após atribuir; mostrava itens já atribuídos | Estado da tela derivado do servidor após cada ação |
| B6 | Tela não voltava ao estado do servidor após operação bloqueada | Recarregar estado salvo e explicar o bloqueio |
| B7 | Validação nativa do navegador competindo com mensagem do servidor | Validação no servidor, mensagem única que some ao corrigir |
| B8 | Filtro recarregando ao sair do campo fazia o próximo clique cair na tela sendo trocada | Filtro só com "Filtrar"/Enter; seleção aplica na hora |
| B9 | `<title>` vazio; estado do organograma só em memória (refresh/voltar/link perdiam o nível) | Estado navegável na URL; título por tela; não repetir ID inválido no título |
| B10 | Resposta atrasada de nível anterior sobrescrevia o nível atual (voltar/avançar rápido) | Descartar respostas obsoletas (versão de requisição) |
| B11 | Link para a mesma página sem mudança de parâmetro não atualizava a tela | Tela reage à mudança de URL, não só de parâmetro |
| B12 | **Primeiro clique perdido**: ação enviada por conexão morta sem o navegador saber; 30 s sem aviso; navegação perdida mesmo após reconectar | Na nova stack (HTTP/fetch), toda ação precisa de resposta confirmada, timeout curto, estado de carregamento visível e erro explícito; nunca descartar ação em silêncio; estado na URL permite reaplicar |
| B13 | Modal de reconexão bloqueava a tela enquanto ainda invisível | Nunca camada transparente interceptando cliques; bloqueio sempre visível |
| B14 | "Não encontrado" oferecia "Tentar novamente" inútil | Ações úteis (voltar ao nível anterior) |
| B15 | Auditoria mostrava nomes técnicos e GUIDs | Camada de apresentação amigável, sem alterar o conteúdo gravado |
| B16 | Mudanças de rede reais não aparecem em teste local | E2E com latência e com "conexão morta" simulada; um clique = um clique, sem retry |

## 3. UX a manter [REUTILIZAR COMO UX]
Estados de tela (carregando, vazio, erro, negado, não encontrado); lista que permanece visível e inerte durante recarga; confirmação antes de inativar algo que afeta outras pessoas; deep links (organograma por empresa/centro); "Nova posição" a partir do centro com retorno à origem; cards navegáveis só com permissão; títulos neutros (sem dado sensível); cartões no celular sem rolagem horizontal; avisos de "D10 não implementada" e de dados fictícios em Development.

## 4. Especificação executável a portar [REUTILIZAR COMO TESTE/ESPECIFICAÇÃO]
- **Camada rápida (~209 testes)**: F35, F36, F37, F01, F03, grids e telas — cenários e nomes (ex.: `Inactive_profile_loses_access_immediately`) servem de lista de casos para a nova stack.
- **MySQL real (46)**: constraints, triggers append-only, menor privilégio, concorrência, idempotência, checkpoint, migrations.
- **E2E (74)**: login/logout, primeiro clique em vários momentos, latência, 390px, conexão morta. Playwright tem versão Node nativa: os cenários e a instrumentação (registro de pointerdown/click/alvo/sobreposição/defaultPrevented) portam quase diretamente.

## 5. ADRs: o que continua valendo
| ADR | Situação na v2.1 |
|---|---|
| 0001 .NET 10, 0003 EF Core, 0004 provider, 0005 UI Blazor, 0006/0021 render mode, 0008 xUnit/bUnit, 0012 DbContext | **Superados** (stack) — histórico |
| 0002 Camadas | Princípio vale (regras no servidor, adapters); estrutura segue o ImobGest |
| 0007 Autenticação pendente / 0011 cookie de dev | Substituídos pela autenticação única do padrão da casa (a levantar) |
| 0009 MySQL em Docker e segredos | Vale (ajustar ao padrão da casa) |
| 0010 Contrato de centros de custo e fake | Vale para a M1 (contrato 7.1 continua [PROPOSTA]) |
| 0013 Autorização F35 · 0014 Grid F38 · 0015 Auditoria F37 · 0016 Testes em MySQL real · 0017 Parametrização F36 | **Regras valem**; implementação na nova stack |
| 0018/0019 Sincronização e checkpoint F03 · 0020 Organograma F01 | Regras valem para a M1 |
| 0022 E2E e conexão do circuito | Lições e cenários valem; mecanismo de circuito não |
