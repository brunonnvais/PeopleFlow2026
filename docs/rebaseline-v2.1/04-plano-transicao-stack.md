> **Origem:** documento da R0, escrito em 07/10/2026 no repositório do PROTÓTIPO .NET (`C:\Projetos\PeopleFlow`, branch `rebaseline/peopleflow-v2.1`). Caminhos de código, testes e ADRs citados aqui referem-se àquele repositório (tag `prototype/v2.0-dotnet-sprint3-approved`), não a este.

# 04 — Plano de transição de stack (NÃO executado)

Este documento só planeja. Nenhum código novo foi criado na R0.

## 1. Alvo definido pela v2.1 (P1, D30)
- Front-end: **JavaScript puro, sem framework, com CSS**; biblioteca de componentes **do ImobGest**.
- Back-end: **JavaScript no servidor**; **Node.js [EM ABERTO]** — confirmar na tarefa 0.1 do backlog.
- Banco: **MySQL**. Padrão único de back-end e banco; exceção só por decisão registrada.
- Sistema separado do Vértice e do ImobGest; Vértice segue em C#/Blazor (sem relação com o PeopleFlow, backlog v0.4).

## 2. Situação do padrão técnico do ImobGest — PENDENTE
Levantamento feito em 07/10/2026 nesta máquina: **não há repositório, pacote nem documentação do ImobGest acessível** (busca no disco; `gh` não instalado). Nada abaixo foi presumido. O backlog v0.4 diz "presumo Node.js, que é o que o ImobGest usa", mas isso é presunção do documento, não confirmação.

| Item a levantar no ImobGest | Situação |
|---|---|
| Runtime/back-end (Node.js? versão? framework HTTP?) | **Pendente** (P-01) |
| Estrutura de pastas e módulos | Pendente (P-02) |
| Acesso ao MySQL (driver, query builder/ORM, pool, transações) | Pendente (P-03) |
| Padrão de migrations do banco | Pendente (P-04) |
| Autenticação (login único? SSO? sessão/cookie/token?) | Pendente (P-05) |
| Autorização (perfis/permissões; reaproveitável?) | Pendente (P-06) |
| Biblioteca de componentes e grids (como é distribuída: pacote, cópia, CDN?) | Pendente (P-07) |
| Convenção de APIs (REST? nomes, erros, paginação, versionamento) | Pendente (P-08) |
| Tratamento de erros e mensagens | Pendente (P-09) |
| Logging e correlação | Pendente (P-10) |
| Testes (unitários, integração, E2E) | Pendente (P-11) |
| CI/CD e ambientes (teste, produção) | Pendente (P-12) |
| Gestão de segredos | Pendente (P-13) |
| Central de Interações existente: API exposta a sistemas externos? (modelo 1B) | Pendente (P-14) — se não existir, a 1.1.7 "é uma obra, não uma tarefa" (backlog) |

Informativo (não decide nada): nesta máquina há Node.js 24.19.0, npm 11.17.0, Git 2.55 e Docker 29.8.

## 3. Estratégia recomendada (para aprovação)
1. **Não converter** o protótipo. Recomeçar o código na nova stack, guiado pela especificação v2.1 e pelos ativos de conhecimento do protótipo (doc 08).
2. **Tarefa 0.1 primeiro**: com acesso ao ImobGest, registrar o padrão técnico (ADR "R1-001 Padrão técnico herdado do ImobGest") e o arquivo de convenções para a IA. Sem isso, nada de backend.
3. **Repositório**: decidir entre (a) novo repositório para a v2.1 com o protótipo como referência somente leitura, ou (b) mesmo repositório com o protótipo movido para `prototype/dotnet/` e a nova aplicação na raiz. Recomendação: **(a) novo repositório** (ou diretório raiz limpo) para não misturar ferramentas, pipelines e convenções; o protótipo fica preservado na tag. Pergunta P-15.
4. **Portar especificação executável antes de regra**: transformar os cenários de teste do protótipo (doc 08) em casos de teste da nova stack, começando por F35/F37/F38, para que o novo sistema "não reaprenda bugs".
5. **Banco**: reaproveitar como referência o esquema MySQL, os triggers append-only de auditoria e o usuário de menor privilégio (`deploy/mysql/`), adaptando ao padrão de migrations do ImobGest.
6. **Ambientes e dados**: só dados sintéticos até o registro LGPD da IA (doc 07); trava "banco de teste explícito" desde o primeiro teste automatizado.
7. **Fluxo de trabalho proposto** (adaptação da definição de pronto, [PROPOSTA] — não é [DEF]):

   IMPLEMENTAÇÃO (Claude Code) → TESTES AUTOMATIZADOS → REVISÃO INDEPENDENTE POR OUTRO AGENTE/MODELO → QA → **BRUNO NOVAIS APROVA** → PILOTO HOMOLOGA COM DADOS REAIS (Ivonilda/Meire) → PRODUÇÃO.

   Equivalência com a regra da v2.1 (9.2): o item (3) "outro desenvolvedor que não escreveu revisa" seria cumprido por revisão independente de outro agente/modelo **mais** aprovação humana do Bruno. Precisa de validação do Antonio Tadeu (P-16).

## 4. Riscos da transição
- JavaScript puro em 41 funcionalidades: inconsistência entre telas sem biblioteca única e convenções fortes (o backlog reconhece).
- Dependência de acesso ao ImobGest para F38 e para o padrão técnico: sem acesso, a M0 não começa.
- Perda de garantias de tipo do C#: mitigar com testes de regra desde o início (portados do protótipo) e validação de entrada no servidor.
- Recomeço tem custo: ver estimativa preliminar no relatório da R0 (não é compromisso).
