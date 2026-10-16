# b7 — Mínimo de LGPD (v2.4: D56, P4, C9; Seção 11)

Plano curto. Item 7 da entrega 1.0 com dados reais. Base: main em `7e463e3` (b3+b4 aprovado). Começa pelos ajustes do QA
do b3+b4 e do b5 (lista no fim).

## O que a v2.4 pede
- **D56 / P4 [DEF]**: o mínimo de LGPD entra na Onda 1 porque o teste de 04/11 usa dados reais: **base legal**, **perfis
  com sigilo** e **trilha de auditoria**. O encarregado é o **Antonio Tadeu**.
- **C9 [DEF]**: uso da IA na carga com a **ferramenta e o responsável registrados**; **retenção [EM ABERTO]**.
- **Seção 11**: "todo acesso a salário fica na trilha de auditoria".

O que já existe e continua: perfis com sigilo (grupos; CPF e salário restritos, P-83 e S1) e a trilha de alterações
(F37), com a dupla checagem (b1).

## O que entra
1. **Registro LGPD** (tela "LGPD"):
   - **Encarregado**: Antonio Tadeu (D56).
   - **Tratamentos por tipo de dado**, num catálogo do código: cadastro do colaborador, acesso ao sistema, trilha de
     auditoria, remuneração (salário do S-1200 na checagem do eSocial) e carga inicial por IA. Cada um tem:
     - os dados envolvidos e a finalidade (texto da v2.4, quando existe);
     - a **base legal** (incisos do art. 7º da LGPD, escolhidos pelo encarregado; **nada vem preenchido**: o sistema não
       escolhe base legal);
     - a **retenção**.
   - **Carga por IA (C9)**: ferramenta (Claude) e responsável pela aprovação do uso (Antonio Tadeu), já registrados como
     decididos na v2.4; a retenção fica em aberto.
   - Toda alteração passa pela dupla checagem (b1). Aprovada, a linha fica **confirmada**, com quem aprovou e quando.
2. **Retenção configurável com valor provisório** (C9 [EM ABERTO] → **P-104 pendente**):
   - as linhas lidas das prévias e cargas do importador (o único lugar onde ficam dados dos arquivos) são apagadas depois
     de **90 dias** (valor provisório, alterável no registro);
   - ficam só os totais, a impressão digital do arquivo e quem gerou, conferiu e aprovou (C8);
   - a limpeza roda todo dia e quando o servidor inicia, e cada execução vai para a trilha.
     *Correção (16/10/2026, QA do b10):* vai para a trilha só a execução que apaga linhas. A que não apaga nada não altera
     dado (F37) e fica só no log técnico, com a contagem.
3. **Trilha de acesso a dado restrito** (Seção 11; P4):
   - cada vez que alguém **vê o CPF sem máscara ou um salário**, fica na trilha: quem, quando, qual dado, em que tela
     (lista, detalhe, exportação, histórico, conferência da carga, checagem do eSocial) e de quantos registros;
   - a tela "LGPD" mostra esses acessos numa lista padrão (F38), com filtro por pessoa, dado e período.
4. **Dados reais só com o registro completo**:
   - a importação passa a oferecer a origem **"Relatório do Alterdata convertido por IA"**, recusada enquanto faltar a
     base legal confirmada de algum tratamento ou o registro da IA;
   - a mensagem diz o que falta;
   - fora de desenvolvimento/teste a importação continua indisponível até a homologação (b10).

**Permissões** (perfis são dados): módulo "LGPD" com ver, editar e aprovar.
- ver: ADMIN e DIRETORIA;
- editar: ADMIN (o TI registra o que o encarregado decidiu);
- aprovar: DIRETORIA, provisoriamente: o encarregado confirma (P-103).

## Fora deste item
Portal do titular e registro de consentimentos (24, entrega 2.4); aviso de privacidade do P2P (Onda 3); relatório de
impacto (RIPD); revisão jurídica do acúmulo de papéis do encarregado (risco aceito pelo Tadeu, D56).

## Decisões provisórias (registradas em `../decisoes-em-aberto.md`)
| ID | Decisão | Por quê |
|---|---|---|
| P-103 | O ADMIN registra o que o encarregado decidiu; a confirmação é a aprovação por quem tem "LGPD × aprovar" (provisório: DIRETORIA, onde está o encarregado) | D56 nomeia o encarregado, mas não diz quem digita nem quem confirma |
| P-104 | Retenção provisória de 90 dias para as linhas lidas das prévias e cargas; alterável no registro | C9 e P-27 [EM ABERTO]; o Tadeu define até 27/10 (estimativa de 16/10) |
| P-105 | "Acesso a dado restrito" = ver o CPF sem máscara ou um salário; a lista registra uma entrada por tela aberta, com a quantidade de registros | Seção 11 ("todo acesso a salário fica na trilha"); P4 |
| P-106 | Base legal escolhida pelo encarregado entre os incisos do art. 7º; nenhum valor vem preenchido | O sistema não pode decidir base legal (D56) |

## Ajustes do QA do b3+b4 e do b5 (feitos primeiro, com teste automatizado)
1. Fórmula sem valor calculado: "Fórmula sem valor calculado — abra no Excel, salve e envie de novo", com linha e coluna
   (antes aparecia "Campo obrigatório vazio": fórmula de texto sem resultado, e a fórmula numérica sem resultado sumia).
2. Arquivo .xls: "Formato .xls não aceito. Abra no Excel e salve como .xlsx." (a tela não confere mais o .xls como CSV).
3. Conferência da carga:
   - um cartão por linha, com rótulos separados dos valores;
   - em 1366 px, os campos em duas linhas e Correta/Errada sempre visíveis à direita, sem rolagem lateral;
   - em 390 px, empilhado;
   - "Ver o pedido de aprovação" separado de "Enviar outro arquivo".
4. Senha: marcadores das regras alinhados ao texto; embaixo do campo, a primeira regra violada; "Voltar aos usuários"
   separado de "Inativar usuário".

## Testes
- **Unidade:** registro (base legal só pelo encarregado, confirmação pela fila, completo × incompleto), limpeza por
  retenção (o que some e o que fica), trilha de acesso (CPF e salário, por tela) e o portão dos dados reais.
- **HTTP e MySQL:** a limpeza e a trilha no banco.
- **E2E:** roteiro de QA do b7 e dos ajustes.
