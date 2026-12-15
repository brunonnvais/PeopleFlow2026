# Decisões pendentes do Bruno — Ondas 2 e 3

*Levantamento de 15/12/2026 a partir da seção AM de `docs/decisoes-em-aberto.md` (reclassificação de 14/12). Uma linha por item
marcado **[PROPOSTA — BRUNO DECIDE]**. Até a decisão, o código continua como está (as assunções atuais já são as propostas,
salvo a AM-12). A coluna "Recomendação" é sugestão para a decisão, não decisão.*

| # | Origem | Proposta | Recomendação |
|---|---|---|---|
| 1 | AM-2 (ON2-2) — formatos do anexo | PDF, JPG e PNG, conferidos pelo conteúdo (como está); tamanho já [DEF] 10 MB | **Aceitar**: cobre atestado escaneado e foto do celular, e a conferência pelo conteúdo barra arquivo renomeado |
| 2 | AM-4 (ON2-4) — sobreposição | Duas ausências do mesmo colaborador que se cruzam sempre bloqueiam, sem pares permitidos; feriado ou dia emendado no período só avisa (como está) | **Aceitar**: regra simples e auditável; o caso "afastamento nas férias" se resolve com o RH ajustando as férias antes |
| 3 | AM-5 (ON2-5) — limite de férias acumuladas | Parâmetro "Férias — limite de dias acumulados (alerta)" com valor inicial 30 dias | **Aceitar com ajuste**: 30 só serve se o saldo do Alterdata trouxer apenas períodos vencidos; se trouxer proporcionais, quase todos passam de 30 — confirmar com o relatório da Meire antes de gravar |
| 4 | AM-6 (ON2-6) — CPF sem colaborador no arquivo de ponto | Importar a marcação como "não encontrado", CPF mascarado no resumo, ligar quando o cadastro for completado (como está) | **Aceitar**: não trava a importação com o cadastro incompleto e o arquivo é registro legal (CLT art. 74, § 2º) |
| 5 | AM-7 (ON2-7) — quem importa e aprova o ponto | O DP importa e outra pessoa do DP aprova; as sementes dão "Ponto (importação de marcações) × criar" ao DP | **Aceitar com ajuste**: só se o DP tiver duas pessoas com usuário; senão, a aprovação fica sem ninguém — definir o segundo aprovador (RH) antes de mudar as sementes |
| 6 | AM-9 (ON2-10) — planilha de saldos | Saldo em dias inteiros, um saldo por colaborador e empresa, sem períodos aquisitivos separados; colunas se ajustam ao relatório do Alterdata | **Aceitar**: a CLT (art. 130) só tem dias inteiros e um saldo único basta para "férias só com saldo"; revisar as colunas quando o relatório chegar |
| 7 | AM-10 (ON2-11) — quem pede ausência e quem vê saldos | RH pede por qualquer colaborador, gestor pela equipe; DP aprova (não pede); saldos: RH, DP e Gestão de pessoas veem todos, o gestor os da equipe | **Aceitar**: segue a v2.4 §6.6 (colaborador não é usuário) e §9.1; libera os passos "não testar ainda" dos gestores |
| 8 | AM-11 (ON2-12) — ponto: o que faltava | Marcação em dia de ausência aprovada vira aviso; atraso conta só as entradas; saída antecipada fica fora | **Aceitar com ajuste**: aceitar como está, mas registrar a saída antecipada como melhoria, porque a tolerância da CLT (art. 58, § 1º) soma entradas e saídas |
| 9 | AM-12 (ON2-13) — quem valida a justificativa | Gestor justifica e o RH valida na Central, também para as ocorrências do arquivo de ponto (troca o DP pelo RH) | **Aceitar**: é o [DEF] da v2.4 §9.1; hoje o código diverge da especificação. É a única proposta que muda comportamento: ajustar os roteiros da Meire e da Ivonilda. **Pronto para ligar:** `PF_PONTO_JUSTIFICATIVA_RH=sim` no `.env` do servidor (hoje desligada; branch `feature/onda3-justificativa-p2p`, NSI-13) |
| 10 | AM-12 (ON2-13) — lista inicial de motivos | Atestado médico; Esquecimento da marcação; Serviço externo; Falta legal (CLT art. 473); Problema no equipamento | **Aceitar com ajuste**: tirar "Atestado médico" — falta por doença é pedido de ausência com anexo, não justificativa (a nota do próprio cadastro diz isso) |
| 11 | AM-13 (ON3-1) — nível dos pontos de acesso | Pórtico = "no site"; portaria interna/P2, recepção e sala ADM = "no posto" | **Aceitar com ajuste**: conferir a recepção com o RH na hora de cadastrar (em algumas unidades ela é só a porta do prédio, ou seja, "no site") |
| 12 | AM-14 (ON3-2 b) — quem vê o painel do gestor | Só o gestor e o procurador; RH, DP e Gestão de pessoas usam as telas próprias | **Aceitar**: segue a v2.4 (30, D16 e 47) e evita um segundo caminho para os mesmos dados |
| 13 | AM-15 (ON3-3 b) — entrada sem saída | Parâmetro "Presença — horas até considerar uma entrada sem saída" = 16 h | **Aceitar**: cobre jornada longa com hora extra sem passar para o dia seguinte |
| 14 | AM-15 (ON3-3 e) — P2P × marcação | Parâmetro "Presença × ponto — tolerância …" = 10 min | **Aceitar**: mesmo limite diário da CLT (art. 58, § 1º), fácil de explicar |
| 15 | AM-15 (ON3-3 c) — "fora do local" | CLT com marcação de ponto no dia e sem evento no P2P; o painel mostra quantos e quem, nunca onde está | **Aceitar**: respeita a privacidade (D22) e usa só dado que o sistema já tem |
| 16 | AM-15 (ON3-3 f) — eventos de acesso (P2P) | Guardar 5 anos (CF art. 7º, XXIX); veem RH, DP, Gestão de pessoas e o gestor da equipe; o encarregado confirma na tela LGPD | **Aceitar com ajuste**: 5 anos só se os eventos servirem de prova do ponto; senão, prazo menor (minimização, LGPD art. 6º, III) — deixar a escolha final ao encarregado (AK-6) |
| 17 | AM-17 (P-151; ON2-9) — retenção do ponto e dos anexos | 5 anos (CF art. 7º, XXIX) para o arquivo, as marcações e os anexos | **Aceitar**: casa com o prazo de prescrição trabalhista; o encarregado confirma no registro LGPD |

**Não é decisão do Bruno (só construir):** AM-15 (d) — a justificativa da diferença P2P × ponto pela Central, "Gestor direto
justifica → RH valida", já é regra da v2.4 §9.1. **Construída em 15/12 (NSI-12)** na branch `feature/onda3-justificativa-p2p`, com PR para a develop esperando o "Pode mergear".

**Não são decisões do Bruno — [A CONFIRMAR COM O TADEU]:**

| Item | Situação | Onde |
|---|---|---|
| Alcance do grupo "Visualiza salário" (P-153): só a equipe do gestor ou todos? (hoje: só a equipe) | Não enviado ao Tadeu | `docs/cobrancas.md`, seção Tadeu |
| "CID e anexo do atestado só para RH e DP" (ON2-9; exceção provisória) | Não enviado ao Tadeu | `docs/cobrancas.md`, seção Tadeu |
