# PeopleFlow — Extrato da Especificação Funcional v2.3

**Emenda de feriados, calendário, tipos de efeito, aprovação na Central, organograma gráfico e vínculo à estrutura**

Versão 2.3 · 14/10/2026. Este extrato reúne só as partes da especificação v2.3 que tratam das decisões de 14/10/2026. O documento completo é a "Especificação Funcional v2.3". Em caso de divergência, vale o documento completo. As seções 6.1 a 6.5 e os itens D45 a D50 mantêm a numeração do documento completo.

## A. O que mudou na v2.3

- **Emenda de feriados entra na Fase 1, na Onda 1** (antes estava fora do escopo). Origem: planilha "Sisteminha para Aprovações e Divulgação para Emenda de Feriados", enviada pelo AAV. O pacote da Onda 1 cresce e consome parte da margem de 20% a 30% informada pelo desenvolvimento; os aceites não mudam por decisão do Tadeu, e Bruno e Priscila ainda precisam confirmar que cabe (D46).
- **Calendário de feriados e dias emendados** como cadastro (43) e **tipos de efeito da emenda** também como cadastro, sem valores fixos no sistema (44) (D45).
- **Aprovações da emenda dentro da Central de Interações** (32), nunca em tela própria (D45, Seção 9.1).
- **Organograma gráfico em cascata**, com botões de expandir e retrair; nome da presidência até a liderança, abaixo só função/cargo e quantidade; toda caixa é atalho para os dados do colaborador ; cor da caixa por nível e etiqueta (tag) cadastrável quando o regime não for CLT (01, 46, Seção 6.1, D47).
- **Vínculo das pessoas à estrutura** (42): as pessoas vêm da folha, com centro de custo, empresa, departamento e turno; o que falta é o gestor de cada centro de custo/departamento, atribuição da Ivonilda (RH), na entrega 1.1: área piloto até 04/11, demais áreas em data a fixar (D48). Cada centro de custo tem um único gestor, com delegação temporária na ausência dele (47, D50).
- **Divulgação do resumo da emenda**: canal em aberto (D49).

## B. Pedido do AAV e onde cada parte entra (Seção 4.1)


O AAV enviou a planilha "Sisteminha para Aprovações e Divulgação para Emenda de Feriados", com duas telas: a de aprovação (feriado, dia a emendar, Local, Atividade, aprovadores em 3 níveis, lista de colaboradores com função e o campo "Emendar", e totais) e o resumo consolidado por Local e Atividade, com a ideia de divulgar quando tudo estiver aprovado. Na planilha ele pergunta: "Já temos a árvore das hierarquias dos colaboradores?".

Onde cada parte entra:

| Parte da planilha | Onde entra | Entrega |
|---|---|---|
| Campos preenchidos pelo RH (feriado, dia a emendar) | 43 (calendário) e 45 (campanha) | 1.1 |
| Efeito da emenda no ponto | 44 (tipos de efeito, cadastro) | 1.1 |
| Formulário por gestor, com a equipe dele | 45, com a hierarquia de 42 e 01 | 1.1 |
| Aprovadores em 3 níveis, parametrizáveis | 32 e matriz de aprovadores (9.1); dentro da Central de Interações | 1.1 |
| Totais e percentuais | 45 | 1.1 |
| Resumo consolidado | 45 | 1.1 |
| Divulgação (WhatsApp, intranet, e-mail) | 45; canal em aberto (D49) | 1.1 |
| Árvore das hierarquias | 01 (gráfico) e 42 (gestores e vínculo) | 1.1 |

Resposta à pergunta sobre a árvore: a estrutura (centros de custo, posições e superior imediato) está no desenho, mas as pessoas ainda não estão dentro dela. O Funcionarios.xls não traz centro de custo nem gestor imediato (Seção 5). O gestor de cada centro de custo/departamento será informado pelo RH (Ivonilda) na entrega 1.1 (funcionalidade 42), e a árvore será exibida de forma gráfica, em cascata (funcionalidade 01).

## C. Funcionalidades afetadas (Seção 6)

