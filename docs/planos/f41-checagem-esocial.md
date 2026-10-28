# Plano do F41 — Checagem eSocial, fase A (só leitura, XML fictício)

> **Situação:** aprovado pelo Bruno em 13/10/2026 (opção A), com os ajustes 1 a 7 da aprovação. Mesmo padrão do F40 fase A
> (`docs/planos/f40-importador.md`). O núcleo do M0-B0 já existe (`docs/m0-b0-nucleo-headless.md`, F41-RN-001 a 009).

## 1. Escopo
O DP envia **um ou mais XML fictícios** de eventos do eSocial (S-2200, S-2299, S-1200) pela tela. O sistema lê os
arquivos, compara com o cadastro e mostra uma **checagem** (prévia) com o relatório de divergências. **Nada é gravado
no cadastro nem nos eventos**; não há "marcar divergência como resolvida" (fica fora, ajuste 5).

F41 [DEF] (D39): divergências **admitido sem S-2200**, **desligado sem S-2299**, **função diferente**, **data de
admissão diferente**, **salário diferente**. Detecta depois do evento; não impede; não altera o cadastro.

## 2. Salário (ajuste 1) — correção do núcleo do M0-B0
- **Nesta fase o valor do S-1200 (e o salário fixo do S-2200) não é lido para a resposta, nem exibido, nem registrado
  para ninguém** — nem para o DP. Logo depois da leitura do XML os valores são descartados (o evento normalizado segue
  sem eles); nunca chegam à prévia guardada, à tela, ao CSV, ao log ou à auditoria.
- A comparação de salário aparece como **"pendente (P-28)"**: cada S-1200 recebido gera um aviso "comparação de salário
  pendente (P-28); valores não são lidos nesta fase".
- **Correção registrada:** o núcleo do M0-B0 tinha `s1200-salary-policy.js`, que liberava o salário do S-1200 ao
  **perfil oficial DP** pela identidade técnica do seed (`systemKey`) — regra por perfil, contrária a "perfis são
  dados". Foi **removida** (com o método `hasActiveSystemProfile` do autorizador, que só ela usava), com teste.
  Quando a P-28 e a P-48 forem decididas, o acesso ao valor virá de **uma permissão na matriz** (por exemplo
  "Valores sensíveis — ver"), nunca do código do perfil.

## 3. Segurança do XML (ajuste 2)
| Cuidado | Como |
|---|---|
| DOCTYPE, entidades externas (XXE) e expansão de entidades ("billion laughs") | Qualquer `<!DOCTYPE` ou `<!ENTITY` → arquivo recusado ("XML com DOCTYPE ou ENTITY não é aceito."). Só as 5 entidades predefinidas e referências numéricas válidas; entidade desconhecida → XML inválido. Nada é buscado fora do arquivo |
| Tamanho | **até 100 KB por arquivo** e **até 50 arquivos por envio** [DECISÃO TÉCNICA DE SEGURANÇA] (um evento do eSocial tem poucos KB). Arquivo maior → envio recusado (413, com o nome do arquivo); mais de 50 → 400. Também profundidade máxima de aninhamento (64) |
| Evento | Só S-2200 (evtAdmissao), S-2299 (evtDeslig) e S-1200 (evtRemun). Outro evento → o arquivo é recusado no relatório: "Evento do eSocial não suportado (use S-2200, S-2299 ou S-1200)." |
| Codificação | No servidor: UTF-8 estrito (com ou sem BOM); declaração `encoding` diferente de UTF-8 → envio recusado (400: "Salve o XML em UTF-8."). A tela confere antes, mas o servidor nunca confia nela |
| XML real | O leitor atual é **sintético, não aprovado para XML real** (F41-RN-001); o leitor real é [PENDENTE — PADRÃO DA CASA]. Assinatura não verificada (P-29) |

Erro de conteúdo (XML malformado, DOCTYPE, evento não suportado, elemento obrigatório ausente) recusa **só aquele
arquivo**: ele aparece no relatório como "Erro" e os demais são lidos. Erro de transporte (tamanho, codificação,
quantidade) recusa o envio inteiro, citando o arquivo.

