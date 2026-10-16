# b3 + b4 — Importador lendo Excel e a carga inicial (40; v2.4 6.8 C1–C8; D51, D52)

Plano curto. Itens 5 e 6 da entrega 1.0 com dados reais. Base: main em `709f65c` (b5 aprovado). **Só arquivos
fictícios** nesta etapa: a importação continua recusando dado real e respondendo 503 fora de desenvolvimento/teste até o
registro LGPD (b7; P-25, P-26, C9).

## O que entra

### b3 — Excel (.xlsx) com as mesmas regras do CSV (40 [DEF]: "o sistema lê Excel direto")
- **Mesmo leiaute, mesmas validações e mesmo relatório** do CSV: o leitor de Excel só transforma a planilha em tabela;
  as regras continuam no núcleo.
- **Primeira aba** da pasta de trabalho. O cabeçalho fica na linha 1, como no CSV. As linhas do relatório são as linhas
  do Excel.
- **Fórmulas**: vale o **valor calculado que o Excel salvou** no arquivo. O PeopleFlow nunca calcula fórmulas. Fórmula
  sem valor salvo ou com erro (`#N/D`, `#REF!`…) → erro na linha.
- **Células mescladas** na área de dados → **erro em cada linha da mesclagem** ("desfaça a mesclagem"): o sistema não
  copia o valor para as outras células (seria inventar dado; mesma linha do R1 do F40).
- **Datas**: célula formatada como data é aceita; **número do Excel** (ex.: 45383 = 01/04/2024) numa coluna de data é
  convertido (sistema 1900 e 1904); texto segue a regra do CSV (dd/mm/aaaa).
- **Números em colunas de texto**: matrícula 123 vira "123"; CPF digitado como número (perdeu o zero à esquerda) volta a
  ter 11 dígitos antes de validar o dígito verificador.
- **Biblioteca: SheetJS Community Edition 0.20.3** (T-06), instalada do pacote oficial do fornecedor
  (`cdn.sheetjs.com`, com integridade SHA-512 fixada no `package-lock.json`). Por quê:
  - **zero dependências** (menos cadeia de suprimentos para ler arquivo vindo de fora);
  - expõe o que as regras exigem: valor salvo da fórmula, lista de mesclagens, formato da célula e o modo 1904;
  - lê só a primeira aba e para no limite de linhas.
  
  Comparação feita em 15/10/2026:
  - **ExcelJS 4.4.0**: cerca de 480 pacotes e alerta moderado no `npm audit` (uuid);
  - **SheetJS do registro npm (0.18.5)**: sem correção das falhas conhecidas; as versões corrigidas só saem pelo
    fornecedor;
  - **leitor próprio**: o leitor de XML do eSocial não é aprovado para arquivo real (b8+b9).
- **Proteções**: o arquivo continua limitado a 1 MB. Antes de abrir, o servidor confere no índice do .xlsx o número de
  partes e o tamanho descompactado declarado (contra "zip bomb"). Macros, outras abas e estilos não são lidos.

### b4 — Carga: tudo ou nada, conferência e aprovação cruzada (6.8)
1. **Quem gera** (DP ou RH, "Importador × criar") envia o arquivo e vê a prévia com a **conferência automática em 100%**
   (C4: datas, campos vazios, CPF, matrícula repetida — sempre para decisão humana).
2. **Tudo ou nada** (C3): com qualquer erro, o botão de envio não aparece e o servidor recusa. Nada é gravado até o
   arquivo inteiro estar certo.
3. **Enviar para conferência**: vira **um pedido na fila de aprovação** (C6: o arquivo inteiro, de uma vez). No envio,
   o servidor **sorteia a amostra**: 20% das linhas novas **em cada empresa**, arredondado para cima (C5).
4. **Conferência humana** (C5), por quem tem "Importador × aprovar" e **não gerou o arquivo** (C7):
   - tela "Conferência da carga": cada linha da amostra com os dados lidos, para comparar com o PDF;
   - botões **Correta** / **Errada**; o sistema **registra quem conferiu cada linha e quando**;
   - **uma linha errada na amostra obriga a conferir todas** as linhas novas;
   - uma linha conferida como errada não volta a "correta". O arquivo precisa ser corrigido e enviado de novo (tudo ou
     nada): o pedido é reprovado.
5. **Aprovar** (C6, C7) só quando a conferência exigida estiver completa e sem erro. **Quem gerou não aprova nem
   confere** (Meire gera → Ivonilda confere e aprova; e o contrário). Aprovado, grava tudo **numa transação**.
6. **Trilha** (R2 do F40, C8): cada colaborador aparece no histórico como **"Carga inicial · arquivo X · por quem gerou ·
   aprovada por quem aprovou"**. O registro da carga guarda:
   - quem gerou, quem conferiu cada linha, quem aprovou e quando;
   - o tamanho da amostra por empresa e o resultado;
   - a impressão digital (SHA-256) do arquivo.
