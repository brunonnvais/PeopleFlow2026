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
- **Capacidade das ondas:**
  - Onda 1: cerca de 20 dias úteis (descontado Finados).
  - Onda 2: cerca de 20 dias úteis (descontado 20/11).
  - Onda 3 (10/12 a 22/01): **30 dias úteis no calendário**, já descontados 25/12 e 01/01. A capacidade real depende do recesso de fim de ano.

### 1.2 Divergências com a v2.1 (a decidir, sem escolher em silêncio)
| # | No cronograma | Na v2.1 | Encaminhamento |
|---|---|---|---|
| C1 | Datas fixas para cada onda | Seção 12: "Não há datas: o prazo só pode ser estimado depois de definidas a equipe e a dedicação (D36)" | O cronograma se declara "demonstrativo". Validar com o Tadeu antes de divulgar como compromisso |
| C2 | "Dupla checagem **de dados sensíveis**" | D10/F37 [DEF]: "**Qualquer alteração** exige dupla checagem e aprovação" | Mesma divergência do backlog (DV-R01). Corrigir o texto ou pedir decisão ao Tadeu |
| C3 | Seção 5: "Inicialmente, teremos uma **Central de Interações própria**" | F32/D40: publicar na Central existente (modelo 1B), com **adaptador provisório** (fila simples + e-mail) até a Central única | **Contradição interna do texto, não escopo novo:** a seção 4 do próprio cronograma fala em "mecanismo provisório de aprovação por adaptador até integração com Central". Ajustar a seção 5 para dizer "adaptador provisório de aprovações" |
| C4 | **Exportação CSV + busca com lupa** em todas as listagens | Não é 100% requisito novo: o guia do ImobGest já tem "Copiar / CSV" nas listagens, a F38 manda reaproveitar a biblioteca do ImobGest e a F35 tem a ação "exportar" | **Decidido (F-07):** CSV + busca com lupa ficam **obrigatórios e padronizados em toda listagem**, como padrão do grid (F38). A exportação exige a permissão "exportar" da F35 e respeita o sigilo (nunca exporta coluna que o usuário não pode ver) |
| C5 | Onda 2: "relatório VA/VT/refeição conforme regra aprovada" | Na v2.1, as regras de VA, refeição e VT × presença são do **F08 (entrega 2.3)**; o F05 (1.2) só dá a "base". O backlog v0.4 põe a tarefa **1.2.9** "Cruzamento VA/refeição/VT × presença" na 1.2, **bloqueada** pela D5 (regra de VA não descrita) | Divergência entre backlog e v2.1 (prevalece a v2.1): registrar e pedir decisão. Mesmo aceita na 1.2, a tarefa só anda depois da D5 |
| C6 | "Homologação com dados reais em ambiente de teste" para fechar cada onda | 9.2 é **[PROPOSTA]**; dados reais exigem o registro LGPD (Seção 11) | Sem o registro LGPD (P-25, P-26) e sem ambiente de homologação (P-31, deploy ainda não montado), não há como homologar com dados reais |

### 1.3 Riscos de prazo (estado real em 08/10)
- **A Onda 1 reúne a M0 inteira e a M1 inteira** em cerca de 20 dias úteis: base, acessos, cadastro, carga dos 493, eSocial, centros de custo, posições, organograma, cargos e salários, matriz e aprovação.
  - **Pronto:** o núcleo sem tela de F35, F36, F37, F39, F40 e F41, mais o login.
  - **Não existe ainda:** nenhuma tela de módulo, o F38 (grid), a D10 operacional e a carga real.
  - **Fora do nosso controle:** a M1 depende da **API de centros de custo do ERP (D26)**, que tem contrato, prazo e equipe externos e ainda está em aberto. Sem ela não há F03 nem organograma.
  - **Decidido (F-06, 08/10/2026): Onda 1 = só a M0 completa.** A M1 (centros de custo, posições, organograma, cargos e salários, matriz e aprovação) começa quando a API de centros de custo do ERP (D26) existir. As homologações de 05/11 (Ivonilda: estrutura, cargos, centros de custo, aprovadores) e 09/11 (Gestor/AAV: organograma e primeira aprovação) saem da Onda 1 e acompanham a M1.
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
- **Onda 3:** 30 dias úteis no calendário, mas inclui o período de Natal e Ano-Novo; a capacidade real depende do recesso.
- **"Revisão por outro desenvolvedor":** a equipe é o Bruno e a IA. A adaptação (revisão por outro agente) é [PROPOSTA] (P-16).

### 1.4 Parecer
O cronograma está **alinhado à v2.1 em escopo, ordem e integrações**. Situação dos pontos:
- **Já decididos em 08/10/2026:** C4, que passa a padrão do F38 (F-07), e a separação da M0 e da M1, com a Onda 1 só com a M0 (F-06).
- **Ainda a fazer:**
  1. ajustar o texto de C2 (D10 vale para qualquer alteração) e de C3 (adaptador provisório);
  2. decidir C5 (VA/VT na 1.2 ou na 2.3) e C1 (datas com o Tadeu);
  3. resolver C6 (registro LGPD e ambiente de homologação);
  4. completar a lista de telas da M0 e de decisões;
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