| Nº | Funcionalidade | Origem | Ref. RH | Entrega | Descrição |
|---|---|---|---|---|---|
| 01 | Organograma por centro de custo, em modelo gráfico | AAV + RH | 7 | 1.1 | [DEF] Estrutura definida exclusivamente pela alocação de cada posição no centro de custo (Seção 5.2). Exibido como árvore gráfica em cascata, com botões de expandir e retrair em cada nível. Da presidência até a liderança a caixa mostra o nome; abaixo, só função/cargo e a quantidade quando o cargo se repete. Toda caixa é atalho para os dados do colaborador (Seção 6.1). Cor da caixa por nível; etiqueta (tag) quando o regime de contratação não for CLT (46, D47). Posição vaga em destaque; ações do gestor (nova posição, posição ímpar, desligamento, sanção). Organograma geral visível a todos; detalhe conforme o nível do perfil (35). |
| 42 | Gestor por centro de custo/departamento e vínculo das pessoas à estrutura | DEF | — | 1.1 | [DEF] Tela e carga em lote para informar o responsável (gestor) de cada centro de custo/departamento e, quando a folha não trouxer, o centro de custo de cada colaborador. É o que preenche a árvore e dá ao sistema o gestor de cada um. Detalhe na Seção 6.1. Dono: Ivonilda (RH); prazo em aberto (D48). |
| 43 | Calendário de feriados e dias emendados | AAV + DEF | — | 1.1 | [DEF] Cadastro parametrizável pelo RH (36): feriados por abrangência e dias emendados. Alimenta faltas (05), férias (04), o relatório de VA/VT (08) e a emenda (45). Detalhe na Seção 6.2. |
| 44 | Tipos de efeito da emenda | DEF | — | 1.1 | [DEF] Cadastro parametrizável que define como o dia emendado entra no ponto e no saldo. O sistema não traz valores fixos. Detalhe na Seção 6.3. |
| 45 | Emenda de feriados | AAV + DEF | — | 1.1 | [AAV] [DEF] O RH abre a campanha; cada gestor recebe o formulário com os seus colaboradores e marca quem emenda; aprovação gestor → RH → diretor dentro da Central de Interações (32); resumo consolidado e divulgação. Detalhe na Seção 6.4. |
| 46 | Etiquetas de regime de contratação | DEF | — | 1.1 | [DEF] Cadastro parametrizável pelo RH (36) das etiquetas (tags) de regime de contratação (ex.: PJ, terceiro, estagiário, aprendiz). O regime do colaborador (39) é escolhido dessa lista, sem segunda fonte. CLT é o padrão e não mostra etiqueta; quando o regime for outro, a etiqueta aparece na caixa do organograma (01) e no cadastro. A etiqueta é critério de filtro em relatórios, consultas e painéis (08, 30, 39 e demais), inclusive na própria árvore. Detalhe na Seção 6.1 (G7, G11). |
| 47 | Delegação temporária de gestor | DEF | — | 1.1 | [DEF] Cada centro de custo/departamento tem sempre um gestor. Na ausência dele, o gestor ou o RH atribui um substituto por período, no conceito da concessão de procuração do Vértice e da Central de Interações. O delegado recebe os itens do gestor na Central (32), o formulário da emenda (45) e o painel (30). Detalhe na Seção 6.5. |
| 46 | Etiquetas de regime de contratação | DEF | — | 1.1 | [DEF] Cadastro parametrizável pelo RH (36) das etiquetas (tags) de regime de contratação (ex.: PJ, terceiro, estagiário, aprendiz). O regime do colaborador (39) é escolhido dessa lista, sem segunda fonte. CLT é o padrão e não mostra etiqueta; quando o regime for outro, a etiqueta aparece na caixa do organograma (01) e no cadastro. A etiqueta é critério de filtro em relatórios, consultas e painéis (08, 30, 39 e demais), inclusive na própria árvore. Detalhe na Seção 6.1 (G7, G11). |
| 47 | Delegação temporária de gestor | DEF | — | 1.1 | [DEF] Cada centro de custo/departamento tem sempre um gestor. Na ausência dele, o gestor ou o RH atribui um substituto por período, no conceito da concessão de procuração do Vértice e da Central de Interações. O delegado recebe os itens do gestor na Central (32), o formulário da emenda (45) e o painel (30). Detalhe na Seção 6.5. |

Notas acrescentadas nas funcionalidades existentes:

- 39 Cadastro de colaboradores: [DEF 14/10] O regime de contratação vem do cadastro de etiquetas (46) e pode ser usado como filtro nas consultas.
- 04 Férias: [DEF 14/10] Feriados do calendário (43) e dias emendados aprovados (45) entram na contagem de dias e na checagem de sobreposição.
- 05 Frequência: [DEF 14/10] Feriados do calendário (43) e dias emendados aprovados (45) não geram falta; o efeito no ponto vem do tipo de efeito escolhido (44).
- 08 Benefícios: [DEF 14/10] O relatório considera o calendário (43) e o efeito dos dias emendados (44).
- 32 Central de Interações: [DEF 14/10] A aprovação da emenda de feriados (45) também passa pela Central, sem tela própria.
- 30 Painel do gestor: depende do vínculo dos gestores (42) e do calendário (43) para saber quem não é esperado no dia.

