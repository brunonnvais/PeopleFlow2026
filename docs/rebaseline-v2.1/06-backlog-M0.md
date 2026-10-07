> **Origem:** documento da R0, escrito em 07/10/2026 no repositório do PROTÓTIPO .NET (`C:\Projetos\PeopleFlow`, branch `rebaseline/peopleflow-v2.1`). Caminhos de código, testes e ADRs citados aqui referem-se àquele repositório (tag `prototype/v2.0-dotnet-sprint3-approved`), não a este.

# 06 — Backlog técnico da M0 (Entrega 1.0 — Fundação e cadastro de colaboradores)

**Não implementado.** Detalhamento para aprovação. Fonte: v2.1 (F35–F41, P1–P6, D2, D10, D25, D36–D39, Seção 11) e backlog v0.4 (Épico 0, tarefas 0.1–0.9). Em divergência, prevalece a v2.1 (doc 05).

Critério de fechamento do marco (D37 + backlog): **Meire carregou os 493, a contagem bate com o Alterdata e ela mantém admissões e desligamentos no PeopleFlow.**

## Tarefas (ordem de dependência)

| # backlog | Tarefa | Entregável técnico | Depende de | Reuso do protótipo (doc 08) |
|---|---|---|---|---|
| 0.1 | Repositório, ambientes e instruções para a IA | Confirmar Node.js e o padrão do ImobGest (P-01…P-14); repositório; ambientes de teste e produção; arquivo de convenções (JS puro, JS no servidor, MySQL, componentes do ImobGest, nomenclatura); pipeline de testes; trava de banco de teste | Acesso ao ImobGest; D36 (equipe) | Convenções, `TestDatabaseGuard`, regras de segredo, lista de lições |
| 0.2 | Autenticação e perfis (F35) | Login único (padrão da casa); perfis ADMIN, RH, DP, GESTOR, COLABORADOR **como seed**; matriz perfil × módulo × ação dinâmica; autorização no servidor em toda ação; proteção do último administrador; nível de sigilo no perfil (D25) | 0.1 | Regras e ~60 testes de F35 |
| 0.3 | Grids e layout (F38) | Componentes do ImobGest; toda listagem com colunas classificáveis e filtros (no servidor para volumes grandes); estados carregando/vazio/erro/negado; cartões no celular (P2); estado navegável na URL | 0.1 (biblioteca) | Contrato de grid, UX de filtros (Filtrar/Enter), estados, mobile |
| 0.4 | Auditoria e dupla checagem (F37) | Trilha append-only (quem, quando, antes/depois) com proteção no banco; máscara de sensíveis; **portão de alteração único para D10** — sem reduzir D10 a "dado sensível" (DV-R01) | 0.1, 0.2 | Triggers, usuário de menor privilégio, `IChangeApprovalGate`, testes |
| 0.5 | Parametrização básica (F36) | Cadastros com status ativo/inativo editáveis pelo RH sem desenvolvimento (versão básica; amplia a cada entrega); concorrência; auditoria | 0.2, 0.4 | Catálogo/valores, concorrência, testes |
| 0.6 | Cadastro de colaboradores (F39) | CRUD do DP: cadastrar, editar e desligar; situação ativo/afastado/desligado; matrícula, admissão, função, vínculo, unidade | 0.2–0.5 | Padrões de tela e de caso de uso (não há F39 no protótipo) |
| 0.7 | Importador Excel/CSV (F40) | Upload → prévia → validação linha a linha (CPF, datas, duplicidade) → relatório de erros → **grava só após conferência do DP**; reexecutável sem duplicar | 0.6 | Idempotência e "execução única" do F03 |
| 0.8 | Carga inicial dos 493 (F40) | Execução da carga a partir dos relatórios do Alterdata, com conferência de contagem e amostra pelo DP | 0.7 + **registro LGPD da IA (doc 07)** + relatórios | — |
| 0.9 | Checagem eSocial por XML (F41) | Importar XML S-2200, S-2299, S-1200; listar divergências com o cadastro; salário do S-1200 restrito | 0.6 | Sigilo salarial no servidor (do WIP F02, como regra) |

Transversal desde a 1.0: **P2 celular** (homologação de campo), **P4** (autorização em toda ação, auditoria, sensíveis), **P6** (definição de pronto a validar).

---

## F39 — Cadastro de colaboradores (análise funcional)

