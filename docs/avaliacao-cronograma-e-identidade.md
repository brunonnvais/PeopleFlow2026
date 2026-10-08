# Avaliação — cronograma de entrega e identidade visual (08/10/2026)

Materiais avaliados: `Cronograma de entrega PeopleFlow - Bruno.pdf` (3 ondas, 13/10/2026 a 22/01/2027) e `PeopleFlow_Identidade_Visual` (Antonio Tadeu). Comparação com a Especificação Funcional v2.1 (baseline), o backlog v0.4 e o estado real do repositório.

## 1. Cronograma

### 1.1 O que está de acordo com a v2.1
- **Ordem das entregas:** 1.0 → 1.1 → 1.2 → 1.3, como manda a D33.
- **Pilotos e homologação por responsável** (Meire, Ivonilda, gestores, AAV na estrutura), conforme a 9.2 e a D37.
- **Integrações:**
  - Alterdata sem integração (D2);
  - eSocial por XML manual (D39), com remuneração só para o DP;
  - P2P sem biometria;
  - FLIT como ponte e ControlID como alvo (D28).
- **Dependências externas** tratadas como condição de entrega, com a regra de "registrar exceção sem declarar entrega total".
- **Capacidade das ondas:** Onda 1 tem cerca de 20 dias úteis (descontado Finados) e Onda 2 também (descontado 20/11).

### 1.2 Divergências com a v2.1 (a decidir, sem escolher em silêncio)
| # | No cronograma | Na v2.1 | Encaminhamento |
|---|---|---|---|
| C1 | Datas fixas para cada onda | Seção 12: "Não há datas: o prazo só pode ser estimado depois de definidas a equipe e a dedicação (D36)" | O cronograma se declara "demonstrativo". Validar com o Tadeu antes de divulgar como compromisso |
| C2 | "Dupla checagem **de dados sensíveis**" | D10/F37 [DEF]: "**Qualquer alteração** exige dupla checagem e aprovação" | Mesma divergência do backlog (DV-R01). Corrigir o texto ou pedir decisão ao Tadeu |
| C3 | "Teremos uma **Central de Interações própria**" | F32/D40: publicar na Central existente (modelo 1B), com **adaptador provisório** (fila simples + e-mail) até a Central única | Confirmar que "própria" significa o adaptador provisório. Uma Central completa no PeopleFlow é escopo novo |
| C4 | **Exportação CSV padronizada e busca com lupa** em todas as listagens | F38: colunas classificáveis e filtro por coluna; "exportar" existe na matriz F35, mas a exportação padronizada não é requisito | Requisito novo: registrar como decisão (Bruno/Tadeu). A exportação precisa respeitar sigilo e permissão |
| C5 | Onda 2: "relatório VA/VT/refeição conforme regra aprovada" | Na v2.1, as regras de VA, refeição e VT × presença são do **F08 (entrega 2.3)**; o F05 (1.2) só dá a "base". O backlog v0.4 põe a tarefa **1.2.9** "Cruzamento VA/refeição/VT × presença" na 1.2, **bloqueada** pela D5 (regra de VA não descrita) | Divergência entre backlog e v2.1 (prevalece a v2.1): registrar e pedir decisão. Mesmo aceita na 1.2, a tarefa só anda depois da D5 |
| C6 | "Homologação com dados reais em ambiente de teste" para fechar cada onda | 9.2 é **[PROPOSTA]**; dados reais exigem o registro LGPD (Seção 11) | Sem o registro LGPD (P-25, P-26) e sem ambiente de homologação (P-31, deploy ainda não montado), não há como homologar com dados reais |

### 1.3 Riscos de prazo (estado real em 08/10)
- **A Onda 1 reúne a M0 inteira e a M1 inteira** em cerca de 20 dias úteis: base, acessos, cadastro, carga dos 493, eSocial, centros de custo, posições, organograma, cargos e salários, matriz e aprovação.
  - **Pronto:** o núcleo sem tela de F35, F36, F37, F39, F40 e F41, mais o login.
  - **Não existe ainda:** nenhuma tela de módulo, o F38 (grid), a D10 operacional e a carga real.
  - **Fora do nosso controle:** a M1 depende da **API de centros de custo do ERP (D26)**, que tem contrato, prazo e equipe externos e ainda está em aberto. Sem ela não há F03 nem organograma.
  - **Conclusão:** a Onda 1 como está é **muito arriscada**. Proposta: Onda 1 = M0 completa (com uso real pela Meire); a M1 vira a primeira entrega da Onda 2, ou só começa quando a D26 for entregue.
- **Carga dos 493 (homologação em 04/11)** depende de:
  - registrar a ferramenta de IA, o contrato e a retenção (LGPD);
  - responder as decisões do F39 e do F40 (P-17, P-24, P-32, P-33, P-34, P-36, P-37, P-38);
  - decidir como a D10 vale na carga (P-23, P-35).
