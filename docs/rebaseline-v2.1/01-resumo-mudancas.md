> **Origem:** documento da R0, escrito em 07/10/2026 no repositório do PROTÓTIPO .NET (`C:\Projetos\PeopleFlow`, branch `rebaseline/peopleflow-v2.1`). Caminhos de código, testes e ADRs citados aqui referem-se àquele repositório (tag `prototype/v2.0-dotnet-sprint3-approved`), não a este.

# 01 — Resumo das mudanças: Especificação v2.0 × v2.1

Fonte: `docs/especificacao/PeopleFlow_Especificacao_Funcional_v2.1.pdf` (vigente desde 07/10/2026; decisões de 06/10/2026). Backlog Fase 1 v0.4 é derivado e não cria requisito.

## Mudanças estruturais

| Tema | v2.0 (05/10/2026) | v2.1 (06–07/10/2026) | Impacto |
|---|---|---|---|
| Tecnologia (P1, D30) | C# / .NET / Blazor / MySQL | **Front-end JavaScript puro (sem framework) + CSS; JavaScript no servidor (Node.js [EM ABERTO], tarefa 0.1); MySQL; reaproveita a biblioteca de componentes do ImobGest.** Sistema separado do Vértice e do ImobGest; o Vértice segue em C#/Blazor. Padrão único de back-end e banco | O protótipo .NET deixa de ser a arquitetura alvo |
| Quem constrói (P6, D36) | 4 desenvolvedores externos, R$ 122,33/h | **Equipe interna com apoio de IA**, entregas pequenas usadas pelos pilotos. Desenvolvedores e dedicação [EM ABERTO] | Estimativa da v2.0 superada (Seção 12.2) |
| Fases e entregas (D33) | 9 entregas; Fase 1 = 1.1 → 1.2 → 1.3 | **10 entregas; nova entrega 1.0 (M0) antes da 1.1** | Nova ordem: M0 → M1 → M2 → M3 |
| Marcos (D37; 9.2) | Não existiam | **Marco = entrega aceita e em uso pelos pilotos** (Ivonilda RH, Meire DP). Código pronto não fecha marco | Critério de adoção por marco |
| Funcionalidades | 38 (01–38) | **41**: novas F39 Cadastro de colaboradores, F40 Importador e carga inicial, F41 Ponto de checagem eSocial (Grupo I) | Novo escopo da 1.0 |
| F35, F36, F37, F38 | Entrega 1.1 | **Entrega 1.0** (pré-requisito do cadastro) | Fundação vira M0 |
| F35 | Matriz perfil × módulo × ação; perfis não definidos | **Perfis iniciais ADMIN, RH, DP, GESTOR, COLABORADOR** [DEF] | Seeds; o mecanismo continua dinâmico |
| F36 | Parametrização pelo RH | "**Versão básica na 1.0; amplia-se a cada entrega**"; cadastros com status ativo/inativo | Escopo mínimo na M0 |
| F38 | Coluna classificável e filtro | + "**Reaproveita a biblioteca de componentes do ImobGest**" | Depende de acesso ao ImobGest |
| Integração Alterdata (D2) | Não há integração | Não há integração; **admissões e desligamentos passam a ser mantidos no PeopleFlow (F39)** e lançados manualmente pelo DP no Alterdata | Cadastro mínimo dentro do PeopleFlow |
| Carga inicial (D38) | Fora da estimativa; D24 adiado | **Os 493 entram por relatórios do Alterdata (PDF → IA → CSV) + importador com prévia, validação e conferência do DP**. Ferramenta de IA e retenção a registrar | Dados reais e IA: risco LGPD (doc 07) |
| eSocial (D39) | Fora do escopo | **XML S-2200, S-2299, S-1200 baixados pelo DP e importados para apontar divergências** (detecta depois, não impede). Salário do S-1200 só para o perfil DP | Nova F41 |
| D3 (média de mercado) | Fonte em aberto | Fonte em aberto, **mas o campo é preenchido manualmente até a decisão** | Afeta o F02 futuro (backlog 1.1.6, prioridade Baixa) |
| Central de Interações (F32, D29 → D40) | Componente do Vértice a compartilhar (D29) | **Modelo 1B: PeopleFlow publica itens na Central existente por API e recebe o resultado; destino 1C: Central única (Vértice, ImobGest, PeopleFlow, outros), time e prazo [EM ABERTO] (D40). Adaptador de aprovações provisório dentro do PeopleFlow** (fila interna + e-mail) | Maior risco do projeto (Seção 11) |
| F05 Ponto (D28) | Sistema de ponto a levantar | **Hoje FLIT; ControlID em implantação.** Alvo AEJ (Portaria 671); FLIT só como ponte (PDF → IA → CSV com prévia e validação) | Mais um uso de IA com dado pessoal (M2) |
| F04 Férias | Saldo, limite, alerta | + "**Saldos iniciais vêm de planilha do DP, pelo importador (40)**" | F40 reaproveitado na M2 |
| F12, F16 | Fluxos completos na 2.1 | Continuam na 2.1; **até lá admissão e desligamento são registrados pelo DP no F39** | — |
| P2 Celular | Desde a 1.1 | **Desde a 1.0**, homologação de campo na Ceagesp e Anhanguera | Mobile já na M0 |
| P4 Segurança | Dados sensíveis: atestados, background check, denúncias | + **salário do S-1200** | Sigilo na F41 |
| Definição de pronto (9.2) | Não existia | [PROPOSTA] critério de aceite antes, teste automatizado, **revisão por outro desenvolvedor**, homologação pelo piloto com dados reais, só então produção | Adaptação a validar (doc 04) |
| Horas dos pilotos (12.1) | Não existia | [PROPOSTA] Ivonilda 60–95 h, Meire 110–170 h na Fase 1; 4–6 h/semana por marco ativo | Meire é o gargalo provável da M0 |
| Gestão | — | Backlog no ClickUp após validação | — |
| Novas decisões | D1–D35 | **D36** forma de construção · **D37** pilotos e marcos · **D38** cadastro e carga inicial · **D39** checagem eSocial · **D40** Central única. **D30** revisada; **D35** superada | Ver doc 05 e 09 |
| Em aberto | D3, D5, D7, D9, D26–D29, D32; D24 adiada | **D3, D5, D7, D9, D26, D27, D28, D29, D32, D40**; D24 adiada | D40 entra |

## O que NÃO mudou (relevante para o protótipo)
- F01 [DEF] (estrutura só pelo centro de custo), F03 [DEF] (cópia somente leitura por API), E1–E2.2 Definidos; **E2.3–E7 continuam [PROPOSTA]** (inclusive E3, superior imediato).
- D10 continua "**Qualquer alteração exige dupla checagem e aprovação**" e F37 "**Toda alteração de dado passa por dupla checagem e aprovação**".
- D20, D25 (sigilo pelo nível do perfil), D4, D2 (sem Alterdata), P5 (contratos estáveis), contrato proposto de centros de custo (7.1 [PROPOSTA]).
- F01, F02, F03, F32, F33 continuam na entrega 1.1 (agora M1).
- Fora do escopo (Seção 13): integração automática com Alterdata e eSocial por **API**, construção da Central única, app nativo, NR-1, etc. A checagem por **XML** (F41) está dentro.
