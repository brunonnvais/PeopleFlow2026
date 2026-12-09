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
| O3-2 | Painel do gestor (30): vagas, pessoas por vínculo, ausências, desligamentos da hierarquia | A fazer (não depende de ninguém) |
| O3-3 | Eventos do P2P com simulador, presentes agora, presença × ponto (06, 07) | A fazer com simulador; a API real espera a D27 |

### O3-1 — Cadastro dos pontos de acesso (07)

Novo cadastro do RH **"Pontos de acesso"** (`/cadastros-rh/pontos-acesso`), no padrão dos outros (ativo/inativo; outra
pessoa do RH aprova, P-125). Campos: nome, tipo da barreira (Pórtico, Portaria interna (P2), Recepção, Sala ADM), unidade
(Anhanguera, Ceagesp), "a passagem mostra que a pessoa está" (no site / no posto) e o código no P2P (opcional, até a D27).
Tipos e unidades vêm do texto da 06; a lista fechada é [ASSUNÇÃO FUNCIONAL TEMPORÁRIA] (ON3-1). Nada de imagem, template ou
dado biométrico (P4). Matriz: "Pontos de acesso" × ver, editar, exportar (99 → 102 caixas), nenhum grupo nas sementes.

Testes: `tests/unit/core/onda3-o3-1-pontos-acesso.test.js` (PA-TC-001 a 003). Sem tabela nova (o cadastro usa `hr_records`).

## Perguntas da Onda 3 (a enviar, junto com as da Onda 2)

Registradas em `docs/decisoes-em-aberto.md`, seção ON3.
