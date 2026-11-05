# PeopleFlow × Vértice: o que o PeopleFlow espera da API de centros de custo

*Para a Alessandra (Vértice) · preparado pelo Bruno em 05/11/2026 · sem senhas e sem dados reais*

**Endereço (homologação):** `https://corp-hmg-api.serbom.com.br`. O PeopleFlow **só lê** os centros de custo: não grava
nada no Vértice. O Vértice é o dono do dado; no PeopleFlow fica uma cópia somente leitura.

| Método e caminho | Para quê | O que o PeopleFlow envia |
|---|---|---|
| `POST /api/generate-token` | Pedir o token de acesso | JSON `{ "name": "<usuário>", "password": "<senha>" }` |
| `GET /api/cost-centers/leitura` | Lista completa, com ativos e inativos | Header `Authorization: Bearer <token>` |
| `GET /api/cost-centers/leitura?alteradoDesde=AAAA-MM-DDTHH:MM:SS` | Só o que mudou desde a data e hora (horário de Brasília, sem fuso) | O mesmo header |

**Acesso:** não é uma chave fixa num header. O PeopleFlow usa **um usuário e uma senha só de leitura**, exclusivos dele,
troca por um token e manda o token no header **`Authorization: Bearer`**. O token fica só na memória do servidor (nunca em
log, banco, tela ou e-mail). Se a leitura responder 401 ou 403, ele pede um token novo uma vez. O token pode vir como
`{ "token": "…" }`, `{ "data": { "token": "…" } }`, `{ "data": "…" }`, `{ "access_token": "…" }` ou texto puro.
**Pedido:** que esse usuário só tenha permissão de **leitura de centros de custo**.

**Resposta da leitura:** HTTP 200 com JSON `{ "code": 200, "message": "…", "data": [ … ] }`, sem paginação (até 10.000
itens e 20 MB). Com `code` diferente de 200 ou sem `data`, o PeopleFlow registra a falha e não muda nada. Cada item de
`data`:

| Campo | Formato | Exemplo fictício |
|---|---|---|
| `codigo` | Texto `Empresa.Filial.Local.Atividade`: 4 partes só com dígitos, até 64 caracteres | `01.02.03.04` |
| `empresaCodigo`, `empresaNome` | Código até 20 caracteres, igual à 1ª parte do `codigo` (com os zeros à esquerda); nome até 200 | `01`, `Empresa Exemplo` |
| `filialCodigo`, `filialNome`, `filialCnpj` | Como acima (2ª parte); CNPJ com 14 caracteres (a pontuação é aceita) | `02`, `Filial Exemplo`, `NN.NNN.NNN/NNNN-NN` |
| `localCodigo`, `localNome` | Como acima (3ª parte) | `03`, `Local Exemplo` |
| `atividadeCodigo`, `atividadeNome` | Como acima (4ª parte) | `04`, `Atividade Exemplo` |
| `situacao` | `ativo` ou `inativo` | `ativo` |
| `ultimaAlteracao` | `AAAA-MM-DDTHH:MM:SS` no horário de Brasília (fração de segundo e fuso são aceitos); pode vir vazio na lista completa | `2026-10-20T14:00:00` |

Os códigos devem vir **como texto**, para manter os zeros à esquerda (número também é aceito, mas `1` não bate com `01`).
Item fora do formato não entra e aparece no registro da sincronização com o motivo; os outros entram normalmente.

**Certificado:** o certificado de `corp-hmg-api.serbom.com.br` precisa ser confiável para o Node.js. Hoje é público (Let's
Encrypt) e funciona sem nada a mais. Se passar a ser de uma CA interna ou autoassinado, mande o `.pem` da cadeia: ele é
configurado no PeopleFlow (`PF_VERTICE_CA` ou `NODE_EXTRA_CA_CERTS` do servidor).

**Onde a credencial fica no PeopleFlow:** no `.env` do servidor, nas variáveis `PF_VERTICE_URL`, `PF_VERTICE_USUARIO` e
`PF_VERTICE_SENHA` (e `PF_VERTICE_CA`, opcional). A senha chega ao Bruno por um canal combinado, **nunca por e-mail**.