## D. Regras de estrutura acrescentadas (Seção 5.2)

| ID | Regra | Situação |
|---|---|---|
| E8 | A folha de pagamento traz empresa, centro de custo, departamento e turno de cada pessoa. A carga (40) deve trazer esses campos (o Funcionarios.xls analisado não os trazia, então o relatório da folha usado na carga precisa incluí-los). O que a folha não traz é o gestor de cada centro de custo/departamento: o RH o informa no PeopleFlow, na entrega 1.1 (funcionalidade 42). | [DEF] Antonio Tadeu (14/10/2026); dono: Ivonilda (RH) (D48) |
| E9 | Cada centro de custo/departamento tem um, e somente um, gestor, sempre atribuído; nunca dois. Esse gestor define o formulário da emenda (45), o aprovador padrão (9.1) e a árvore (01). Na ausência dele vale a atribuição temporária (delegação) da funcionalidade 47. O superior imediato individual (E3) não é necessário para isso. | [DEF] Antonio Tadeu (14/10/2026) |

Diagnóstico acrescentado (Seção 5.1): Gestor imediato e vínculo à estrutura: O Funcionarios.xls analisado não traz centro de custo nem gestor imediato; a folha de pagamento traz centro de custo, empresa, departamento e turno (Tadeu, 14/10), então o relatório da carga deve incluí-los. Nenhuma das bases informa o gestor nem o Local. A árvore de hierarquias só existe depois que o gestor de cada centro de custo/departamento for informado (42).

## 6.1 Organograma gráfico, responsáveis e vínculo das pessoas à estrutura (funcionalidades 01, 42 e 46)

Objetivo: ter a estrutura organizacional (centros de custo, departamentos, posições e responsáveis) com as pessoas dentro, exibida como uma árvore gráfica que se abre e se fecha. Referência de comportamento: organograma em caixas ligadas por linhas, da presidência para baixo, enviado pelo Tadeu em 14/10/2026. A imagem é um modelo genérico, não o layout final.

Esquema do comportamento (versão em texto; a figura ilustrativa está na versão em PDF):

```
Presidência — Nome Sobrenome                          [−]
 ├─ Diretoria A — Nome Sobrenome                      [−]
 │   ├─ Gerente — Nome Sobrenome                      [+]   (fechado)
 │   └─ Gerente — Nome Sobrenome                      [−]
 │       └─ Coordenador — Nome Sobrenome              [−]   ← até aqui, nome
 │           ├─ Auxiliar administrativo × 3                 ← só cargo e quantidade;
 │           │                                                 clique abre a lista
 │           └─ Analista × 1                                ← clique abre os dados da pessoa
 └─ Diretoria B — Nome Sobrenome                      [+]
```

| ID | Regra da árvore (01) | Situação |
|---|---|---|
| G1 | Tela única com a árvore em caixas ligadas por linhas, da presidência para baixo. Cada caixa é uma posição, ocupada ou vaga. | [DEF] |
| G2 | Toda caixa que tem subordinados tem botão de expandir e retrair (+/−), que abre ou fecha o nível abaixo em cascata. Botões gerais "expandir tudo" e "retrair tudo". Estado inicial: aberta até o nível de corte da liderança. | [DEF]; estado inicial [PROPOSTA] |
| G3 | Da presidência até a liderança, a caixa mostra o nome da pessoa, a função/cargo e a numeração hierárquica (1, 1.1, 1.1.1…). Posição vaga aparece em destaque, sem nome. | [DEF] |
| G4 | Abaixo da liderança, a caixa mostra só a função/cargo e a quantidade quando o cargo se repete sob o mesmo superior (ex.: "Operador de empilhadeira × 12"). Sem nome na caixa. | [DEF] |
| G5 | Toda caixa é atalho. Clicar em caixa com nome abre os dados do colaborador (cadastro, 39). Clicar em caixa com quantidade abre a lista dessas pessoas, e clicar numa delas abre os dados; com quantidade 1, abre direto. O que aparece segue o perfil e o sigilo (35, D25): quem não pode ver um dado não o vê, e o salário não aparece na árvore. | [DEF] |
| G6 | Nível de corte da liderança (até onde a caixa mostra o nome): configuração do sistema, ajustável pelo RH (36), sem valor fixo no código. Valor inicial sugerido: até coordenador, no padrão numérico do plano de contas (1 presidente, 1.1 diretor, 1.1.1 gerente, 1.1.1.1 coordenador). | [DEF] configuração (14/10); valor inicial [PROPOSTA] |
| G7 | Cor da caixa: por nível hierárquico, como no modelo de referência, com legenda na tela. Quando o regime de contratação não for CLT, a caixa mostra a etiqueta (tag) do regime (46). | [DEF] (D47) |
| G11 | A etiqueta de regime também serve de filtro na própria árvore (ex.: mostrar só PJ). | [PROPOSTA] |
| G8 | Busca por nome ou cargo que abre o caminho na árvore até o resultado. | [PROPOSTA] |
| G9 | Exportar a árvore visível como imagem ou PDF, com o logo do Grupo Serbom e o rodapé padrão. | [PROPOSTA] |
| G10 | Organograma geral visível a todos; o detalhe segue o nível do perfil (D20, D25). | [DEF] |

