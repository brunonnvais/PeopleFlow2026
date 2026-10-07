# Baseline documental do PeopleFlow v2.1

**O conteúdo destas cópias não deve ser alterado.** SHA-256 conferido no original (Downloads, 07/10/2026) e na cópia.

| Documento | Situação | Arquivo | SHA-256 |
|---|---|---|---|
| **Especificação Funcional v2.1 (Out/2026)** | **VIGENTE** — única fonte de requisitos funcionais | `PeopleFlow_Especificacao_Funcional_v2.1.pdf` | `3932D3D3556A32C081EDCC8631CC517432FA35D8B3252CB1356F1F63971A14B8` |
| Backlog da Fase 1 v0.4 (06/10/2026) | **DERIVADO** (planejamento). Não cria requisito; em divergência prevalece a v2.1 (`../rebaseline-v2.1/05-divergencias-documentais.md`) | `PeopleFlow_Backlog_Fase1_v0.4.pdf` | `A3DBAADD11A291DCBA2B931C558F9E756AEC36F6EFB7F09DCB908EF5C2C7394A` |

**Extrações de texto (auxiliares, não normativas, só para busca):**
- `PeopleFlow_Especificacao_Funcional_v2.1.extracao-texto.txt` — `1664992C50E1FABEDA566C2A1FC225E82DFF91CF82E72620D1F8B40658102C6C`
- `PeopleFlow_Backlog_Fase1_v0.4.extracao-texto.txt` — `1D0BF232FB88F3375BF52D9B799A2962064609B5FFAE9D95576E8A2C91A2FAA3`

Geradas automaticamente (PdfPig 0.1.16); colunas de tabelas podem sair embaralhadas. **Em dúvida, prevalece o PDF.**

**Histórico (não copiado aqui):** a Especificação v2.0 e o protótipo .NET que ela originou estão no repositório `C:\Projetos\PeopleFlow`, tag `prototype/v2.0-dotnet-sprint3-approved`. Servem só para rastrear decisões e lições (`../rebaseline-v2.1/08-reuso-prototipo-dotnet.md`).

## Conferência (PowerShell)
```powershell
Get-FileHash .\docs\especificacao\* -Algorithm SHA256 | Format-Table Hash, Path
```