**Atualização (08/10/2026): o Tadeu aprovou a identidade do PeopleFlow (F-10, tema escuro): vale de novo a opção (A) como aplicada e testada (F-08), com o logo em curvas; o guia da casa deixou de valer para o visual. A F-09 (guia integral) foi substituída.** Histórico: **Decidido (F-05, 08/10/2026): opção (A)**, com as condições registradas em `decisoes-em-aberto.md` (Petróleo só como fundo com texto branco; Menta para texto/link de destaque sobre escuro; fontes no próprio servidor; sem `viadoc.svg`; logo horizontal em curvas). Nome no INPI: pendência T-08, não bloqueia.

### 2.4 Lista de mudanças em `src/web/css/tokens.css` (VIGENTE pela F-10: aplicada em 08/10/2026, revertida pela F-09 e restaurada pela F-10)
Contrastes calculados pela fórmula da WCAG 2.x.

**Muda:**
| Token | Hoje | Proposto | Uso / contraste |
|---|---|---|---|
| `--pf-bg-page` | `#0f172a` | `#12202b` (Tinta) | Fundo das páginas. Branco sobre Tinta 16,57:1; texto secundário (70%) 8,67:1 |
| `--pf-brand-active` | `#e30613` (vermelho institucional da casa) | `#0e7c86` (Petróleo) | **Só fundo**: item ativo da Sidebar, botões de destaque. Branco por cima 4,95:1 |
| `--pf-font` | `'Segoe UI', 'Roboto', 'Helvetica Neue', sans-serif` | `'DM Sans', 'Segoe UI', 'Roboto', 'Helvetica Neue', sans-serif` | Interface e texto (a pilha da casa fica como fallback) |

**Novo:**
| Token | Valor | Uso / contraste |
|---|---|---|
| `--pf-font-display` | `'Sora', 'DM Sans', 'Segoe UI', sans-serif` | Títulos (h1) e marca no Header/login |
| `--pf-accent-text` | `#5ed3c0` (Menta) | **Texto/link de destaque sobre fundo escuro**: 9,12:1 sobre Tinta, 9,07:1 sobre o shell, 8,05:1 sobre card |
| `--pf-brand-active-hover` | `#0b666e` (Petróleo escurecido) | Hover dos botões de destaque. Branco por cima 6,69:1. É cor derivada; aceitar ou usar o Petróleo sem hover de cor |
| `--pf-brand-coral` | `#f26b4f` | Só no símbolo e no spinner (cabeça do símbolo). **Nunca** como texto |
| `--pf-brand-steel` | `#7a8a96` | Versão cinza do símbolo |

**Não muda (cores semânticas do guia mantidas, conforme pedido):** `--pf-success` #2e7d32 (verde, confirma), `--pf-danger` #d32f2f (vermelho, exclui), `--pf-view` #2b9db0 (ciano, visualiza), `--pf-primary` #2196f3 (azul, filtro/CSV), `--pf-warning`, `--pf-positive`, `--pf-focus` #2ea8ff (foco e links comuns, 6,44:1 sobre Tinta), `--pf-bg-shell` #1c1f26 (Header/Sidebar), `--pf-bg-surface`, `--pf-bg-paper`, `--pf-bg-table-head`, `--pf-hover`, bordas, alturas, raios, layout e alvo de toque.

**Fora de `tokens.css`, para a mesma aplicação:**
- Fontes Sora (400/700) e DM Sans (400/500/700) em `src/web/fonts/` (`.woff2`, licença OFL), declaradas com `@font-face` no próprio CSS.
- Logo e favicon:
  - **Header:** símbolo em SVG + "People**Flow**" em HTML/CSS com Sora ("Flow" em Menta). Não usa o SVG com texto, então não precisa da conversão em curvas.
  - **Favicon:** `peopleflow-icone-app.svg`.
- Botão "Acessar" do login: hoje é `#ff0000`, o vermelho de identidade do ImobGest. Passaria a botão de destaque em Petróleo, com texto branco.
- Spinner da marca como componente de "carregando".
- Ícones de módulo, **sem `viadoc.svg`**.

**Ponto de atenção — já existe no guia da casa e não é causado pela identidade:** com texto branco, o **ciano de visualizar (#2B9DB0, 3,20:1)** e o **azul de filtro/CSV (#2196F3, 3,12:1)** **reprovam o AA** para texto normal (mínimo 4,5:1; só passariam com texto grande, ≥ 18,66 px em negrito). Verde (5,13:1) e vermelho (4,98:1) passam. Mantidos como estão, por decisão; corrigir exige escurecer essas duas cores ou usar texto escuro sobre elas — **decisão a tomar**.
