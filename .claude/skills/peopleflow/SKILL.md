---
name: peopleflow
description: Usar em qualquer tarefa funcional ou técnica do PeopleFlow (baseline v2.4; funcionalidades F01 a F48, fundação, telas, integrações, testes). Obriga especificação → backlog → decisões → perguntas → implementação → testes → revisão independente → QA → homologação; para diante de lacunas e não assume a arquitetura .NET do protótipo.
---

# PeopleFlow (baseline v2.4) — fluxo obrigatório

Siga as etapas na ordem. Crie apenas o que a especificação e a tarefa exigirem.

## 1. Especificação (não codificar ainda)
1. Identificar a funcionalidade (F01–F48), o grupo e a **entrega** na Seção 12 da v2.4 (`docs/especificacao/PeopleFlow_Especificacao_Funcional_v2.4.pdf`; texto em `.md`; a v2.1 e a v2.3 são históricas). Se não pertence à entrega atual, **pare** (ordem: 1.0 → 1.1 → 1.2 → 1.3 → 2.1 → … → 3.2).
2. Ler a linha da Seção 6 e todas as seções que citam a funcionalidade (4, 5, 5.1, 5.2, 7, 8, 9, 9.1, 9.2, 10, 11, 12, 13).

## 2. Backlog
3. Ler a tarefa no backlog v0.4 (derivado) e em `docs/rebaseline-v2.1/06-backlog-M0.md`. Conferir `docs/rebaseline-v2.1/05-divergencias-documentais.md`: **em divergência, prevalece a v2.4**.

## 3. Decisões
4. Verificar D1–D58 (v2.4, Seção 10), `docs/decisoes-em-aberto.md`, `docs/decisoes-tecnicas/` e `docs/padrao-imobgest-pendente.md`. Listar separadamente [DEF], [PROPOSTA], [EM ABERTO] e lacunas.

## 4. Perguntas
5. Se faltar decisão para seguir, **pare e pergunte**. Não transformar [PROPOSTA] em [DEF], não resolver [EM ABERTO], não inventar campo, status, perfil, fluxo, aprovação, integração ou componente da casa. Registrar a pergunta em `docs/decisoes-em-aberto.md`. Lacuna que não muda comportamento nem dado sensível: modelar de forma reversível, documentar e seguir.

## 5. Implementação
6. Stack: front-end JavaScript puro + CSS (sem framework); JavaScript no servidor (Node.js provisório, sem framework até o padrão da casa); MySQL. **Não assumir a arquitetura .NET do protótipo** e não traduzir código dele; reaproveitar só regras, cenários e lições (`docs/rebaseline-v2.1/08-reuso-prototipo-dotnet.md`).
7. Regra de negócio e autorização (perfil × módulo × ação, perfis como dados) **no servidor**; toda alteração pelo portão de D10 e auditada (F37); listagens no padrão F38; celular desde a 1.0 (P2).
8. Segurança: nenhum segredo, log sem dado pessoal/salarial, banco de teste isolado, dados reais só após o registro LGPD.

## 6. Testes
9. Unitários (`node:test`), integração com MySQL real, E2E (Playwright, um clique = um clique, 390×844), lint, format, segredos, audit: `npm run ci` verde. Cenários negados e de sigilo obrigatórios.

## 7. Revisão independente
10. Pedir revisão a outro agente/modelo que não escreveu o código; resolver ou justificar cada achado.

## 8. QA
11. Roteiro de QA no navegador (usuário, telas, dados fictícios, o que está completo, o que depende de decisão). Relatar comandos e resultados reais; nunca afirmar sucesso sem executar.

## 9. Homologação
12. Bruno aprova; o piloto (Ivonilda/Meire) homologa com dados reais em ambiente controlado; só então produção. Marco só fecha com o piloto usando a entrega.