Responsáveis e vínculo das pessoas (42):

| ID | Item | Regra | Situação |
|---|---|---|---|
| A1 | O que é | Tela e carga em lote opcional para informar o responsável (gestor) de cada centro de custo/departamento (03) e, quando a folha não trouxer, o centro de custo de cada colaborador. É o que preenche a árvore. | [DEF] |
| A2 | Por que na 1.1 | O formulário da emenda (45), o aprovador padrão da Central (9.1), o painel do gestor (30) e a árvore (01) dependem de saber o gestor e a equipe. A carga (40) não traz o responsável. | [DEF] |
| A3 | Como | Responsável por centro de custo: tela e importador (planilha centro de custo → CPF do responsável). Pessoa → centro de custo, empresa, departamento e turno: vêm da folha pela carga (40), com prévia e validação; ajustes pela tela. | Tela [DEF]; lote [PROPOSTA] |
| A4 | Validações | Todo centro de custo ATIVO com pessoas tem responsável; o responsável é colaborador ativo; sem ciclo na árvore; cargo existente em cargos e salários (02) ou sinalizado para revisão (26% das funções da folha não casam automaticamente, Seção 5.1). Não pode haver dois gestores no mesmo centro de custo/departamento: o sistema bloqueia o segundo e exige a troca, com data e histórico. | [PROPOSTA] |
| A5 | Acompanhamento | Painéis "centros de custo sem responsável" e "colaboradores sem centro de custo", por empresa e atividade. | [PROPOSTA] |
| A6 | Aprovação | O vínculo inicial é conferido pelo RH e pelo DP, como a carga (40). Mudanças posteriores seguem a dupla checagem e aprovação (37, D10). | [PROPOSTA] |
| A7 | Dono e prazo | Dono: Ivonilda (RH), com o DP. Prazo: uma área piloto até 04/11, véspera do teste da Ivonilda; as demais áreas, em data a fixar. | Dono e piloto [DEF]; demais áreas [EM ABERTO] (D48) |

## 6.2 Calendário de feriados e dias emendados (funcionalidade 43)

Cadastro de feriados:

| Campo | Regra |
|---|---|
| Nome | Texto livre. |
| Data e dia da semana | A data é informada; o dia da semana é calculado. |
| Tipo | Também cadastro (ex.: nacional, estadual, municipal, da empresa), sem lista fixa no sistema. |
| Abrangência | Empresa, filial ou Local. Feriado municipal vale só para o Local do município. |
| Status | Ativo ou inativo (padrão dos cadastros do RH). |

Cadastro de dias emendados (nasce da campanha, 45):

| Campo | Regra |
|---|---|
| Feriado de origem | Ligado a um feriado do calendário. |
| Data a emendar e dia da semana | Sugeridos pelo sistema (dia útil entre o feriado e o fim de semana) e ajustáveis pelo RH; o dia da semana é calculado. |
| Abrangência | Empresa, filial, Local ou Atividade. |
| Tipo de efeito | Do cadastro de tipos de efeito (44). |
| Por colaborador | Emendar (Sim ou Não) e a situação da aprovação, vindos da campanha. |

