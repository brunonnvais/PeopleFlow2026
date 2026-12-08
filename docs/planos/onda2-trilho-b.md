# Onda 2 — Férias e ponto, trilho B (construção a partir de 08/12/2026)

> Branch `feature/onda2-ferias-ponto` (worktree `C:\Projetos\wt-onda2`), a partir da `develop` (743942b). Plano de origem:
> `docs/planos/1.2.10-e-onda-2-plano-07-12.md`, trilho B (na branch `deploy/servidor-lustoza`). Datas da Onda 2: ClickUp,
> 07/12/2026 a 27/01/2027. Regras: só dados fictícios; nada sobe no CT101 nesta etapa; nada de merge sem "Pode mergear".

## Escopo (v2.4 §6 Grupo B, entrega 1.2)

F04 férias, folgas e afastamentos; F05 frequência e ponto (AEJ da Portaria 671; ponte do FLIT); F08 só o relatório VA/VT ×
presença (D41). Aprovação (§9.1): Gestor (folga abonada) ou RH → DP, na Central.

## Andamento

| Bloco | O quê | Situação |
|---|---|---|
| B1 | Motor de ausências (núcleo, sem tela) | **Pronto em 08/12** — abaixo |
| B2 | Leitor AFD/AEJ (Portaria 671), só arquivos fictícios | Em construção |
| B2b | Adaptador RHiD somente leitura + simulador | Em construção |
| B3 a B7 | Solicitação, saldos, faltas, FLIT, VA/VT | Dependem de terceiros (abaixo) |

### B1 — Motor de ausências

Só regras, em `src/server/core/absences/` (nenhuma tabela, tela, rota ou permissão nova; a solicitação e a aprovação na Central
são o B3).

| Arquivo | O que faz |
|---|---|
| `absence-types.js` | Tipo de ausência como cadastro (nome, descrição, exige anexo, usa saldo de férias, contagem corridos/úteis; ativo/inativo). Nenhum valor padrão: o RH escolhe cada Sim/Não. Ligar ao cadastro do RH (tela, módulo da matriz, quem mantém e aprova) fica para o B3, para não mexer em "Cadastros do RH" enquanto a 1.2.10/1.2.11 muda os formulários. |
| `absence-calendar.js` | Abrangência do colaborador pelo centro de custo (empresa, empresa.filial, Local — os mesmos códigos do cadastro de feriados, 43); feriados ativos que o alcançam; dias emendados aprovados para ele (formulário da emenda aprovado e Emendar = Sim, 45 passo 8), com o tipo de efeito guardado na campanha. |
| `absence-engine.js` | Período (datas inclusivas, até 366 dias); contagem detalhada (fim de semana, feriado, emendado, útil); dias que valem pelo tipo; sobreposição com outra ausência do mesmo colaborador (bloqueia); feriado e dia emendado no período (aviso); anexo PDF/JPG/PNG pelo conteúdo, tamanho como política, sem guardar o nome do arquivo; férias só com saldo (sem saldo carregado = recusa); limite de acúmulo como política obrigatória. |

Perguntas: ON2-1 a ON2-5 em `docs/decisoes-em-aberto.md` (seção ON2).

Testes: `tests/unit/core/onda2-b1-ausencias.test.js`, AUS-TC-001 a AUS-TC-013.

## Aguardando terceiros (Onda 2)

> Espelho da seção de mesmo nome em `docs/status-implementacao.md` (que só existe na branch do servidor). Juntar quando as
> branches se encontrarem.

| O quê | Quem | Desde | O que destrava |
|---|---|---|---|
| Marcações e ausências reais (B5): AEJ completo do RHiD (P-150a) ou "só AFD" (P-150b); registro LGPD do ponto (P-151) | Fabiano / Control iD; Tadeu | 04/11 | Batidas inconsistentes, faltas D+1, atestado, fechamento semanal com dado real |
| Ponte do FLIT (B6): itens 2–3 da D28 (API do FLIT; fim da convivência, P-152), IA com dado real e LGPD | Tadeu / Fabiano | 09/11 | Importação do FLIT para quem ainda não migrou |
| Relatório VA/VT/refeição (B7): regra D5, origem da cobrança (P-119), D9 | Ivonilda e Meire | 30/10 (novo prazo no ClickUp: 18/12) | F08 (relatório) |
| Credencial da Control iD (usuário próprio de integração, mínimo de permissão) e as 12 perguntas do plano | Fabiano → Control iD | 07/12 | Adaptador RHiD contra a API real (até lá, simulador) |
| Planilha de saldos iniciais de férias; valor do limite de acúmulo e do alerta (ON2-5) | Meire (DP) e RH/DP | a confirmar | Saldos e alertas (B4); limite no catálogo de parâmetros |
| Acesso do colaborador (P-158) e escopo do pedido da Ivonilda de 03/12 | Tadeu / TI | 03/12 | Solicitação pelo próprio colaborador (B3) |
| Respostas ON2-1 a ON2-4 (contagem, anexo, saldo, sobreposição) | Meire / Ivonilda | 08/12 | Tirar a marca de assunção do motor (B1) |
