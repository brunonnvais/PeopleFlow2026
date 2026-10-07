# Estratégia de testes e cenários a portar

Ferramentas e camadas: `decisoes-tecnicas/0005-estrategia-de-testes.md`. Aqui ficam os **cenários e critérios** herdados do protótipo .NET — portados como especificação, **nunca como código** — para o novo sistema não reaprender bugs já encontrados. Cada cenário vira teste quando o módulo correspondente for implementado.

## Já cobertos na fundação (M0-A1)
| Cenário | Teste |
|---|---|
| Teste nunca usa banco de Development; Development/Produção nunca usam banco de teste | `tests/unit/db-guard.test.js`, `tests/unit/config.test.js` |
| Usuário de teste não enxerga o banco de desenvolvimento (MySQL real) | `tests/integration/mysql-isolation.test.js` |
| Log sem CPF, salário, remuneração, senha, token; log de acesso sem query string | `tests/unit/logger.test.js`, `tests/unit/http.test.js` |
| Mensagem de erro de configuração nunca contém a senha | `tests/unit/config.test.js` |
| Path traversal bloqueado; cabeçalhos de segurança em toda resposta | `tests/unit/http.test.js` |
| Título por tela; "não encontrado" sem repetir o endereço; URL como estado; voltar/avançar/refresh | `tests/unit/routes-and-secrets.test.js`, `tests/e2e/foundation.spec.js` |
| Um clique = um clique; celular 390×844 sem rolagem horizontal; alvos ≥ 44px; sem erro de console | `tests/e2e/foundation.spec.js` |
| Varredura de segredos | `tests/unit/routes-and-secrets.test.js` + `npm run secrets:scan` |

## A portar quando cada módulo for implementado (M0)
### F35 — Perfis de acesso e sigilo
- Perfis ADMIN, RH, DP, GESTOR, COLABORADOR existem como **seed** (nunca enum); novos perfis criados sem alterar código.
- Toda ação verifica perfil × módulo × ação **no servidor**; negação não expõe dado (inclusive por URL direta e troca de ID).
- Perfil inativo perde o acesso imediatamente; permissão removida vale na próxima requisição (sem cache indevido).
- O sistema nunca fica sem usuário ativo capaz de administrar perfis; bloqueio desfaz dados **e** auditoria.
- Campo sigiloso não sai do servidor sem o nível exigido (HTML, JSON, log).
### F36 — Parametrização
- Valor validado no servidor (tipo, faixa) com mensagem natural; concorrência otimista; histórico pela auditoria; cadastro inativo tem efeito definido.
### F37 — Auditoria e dupla checagem
- Toda alteração gera trilha (quem, quando, antes/depois) na mesma transação; sensíveis mascarados; trilha append-only reforçada no banco (UPDATE/DELETE bloqueados, inclusive SQL direto); usuário da aplicação com menor privilégio.
- Toda escrita passa pelo portão de D10; enquanto D10 não estiver definido, nada é declarado como "dupla checagem implementada".
- Apresentação amigável sem alterar o conteúdo gravado.
### F38 — Grids
- Filtro, ordenação e paginação no servidor; chave de coluna validada (nunca SQL interpolado); `LIKE` com escape correto no MySQL; estados carregando/vazio/erro/negado; vazio "por filtro" ≠ "sem cadastro"; filtro aplica com "Filtrar"/Enter; lista inerte durante recarga; cartões no celular.
### F39/F40/F41
- Critérios de aceite propostos em `rebaseline-v2.1/06-backlog-M0.md`; dados sempre sintéticos nos testes.

## Lições de navegador (bugs B1–B16 do protótipo)
Ver `rebaseline-v2.1/08-reuso-prototipo-dotnet.md`, seção 2. Em especial: toda ação precisa de resposta confirmada, estado de carregamento visível e erro explícito; nunca descartar ação em silêncio; nenhuma camada transparente interceptando cliques; respostas obsoletas descartadas; datas e `LIKE` testados no MySQL real.
