# b10 — Homologação na rede interna (opção B: ambiente `homologacao`)

Plano curto. Item 10 da entrega 1.0 com dados reais. Base: main em `cdf18b8` (b8+b9 aprovado). Começa pelos ajustes do
QA do b8+b9 (lista no fim). **Nenhum acesso de outra pessoa antes de você revisar o roteiro de subida**
(`docs/homologacao/roteiro-de-subida.md`).

## Por que um ambiente novo (opção B, plano de 13/10)
Hoje o sistema aceita `development`, `test` e `production`:
- `test` exige banco `pf_test_*`;
- `development` liga as ferramentas de teste (caixa de saída, data simulada) e mostra "ambiente de desenvolvimento";
- `production` não tem as políticas do cadastro nem o importador.

O ambiente **`homologacao`** fica no meio:

| Item | Como |
|---|---|
| Banco | Trava exige o nome `pf_homolog` (nunca o de desenvolvimento ou o de teste) |
| Gravação | Pela fila de aprovação (b1), como em todo ambiente. Cadastro com a chave CPF + empresa (D55) e a unidade opcional (P-34 em aberto, política de teste mantida) |
| Importação e eSocial | Ligados. Dado real só com o registro LGPD completo (b7); a retenção roda todo dia |
| Ferramentas de teste | **Desligadas**: sem caixa de saída e sem data simulada. O envio de e-mail depende do serviço do TI (D53): sem ele, criar usuário responde 503 e o "esqueci a senha" não envia nada |
| Faixa | **"HOMOLOGAÇÃO"** fixa no topo de todas as telas, inclusive no login, com a **versão** (tag aprovada); não fecha |
| Endereço | `PF_PUBLIC_ORIGIN` obrigatório (o endereço HTTPS do proxy); sem ele o servidor não sobe |
| Seeds | Usuários e empresas fictícios aceitam o ambiente (para o primeiro acesso de quem administra); colaboradores fictícios não |

## Arquitetura (detalhes no roteiro de subida)
- **Código:** cópia separada (git worktree) parada numa tag aprovada (`checkpoint/...-approved`). Nunca roda a partir de
  uma branch.
- **Node** em 127.0.0.1:5090, gerido pelo PM2 (padrão da casa). **MySQL** 8.4 só local, com usuário próprio só de
  `pf_homolog`.
- **Nginx** (padrão da casa) em HTTPS (porta 8443) como única porta aberta, com regra de firewall restrita à rede interna.
  Sem Cloudflare Tunnel: nada exposto para fora da empresa.
- **Certificado** da TI (ou mkcert com a raiz instalada pela TI). **Cópia de segurança** diária do banco, cifrada, fora da
  máquina.

## O que depende do TI
O roteiro tem a lista completa com prazos. Os principais:
- máquina ou servidor (**até 27/10**);
- nome na rede e IP fixo, certificado, regra de firewall e destino das cópias de segurança;
- serviço de e-mail (**até 29/10**).

## Ajustes do QA do b8+b9 (feitos primeiro, com teste automatizado)
1. **Conferência da carga (~1060 px):**
   - CPF, matrícula e datas sem quebra;
   - grade `auto-fit` com largura mínima por campo, que cai para menos colunas em vez de quebrar palavras.
2. **Aprovações (~1060 px):** a coluna Ações fixa não cobre a coluna anterior (sombra fora da célula; as colunas
   secundárias saem nessa largura).
3. **Empresas do grupo** no componente padrão das listas: busca, filtros e CSV.
4. **Carga com admissão no futuro:** **aviso** "Admissão em data futura" na prévia, sem bloquear
   ([ASSUNÇÃO FUNCIONAL TEMPORÁRIA], **P-110** para a Meire).
5. **RH sem acesso ao histórico (403):** é intencional pela **P-40** (decisão provisória sua de 09/10: ADMIN e DP veem a
   trilha), que a v2.4 não define. Fica como está e vira a **P-111**: o RH aprova as alterações (D51) e as cargas (C7);
   deve ver a trilha?

## Testes
- **Unidade:** configuração do ambiente (trava `pf_homolog`, origem obrigatória), o que liga e o que desliga, a faixa
  com a versão e os seeds.
- **E2E:** a faixa no login e nas telas (no ambiente de teste, com o modo de homologação simulado).
- Testes dos ajustes 1 a 5.
