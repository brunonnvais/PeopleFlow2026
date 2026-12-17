# Pilotos da Onda 2 (férias e ponto) — resumo (NSI-237)

*17/12/2026. Para a equipe (Bruno). Detalhe da preparação em `pilotos-onda2-preparacao.md`.*

| Data | Quem | Roteiro (Markdown e Word, nesta pasta) |
|---|---|---|
| 15/01/2027 | Meire (DP): saldos de férias, aprovações, ponto (AEJ), dispensa de ponto, VA/VT × presença; Alterdata e PJ só como conversa | `roteiro-teste-meire-onda2-15-01` |
| 18/01/2027 | Ivonilda (RH): cadastros, pedido com anexo, férias e saldos, dispensa, faltas, atrasos e jornada, parâmetros, LGPD do anexo | `roteiro-teste-ivonilda-onda2-18-01` |
| 20/01/2027 | Gestores: ausências e ponto da equipe, folga abonada, aprovação da etapa do gestor, atestado e salário | `roteiro-teste-gestores-onda2-20-01` |
| 26/01/2027 | Reteste (checklist do que falhou e do que dependia de resposta) | `roteiro-reteste-onda2-26-01` |
| 27/01/2027 | Termo de aceite (mesmo formato do aceite da Onda 1) | `termo-aceite-onda2-27-01` |

Os `.docx` são gerados a partir dos `.md` sem as notas "Para a equipe" e sem a linha de revisão: são os que vão para as
pessoas. Se o `.md` mudar, gerar o `.docx` de novo.

## O que estará pronto para o teste

Na instância dos pilotos (CT101, porta 5091, só dados fictícios) está a **1.3.0** (15/12), que já traz a Onda 2 inteira:

| Bloco | O quê | No piloto |
|---|---|---|
| B1 | Motor de ausências (contagem, feriados, emendas, sobreposição, anexo) | Sim |
| B2 | Leitura do AFD/AEJ (Portaria 671) — só arquivo fictício | Sim |
| B2b | Leitura do RHiD (Control iD) | **Não**: está no develop (16/12, NSI-12), desligada, e não entra nos pilotos (dado real) |
| B3 | Pedido de ausência e aprovação na Central (gestor ou RH → DP) | Sim |
| B4 | Saldos de férias (planilha com prévia e aprovação do DP; férias só com saldo) | Sim |
| B5 | Ocorrências (falta pelo AEJ, atraso, marcação ímpar) e linha do tempo | Sim; justificar fica "não testar ainda" |
| B6 | Ponte do FLIT | Não entra no roteiro (caiu com a Control iD) |
| B7 | VA, refeição e VT × presença | Só a estrutura (as colunas esperam a regra D5) |
| C3 | Calendário de ausências da equipe | Sim |
| — | Dispensa de registro de ponto (pedido RH/DP, aprovação do DP) | Sim |

## Massa de teste

- **Kit** (arquivos): `node scripts/gerar-kit-pilotos-onda2.js --pasta <fora do Git> --mes 2026-12` — 40 pessoas fictícias
  (F-0001 a F-0040, FIC-01 e FIC-02), saldos, AEJ bom e com erro, anexos. As férias da F-0001 (08 a 14/12) ficam sem marcação
  no AEJ, para a linha do tempo mostrar "Ausência: Férias" sem falta.
- **Carga** (pela API, com prévia antes de gravar): `scripts/carga-pilotos-onda2.js`, etapas `colaboradores`, `saldos`,
  `ponto`, `pedidos-meire` e `pedidos-gestores`. Sem `--enviar` só mostra a prévia; com `--enviar` vira pedido na Central e
  outra pessoa aprova pela tela. Só aceita a instância dos pilotos. **Não foi rodada**: os comandos estão prontos na seção 4
  da preparação.
- Mudança no roteiro da Meire: os pedidos de férias e folga não são criados antes do teste (férias só com saldo); vão no
  novo passo **2.7**, depois da planilha de saldos.

## O que pode travar o piloto

| O quê | Quem | Efeito se não chegar |
|---|---|---|
| Endereço `https://peopleflow-teste.serbom.com.br` (DNS, proxy, certificado) | Henrique | **Trava tudo**: sem o endereço não há login |
| Primeiro admin, usuários (apoio fictício e os pilotos) e permissões pela tela Grupos | Bruno (depois do endereço) | Trava tudo |
| Regra D5 (VA, refeição e VT × presença) | Meire | Não trava: seção 7 só com a estrutura |
| Relatório de férias do Alterdata e complemento dos PJ | Meire | Não trava: "não testar ainda" / conversa |
| Quem justifica a ocorrência do ponto (AM-12) | Bruno | Não trava: "não testar ainda" |
| Dispensados reais (AL-10) | Maria Clara | Não trava: nos pilotos é só fictício |
| Usuário de integração e CIDINT-4490 | Control iD | Não trava: a leitura do RHiD não entra nos pilotos |
