# XSD oficiais do eSocial (custo de pessoal, 1.2-esocial-custo)

Esquemas usados para validar os eventos do custo de pessoal (S-1200, S-1010, S-5001, S-5003, S-5011, S-3000 e, para as
verbas rescisórias, S-2299 e S-2399), sem
alteração, copiados dos pacotes oficiais do portal do eSocial (gov.br/esocial › Documentação técnica). Só os 8 eventos
usados, mais `tipos.xsd` e `xmldsig-core-schema.xsd` (importados por eles). Cada pasta tem o SHA-256 de cada arquivo.

| Pasta | Pacote oficial | Produção | SHA-256 do .zip baixado em 12/11/2026 |
|---|---|---|---|
| `s-1.3-2026-10-26` | `2026-10-26_esquemas_xsd_v_s_01_03_00-1-1.zip` (até NT 07/2026 rev.) | 26/10/2026 | `0f0cc812d3fb7cdd057d3ae048356de45be81ea08ca733992b3337a0fb7c7648` |
| `s-1.3-2026-07-01` | `2026-07-01_esquemas_xsd_v_s_01_03_00.zip` (até NT 06/2026, CNPJ alfanumérico) | 01/07/2026 | `32535dba33d0470cf44afce410840af450028fd32d3ddf9123f601c45cf9af8e` |

Um evento é válido se passar em qualquer conjunto da sua versão (namespace `v_S_01_03_00`): os eventos de um mês foram
enviados com o pacote em produção na época.

**S-1.2:** o gov.br não publica mais os XSD da versão S-1.2 (verificado em 12/11/2026). Evento S-1.2 é lido e conferido pela
estrutura, sem validação por XSD, e o resumo da importação diz isso. Se o DP ou o fornecedor da folha tiverem o pacote
oficial, ele entra em `s-1.2/` sem mudar código.
