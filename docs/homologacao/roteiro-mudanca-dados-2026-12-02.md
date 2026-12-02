# Roteiro — mudança dos dados da 8443 para o CT101 (02/12/2026, 18h00–19h30)

> Só começa com o **ok do Bruno no horário**. Se o firewall não estiver pronto ao meio-dia, a janela passa para **03/12, 7h30–9h00**, com o mesmo roteiro.
> Regras: nada digitado no banco (o dado só entra pela restauração da cópia); nenhum dado real no relatório (só totais e sha256); Docker sem `-f`; nada no CT100.
> Base: `publicacao-lustoza.md`, seção 11. Este roteiro acrescenta horários, responsáveis e a comparação com a cópia de 28/11.

## Antes da janela (até 17h45)

| Quem | O quê |
|---|---|
| Bruno | Avisar os usuários da 8443 (pilotos e diretoria) de que **das 18h às 19h30 não se usa o sistema** e de que, depois, o endereço muda e todos entram de novo. |
| Bruno | Confirmar com o Henrique: HTTPS `peopleflow-hmg.serbom.com.br` → `10.108.0.4:5090` ligado, IPs limitados, 250 MB e 15 min; e o **IP de origem** que o CT101 vê (para o `PF_TRUST_PROXY`). |
| Bruno | DNS: CNAME no Registro.br e no `SRVANG-AD01`. |
| Claude | Conferir que o CT101 está com a 1.2.9 instalada, o banco `pf_homolog` **vazio** (só as tabelas das migrações), o serviço no ar e a memória abaixo de 80%. |

## Na janela

