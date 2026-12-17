# Roteiro de subida — instância dos pilotos da Onda 2 (NSI-237)

*17/12/2026. Para a equipe (Bruno). Nada aqui foi executado: cada passo com servidor ou senha é do Bruno, numa janela separada.*

> **Parar antes do passo 2 se o endereço não responder.** Em 17/12, `peopleflow-teste.serbom.com.br` **não resolve** (DNS sem
> resposta, por dentro e por fora). O pedido ao Henrique está em `docs/pedido-henrique-pilotos.md` (branch
> `deploy/servidor-lustoza`) e o resumo do que pedir está na seção 0.

| | Homologação (dado real) | **Pilotos (só fictício)** |
|---|---|---|
| Endereço | `https://peopleflow-hmg.serbom.com.br` | `https://peopleflow-teste.serbom.com.br` (**aguardando o Henrique**) |
| CT101 | porta 5090, `/opt/peopleflow`, banco `pf_homolog` | porta **5091**, `/opt/peopleflow-pilotos`, banco **`pf_homolog_pilotos`** |
| Versão hoje | `checkpoint/1.3.0` | `checkpoint/1.3.0` (no ar desde 15/12, sem nenhum usuário) |

Nada deste roteiro toca a homologação de dado real: todo comando leva `pf_homolog_pilotos`, `/opt/peopleflow-pilotos` ou a
porta 5091. Os scripts do servidor recusam banco desconhecido e conferem banco e porta do `.env` da instância.

## 0. O que pedir ao Henrique (se ainda não estiver no ar)

