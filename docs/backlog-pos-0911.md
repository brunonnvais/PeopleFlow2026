# Backlog — depois do teste de 09/11/2026

Itens novos pedidos durante a 1.1 que ficam para depois do teste dos gestores e da Diretoria (09/11). Nenhum foi codado.

| # | Item | Origem | Estimativa | Depende de |
|---|---|---|---|---|
| BP-1 | **Importar feriados nacionais do ano** (Cadastros do RH › Feriados) | Ideia do Bruno, 22/10/2026 | **2,9 – 5,9 h** | Decidido sem API externa (Bruno, 22/10); a abrangência "todo o Grupo" (proposta abaixo) |
| BP-2 | **Lentidão de "Acessos a dados restritos" (LGPD) com a trilha grande** | Bruno, 16/11/2026 (achado na CI) | **3 – 5 h** | — |

## BP-1 — Importar feriados nacionais do ano

**Decisão do Bruno (22/10):** **calcular no nosso servidor, sem API externa.** Entram por padrão os fixos — 01/01, 21/04, 01/05, 07/09, 12/10, 02/11, 15/11, 20/11 e 25/12 — e a **Sexta-feira Santa** (Páscoa − 2). **Carnaval e Corpus Christi** são ponto facultativo: não entram por padrão (o RH pode incluir na prévia). Continua para depois de 09/11. A conferência da BrasilAPI abaixo fica como registro.

**Pedido (Bruno, 22/10):** botão "Importar feriados nacionais do ano" em Cadastros do RH › Feriados, lendo uma API pública
(ex.: BrasilAPI). Prévia do ano; cria só os que ainda não existem; vai para aprovação como qualquer cadastro (D10). Feriados
estaduais e municipais continuam pela tela. Liga-se à C2 da v2.4 (6.2: "carga inicial dos feriados nacionais do ano por
importador ou digitação", [PROPOSTA]).

**API conferida em 22/10/2026:**
- Endereço: `https://brasilapi.com.br/api/feriados/v1/{ano}` (GET, sem chave). Respondeu 200 para 2026, com `date`, `name`,
  `type` ("national") e `weekday`. Há um parâmetro opcional `uf` no código-fonte.
- Termos de uso: o código é aberto (licença **MIT**, github.com/BrasilAPI/BrasilAPI). **Não achei termos de uso, limite de
  requisições nem garantia de disponibilidade (SLA) publicados**: é um projeto comunitário, sem contrato. A página de
  documentação (`brasilapi.com.br/docs`) só carrega com JavaScript e não foi possível lê-la por aqui; vale o TI conferir
  antes de liberar.
- A BrasilAPI **calcula** os feriados no próprio código (datas fixas + as que dependem da Páscoa); não lê outra fonte.
- Cuidados nos dados: a lista de 2026 traz **Páscoa** (domingo) e **Carnaval** (segunda e terça), que **não são feriados
  nacionais por lei** (Carnaval é ponto facultativo). A prévia deve deixar o RH desmarcar o que não quiser.

**Alternativa sem API (a escolhida em 22/10):** calcular os nacionais no próprio servidor (as datas fixas da lei e as móveis pela
Páscoa), como a BrasilAPI faz. Sem acesso de saída, sem dependência de terceiro e com a mesma prévia e aprovação. Mesma faixa
de horas.

**Como seria:** prévia do ano (data, dia da semana, nome; marca "já existe" / "novo"; o RH desmarca); envio de **um pedido** com
os novos (como a planilha do DE → PARA, A10); outra pessoa do RH aprova (P-125); trilha (37). Tipo de feriado escolhido na prévia
(ex.: "Nacional", do cadastro).

**Proposta para a abrangência:** uma abrangência nova **"todo o Grupo"** no cadastro de feriados (43), ao lado de empresa, filial e Local, sem código; vale para todos os colaboradores. Os nacionais importados entram com ela. A emenda, a contagem do prazo (X-7) e os módulos da 1.2 passam a considerar "todo o Grupo" além das demais.

**Perguntas antes de codar:**
- **Abrangência "todo o Grupo"** (proposta acima): confirmar.
- Feriado nacional criado por lei nova (ex.: 20/11, desde 2024): a lista de fixos é mantida no código (muda com uma entrega) — confirmar.

## BP-2 — Lentidão de "Acessos a dados restritos" com a trilha grande

**Achado (16/11/2026):**
- No banco de teste do E2E, com cerca de 161 mil linhas em `audit_entries`, a lista "Acessos a dados restritos" (tela LGPD)
  passou de 5 s para carregar e derrubou testes três vezes na CI.
- Com isso, a preparação do E2E passou a zerar a trilha a cada execução (`fix/e2e-limpa-trilha`).
- **No 8443 ainda não se nota:** a trilha é pequena. Mas ela cresce a cada consulta de CPF ou salário, e a trilha da
  produção não é apagada.

**Causa:**
- `src/server/core/lgpd/restricted-access.js` lê **todas** as entradas de acesso restrito
  (`audit.list({ entityType })`) para a memória do servidor.
- Só depois filtra, ordena e pagina (F38).
- O índice `(entity_type, entity_id)` ajuda a achar as linhas, mas não evita trazer todas.

**Proposta:**
- Filtro, ordenação e paginação na consulta ao banco (como as listas grandes do F38).
- Um índice `(entity_type, occurred_at)` para a ordem por data.
- O CSV continua em blocos, sem carregar tudo de uma vez.
- Medir antes e depois com uma trilha fictícia de 200 mil linhas.
- Não muda a regra: o valor visto continua sem registro, e a trilha continua append-only.

**Quando:** antes de a trilha do 8443 passar de alguns milhares de acessos. Hoje não bloqueia o piloto.