| Hora | Quem | Passo | Prova (só totais) |
|---|---|---|---|
| 17h50–18h00 | Claude | **Sem uso** da 8443 nos 10 minutos anteriores (log do app). Nenhuma tela aberta por nós. | 0 chamadas `/api/` |
| 18h00 | **Bruno** | **Ok para começar.** | mensagem no chat |
| 18h00 | Claude | **0. 29 e 30/11 mudaram algo?** `conferir-banco.sh` na 8443 em uso (**A**) e na cópia de **28/11 02:00** restaurada num MySQL 8.4.11 descartável no meu computador (**A₂₈**), apagado em seguida. | tabela a tabela: linhas e sha256, A × A₂₈ (só os nomes das tabelas que diferem e as contagens) |
| 18h10 | Claude | **1. Cópia antes na 8443:** `copia-agora` e `testar-restauracao` (sem `-f`). | nome, HMAC e restauração OK |
| 18h15 | Claude | **2. Conferência da cópia:** restaurar a cópia do passo 1 no MySQL descartável e `conferir-banco.sh`; apagar o descartável. | sha256 geral **igual a A** |
| 18h25 | Claude | **3. Transferência:** cópia e `.hmac` para o CT101, `sha256sum` dos dois lados. | sha256 igual |
| 18h30 | Claude + **Bruno** | **4. Carga no CT101:** `restaurar.sh testar`; serviço parado; com a senha do deploy (Bruno digita): `sudo install -m 0755 /tmp/restaurar.sh /opt/peopleflow/restaurar.sh` e `restaurar.sh carregar <cópia> --confirmo --recriar-instalado` (o `pf_homolog` recém-instalado tem as 25 tabelas, os centros do Vértice e as sincronizações; qualquer outro dado faz recusar); `conferir-banco.sh pf_homolog` **antes** de subir o serviço (ao subir, o app grava uma sincronização nova). | sha256 geral **igual a A** |
| 18h45 | Claude | **5. Subida:** `instalar.sh` do mesmo pacote 1.2.9 (migrações: "No pending migrations"); `/health/live` 200. | contagens CT101 × 8443 lado a lado |
| 18h50 | Claude | **6. Cópia depois no CT101** (`backup.sh depois-mudanca`) e baixar para `C:\Users\bsnovais\peopleflow-backups\servidor\`. | sha256 igual nos dois lados |
| 18h55 | **Bruno** | **7. Telas pelo endereço público** (pela internet e pela VPN): login dos usuários de QA, e-mail de acesso (se a caixa já existir), DE→PARA, ficha, prévia, aprovação, organograma. Prints mascarados ou fictícios. | ok do Bruno |
| 19h15 | Claude | **8. Medição** de memória, swap e disco durante as telas; cópia **depois** na 8443 (o dado não mudou: igual ao passo 1). | % de uso; sha256 |
| 19h30 | **Bruno** | **Aceite** ou **volta**. | — |

## Se algo falhar

- **Antes do passo 4:** nada mudou em lugar nenhum. A 8443 continua sendo a base; nova data.
- **Do passo 4 em diante:** a 8443 continua **intacta e no ar** (sem uso). Voltar = avisar os usuários de que segue na 8443. O `pf_homolog` do CT101 é esvaziado **só com ordem do Bruno**.
- **sha256 diferente em qualquer passo:** para tudo, nada é liberado.

## Depois do aceite

- A 8443 fica **desligada sem apagar** volume nem cópias (decisão do Bruno sobre quando).
- A cópia automática do CT101 às 02:00 é conferida na manhã seguinte.
- `MAPA-DOS-PROJETOS` e `docs/status-implementacao.md` são atualizados.

## Passo 0 — feito em 02/12, 10h50 (adiantado, a pedido do Bruno)

8443 em uso × cópia de 28/11 02:00 (HMAC conferido; restaurada num MySQL 8.4.11 descartável, apagado em seguida):

| | Tabelas | Linhas | sha256 geral (16 primeiros) |
|---|---|---|---|
| Cópia de 28/11 | 25 | 5004 | `1b748ff8950d2467` |
| 8443 em uso (02/12) | 25 | 5032 | `7a33900cbf7e7d0b` |

Única diferença: `cost_center_sync_runs` +28 (sincronizações automáticas do Vértice). As outras **24 tabelas são idênticas** (linhas e sha256), inclusive auditoria, usuários e solicitações: **29 e 30/11 não mudaram dado de negócio, nem login registrado.** Na hora da mudança, o passo 0 é repetido para pegar o que mudar até lá.

## Execução — 02/12, 16h13–16h29 (antecipada por ordem do Bruno, depois do firewall pronto)

| Passo | Resultado (só totais) |
|---|---|
| 10 min sem uso na 8443 | leituras 16h13 e 16h23: as 25 tabelas iguais (5037 linhas, sha256 `4a886e06…`). O app da 8443 não registra requisições: a prova é o banco parado. |
| 1. Cópia antes (8443) | `pf_homolog-20261202-162315` (608K), HMAC e restauração OK (5037 = 5037) |
| 2. Conferência | MySQL 8.4.11 descartável: sha256 `4a886e06…` igual ao banco em uso; descartável apagado |
| 3. Transferência | arquivo `a1b75243…` e `.hmac` `ca6adcd9…` iguais nos dois lados; `restaurar.sh testar` no CT101: `4a886e06…` |
| 4. Carga (Bruno, com senha: `carga-0212.sh`) | `restaurar.sh` novo, `PF_TRUST_PROXY=10.210.0.4` (o IP do proxy do firewall, visto com `ss`), carga com `--recriar-instalado`: 25 tabelas, 5037 linhas, `4a886e06…` |
| 5. Subida | `instalar.sh` do pacote `c7b8f22` em 11 s; endereço público: 200, certificado válido, 1.2.9, login fictício 401. Depois: 5038 linhas (+1 sincronização do Vértice) |
| 6. Cópia depois (CT101) | `pf_homolog-20261202-162901-depois-mudanca` (619008 bytes, `85d802f4…`, HMAC `9c78e4f3…`), baixada e conferida em `peopleflow-backups\servidor\`; restauração de teste OK (5039 linhas: +1 auditoria do login fictício do passo 5) |

**Fila de e-mails herdada da 8443** (`email_outbox` 22 linhas, `password_reset_tokens` 3): na 1.2.9, com SMTP configurado, o entregador manda ao subir e a cada 30 s tudo o que estiver `pending` com prazo vencido, e devolve a `pending` o que ficou `sending`. Sem SMTP (o CT101 hoje) não existe entregador. **Antes de pôr o SMTP no `.env` do CT101**, as pendências antigas precisam ser canceladas pela aplicação (proposta ao Bruno, aguarda ok).

## Verificação do firewall e do DNS (quando o Bruno avisar que ficaram prontos)

```powershell
# DNS público e interno (os dois devem dar CNAME para lustoza-vpn.ddns.com.br)
nslookup peopleflow-hmg.serbom.com.br 8.8.8.8
nslookup peopleflow-hmg.serbom.com.br 192.168.1.5
# HTTPS de ponta a ponta (certificado válido, sem -k) e a versão no ar
curl.exe -sS -o NUL -w "%{http_code} %{ssl_verify_result}`n" https://peopleflow-hmg.serbom.com.br/health/live
curl.exe -sS https://peopleflow-hmg.serbom.com.br/api/ambiente
# Login com credencial fictícia: tem de dar 401 (403 = o firewall muda a origem ou o nome)
curl.exe -sS -X POST https://peopleflow-hmg.serbom.com.br/api/login -H "Origin: https://peopleflow-hmg.serbom.com.br" -H "Content-Type: application/json" -d '{\"login\":\"qa.inexistente@exemplo.invalid\",\"password\":\"errada-ficticia\"}'
# Cabeçalhos: HSTS e o cookie não aparecem em resposta de erro; conferir só o HSTS
curl.exe -sSI https://peopleflow-hmg.serbom.com.br/login | findstr /i "strict-transport"
# Upload grande e tempo: ficam para o teste do eSocial (250 MB, 15 min) depois da mudança
```

O IP de origem para o `PF_TRUST_PROXY` é conferido por dentro do CT101 (`ss -tn sport = :5090` durante um acesso pelo endereço público), sem abrir log de dado.
