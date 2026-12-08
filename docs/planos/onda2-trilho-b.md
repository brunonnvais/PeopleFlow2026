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
| B2 | Leitor AFD/AEJ (Portaria 671), só arquivos fictícios | **Pronto em 08/12** — abaixo |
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

### B2 — Leitor AFD/AEJ e importação das marcações

Em `src/server/core/time-clock/` (núcleo), com tabelas e repositórios. **Não ligado**: sem rota, tela, executor na composição
nem grupo com a permissão (vem com o B5, depois do registro LGPD do ponto, P-151).

| Parte | Arquivo | O que faz |
|---|---|---|
| Leitor AFD | `afd-reader.js` | Posições fixas do Anexo V: cabeçalho (302), marcação tipo 3 (REP-C/REP-A) e tipo 7 (REP-P, 137, com hash), tipos 2/4/5/6 só contados (o tipo 5 traz o nome e nunca sai do leitor), trailer conferido, linha da assinatura, NSR crescente, CPF de 12 posições (também "11 dígitos + espaço", visto no exemplo de 03/11). Erros com linha e motivo, nunca o conteúdo. |
| Leitor AEJ | `aej-reader.js` | Campos "|" do Anexo VI: cabeçalho 01, REP 02, vínculo 03 (nome descartado), marcação 05 (E/S/D, fonte, horário contratual; o motivo vira só "tem motivo"), matrícula 06, ausência/banco 07 (códigos como vieram), trailer 99 conferido. |
| Importação | `punch-import.js` | Prévia sem gravar; empresa pelo empregador do cabeçalho (CNPJ completo ou CPF; nunca pela raiz); vínculo CPF + empresa (D55); CPF sem colaborador → "not-found" com CPF mascarado na prévia (ON2-6); tudo ou nada; chave por marcação (AFD: REP + NSR; AEJ: REP + CPF + horário) → reimportar não duplica e o já gravado não muda; envio vira pedido na fila, etapa do DP, quem enviou não aprova (ON2-7); a prévia é refeita na aprovação; trilha só com totais; arquivo real só com o registro LGPD (P-151). |
| Tabelas | migração `20261208090000_time_punches` | `time_punch_files` (arquivo em espera e totais) e `time_punches` (chave sha256). Só acréscimo; sem colunas de nome, foto, biometria ou motivo. Também recebe as marcações do RHiD (B2b): uma tabela para as duas fontes, em vez da `rhid_punches` do plano de 07/12. [DECISÃO TÉCNICA] |
| Matriz | `catalog.js` | Módulo "Ponto (importação de marcações) × criar" (F05). Os testes-guarda da matriz passaram de 80 para 81 caixas e aceitam F05 (Onda 2 aprovada em 07/12). |

**[PENDÊNCIA TÉCNICA] AEJ3 — conferir com a norma e com os exemplos reais antes do primeiro arquivo real:** tamanho do tipo 3 (50 ou 46), do trailer do AFD (64 pela leitura da norma; a validação de 04/11 anotou 81 — o leitor aceita maior e usa os seis primeiros totais), algoritmo do CRC-16 e composição do hash do tipo 7 (hoje só o formato é conferido), ordem dos campos do AEJ, verificação da assinatura (.p7s; hoje só a presença da linha). Sugestão: um script de conferência que lê o arquivo real **na máquina do Bruno** e imprime só totais e códigos de erro (nunca CPF nem horário), como na validação de 04/11.

Testes: rápidos `tests/unit/core/onda2-b2-ponto-arquivo.test.js` (PT-TC-001 a 008 e 010 a 014) e o contrato em memória `tests/unit/onda2-time-punch-store.test.js`; MySQL 8.4 `tests/integration/onda2-time-punch-store.test.js` (contrato, PT-TC-020 importação sem repetir, PT-TC-021 sem colunas proibidas).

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