- **Regras definidas** [DEF]: cadastro mínimo mantido no PeopleFlow; o DP cadastra, edita e desliga; situações ativo, afastado, desligado; campos matrícula, admissão, função, vínculo e unidade; admissões e desligamentos passam a ser mantidos aqui (D2, D38); fluxos completos (12, 16) e bloqueio no P2P ficam na 2.1; núcleo P3.
- **Dados**: matrícula, nome (implícito: Funcionarios.xls tem nome; a v2.1 não lista "nome" no F39 — confirmar, P-17), admissão, função, vínculo, unidade, situação. CPF aparece como validação do F40 (portanto o cadastro precisa de CPF — confirmar, P-17). Empresa (303 + 190 em dois códigos de empresa) — confirmar como campo.
- **Indefinidos**: "vínculo" (CLT/PJ/terceiro? ou só CLT, já que PJ/terceiros são 18/19 na 2.2?) (P-18); "unidade" (Filial? Local? Ceagesp/Anhanguera?) (P-19); "função" livre ou ligada a cargo (F02 é M1) (P-20); data e motivo do desligamento; afastamento com datas?
- **Atores**: DP (cria/edita/desliga). RH consulta? GESTOR/COLABORADOR veem o quê? (P-21).
- **Autorização**: módulo F39 × Ver/Criar/Editar (desligar = Editar? ou ação própria?) — sempre no servidor; escopo horizontal (gestor só a sua equipe?) depende do organograma (M1).
- **Sigilo**: dados pessoais (CPF, nascimento se houver); salário não está no F39 (está no S-1200/F41).
- **Auditoria**: toda alteração com antes/depois (F37).
- **D10**: "qualquer alteração exige dupla checagem e aprovação" — o cadastro é o primeiro uso real; quem aprova a alteração do DP? (P-23). Sem a resposta, o portão fica pronto e o fluxo de aprovação não é inventado.
- **Validações**: matrícula única por empresa? CPF válido e único entre ativos? admissão ≤ hoje; desligado não volta a ativo sem regra? (P-17, P-24).
- **Dependências**: F35, F36, F37, F38.
- **Critérios de aceite (proposta)**: DP cria, edita e desliga com autorização no servidor; usuário sem permissão não vê nem altera (inclusive por URL/ID); toda alteração auditada; lista com filtros/ordenação/paginação; funciona no celular; Meire mantém admissões e desligamentos (critério M0).
- **Dados pessoais**: nome, CPF, matrícula, admissão, função, situação (afastamento pode indicar saúde: tratar como sensível se trouxer motivo).

## F40 — Importador de planilhas e carga inicial (análise funcional)

- **Regras definidas** [DEF]: Excel/CSV; prévia; validação linha a linha (CPF, datas, duplicidade); relatório de erros; grava só depois da conferência do DP; reexecutável sem duplicar; usado na carga dos 493 (relatórios Alterdata em PDF convertidos por IA em CSV), nos saldos de férias (04) e no arquivo de ponto (05). D38: conferência por contagem e amostra obrigatória; ferramenta de IA e retenção a registrar. D24: traz o dado como está no Alterdata (sem de-para).
- **Fluxo**: PDF → conversão (IA, **fora do PeopleFlow**? ou dentro? P-25) → CSV → upload → prévia → validação → conferência DP → gravação.
- **Dados**: os do F39 (+ o que vier dos relatórios); arquivo original e relatório de erros (retenção? P-27).
- **Atores**: DP (Meire) importa e confere; ADMIN?
- **Autorização**: módulo F40 × Criar (importar) / Ver (relatórios); confirmação de gravação como ação explícita.
- **Sigilo/LGPD**: arquivos com dados pessoais e possivelmente salariais (doc 07); armazenamento temporário, criptografia, descarte.
- **Auditoria**: cada execução (quem, quando, arquivo, contagens, erros) + cada registro criado/alterado.
- **D10**: a confirmação do DP após a prévia é a "conferência"; a segunda aprovação de D10 para carga em lote precisa de decisão (P-23).
- **Validações**: CPF (dígito), datas, duplicidade (no arquivo e contra o banco), campos obrigatórios; idempotência (chave natural: CPF? matrícula+empresa? P-24).
- **Dependências**: F39; registro LGPD da IA para dados reais.
- **Critérios de aceite (proposta)**: prévia sem gravar; erros por linha com motivo; nada gravado sem confirmação; reexecução não duplica; contagem final confere com o Alterdata; funciona só com dados sintéticos até o registro LGPD.
- **Dados pessoais**: todos os do F39 em lote; risco de erro silencioso da IA (um dígito) — mitigado pela conferência obrigatória.

## F41 — Ponto de checagem eSocial (análise funcional)

- **Regras definidas** [DEF] (D39): DP baixa os XML do portal do eSocial depois do envio pelo Alterdata e os carrega; eventos S-2200 (admissão), S-2299 (desligamento), S-1200 (remuneração); listar divergências: admitido sem S-2200, desligado sem S-2299, função, data ou salário diferentes; detecta depois do evento, não impede; **salário do S-1200 só para o perfil DP**.
- **Dados**: XML oficial do eSocial (CPF, matrícula, datas, CBO/cargo, remuneração por rubrica no S-1200).
- **Indefinidos**: comparação de "salário" — o F39 não tem salário; comparar com o quê? (P-28); layout/versão do leiaute eSocial (S-1.2?) (P-29); guardar o XML ou só o resultado? retenção (P-27); periodicidade.
- **Atores**: DP.
- **Autorização e sigilo**: permissão específica para dados do S-1200 concedida ao perfil DP via seed (DV-R09), nunca regra por nome de perfil; payload sem salário para quem não pode ver.
- **Auditoria**: cada importação e cada divergência apontada/resolvida (se houver "resolver").
- **D10**: a checagem não altera o cadastro; se houver ação de corrigir, passa por D10.
- **Validações**: XML bem formado e assinado (validar assinatura? P-29), evento suportado, correspondência pelo CPF/matrícula.
- **Dependências**: F39.
- **Critérios de aceite (proposta)**: importa os três eventos; lista as divergências previstas; salário do S-1200 nunca chega a quem não tem a permissão (HTML/JSON/log); reimportar o mesmo XML não duplica.
- **Dados pessoais**: CPF e remuneração (sensível — P4).
