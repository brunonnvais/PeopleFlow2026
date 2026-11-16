# Baseline documental do PeopleFlow

**O conteúdo destas cópias não deve ser alterado.** SHA-256 conferido no original e na cópia.

## Situação em 14/10/2026 (rebaseline v2.4)

| Documento | Situação | Arquivo | SHA-256 |
|---|---|---|---|
| **Especificação Funcional v2.4 (14/10/2026), PDF** | **VIGENTE** — única fonte de requisitos funcionais. **Em dúvida, prevalece o PDF** | `PeopleFlow_Especificacao_Funcional_v2.4.pdf` | `FFA208F876D525540717EFF46B2856D66E8DB84BF1A3B585D4BDCA7C0D66A23C` |
| Especificação Funcional v2.4, texto (Markdown) | Mesmo conteúdo, para busca e leitura | `PeopleFlow_Especificacao_Funcional_v2.4.md` | `4FD1F7971B005E536CFA84E53400BA3D3AA8863ABE34E31EE31B20389FB5C76A` |
| Respostas do Tadeu às perguntas urgentes do Bruno (14/10/2026) | Origem das decisões D51 a D58, já incorporadas na v2.4. Em divergência, vale a v2.4 | `PeopleFlow_Respostas_Tadeu_2026-10-14.pdf` · `.md` | PDF `5720997EBEDB4AA0CBF12C023120195905105F75508456F17850FFE395109741` · MD `A6F98FF3A0B836625EA8C41929BEAD7DE424F507D1D93104C651C1229F77088F` |
| Registro de Responsáveis e Pendências (14/10/2026) | **DERIVADO** (gestão do projeto: prazos, responsáveis, pendências). Não cria requisito | `PeopleFlow_Registro_Responsaveis_e_Pendencias_2026-10-14.md` | `91B435B7411C042FEF4164B4099095A55A2DBFC55176479054A9C8699561E683` |
| Especificação Funcional v2.3 (14/10/2026, manhã) | **HISTÓRICA** (substituída pela v2.4 no mesmo dia). Recebida só em Markdown | `PeopleFlow_Especificacao_Funcional_v2.3.md` | `1394F3129983D34A3FE24A2986C76DE6C7A2067A28691480853587BD7E75A100` |
| Extrato da v2.3 — Emenda e Organograma (MD e PDF) | **HISTÓRICO** (o conteúdo continua na v2.4) | `PeopleFlow_Extrato_v2.3_Emenda_e_Organograma.md` · `.pdf` | MD `9DD8518BE7E4FBA893729D92B5CD1BC3C69E6A8FA2B59B50255681679ED999C4` · PDF `C12237B63143F69BB44BD411157C6BB9DDDCC1DB237440EFB7679E584A47F682` |
| Especificação Funcional v2.2 (09/10/2026) | **Não recebida.** As mudanças dela estão na v2.4 (Seção 1) | — | — |
| Especificação Funcional v2.1 (06/10/2026) | **HISTÓRICA** desde 14/10/2026 (era a vigente de 07/10 a 14/10). Mantida para rastrear o que foi construído | `PeopleFlow_Especificacao_Funcional_v2.1.pdf` | `3932D3D3556A32C081EDCC8631CC517432FA35D8B3252CB1356F1F63971A14B8` |
| Backlog da Fase 1 v0.4 (06/10/2026) | **DERIVADO** (planejamento). Não cria requisito; em divergência prevalece a v2.4 (`../rebaseline-v2.1/05-divergencias-documentais.md`). Não cobre as funcionalidades 42 a 48 | `PeopleFlow_Backlog_Fase1_v0.4.pdf` | `A3DBAADD11A291DCBA2B931C558F9E756AEC36F6EFB7F09DCB908EF5C2C7394A` |

O que mudou e o impacto no que já existe: `../rebaseline-v2.3/01-mudancas-e-impacto.md` (v2.1 → v2.3) e
`../rebaseline-v2.4/01-respostas-e-impacto.md` (v2.3 → v2.4, respostas de 14/10).

**Extrações de texto da v2.1 (auxiliares, não normativas, só para busca):**
- `PeopleFlow_Especificacao_Funcional_v2.1.extracao-texto.txt` — `ED4053C81E70E0807EDDCBD93E23F5A07D973D55751DF95419C6E07577FA22F8`
- `PeopleFlow_Backlog_Fase1_v0.4.extracao-texto.txt` — `1D0BF232FB88F3375BF52D9B799A2962064609B5FFAE9D95576E8A2C91A2FAA3`

Geradas automaticamente (PdfPig 0.1.16); colunas de tabelas podem sair embaralhadas. **Em dúvida, prevalece o PDF.**

**Histórico (não copiado aqui):** a Especificação v2.0 e o protótipo .NET que ela originou estão no repositório `C:\Projetos\PeopleFlow`, tag `prototype/v2.0-dotnet-sprint3-approved`. Servem só para rastrear decisões e lições (`../rebaseline-v2.1/08-reuso-prototipo-dotnet.md`).

## Conferência (PowerShell)
```powershell
Get-FileHash .\docs\especificacao\* -Algorithm SHA256 | Format-Table Hash, Path
```

> **16/11/2026 — nomes de pessoas trocados por papel** nos textos versionados (`.md` e `.extracao-texto.txt`): o diretor
> autor dos requisitos aparece como "AAV (Diretoria)". O SHA-256 desses textos acima é o da versão editada; o arquivo
> recebido fica na pasta de entrada, fora do repositório. Os PDFs não foram alterados.
