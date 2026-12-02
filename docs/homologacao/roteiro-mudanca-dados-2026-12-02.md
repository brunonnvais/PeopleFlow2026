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
| 18h30 | Claude | **4. Carga no CT101:** `restaurar.sh testar`; serviço parado; `restaurar.sh carregar <cópia> --confirmo` (banco vazio); `conferir-banco.sh pf_homolog`. **O `carregar` pede a senha do deploy: o Bruno digita no terminal.** | sha256 geral **igual a A** |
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
