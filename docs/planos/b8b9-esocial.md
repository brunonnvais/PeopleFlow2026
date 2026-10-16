# b8 + b9 — eSocial com a chave CPF + código da empresa e leitor de XML real (41; D39, D55)

Plano curto. Itens 8 e 9 da entrega 1.0 com dados reais. Base: main em `01a8f26` (b7 aprovado). Começa pelos ajustes do
QA do b7 (lista no fim). **Só arquivos de exemplo fictícios**: nenhum XML real nesta etapa.

## O que a v2.4 pede
- **41 [DEF]**: o DP baixa os XML do portal do eSocial (S-2200, S-2299, S-1200) e o sistema lista as divergências com
  o cadastro: admitido sem S-2200, desligado sem S-2299, função ou data diferentes. Detecta depois; não impede.
- **[DEF 14/10]**: a ligação com o cadastro é por **CPF + código da empresa** (D55). Do S-1200 conta só o salário base,
  comparado com as faixas (48), que dependem de cargos e salários (02, entrega 1.1). Por isso **a 1.0 não compara
  salário** (P-28 respondida): os valores continuam descartados logo depois da leitura.

## O que entra

### b8 — chave CPF + código da empresa
- O XML identifica o empregador pelo **CNPJ** (raiz de 8 dígitos em `ideEmpregador/nrInsc`), não pelo código da empresa
  usado no cadastro. Entra um cadastro pequeno, **"Empresas do grupo"**: código da empresa (o mesmo da carga) × raiz do
  CNPJ × nome.
  - O DP mantém; toda alteração passa pela dupla checagem (RH aprova).
  - Os valores reais dependem da Meire (**P-107**). Em desenvolvimento e teste, as duas empresas fictícias (FIC-01 e
    FIC-02) têm raízes de CNPJ fictícias.
- A checagem liga cada evento ao colaborador por **CPF + código da empresa** (o código vem do CNPJ do XML). Casos:
  - CNPJ sem código cadastrado: erro do arquivo, "Empresa do XML sem código cadastrado em Empresas do grupo";
  - CPF sem colaborador naquela empresa: "Colaborador não encontrado no cadastro (CPF + empresa)".
  - Nenhum valor do XML aparece no relatório (P-71).
- O conjunto comparado continua a política de teste "só os citados no envio" (**P-44 continua em aberto**).

### b9 — leitor de XML real
- **Biblioteca: @xmldom/xmldom 0.9.12** (sem dependências, mantida, `npm audit` limpo). Ela não resolve entidade externa
  e recusa XML malformado. Comparação feita em 16/10/2026:
  - **fast-xml-parser 5.11**: 6 dependências;
  - **saxes 6.0**: sem versão nova desde 2022.
- Proteções que continuam, antes de entregar o texto à biblioteca: UTF-8 estrito, até 100 KB por arquivo e 50 arquivos
  por envio, DOCTYPE e ENTITY recusados, profundidade máxima.
- **Formato do portal:**
  - o evento é procurado pelo nome (`evtAdmissao`, `evtDeslig`, `evtRemun`) em qualquer nível, com ou sem embrulho
    (`eSocial`, pacote do download com recibo);
  - a versão do leiaute vem do namespace (S-1.2 e S-1.3 conhecidas; outra versão é lida com aviso);
  - assinatura presente mas não verificada (**P-29 continua em aberto**).
- Campos lidos:

  | Evento | Campos | Observação |
  |---|---|---|
  | S-2200 | CPF, matrícula, data de admissão (celetista), cargo | Função = `nmCargo`, provisório: **P-109** |
  | S-2299 | CPF, matrícula, data de desligamento | — |
  | S-1200 | CPF, período, matrícula | Valores descartados; comparação de salário pendente (02/48) |
- **Dados reais só com o registro LGPD completo** (mesma regra do importador, b7). O envio declara a origem: XML
  fictício de teste ou XML baixado do portal.
- **Exemplos fictícios** (`npm run esocial:exemplos`) no formato do portal, para o QA:
  - com embrulho e assinatura fictícia, nas versões S-1.2 e S-1.3;
  - cobrindo cada divergência, CNPJ sem cadastro, evento não suportado, Id repetido e XML com DOCTYPE.