| ID | Regra | Situação |
|---|---|---|
| C1 | O RH mantém o calendário pela parametrização (36), com ativa/inativa e auditoria (37). | [DEF] |
| C2 | Carga inicial dos feriados nacionais do ano por importador (40) ou digitação. | [PROPOSTA] |
| C3 | Quem usa o calendário: faltas no D+1 e batidas (05), em que feriado e dia emendado aprovado não geram falta; férias (04), na contagem e na sobreposição; relatório de VA/VT (08); calendário de ausências e painel do gestor (30), para saber quem não é esperado no dia. | [DEF] |

## 6.3 Tipos de efeito da emenda (funcionalidade 44)

A planilha do AAV não diz o que a emenda significa para o ponto. Decisão do Tadeu (14/10/2026): isso é um cadastro, não uma regra fixa no sistema. O sistema não traz valores prontos como "abonada", "compensação" ou "desconto de férias"; o RH cria os tipos que a empresa adota.

| Campo do tipo de efeito | Regra | Situação |
|---|---|---|
| Nome e descrição | Texto livre. | [DEF] |
| Gera falta no ponto | Sim ou Não. | [PROPOSTA] |
| Desconta VA, VT e refeição | Sim ou Não. | [PROPOSTA] |
| Debita do saldo de férias | Sim ou Não, e quantos dias. | [PROPOSTA] |
| Exige compensação | Sim ou Não, e o prazo em dias para compensar. | [PROPOSTA] |
| Status | Ativo ou inativo. | [DEF] |

| ID | Regra | Situação |
|---|---|---|
| T1 | A campanha (45) escolhe um tipo de efeito. Ele vale para todos os colaboradores com Emendar = Sim naquela campanha. | [DEF] |
| T2 | O sistema aplica as marcas do tipo ao ponto (05), às férias (04) e ao relatório de VA/VT (08). Quando o tipo exige compensação, registra a pendência para consulta; o aviso automático de prazo vem do motor de tarefas (34, entrega 2.1). | [PROPOSTA] |
| T3 | Os valores iniciais são definidos pelo RH, com o DP. Eles têm consequência trabalhista (banco de horas, acordo coletivo, desconto de férias), então o Jurídico valida antes do primeiro uso. | [PROPOSTA] |
| T4 | Alterar um tipo já usado não muda as campanhas passadas: a campanha guarda o tipo como estava quando foi aberta. | [PROPOSTA] |

## 6.4 Emenda de feriados (funcionalidade 45)

Origem: planilha do AAV, com a tela de aprovação (campos em laranja preenchidos pelo RH, campos em azul preenchidos por cada gestor) e o resumo consolidado.

| Passo | Quem | O que acontece |
|---|---|---|
| 1. Abrir a campanha | RH | Escolhe o feriado no calendário (43: nome, tipo, data e dia da semana); a data a emendar e o dia da semana são calculados; escolhe o tipo de efeito (44), o escopo (Local e Atividade, ou todos) e o prazo de resposta. O sistema valida que o feriado existe, que a data a emendar é dia útil e que não há campanha repetida para o mesmo feriado e escopo. |
| 2. Disparar aos gestores | Sistema | Cria um item na Central de Interações para cada gestor do escopo, com o formulário. O gestor é identificado pela hierarquia (42, responsável pelo centro de custo/departamento) e vê só a sua equipe. |
| 3. Preencher | Gestor | Cabeçalho: feriado, tipo, data, dia, data a emendar, dia, Local, Atividade e os aprovadores (Gestor, RH, Diretor). Lista: colaborador, função/cargo e Emendar (Sim ou Não). O gestor consta na própria lista, como no modelo do AAV. Todos precisam ter Sim ou Não para enviar. |
| 4. Calcular | Sistema | Total de colaboradores, quantos trabalharão, quantos emendarão e o percentual de cada. Verificação interna (total − trabalharão − emendarão = 0), calculada e não exibida; se for diferente de zero, bloqueia o envio. |
| 5. Aprovar | Gestor → RH → Diretor | Aprovação em cadeia dentro da Central de Interações (32). A cadeia é configurável na matriz de aprovadores (9.1), por Local e Atividade, com a possibilidade de incluir mais aprovadores. Ações da Central: aprovar, questionar, revisar e reprovar, com prazo e escalonamento. A aprovação automática do solicitante que também é aprovador vale para o gestor no passo 1; RH e diretor continuam aprovando. Não existe tela de aprovação própria. Se o gestor ou outro aprovador estiver com delegação vigente (47), o item vai para o delegado. |
| 6. Gerar o resumo | Sistema | Quando todas as aprovações estiverem concluídas, gera o "Resumo de quem trabalhará e emendará": Local, Atividade, Gestor, Diretor, Colaborador, Função/Cargo e Emendar; total por Atividade e do Grupo todo; quantos trabalharão e quantos emendarão, com os percentuais. Enquanto houver pendência, o RH acompanha o andamento por gestor. |
| 7. Divulgar | Sistema | Publica o resumo pelo canal decidido (D49): grupo de WhatsApp da liderança, página da intranet, ou envio por WhatsApp e e-mail aos gestores. Só depois de todas as aprovações. |
| 8. Aplicar o efeito | Sistema | Os colaboradores aprovados com Emendar = Sim geram dias emendados no calendário (43), com o tipo de efeito (44) aplicado ao ponto (05), às férias (04) e ao relatório de VA/VT (08). |

