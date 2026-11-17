# Estimativa — entrega 2.1: desligamento, autoatendimento e troca de horário (16/11/2026)

*Base: fluxos confirmados pela Meire em 16/11 (`decisoes-em-aberto.md`, seção AH) e a Especificação Funcional v2.4
(funcionalidades 14 e 16). Mesmo método da `estimativa-onda1-16-10.md`. Não há estimativa anterior desses fluxos nos
documentos; esta é a primeira por item.* **Só estimativa: nada foi desenvolvido.**

## Método

| | |
|---|---|
| Escala (conservadora) | P = 4–8 h, M = 8–16 h, G = 16–32 h, GG = 32–56 h |
| Ritmo observado | Escala × 0,0915 (o fator medido em 08–13/10) |
| **Principal** | **Ritmo observado × 2**: dados reais, LGPD, anexos, celular e testes dos pilotos são mais lentos |
| Inclui | Construção com IA, testes automatizados, revisão, teste no navegador e uma rodada de correção por item |
| Não inclui | Horas dos pilotos, do TI e do Jurídico, treinamento, a integração com o P2P |

## Itens

| # | Item | Tamanho | Escala (h) | Depende de |
|---|---|---|---|---|
| **Desligamento (16)** | | | | |
| d1 | Pedido do gestor com justificativa (só a equipe dele; data prevista; motivo) | M | 8 – 16 | — |
| d2 | Etapa do RH na fila de aprovação, com observação (a fila já existe) | P | 4 – 8 | — |
| d3 | **Anexos** (novo no sistema): o DP disponibiliza os documentos ao gestor e depois anexa o termo assinado e digitalizado; guarda segura, tamanho e tipo de arquivo, quem vê o quê, retenção pela LGPD | G | 16 – 32 | Retenção dos documentos (registro LGPD) |
| d4 | Situações intermediárias até "Desligado" (pedido, aprovado, documentos emitidos, comunicado, assinado, finalizado), com a trilha e a ligação com o cadastro (39) | M | 8 – 16 | — |
| d5 | *Se continuar na 2.1 (P-155):* checklist de ativos e acessos, posição volta a vaga, alerta de prazo da rescisão, pesquisa de desligamento | G | 16 – 32 | Resposta da P-155; o bloqueio no P2P depende da API do P2P (D27) e fica fora |
| d6 | Validação do DP antes de emitir os documentos (AH-1a, Ivonilda 16/11): confirmação de estabilidades e períodos com multa, com observação e trilha. Só o registro; mostrar os dados exige a resposta da P-164 | P | 4 – 8 | P-164 |
| **Autoatendimento (14)** | | | | |
| a1 | **Acesso do colaborador** (hoje só há usuário com e-mail corporativo, criado pelo TI): forma de entrar, primeiro acesso, celular (P2), para até 493 pessoas | GG | 32 – 56 | **P-158** (como entra quem não tem e-mail corporativo) |
| a2 | Pedido de alteração: endereço, dependentes com data de nascimento (cadastro novo, vários por pessoa), telefone, e-mail pessoal, estado civil e dados bancários; comprovante anexado (usa os anexos de d3) | G | 16 – 32 | — |
| a3 | Conferência e aprovação na fila (DP ou RH, P-156); o DP lança no Alterdata à mão | P | 4 – 8 | P-156 |
| a4 | Pedido anual de atualização do endereço (aviso, prazo e acompanhamento de quem falta) | M | 8 – 16 | Motor de tarefas (34) ou um aviso simples |
| a5 | LGPD dos dados novos (dependentes, dados bancários): base legal, sigilo por grupo e trilha de acesso | M | 8 – 16 | Registro LGPD (Tadeu / Jurídico) |
| **Troca de horário (P-157)** | | | | |
| t1 | Cadastro da lista fechada de turnos (pela tela ou carga das escalas) | M | 8 – 16 | Origem da lista (P-157) |
| t2 | Pedido do gestor na fila; o DP aprova (conferindo jornada e escala) e executa; quem pede não aprova (D10/D51, Tadeu 16/11); trilha | M | 8 – 16 | Escopo na 2.1 (P-157) |

## Totais

| Cenário | Sem d5 | Com d5 |
|---|---|---|
| Escala (conservador) | 124 – 240 h | 140 – 272 h |
| Ritmo observado (× 0,0915) | 11 – 22 h | 13 – 25 h |
| **Principal (× 0,183)** | **23 – 44 h** | **26 – 50 h** |

- **O maior item é o acesso do colaborador (a1).** Sem a resposta da P-158, o autoatendimento não tem como começar.
- **Os anexos (d3) servem ao desligamento e ao autoatendimento.** São a primeira peça a construir.
- **A troca de horário (t1 e t2)** segue a D10 (o DP aprova, Tadeu 16/11), mas só entra com o escopo confirmado (P-157),
  porque não está na v2.4. As horas não mudam: a etapa de aprovação usa a fila que já existe.
- **O resto da 2.1** (vagas, perfil da vaga com IA, admissão digital, background check, gestão de ativos e motor de
  tarefas) **não foi reestimado** aqui.

## Riscos

| Risco | Efeito |
|---|---|
| P-158 sem resposta | O autoatendimento para; o desligamento e a troca de horário seguem |
| Retenção dos anexos não definida (LGPD) | Os anexos podem ser construídos, mas não entram com dado real |
| Dados bancários e de dependentes | Dados sensíveis novos: o registro LGPD precisa vir antes do teste com dado real |
| Itens da v2.4 fora do e-mail (P-155) | Somam de 3 a 6 h no cenário principal |
