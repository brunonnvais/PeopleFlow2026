# Baseline documental do PeopleFlow

**O conteúdo destas cópias não deve ser alterado.** SHA-256 conferido no original e na cópia.

## Situação em 14/10/2026 (rebaseline v2.3)

| Documento | Situação | Arquivo | SHA-256 |
|---|---|---|---|
| **Especificação Funcional v2.3 (14/10/2026)** | **VIGENTE** — única fonte de requisitos funcionais. Recebida **só em Markdown** (pasta "INFORMAÇÕES GERAIS PEOPLEFLOW", 14/10/2026); o PDF da versão completa foi pedido (DV-R26) | `PeopleFlow_Especificacao_Funcional_v2.3.md` | `56F09293CA0390CD6866E404D95F1B0B9F5C22324E82F2EFC2E5DE94F09DE199` |
| Extrato da v2.3 — Emenda e Organograma (14/10/2026) | Recorte da v2.3 com as decisões de 14/10. **Em divergência, vale o documento completo** (diz o próprio extrato) | `PeopleFlow_Extrato_v2.3_Emenda_e_Organograma.md` | `9DD8518BE7E4FBA893729D92B5CD1BC3C69E6A8FA2B59B50255681679ED999C4` |
| Extrato da v2.3 — Emenda e Organograma, PDF (11 páginas, com as figuras ilustrativas) | Mesmo texto do extrato em MD, com a figura do organograma de referência | `PeopleFlow_Extrato_v2.3_Emenda_e_Organograma.pdf` | `C12237B63143F69BB44BD411157C6BB9DDDCC1DB237440EFB7679E584A47F682` |
| Especificação Funcional v2.2 (09/10/2026) | **Não recebida.** Substituída pela v2.3, que incorpora as mudanças dela (Seção 1 da v2.3) | — | — |
| Especificação Funcional v2.1 (06/10/2026) | **HISTÓRICA** desde 14/10/2026 (era a vigente de 07/10 a 14/10). Mantida para rastrear o que foi construído | `PeopleFlow_Especificacao_Funcional_v2.1.pdf` | `3932D3D3556A32C081EDCC8631CC517432FA35D8B3252CB1356F1F63971A14B8` |
| Backlog da Fase 1 v0.4 (06/10/2026) | **DERIVADO** (planejamento). Não cria requisito; em divergência prevalece a v2.3 (`../rebaseline-v2.1/05-divergencias-documentais.md`). Não cobre as funcionalidades 42 a 47 | `PeopleFlow_Backlog_Fase1_v0.4.pdf` | `A3DBAADD11A291DCBA2B931C558F9E756AEC36F6EFB7F09DCB908EF5C2C7394A` |

O que mudou da v2.1 para a v2.3 e o impacto no que já existe: `../rebaseline-v2.3/01-mudancas-e-impacto.md`.

**Extrações de texto da v2.1 (auxiliares, não normativas, só para busca):**
- `PeopleFlow_Especificacao_Funcional_v2.1.extracao-texto.txt` — `1664992C50E1FABEDA566C2A1FC225E82DFF91CF82E72620D1F8B40658102C6C`
- `PeopleFlow_Backlog_Fase1_v0.4.extracao-texto.txt` — `1D0BF232FB88F3375BF52D9B799A2962064609B5FFAE9D95576E8A2C91A2FAA3`

Geradas automaticamente (PdfPig 0.1.16); colunas de tabelas podem sair embaralhadas. **Em dúvida, prevalece o PDF.** A v2.3 já é texto (Markdown): não precisa de extração.

**Histórico (não copiado aqui):** a Especificação v2.0 e o protótipo .NET que ela originou estão no repositório `C:\Projetos\PeopleFlow`, tag `prototype/v2.0-dotnet-sprint3-approved`. Servem só para rastrear decisões e lições (`../rebaseline-v2.1/08-reuso-prototipo-dotnet.md`).

## Conferência (PowerShell)
```powershell
Get-FileHash .\docs\especificacao\* -Algorithm SHA256 | Format-Table Hash, Path
```