7. **Reenviar o mesmo arquivo depois de gravado não duplica**: as linhas viram "já cadastrado, igual" e não há nada
   para enviar ("nada novo para gravar"). O mesmo arquivo também não pode ter dois pedidos pendentes.

**Permissões** (C7 [DEF]): "Importador × aprovar" para DP e RH; o RH passa a ter "Importador × criar" (a Ivonilda
também gera). O passo da fila "Conferência e aprovação da carga" é decidido por "Importador × aprovar".

### Correções do QA do b5
1. "Inativar usuário" pede confirmação no mesmo diálogo das outras inativações (foco em Cancelar; Esc cancela).
2. Troca de senha: o resumo diz "A nova senha não atende a N regras:" quando os erros são do mesmo campo.
3. Redefinir senha: link já usado ou vencido mostra "inválido, já foi usado ou venceu" ao abrir a página, sem o
   formulário. A conferência do link não o consome e tem limite de tentativas.
4. Documentação: com o limite de tentativas, o "esqueci a senha" responde **429 "Muitas tentativas"** para qualquer
   e-mail (sem revelar se existe) e não gera e-mail.

## Fora deste item
- Dados reais e o registro LGPD (b7).
- Conversão do PDF por IA (fora do sistema, C1).
- Retenção dos arquivos e prévias (P-27, C9 [EM ABERTO]).
- "Linhas corrigidas" e "versão do arquivo" de C8 ([PROPOSTA]): cada envio corrigido é uma nova carga com a sua
  impressão digital.

## Decisões provisórias (registradas em `../decisoes-em-aberto.md`)
| ID | Decisão | Por quê |
|---|---|---|
| P-99 | Excel: só a 1ª aba; fórmula vale pelo valor salvo; mesclagem na área de dados = erro; número em coluna de data = data do Excel | 40 diz "lê Excel direto" sem detalhar; não inventar valor (R1) |
| P-100 | Amostra: 20% das linhas **novas**, arredondado para cima em cada empresa, sorteada no servidor no envio | C5 ("aleatória por empresa" é [PROPOSTA]) |
| P-101 | Conferência: qualquer pessoa com "Importador × aprovar" que não gerou; "Errada" não volta a "Correta"; linha errada na conferência completa → reprovar e reenviar | C5, C7; tolerância zero |
| P-102 | Quem confere e quem aprova podem ser pessoas diferentes (ambas registradas); nenhuma pode ser quem gerou | C7 descreve a mesma pessoa; não travar se a Ivonilda dividir a conferência |

## Testes
- **Unidade:**
  - leitor .xlsx (fórmula com e sem valor, erro de fórmula, mesclagem, data formatada, número do Excel 1900/1904, CPF
    numérico, limites do zip);
  - amostra por empresa (determinística com sorteio injetado);
  - conferência (quem gerou não confere nem aprova; errada → todas; aprovar incompleto recusado);
  - tudo ou nada; reenvio sem duplicar; histórico "Carga inicial".
- **Integração em MySQL:** carga aprovada grava tudo numa transação; falha no meio não grava nada; trilha com origem e
  arquivo.
- **E2E:** os pontos do roteiro de QA, com arquivos fictícios gerados pelo projeto (`npm run import:exemplos`, que passa
  a gerar também .xlsx).

## O que mudou na execução (16/10/2026)
- **Cabeçalho na linha 1**, como no CSV (o plano dizia "primeira linha não vazia"): mesma regra nos dois formatos.
- **Saiu a confirmação antiga do F40** (contagem declarada + "amostra revisada"): foi substituída pela conferência humana
  de 20% (C5; P-43 respondida). Saiu também a política "grava só as válidas": só existe tudo ou nada (C3).
- **A gravação da carga exige "Importador × criar" de quem gerou**, não o "Cadastro de colaboradores × criar": o RH
  (Ivonilda) gera a carga sem poder cadastrar colaborador pela tela. A gravação só acontece com o pedido aprovado.
- **A aprovação da carga é um passo da fila do b1** ("Conferência e aprovação da carga", decidido por "Importador ×
  aprovar"). A fila ganhou dois ganchos por módulo: conferir antes de aprovar e efeito da reprovação.
- **Novas colunas** em `import_executions`: `review` (amostra, quem conferiu cada linha) e `version` (conferências
  simultâneas sem perder marcação). Migração `20261017090000_initial_load_review`.
- **Exemplos fictícios novos** (`npm run import:exemplos`): 11 (planilha válida, 50 linhas), 12 (mesclagem, fórmula sem
  valor, #N/D), 13 (uma linha errada) e 14 (.xls antigo, recusado).
- **Testes**: leitor .xlsx, motor (amostra, conferência, tudo ou nada, reenvio), HTTP, MySQL (falha forçada pelo banco na
  25ª linha → nada gravado) e E2E no Edge (`b3b4-carga.spec.js`).