- **Lista de decisões "até a primeira onda"** está incompleta. Faltam:
  - D29 (matriz de aprovadores) e D40 (Central);
  - o registro LGPD da IA;
  - as decisões do F39, F40 e F41 (seção E de `decisoes-em-aberto.md`);
  - P-49 (empresa na sessão);
  - a identidade visual (seção 2).
- **Telas previstas (18) estão subestimadas para a M0:**
  - **faltam** parametrização (F36, que é da 1.0: "editáveis pelo RH sem dev"), perfis e usuários (F35, além do login) e procuração (F33, da 1.1);
  - **auditoria** (F37, da 1.0) só aparece na Onda 3 (tela 18);
  - a checagem eSocial (F41) e a fila de aprovações (F32) aparecem só embutidas em outras telas.
- **Horas dos pilotos:**
  - Meire: 110–170 h em cerca de 14 semanas dá **8 a 12 h por semana**, o dobro da reserva proposta na 12.1 (4–6 h). Ivonilda fica no limite.
  - Confirmar com as duas antes de fixar as datas de homologação.
- **Onda 3** inclui Natal e Ano-Novo: a capacidade real é menor que o calendário sugere.
- **"Revisão por outro desenvolvedor":** a equipe é o Bruno e a IA. A adaptação (revisão por outro agente) é [PROPOSTA] (P-16).

### 1.4 Parecer
O cronograma está **alinhado à v2.1 em escopo, ordem e integrações**. Há **seis pontos de texto ou escopo** que divergem ou acrescentam requisito (C1 a C6). A **Onda 1 é incompatível** com o estado atual e com a dependência da API do ERP. Recomenda-se:
1. corrigir C2, C3 e C5;
2. registrar C4 como decisão;
3. separar a M0 da M1;
4. completar a lista de telas e de decisões;
5. confirmar as horas dos pilotos.

## 2. Identidade visual do PeopleFlow

### 2.1 O que veio
- **Logo:** símbolo (pessoa com arcos de fluxo), versões clara, escura e monocromáticas, ícone de app e logo horizontal ("PeopleFlow · GESTÃO DE PESSOAS").
- **Cores:**

  | Nome | Hex | Uso |
  |---|---|---|
  | Petróleo | #0E7C86 | primária |
  | Menta | #5ED3C0 | fluxo |
  | Coral | #F26B4F | pessoa, destaque |
  | Tinta | #12202B | texto e fundo escuro |
  | Aço | #7A8A96 | apoio |
  | Névoa | #F5F7F8 | fundo |

- **Tipografia:** Sora (títulos e marca) e DM Sans (interface).
- **16 ícones de módulos** (traço de 1,75 px, grade de 24 px) e um **spinner** (CSS e SVG animado, com `prefers-reduced-motion`).

### 2.2 Conflitos com o padrão da casa (guia do ImobGest) e com regras do projeto
| # | Ponto | Situação |
|---|---|---|
| V1 | **Paleta** | A casa usa azul #2196F3, verde e vermelho semânticos e vermelho institucional #E30613 no item ativo. A marca traz Petróleo, Menta e Coral |
| V2 | **Tema** | A casa é escura (#0F172A, #1C1F26). A marca prevê Névoa #F5F7F8 como fundo (tema claro) e Tinta #12202B como escuro |
| V3 | **Tipografia** | A casa usa Segoe UI/Roboto/Helvetica Neue; a marca usa Sora e DM Sans |
| V4 | **Fontes do Google** | Nossa CSP só aceita recursos do próprio servidor: as fontes (licença OFL) precisam ser **hospedadas no próprio PeopleFlow**, não carregadas do Google Fonts |
| V5 | **Ícone `viadoc.svg`** | ViaDoc está **fora do escopo** da v2.1 (Seção 13). Não usar sem decisão |
| V6 | **Logo horizontal** | O texto do SVG depende da fonte Sora; o LEIA-ME pede convertê-lo em curvas para uso final. O logo do Grupo Serbom não veio |
| V7 | **Nome** | "PeopleFlow" ainda não foi verificado no INPI (risco jurídico apontado no próprio material) |

### 2.3 Opções (decisão do Bruno/Tadeu)
- **(A) Marca do PeopleFlow sobre a estrutura da casa. Recomendada.**
  - Mantém do guia: layout (Header 64 px, Sidebar 256 px), semântica dos botões (verde confirma, vermelho exclui…), estados, grid e celular.
  - Aplica da marca: logo, ícone de app, ícones de módulo, spinner, Sora e DM Sans (hospedadas no próprio servidor), **Petróleo** como cor de destaque (item ativo no lugar do vermelho #E30613) e **Tinta #12202B** como fundo escuro.
  - Continua escuro, coerente com a casa, com identidade própria.
- **(B) Guia da casa integral:** a marca só aparece no logo e no ícone.
- **(C) Tema claro da marca** (Névoa): diverge do tema escuro consolidado da casa.

Nada foi aplicado ao código. Depois da decisão, a aplicação é pequena, porque as cores e fontes já estão concentradas em `src/web/css/tokens.css`.