## Perguntas para a Meire (registradas em `../decisoes-em-aberto.md`)
| ID | Pergunta | Enquanto isso |
|---|---|---|
| **P-107** | Qual é a raiz do CNPJ (8 primeiros dígitos) de cada empresa, e qual código cada uma usa no cadastro e na carga? | Cadastro "Empresas do grupo" vazio fora de dev/teste; em dev/teste, FIC-01 e FIC-02 fictícias |
| **P-108** | Como chega o arquivo que o DP baixa do portal: um XML por evento, um ZIP com vários, ou o pacote do download (evento + recibo)? Qual versão do leiaute (S-1.2 ou S-1.3)? Existem S-2200 de não celetistas (estatutário, temporário)? | O leitor aceita o evento solto ou embrulhado, S-1.2 e S-1.3; ZIP não é aceito (o DP envia os XML) |
| **P-109** | A "função" do cadastro corresponde ao **cargo** (`nmCargo`) ou à **função** (`nmFuncao`) do S-2200? | Compara com `nmCargo` |
| P-44 (já existe) | "Admitido sem S-2200" vale para todo o cadastro ou só para admissões a partir de uma data? | Só os colaboradores citados nos arquivos do envio |

**Sem amostra real nesta etapa:** a Meire pode descrever o formato (P-108) ou mostrar a tela da rotina de download, mas
**nenhum XML real** é enviado ao desenvolvimento até o registro LGPD completo e a homologação (b7, b10).

## Ajustes do QA do b7 (feitos primeiro, com teste automatizado)
1. Lista de erros de senha: o link de cada item passa a `display: block` (com a área de toque de 44 px), e o marcador
   fica na primeira linha.
2. Trilha de acessos, coluna "Registro": texto legível (matrícula + nome do colaborador; nome do arquivo para carga;
   assunto do pedido). O id do registro só no CSV.
3. Origem do arquivo ("Dados fictícios" / "Alterdata convertido por IA") na prévia, na conferência, no pedido de
   aprovação e no histórico da carga.
4. Cartão do tratamento na tela LGPD: com pedido pendente, "Aguardando confirmação (pedido de dd/mm por X)", e um segundo
   envio igual fica bloqueado.
5. Aprovações, "Para eu decidir": a coluna Ações fica fixa à direita, sem rolagem lateral da página (vale para todas as
   listas do padrão).

## Testes
- **Unidade:** empresas (dupla checagem), ligação CPF + empresa (CNPJ sem código, colaborador de outra empresa), leitor
  real (embrulhos, versões, namespace, DOCTYPE/ENTITY, malformado, evento não suportado, campos obrigatórios, valores
  descartados).
- **HTTP e MySQL:** a checagem com a chave nova.
- **E2E:** roteiro de QA do b8+b9 e dos ajustes.

## O que mudou na execução (16/10/2026)
- **O leitor sintético saiu.** O leitor real, sobre @xmldom/xmldom, recusa também o que a biblioteca só avisaria: atributo
  sem aspas, "&" solto e referência a caractere inválido. O XML do eSocial é gerado por sistema e deve ser bem formado.
- **Fórmula da chave:** CPF (só os dígitos) + código da empresa, sem diferenciar maiúsculas. O código vem da raiz do
  CNPJ do XML (8 primeiros dígitos, aceita também o CNPJ completo).
- **Exemplos de eSocial** (`npm run esocial:exemplos`) passam a usar o CPF e a empresa dos colaboradores fictícios do seed.
  Cenários novos 12 a 16: empresa sem código, mesmo CPF em outra empresa, pacote do download em S-1.2, versão
  desconhecida, não celetista.
- **Empresas fictícias** (FIC-01 → 99999991, FIC-02 → 99999992) entram pelo `npm run db:seed:dev` e pelos testes, só
  quando a lista está vazia.
- **"Empresas do grupo"** é uma tela própria (menu do DP, RH e ADMIN). Só o DP inclui e altera; o RH aprova.