Observações:

- Na planilha-modelo, o rótulo "Total q Trabalharão" do Resumo mostra quem emenda. O sistema calcula e rotula corretamente os dois totais (Trabalharão e Emendarão).
- Perfis: o RH abre a campanha; o gestor preenche a sua equipe; o diretor aprova; o ADMIN parametriza (35). Tudo fica na trilha de auditoria (37).
- O canal de divulgação está em aberto (D49). Não há integração com WhatsApp prevista no cronograma.

## 6.5 Delegação temporária de gestor (funcionalidade 47)

Regra de 14/10/2026 [DEF]: cada centro de custo/departamento tem sempre um gestor. Na ausência dele, a gestão passa a um substituto por atribuição temporária, no mesmo conceito da concessão de procuração do Vértice e da Central de Interações, que já preveem isso.

| ID | Regra | Situação |
|---|---|---|
| D1 | O gestor ausente atribui a outro colaborador a gestão do seu centro de custo/departamento por um período, com data de início e de fim. Quando o gestor não puder fazer (ex.: afastamento), o RH atribui. | Princípio [DEF]; quem concede [PROPOSTA] |
| D2 | Escopo: tudo o que cabe ao gestor (aprovações na Central, formulário da emenda, painel do gestor) ou só alguns tipos de aprovação. | [PROPOSTA] |
| D3 | Ao fim da data o poder volta ao titular automaticamente. Pode ser encerrada antes. Não existe delegação sem fim. | [PROPOSTA] |
| D4 | Férias aprovadas (04) e ausências (05) do gestor sugerem a delegação. Sem delegação cadastrada, o item escalona pelas regras da Central (32). | [PROPOSTA] |
| D5 | O delegado não aprova o que ele mesmo solicitou. Não há delegação em círculo. A delegação não amplia o acesso do delegado a dados sigilosos além do perfil dele (35, D20, D25), exceto o item a aprovar. | [PROPOSTA] |
| D6 | Trilha de auditoria (37): quem delegou, a quem, o período e o que foi aprovado em nome de quem. | [PROPOSTA] |
| D7 | Reaproveitar o conceito, e se possível o componente, da concessão de procuração que já existe no Vértice e na Central. As regras exatas do Vértice precisam ser conferidas com o desenvolvimento. | [EM ABERTO] (D50) |

## E. Aprovação na Central de Interações (Seções 7 e 9.1)

Regra de 14/10/2026: nenhuma aprovação do PeopleFlow tem tela própria fora da Central de Interações. Vale também para a emenda de feriados (45). [DEF]

Linha acrescentada na matriz de aprovadores:

| Aprovação | Cadeia | Origem |
|---|---|---|
| Emenda de feriados | RH abre a campanha → gestor preenche e envia → RH → Diretor; cadeia ajustável na matriz por Local e Atividade; aprovação dentro da Central | AAV + DEF |

Central de Interações (Seção 7): [DEF 14/10] A emenda de feriados (45) usa a mesma Central, com um item de aprovação por formulário de gestor.

Integração acrescentada:

| Integração | Uso | Situação |
|---|---|---|
| Divulgação do resumo da emenda | Publicar o resumo da emenda de feriados (45). | [EM ABERTO] Grupo de WhatsApp da liderança, página da intranet, ou envio por WhatsApp e e-mail aos gestores; prós e contras a discutir com o AAV (D49). Não há integração com WhatsApp no cronograma. |

## F. Dependências (Seção 8)

