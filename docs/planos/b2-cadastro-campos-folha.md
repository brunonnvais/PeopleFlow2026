# Plano curto — b2: cadastro com os campos da folha (entrega 1.0, v2.4)

*15/10/2026 · item 1 da ordem de trabalho da 1.0 com dados reais (prazo do bloco: 28/10). Base: v2.4, funcionalidade 39
("chave CPF + código da empresa; CPF guardado com acesso restrito"), 6.8 C2 (campos da carga) e D55.*

## O que entra
- **Campos novos no cadastro (39):** CPF, código da empresa, nome, centro de custo, departamento e turno, além dos que já
  existem (matrícula, admissão, função, vínculo, unidade, situação).
- **Chave funcional = CPF + código da empresa** (D55, [DEF]). Deixa de ser política de teste; a matrícula continua
  obrigatória, mas não é mais a chave (pode repetir entre empresas).
- **CPF restrito:** guardado só com os 11 dígitos (aceita com ou sem pontuação; mostrado como 000.000.000-00). Quem não
  tem a permissão "CPF do colaborador — ver" vê **mascarado (`***.456.789-**`)** em toda tela, lista, CSV e histórico; não
  ordena, não filtra e não pesquisa pelo CPF; o formulário de edição não mostra nem reenvia o CPF.
- **Migração do banco:** colunas novas (aceitam vazio no banco, para os registros antigos); a aplicação exige os campos
  em todo cadastro e edição. Os colaboradores fictícios de desenvolvimento e do E2E são completados pelo seed.
- **Telas, lista, CSV e histórico** com os campos novos. Lista: Nome (título do cartão), Matrícula, Empresa, CPF,
  Admissão, Função, Centro de custo, Departamento, Turno, Vínculo, Unidade, Situação; ordem padrão por nome.
- **Importador (40)** acompanha o cadastro: o leiaute ganha as colunas novas (o CPF passa a ser gravado, não só
  validado) e a repetição no arquivo passa a ser pela chave CPF + empresa. A conferência de matrícula repetida da carga
  (C4) e o Excel ficam no item 5 (b3/b4).

## O que fica para depois
- Checagem do eSocial pela chave CPF + empresa: item 7 (b8). Até lá ela continua casando pela matrícula (política de teste).
- "Ver CPF" como permissão dada a **grupos**: item 2 (b6). Aqui a permissão já existe na matriz, com o nome do módulo.

## Assunções (registradas em `../decisoes-em-aberto.md`)
| ID | Assunção | Por quê |
|---|---|---|
| P-83 | **Quem vê o CPF:** DP e RH ([ASSUNÇÃO FUNCIONAL TEMPORÁRIA], seed) | A v2.4 diz "acesso restrito (35)" sem nomear grupos. O DP cadastra e edita; o RH aprova os dados pessoais (A2). Confirmar no item 2 |
| P-84 | **Campos obrigatórios:** os seis campos novos são obrigatórios em todo cadastro e edição ([ASSUNÇÃO FUNCIONAL TEMPORÁRIA]) | A carga "precisa trazer" esses campos (C2) e a conferência aponta "campos vazios" (C4) |
| — | Código da empresa como texto de até 20 caracteres; centro de custo, departamento e turno como texto da folha, até 200 ([DECISÃO TÉCNICA]; D24: o dado vem como está) | O formato do código da empresa no Alterdata não foi informado; o centro de custo vira referência à cópia do Vértice só na 1.1 (03) |
| — | Máscara `***.456.789-**` ([DECISÃO TÉCNICA DE SEGURANÇA]) | Padrão usado em serviços públicos; mostra só o miolo |
| — | CPF fictício do seed e dos testes: dígitos verificadores válidos sobre a base `000000xxx` ([DECISÃO TÉCNICA]) | A validação exige CPF válido; a base 000000 evita parecer com CPF de pessoa |

## Testes
Unidade (validação, chave, máscara em lista/CSV/detalhe/histórico, permissão), integração em MySQL (migração, chave
única CPF + empresa, grid com as colunas novas), E2E (cadastro com os campos novos, máscara para quem não vê CPF,
celular sem rolagem horizontal).

## O que mudou na execução (15/10/2026)
- **Trocar o CPF exige "CPF do colaborador — ver"** também no servidor ([DECISÃO TÉCNICA DE SEGURANÇA]): quem vê o CPF
  mascarado não o sobrescreve às cegas pela API, nem usa a recusa de "chave repetida" para descobrir CPFs cadastrados.
- **Filtro do CPF compara só os dígitos** (aceita com ou sem pontuação; texto sem número é recusado). O CPF fica fora da
  busca geral, também para quem pode vê-lo. No grid, isso virou a opção genérica de coluna `digitsOnly`.
- **"Com outra grafia"** no importador passa a comparar a chave já normalizada: a pontuação do CPF não conta; só
  maiúsculas diferentes no código da empresa contam como outra grafia.
- **Detalhe e diálogo de desligamento mostram o nome** ("Colaborador Pessoa…", "Desligar Pessoa… (matrícula …)?").
  O formulário segue a ordem das mensagens do servidor: CPF, empresa e nome primeiro.
- **Lista de 12 colunas:** na tela larga, a tabela rola dentro do próprio quadro (a página não rola). O CPF não quebra no
  hífen (opção de coluna `nowrap`), o nome tem largura mínima e o cabeçalho sem ordenação ficou alinhado.
- **Prévia da importação** mostra também centro de custo, departamento e turno. O CPF continua sempre mascarado na
  amostra.
- **Aviso de permissão sensível por permissão** na tela de perfis (o texto vem do catálogo): CPF → P-83; valores
  sensíveis da auditoria → P-48.
- **Arquivos de exemplo do importador** trazem o CPF com dígito válido só na faixa fictícia `000.0xx.xxx-xx`; fora dela,
  só o CPF com dígito errado do cenário 02. O cenário 03 passou a ser "chaves repetidas". O de 10.001 linhas usa linhas
  curtas: com o leiaute completo (cerca de 140 bytes por linha), o limite de 1 MB chega antes, por volta de 7.000 linhas.
  Isso não afeta a carga real (493 colaboradores).

## Pendências que este item deixa
- **Permissão nova num banco que já existe:** em desenvolvimento, `npm run db:seed:dev` acrescenta as permissões
  iniciais que faltam. Para a homologação (item 10, b10), é preciso definir como entram as permissões novas sem o seed
  de desenvolvimento.
- **Registros antigos do QA no banco de desenvolvimento** (ex.: qa-f39-01, QA-F37-01) não têm os campos novos: aparecem
  com "—" (no topo da lista ordenada por nome) e, ao editar, o DP precisa completar os seis campos.

## Ajustes do QA (15/10/2026)
1. **Vazio sempre no fim** da lista, em qualquer coluna e direção (NULL e texto vazio empatam; o desempate é pelo id).
   Vale para todo grid, em memória e no MySQL (contrato de consulta compartilhado). Os registros antigos do QA ficam.
2. **Nomes de coluna da importação:** a mensagem de colunas ausentes mostra o nome a escrever no cabeçalho, com a
   descrição quando diferente ("empresa (código da empresa)"). A comparação ignora maiúsculas, acentos, "_", espaço,
   ponto e hífen, e "de/da/do" podem faltar ("codigo_empresa", "centro_custo" e "data_admissao" são aceitos). O LEIA-ME
   dos exemplos lista os nomes aceitos de cada coluna, gerados a partir do próprio leiaute.
3. **"Já existe cadastro com a mesma chave e dados diferentes"** aponta a coluna "cpf", como a chave repetida no arquivo.
