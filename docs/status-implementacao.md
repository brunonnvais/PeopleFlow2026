# Status da implementação — PeopleFlow v2.1

> Criado em 02/12/2026 (o arquivo não existia em nenhuma branch). Atualizar a cada mudança de ambiente ou versão.

## Ambientes

| Ambiente | Endereço | Onde roda | Versão | Situação |
|---|---|---|---|---|
| **Homologação (atual)** | **https://peopleflow-hmg.serbom.com.br** | CT101 da Lustoza (`10.108.0.4:5090`, Ubuntu 24.04, MySQL 8.4, Node 24), atrás do firewall HTTPS | `checkpoint/1.2.9-previa-ordenacao` | **Em uso desde 02/12/2026.** Dados vindos da 8443 (sha256 conferido). Aceite dos pilotos em 04/12. |
| Homologação antiga (8443) | `https://<PC do Bruno>:8443` | Docker no computador do Bruno | `checkpoint/1.2.9-previa-ordenacao` | **Antiga, sem uso.** No ar até o Bruno decidir desligar (depois do aceite de 04/12). Volumes e cópias guardados. |

## Pendências do ambiente novo

- **E-mail:** sem SMTP até a caixa `peopleflow@serbom.com.br` existir. Até lá, "reenviar acesso" e "esqueci a senha" não enviam; acesso provisório pelo `deploy/servidor/acesso-provisorio.mjs`. Ao ligar: seção 9 do `docs/homologacao/publicacao-lustoza.md` (trava da fila antes da senha da caixa).
- **DNS interno (`SRVANG-AD01`):** em 02/12 às 16h o nome ainda não resolvia por dentro da rede (só pelo DNS público).
- **Firewall:** limite de IPs, 250 MB e 15 min a confirmar com o Henrique (o upload grande fica para o teste do eSocial).
- **Cópia diária às 02:00 no CT101:** conferir na manhã seguinte e baixar para `peopleflow-backups\servidor\`.

## Onde está o detalhe

- Runbook e registros: `docs/homologacao/publicacao-lustoza.md`.
- Mudança de 02/12: `docs/homologacao/roteiro-mudanca-dados-2026-12-02.md`.