- O vínculo do gestor (42) vem antes de tudo o que depende de gestor e hierarquia: formulário da emenda (45), aprovador padrão da Central (32), painel do gestor (30) e árvore gráfica (01). Sem ele, o PeopleFlow tem a estrutura e as pessoas, mas não sabe quem é o gestor de cada uma.
- A delegação (47) acompanha a Central (32): sem ela, a aprovação fica parada quando o gestor está ausente.
- As etiquetas de regime (46) vêm antes dos filtros de relatórios e consultas (08, 30, 39) e do organograma (01).
- O calendário (43) e os tipos de efeito (44) vêm antes da emenda (45). A emenda alimenta o ponto (05), as férias (04) e o relatório de VA/VT (08).

## G. Decisões (Seção 10)

| ID | Tema | Decisão | Situação |
|---|---|---|---|
| D45 | Emenda de feriados, calendário e efeitos | [14/10/2026] A emenda de feriados (45), pedida pelo AAV, entra na Fase 1. O calendário de feriados e dias emendados (43) e os tipos de efeito (44) são cadastros parametrizáveis pelo RH, sem valores fixos no sistema. As aprovações da emenda acontecem dentro da Central de Interações (32), sem tela própria. Detalhe na Seção 6. | Definido |
| D46 | Emenda na Onda 1 | [14/10/2026] Tadeu decidiu incluir as funcionalidades 42 a 47 e o organograma gráfico (01) na Onda 1, consumindo parte da margem de 20% a 30% do cronograma do desenvolvimento, sem mover os aceites (12/11, 10/12 e 26/01). Risco registrado na Seção 11. Falta Bruno e Priscila confirmarem que cabe, com estimativa de horas, e como ficam os testes de 04/11, 05/11 e 09/11. | Definido (confirmação do desenvolvimento em aberto) |
| D47 | Organograma gráfico em cascata | [14/10/2026] Árvore gráfica com expandir e retrair; nome da presidência até a liderança; abaixo, função/cargo e quantidade; toda caixa abre os dados do colaborador (Seção 6.1). Cor da caixa por nível. Etiqueta (tag) de regime quando o regime não for CLT: cadastro do RH (46), usada como filtro em relatórios, consultas e na própria árvore. O nível de corte da liderança é configuração do sistema (valor inicial sugerido: até coordenador). | Definido |
| D48 | Vínculo das pessoas à estrutura | [14/10/2026] As pessoas vêm da folha (o número varia), com centro de custo, empresa, departamento e turno. O que falta é o gestor de cada centro de custo/departamento, atribuição da Ivonilda (RH), no PeopleFlow, na entrega 1.1. Prazo: uma área piloto até 04/11, véspera do teste da Ivonilda. Em aberto: o prazo das demais áreas. | Definido (demais áreas em aberto) |
| D49 | Divulgação do resumo da emenda | Canal: grupo de WhatsApp da liderança, página da intranet (prós e contras a discutir, segundo o AAV), ou envio por WhatsApp e e-mail aos gestores. | Em aberto |
| D50 | Gestor único e delegação | [14/10/2026] Cada centro de custo/departamento tem sempre um, e somente um, gestor atribuído. Na ausência dele há atribuição temporária (delegação), no conceito da concessão de procuração do Vértice e da Central de Interações (47, Seção 6.5). Em aberto: as regras exatas (escopo, quem concede, vigência), a conferir com o desenvolvimento e com o modelo do Vértice. | Definido (regras em aberto) |

## H. Pontos de atenção (Seção 11)

- Onda 1 mais pesada (D46): a margem de 20% a 30% foi informada pelo Bruno como proteção do cronograma. Usá-la na Onda 1 deixa o primeiro aceite (12/11) sem folga, justamente na onda que já depende da Alessandra (23/10), da Central de Interações (D40) e da carga dos 493. Se qualquer um desses atrasar, o aceite de 12/11 se move ou algo sai do pacote. As horas do desenvolvimento para os itens novos ainda não foram estimadas.
- Responsáveis das demais áreas sem prazo (D48): o dono é a Ivonilda e o piloto vai até 04/11, mas, sem data para as demais áreas, o formulário da emenda, o aprovador padrão, o painel e a árvore ficam sem gestor. É trabalho do RH, não do desenvolvimento, e compete com a carga inicial e com os testes de 04/11 e 05/11. A folha traz centro de custo, empresa, departamento e turno; o relatório usado na carga precisa incluir esses campos. Gestor único (D50): se um centro de custo reúne turnos com chefias diferentes, um gestor só pode não refletir a operação. A delegação (47) cobre ausência, não chefia de turno. Uma delegação esquecida abre acesso indevido: por isso exige vigência e trilha de auditoria.
- Emenda e Central (D40): a emenda depende da Central de Interações e roda pelo adaptador provisório até a Central única existir.
- Efeito da emenda: os tipos (44) são cadastro, mas os valores iniciais têm consequência trabalhista (banco de horas, acordo coletivo, desconto de férias). O Jurídico valida antes do primeiro uso.
- Divulgação (D49): o resumo lista nomes de quem folga. Um grupo de WhatsApp é um canal fora do controle do sistema e sem trilha de auditoria; avaliar com o AAV os prós e contras e a LGPD antes de escolher.

