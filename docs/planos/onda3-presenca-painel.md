# Onda 3 — Presença e painel do gestor (construção a partir de 09/12/2026)

> Branch `feature/onda3-presenca-painel` (worktree `C:\Projetos\wt-onda2`), a partir da `feature/onda2-ferias-ponto`
> (6929ee5). Escopo: v2.4, entrega 1.3 (06, 07, 30). ClickUp: lista "Onda 3 — Presença e painel do gestor (28/01 a 29/03)";
> construção até 18/01/2027; testes da Meire (DP), da Ivonilda (RH) e dos gestores/segurança. Regras: só dados fictícios;
> nada sobe no CT101 nesta etapa; nada de merge sem "Pode mergear". Bruno, 08/12: construir o que não depende de ninguém e
> mandar as perguntas todas juntas no fim.

## Escopo (v2.4)

| # | Funcionalidade | O que a v2.4 diz | Depende de |
|---|---|---|---|
| 06 | Presença física (P2P) | [DEF] Eventos de entrada e saída de todos os vínculos por barreira facial (pórtico, portaria interna/P2, recepção, sala ADM), na Anhanguera e na Ceagesp. CLT: presença, alerta antecipado de ponto e justificativa do gestor direto. PJ e terceiros: presença e controle de acesso, sem indicador de jornada. Não substitui o ponto oficial. Regra para registro incompleto. | D27 (API do P2P, Jefferson) |
| 07 | Pontos de acesso e presentes agora | [DEF] Cadastro das barreiras por tipo e unidade ("no site" × "no posto"). Painel em tempo real de quem está presente, também para emergências e evacuações. | Cadastro: ninguém. Painel: D27 |
| 30 | Painel do gestor | [DEF] Tempo real, com toda a hierarquia abaixo do gestor: vagas, pessoas por vínculo, ausências, desligamentos. [AAV] Quem trabalha fora do local, respeitando a privacidade. | Parte [DEF]: ninguém (dados que já existem). Parte [AAV]: D27 e regra |

## Andamento

| Bloco | O quê | Situação |
|---|---|---|
| O3-1 | Cadastro dos pontos de acesso (07) | **Pronto em 09/12** — abaixo |
| O3-2 | Painel do gestor (30): vagas, pessoas por vínculo, ausências, desligamentos da hierarquia | **Pronto em 09/12** (vagas com aviso, ON3-2) — abaixo |
| O3-3 | Eventos do P2P, presentes agora, presença × ponto, quem trabalha fora do local (06, 07, 30 [AAV]) | **Parado: depende da D27** (contrato da API do P2P, Jefferson) e da ON3-3 |

### O3-1 — Cadastro dos pontos de acesso (07)

Novo cadastro do RH **"Pontos de acesso"** (`/cadastros-rh/pontos-acesso`), no padrão dos outros (ativo/inativo; outra
pessoa do RH aprova, P-125). Campos: nome, tipo da barreira (Pórtico, Portaria interna (P2), Recepção, Sala ADM), unidade
(Anhanguera, Ceagesp), "a passagem mostra que a pessoa está" (no site / no posto) e o código no P2P (opcional, até a D27).
Tipos e unidades vêm do texto da 06; a lista fechada é [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] (ON3-1). Nada de imagem, template ou
dado biométrico (P4). Matriz: "Pontos de acesso" × ver, editar, exportar (99 → 102 caixas), nenhum grupo nas sementes.

Testes: `tests/unit/core/onda3-o3-1-pontos-acesso.test.js` (PA-TC-001 a 003). Sem tabela nova (o cadastro usa `hr_records`).

### O3-2 — Painel do gestor (30)

Tela **Painel do gestor** (`/painel-gestor`, no topo do menu; API `GET /api/painel-gestor`), sempre da hierarquia de quem
está logado (P4). **Hierarquia:** a regra já decidida para o "nível acima" (P-78, C4.4-5: gestor do centro de custo em que a
pessoa está, vínculo L8), lida ao contrário: os centros do gestor → as pessoas → os usuários ligados a elas → os centros
deles, sem repetir (ciclos param). Calculado a cada abertura ("tempo real").

| Bloco do painel | De onde vem |
|---|---|
| Números: pessoas, afastados, ausentes hoje, pedidos na fila, desligados | Cadastro de colaboradores (39) e ausências (B3) |
| Pessoas por vínculo | Regime do cadastro (CLT ou etiqueta do RH, 46): ativos e afastados |
| Ausentes hoje / próximas (7 dias) / pedidos na fila | Ausências aprovadas e pedidos pendentes na Central (04) |
| Desligamentos | Desligados da hierarquia, com o dia da trilha (F37), os 10 mais recentes |
| Vagas | **Sem número:** o quadro aprovado de posições ainda é fictício (organograma; posições na 2.1) → aviso na tela (ON3-2) |
| Centros de custo | Os do gestor e os de baixo, com o nível e quantas pessoas |

"Quem trabalha fora do local" ([AAV]) espera o P2P (D27) e a regra de privacidade (ON3-3). Matriz: "Painel do gestor" × ver
(102 → 103 caixas), nenhum grupo nas sementes; sugestão para a homologação: GESTOR.

Testes: `tests/unit/core/onda3-o3-2-painel-gestor.test.js` (PG-TC-001 hierarquia em três níveis com ciclo; PG-TC-002 painel;
PG-TC-003 desligamentos e permissão). Sem tabela nova.

## Perguntas da Onda 3 (a enviar, junto com as da Onda 2)

Registradas em `docs/decisoes-em-aberto.md`, seção ON3.