## 4. Mesmo padrão do F40 (ajuste 3)
- **Só em development/test.** Nos demais ambientes: 503 ("registro LGPD pendente, P-25/P-26").
- Permissão conferida **antes de ler o corpo**.
- **Checagem visível só para quem enviou** (404 para outros).
- **Relatório sem valores do XML:** nem CPF, nem função ou data do XML, nem valores do S-1200. A coluna "Matrícula" traz
  a matrícula **do cadastro** (para localizar o colaborador); as divergências dizem o quê ("Função diferente entre o
  cadastro e o S-2200"), e o DP confere no cadastro e no XML. [DECISÃO PROVISÓRIA do Bruno, QA de 13/10/2026] (P-71).
- CSV do relatório com fórmulas neutralizadas; nome do arquivo tratado como texto não confiável (sem caminho, sem
  controle, até 120 caracteres).
- Reenviar o mesmo evento (mesmo Id) no mesmo envio: considerado uma vez, com aviso (F41-RN-003).

## 5. Permissões (ajuste 4)
| Ação | Permissão | Seed |
|---|---|---|
| Enviar XML (gerar a checagem) | **Checagem eSocial — criar** + **Cadastro de colaboradores — ver** (a comparação lê o cadastro, como no F40, P-70) | DP tem as três |
| Ver a checagem, o relatório e o CSV | **Checagem eSocial — ver** (e ter enviado a checagem) | DP |
| Menu | "ver" **ou** "criar" | DP |

Quem tem só "ver": vê a tela com a explicação de que enviar exige "criar" (não tem checagens próprias). Testes com os
5 perfis. Nenhuma permissão nova na matriz.

## 6. Políticas de TESTE (só development/test; não são decisão)
- **Correspondência XML × cadastro (P-45):** pela matrícula, sem diferenciar maiúsculas (a mesma regra da chave do
  cadastro, P-62). Depende da P-24 (item 2 da pauta).
- **Conjunto comparado (P-44):** só os colaboradores **citados nos arquivos do envio**. Assim, "admitido sem S-2200"
  aparece para quem tem S-2299 ou S-1200 no envio mas nenhum S-2200; "desligado sem S-2299", para o desligado do
  cadastro citado no envio sem S-2299. Comparar o cadastro inteiro depende da P-44. Mantida pelo Bruno no QA de 13/10/2026
  como decisão provisória.

## 7. Fluxo, telas e API
- Menu **"Checagem eSocial"** → `/esocial`: escolha de um ou mais `.xml`, aviso fixo (só fictícios, limites, salário
  pendente P-28, assinatura não verificada P-29), botão "Checar".
- Checagem `/esocial/:id`: totais (arquivos lidos, eventos por tipo, divergências, avisos, arquivos recusados),
  pendências (P-28, P-29, P-38, P-44, P-45) e o relatório no grid F38 (Tipo, Matrícula, Ocorrência, Arquivo), com CSV
  e cartões no celular.
- API:
  - `POST /api/esocial/checagens` — JSON `{ "arquivos": [{ "nome": "...", "conteudo": "<base64 do XML>" }] }`
    (`application/json`, até 50 arquivos de 100 KB; corpo até 7 MB).
  - `GET /api/esocial/checagens/:id`, `GET /api/esocial/checagens/:id/relatorio?(grid F38)` e `.../relatorio.csv`.
- A checagem fica em `import_executions` (leiaute `esocial-checagem`) [DECISÃO TÉCNICA], só com o relatório (sem XML,
  sem CPF, sem valores): **só dado fictício nesta fase; retenção (P-27) e limpeza obrigatórias antes do primeiro XML
  real.**

## 8. XML fictícios (ajuste 6)
`npm run esocial:exemplos` → pasta **`exemplos-esocial/`** (no `.gitignore`; a varredura de segredos do `ci` a lê). CPF
com dígito inválido; matrículas do seed fictício de desenvolvimento (F-0002 …). Um cenário (subpasta) por divergência da
v2.1 e um sem divergência, mais os de recusa:
`01-sem-divergencia`, `02-admitido-sem-s2200`, `03-desligado-sem-s2299`, `04-funcao-diferente`,
`05-data-admissao-diferente`, `06-salario-pendente-p28`, `07-avisos-p46` (matrícula fora do cadastro; S-2299 de ativo),
`08-recusados-por-arquivo` (DOCTYPE/XXE, expansão de entidades, evento não suportado, XML malformado),
`09-codificacao-iso-8859-1`, `10-acima-de-100kb`, `11-mais-de-1000-arquivos`.

## 9. Pendências por pergunta
| Pergunta | Pendente |
|---|---|
| P-28 / P-48 | Comparação de salário e quem vê valores (permissão da matriz) |
| P-29 | Versão do leiaute; assinatura não verificada |
| P-44 | Conjunto do cadastro comparado (hoje: os citados no envio, política de teste) |
| P-45 / P-24 (item 2) / P-17 (item 4) | Correspondência (hoje: matrícula, política de teste; sem CPF no cadastro) |
| P-46 | Classificação de evento sem colaborador e de S-2299 para ativo (hoje: aviso) |
| P-38 (item 5) | Data de desligamento (o cadastro não guarda) |
| P-27 / P-25 / P-26 (item 10) | Retenção e registro LGPD antes de qualquer XML real; leitor de XML real (padrão da casa) |
| Volume real | ~493 S-1200 por mês e o ZIP do portal: limites e formato a rever na fase B |

## 10. Testes
- **Unitários:** leitura e recusas por arquivo (DOCTYPE, XXE, expansão, evento não suportado, malformado), descarte dos
  valores logo após a leitura (nem DP vê; nada em resposta, prévia, CSV, log ou auditoria), remoção da regra por perfil,
  divergências de cada cenário, avisos (P-28, P-46, evento repetido), limites e codificação, permissões com os 5 perfis
  e um perfil só com "ver", checagem só para quem enviou, fórmulas no CSV.
- **Integração (MySQL):** checagem pela composição real, nada gravado no cadastro nem em eventos; 503 fora de dev/teste.
- **E2E:** envio pela tela de cada cenário, relatório, CSV, recusas, permissões, 390 px.