## I. Entrega, cronograma e dependências (Seções 12 e 12.3)

| Entrega | Marco | Funcionalidades | Piloto | Depende de |
|---|---|---|---|---|
| 1.1 Estrutura e aprovações | M1 | 01 (gráfico), 02, 03, 32, 33, 42, 43, 44, 45, 46, 47 · matriz de aprovadores | Time da Ivonilda (AAV valida a estrutura) | D26 (API de centros de custo no Vértice, Alessandra); D40 (Central única, com adaptador provisório); D29; D48 (prazo do vínculo dos gestores); D49 (canal de divulgação; não bloqueia o restante) |
Na 1.1, as horas da Ivonilda e da Meire crescem com o vínculo dos gestores (42), o calendário e os tipos de efeito (43, 44) e a campanha da emenda (45). A faixa acima é da v2.2 e precisa ser reestimada com as duas.

**Mudança de 14/10/2026 (D46).** O pacote da Onda 1 passou a incluir o vínculo das pessoas à estrutura (42), o organograma gráfico em cascata (01), o calendário de feriados e dias emendados (43), os tipos de efeito (44), a emenda de feriados (45) as etiquetas de regime (46) e a delegação de gestor (47). Os aceites e as datas de teste não mudam por decisão do Tadeu. A construção extra consome parte da margem de 20% a 30% que o desenvolvimento informou, e Bruno e Priscila ainda não confirmaram. Motivo da decisão do Tadeu: o desenvolvimento precisa existir cedo para ser testado e validado, mesmo que o primeiro feriado emendável seja o Corpus Christi (27/05/2027, quinta). Se não couber sem mover os aceites, a decisão volta ao Tadeu: mover o aceite da Onda 1, tirar um item do pacote ou reforçar a equipe.

Dependências acrescentadas:

| Dependência | Responsável | Prazo | Bloqueia |
|---|---|---|---|
| Gestor de cada centro de custo/departamento (42) | Ivonilda (RH), com o DP | Área piloto até 04/11; demais áreas em data a fixar | Onda 1: teste dos gestores (09/11), formulário da emenda e árvore gráfica |
| Valores iniciais do calendário de feriados e dos tipos de efeito (43, 44) | Ivonilda (RH), com o DP; validação do Jurídico | Proposta: 30/10 | Onda 1: teste do time da Ivonilda (05/11) |
| Canal de divulgação do resumo da emenda (D49) | Tadeu, com o AAV | Proposta: antes do teste de 09/11 | Onda 1: fim do fluxo da emenda |

## J. Fora do escopo (Seção 13)

A Emenda de Feriados saiu da lista de itens fora do escopo em 14/10/2026 (D45).

## K. Próximos passos (Seção 14)

12. Bruno e Priscila confirmarem que as funcionalidades 42 a 47 e o organograma gráfico (01) cabem na Onda 1 sem mover os aceites, com a estimativa de horas (D46).
13. A Ivonilda informar os gestores da área piloto até 04/11 e fixar a data das demais áreas (D48); incluir centro de custo, empresa, departamento e turno no relatório da folha usado na carga.
14. Ivonilda e o DP preencherem o calendário de feriados e os tipos de efeito iniciais; o Jurídico validar (43, 44).
15. Decidir com o AAV o canal de divulgação do resumo da emenda (D49) e responder a ele sobre a árvore de hierarquias (Seção 4.1).
16. Validar com a Ivonilda e o AAV o protótipo da árvore gráfica e do formulário da emenda antes da construção.
17. Atualizar o Gantt, o registro de responsáveis, o ClickUp e a apresentação executiva com o novo pacote da Onda 1.
18. Conferir com o desenvolvimento como funciona a concessão de procuração do Vértice e definir as regras da delegação de gestor (D50).
