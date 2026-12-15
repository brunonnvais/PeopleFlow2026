# P2P — leitura dos eventos de acesso (API v1)

Primeira parte da antecipação aprovada em 26/11 (AK-4, `docs/decisoes-em-aberto.md` seção AK). Branch `feature/p2p-adaptador`, a partir da 1.2.9.

**Esta parte não liga nada.** Nenhuma tela, rotina ou composição lê o P2P. A 8443 não muda.

## O que entra

| Parte | Arquivo | O que faz |
|---|---|---|
| Contrato | `src/server/core/p2p/p2p-contract.js` | Confere cada evento e ponto recebido. Só os campos do contrato entram. A placa e qualquer campo a mais são descartados. Divide a janela em blocos de até 7 dias. |
| Leitura | `src/server/core/p2p/p2p-reader.js` | Lê uma janela: todas as páginas com os mesmos filtros e o cursor, sem repetir `event_id`. No 429, espera o `Retry-After` e tenta de novo. Item inválido vira falha com o `event_id` e o motivo. |
| Adaptador | `src/server/adapters/p2p/p2p-api-source.js` | Chama a API (`/health`, `/units`, `/access-points`, `/access-events`). A chave vai só no header `Authorization`. Faz no máximo uma chamada a cada 1,1 s. Nunca pede `include_vehicle`. |
| Simulador | `src/server/adapters/p2p/simulated-p2p-transport.js` | Responde como a API, com dados fictícios: mesmo JSON, cursor ligado aos filtros, e os erros 400, 401, 403, 422, 429 e 503. Traz a mesma matrícula em dois locais (AK-5), convite, negado, veículo com placa e evento atrasado. |
| Tabelas | migração `20261126090000_p2p_access_events` | `p2p_access_points`, `p2p_access_events` (chave `event_id`, `link_status` = `pending`) e `p2p_read_runs`. Sem colunas de biometria, foto, CPF, nome de pessoa ou placa. |
| Repositório | `prisma-p2p-store.js`, `memory-p2p-store.js` | Grava os pontos. Grava só os eventos novos: o evento já gravado nunca muda numa releitura. Registra cada leitura. |
| Configuração | `src/server/config.js`, `.env.example` | Variáveis `PF_P2P_SOURCE` (vazio ou `nenhuma`, `simulador`, `api`), `PF_P2P_URL`, `PF_P2P_TOKEN` e `PF_P2P_UNIDADE`. Opcionais: `PF_P2P_INTERVALO_MINUTOS` (padrão 10) e `PF_P2P_DIAS_INICIAIS` (padrão 7). Os padrões são [ASSUNÇÃO TÉCNICA TEMPORÁRIA]. Sem `PF_P2P_SOURCE`, a leitura fica desligada. O simulador é recusado em produção. As mensagens de erro dizem a variável, nunca o valor. |

## O que fica para depois do aceite da Onda 1 (04/12)

- O tratamento P2P no catálogo LGPD, com aprovação do encarregado pela tela (AK-6). Nenhum dado real é lido antes disso.
- A leitura agendada, ligada na composição.
- A ligação com o cadastro pela matrícula e pelo local da passagem (AK-5). O que ficar ambíguo vai para Pendências.
- As telas.
- O teste de `GET /health` de dentro do container da 8443.
- Ligar na homologação.

## Testes

- **Rápidos:** `tests/unit/p2p-adaptador.test.js`, de P2P-TC-001 a P2P-TC-014, mais o contrato do repositório em memória.
- **MySQL 8.4:** `tests/integration/p2p-store.test.js`, com o contrato do repositório, P2P-TC-020 (duas leituras, nenhum evento repetido) e P2P-TC-021 (sem colunas proibidas).
- **Dados:** só fictícios. A chave dos testes é gerada na hora.