1. **Publicar** `https://peopleflow-teste.serbom.com.br` → `http://10.108.0.4:5091`, igual à `peopleflow-hmg`: certificado
   válido (Let's Encrypt) com HSTS, a mesma restrição de IPs de origem e o `X-Forwarded-For` repassado.
2. **DNS** nos dois lugares, como na `peopleflow-hmg`: público (Registro.br) `peopleflow-teste` CNAME
   `lustoza-vpn.ddns.com.br`, e o mesmo CNAME no DNS interno (`SRVANG-AD01`, 192.168.1.5).
3. **IP do proxy** que o CT101 vê nessa publicação (na `peopleflow-hmg` é `10.210.0.4`): é o mesmo e é fixo?
4. **Faixa da VPN** para o SSH (hoje `20.2.0.0/24`): é só da VPN da Lustoza? Há outra faixa que precise entrar?

**Conferência (sem senha), antes de seguir:**

```bash
nslookup peopleflow-teste.serbom.com.br                                   # responde com o CNAME
curl -sS -o /dev/null -w "%{http_code}\n" https://peopleflow-teste.serbom.com.br/health/live   # 200, sem erro de certificado
```

Se o `nslookup` não responder ou o `curl` der erro de certificado ou diferente de 200: **parar aqui** e mandar ao Henrique o
item que falhou.

## 1. Pacote (sem senha; pode ser feito antes)

Na pasta `C:\Projetos\wt-deploy-lustoza` (branch `deploy/servidor-lustoza`), a partir do commit aprovado da `develop`:

```powershell
node deploy/servidor/montar-pacote.mjs --versao <commit da develop aprovado>
```

Saída: `dist\servidor\peopleflow-<data>-<commit>.tar.gz` e o `.sha256`. Desde a 1.3.0, a `develop` tem os PRs #6 a #12
(leitura do RHiD, desligada; dispensa de ponto com teste de navegador; alerta antecipado; kit e carga dos pilotos; decisões
de 16/12) e **uma migração nova**, `20261216090000_leitura_rhid_grupos` (no banco dos pilotos, sem grupos, não faz nada).

## 2. Subir a versão nos pilotos (com senha; só com o "pode publicar" do Bruno)

1. **Cópia antes:** `ssh peopleflow-hmg 'sudo /opt/peopleflow/backup.sh pf_homolog_pilotos antes-<versão>'` e
   `.\deploy\servidor\baixar-backups.ps1` (sha256 conferido). É o ponto de volta.
2. **Enviar:** `.\deploy\servidor\enviar.ps1 -Banco pf_homolog_pilotos -Pacote dist\servidor\<pacote>.tar.gz`.
3. **Instalar:** `ssh -t peopleflow-hmg 'sudo /opt/peopleflow/instalar.sh <pacote> pf_homolog_pilotos'` (só
   `prisma migrate deploy`; confere banco e porta do `.env` dos pilotos).
4. **Conferir:** `curl` do `/health/live` (passo 0) = 200; `ssh peopleflow-hmg 'sudo /opt/peopleflow/conferir-banco.sh
   pf_homolog_pilotos'` (só tabelas e totais); a faixa da tela mostra a versão nova. A homologação (5090) continua na 1.3.0.

## 3. Primeiro administrador e quem aprova (com senha; a senha provisória vale 24 h)

```bash
node scripts/usuarios-pilotos-onda2.js --etapa primeiro-admin --pessoas <arquivo de pessoas fora do Git>
```

Mostra (com os e-mails mascarados) o comando de inicialização: o Bruno como **ADMIN** e quem aprova o acesso sensível como
**DIRETORIA**, cada um com a senha provisória num arquivo 600 em `/home/deploy/pilotos-acessos/` e troca obrigatória no 1º
acesso. A versão para copiar é montada na máquina do Bruno com o arquivo de pessoas (modelo:
`docs/homologacao/pilotos-onda2-pessoas.modelo.json`). Só roda com o banco sem administrador; cria também os grupos oficiais
(sementes, já com as permissões de 16/12).

## 4. E-mail da instância — **bloqueio para criar os outros usuários**

O `.env` dos pilotos copiou o SMTP da homologação, que ainda **não tem envio** (caixa `peopleflow@serbom.com.br` pendente com
o TI). Sem envio, criar usuário responde **503** (D53) e a prévia da etapa `usuarios` mostra "BLOQUEIO". O comando de
inicialização só cria 2 pessoas (P-143). Para criar Meire, Ivonilda, os gestores e os usuários de apoio **pela fila**, uma das
duas, **decisão do Bruno**:

- (a) a caixa do TI pronta e o SMTP no `.env` dos pilotos; ou
- (b) um SMTP de teste só no CT101 (como o `smtp-teste` do 8443, com TLS), que não entrega nada: o acesso vai pelo
  `acesso-provisorio.mjs` (passo 6).

Nenhuma das duas é feita sem o Bruno. Não há atalho pelo banco.

## 5. Usuários e permissões (pela API; prévia; "pode criar" do Bruno)

```bash
read -rs PF_CARGA_SENHA && export PF_CARGA_SENHA      # a senha do admin, depois de trocada
U="node scripts/usuarios-pilotos-onda2.js --endereco https://peopleflow-teste.serbom.com.br --pessoas <arquivo>"
$U --etapa usuarios                 # prévia: 7 a criar (Meire DP; Ivonilda RH; Gestor A GESTOR + Visualiza salário;
                                    #   Gestor B GESTOR; apoio RH que pede; apoio RH que aprova; apoio DP)
$U --etapa permissoes               # prévia: o que falta em RH, DP e GESTOR para os roteiros
$U --etapa usuarios --criar         # só depois do "pode criar": um pedido por usuário (RH ou Diretoria aprova)
$U --etapa permissoes --criar       # um pedido por grupo (RH aprova; quem pediu não aprova)
unset PF_CARGA_SENHA
```

Depois de aprovados: os dois gestores como **gestor do seu centro de custo** fictício (tela Gestores de centro de custo, com
aprovação), como pede o roteiro de 20/01.

## 6. Senha provisória de cada pessoa (com senha, no CT101)

`node scripts/usuarios-pilotos-onda2.js --etapa acessos --pessoas <arquivo>` mostra um comando do
`deploy/servidor/acesso-provisorio.mjs` por pessoa (copiado antes para `/tmp`): a senha vai para um arquivo 600, nunca para a
tela, e a troca no 1º acesso é obrigatória. Gerar na véspera de cada teste (a provisória vence) e entregar pessoalmente.

## 7. Massa de teste (prévia; envio só na hora de cada roteiro)

`scripts/carga-pilotos-onda2.js` — comandos e ordem em `pilotos-onda2-preparacao.md`, seção 4, com o usuário de apoio do RH.

## 8. Cópia depois e registro

`backup.sh pf_homolog_pilotos depois-<versão>`, `baixar-backups.ps1`, e anotar no `docs/status-implementacao.md` (branch do
servidor): hora, versão, cópias e quantos usuários e pedidos (só totais).

## Voltar atrás

Instalar o pacote anterior (`checkpoint/1.3.0`, guardado em `/opt/peopleflow/releases/`) com `instalar.sh <pacote 1.3.0>
pf_homolog_pilotos`. A migração nova só acrescenta permissões e pode ficar. Se o banco precisar voltar:
`restaurar.sh` com a cópia "antes" (só o banco dos pilotos).
