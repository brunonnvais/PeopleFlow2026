# Rebaseline v2.4 — respostas do Tadeu (14/10/2026) e o impacto no que já existe

*14/10/2026 · base: `docs/especificacao/PeopleFlow_Especificacao_Funcional_v2.4.pdf` (vigente), que incorpora as
respostas às 6 perguntas urgentes (`PeopleFlow_Respostas_Tadeu_2026-10-14.*`) e as decisões D51 a D58.* Complementa
`../rebaseline-v2.3/01-mudancas-e-impacto.md` (v2.1 → v2.3). Nenhuma decisão foi tomada aqui; o que a v2.4 deixa em
aberto ou em proposta está em `../decisoes-em-aberto.md`.

## 1. O que a v2.4 decide

| Decisão | O que diz | Seção |
|---|---|---|
| D51 | Dupla checagem em toda alteração. Alterações do DP: **o gestor aprova o que é da gestão** (desligamento, cargo, centro de custo) e **o RH aprova o resto**. Carga: a Meire gera e a Ivonilda aprova, e o contrário | 6.9 |
| D52 | Carga: PDF do Alterdata convertido por IA (Claude, uso aprovado pelo Tadeu); **tudo ou nada**; conferência **automática em 100%** e **humana em 20%** (tolerância zero: com um erro, confere tudo); aprovação do arquivo inteiro; registro de quem conferiu e aprovou. O DP gera o arquivo; **o sistema lê Excel direto** | 6.8 |
| D53 | Acesso: o TI cria o login; usuário = e-mail corporativo; e-mail com link e senha provisória; troca no 1º acesso; "esqueci a senha"; senha forte; troca a cada 90 dias (política interna). Até 25 usuários (DP, RH, diretoria, gestores). **O serviço de e-mail do TI é requisito a desenvolver** | 6.6 |
| D54 | **Grupos de usuários são cadastro**; "ver salário" é permissão própria, dada a grupos; o ADMIN não vê salário por padrão; membros iniciais definidos pelo Tadeu antes de 04/11 | 35, 6.7 |
| D55 | Do S-1200 conta **só o salário base**, comparado com **faixas por percentil** (novo cadastro, funcionalidade **48**, na 1.1). **Chave de ligação: CPF + código da empresa**; o CPF é guardado no cadastro | 39, 41, 48, 6.7 |
| D56 | **Mínimo de LGPD na Onda 1** (base legal, perfis com sigilo, trilha de auditoria). O encarregado é o Antonio Tadeu, que também aprova o uso da IA na carga; acúmulo de papéis com risco aceito | 6.8 (C9), 11 |
| D57 | Onda 1 = entregas 1.0 e 1.1. **Teste do time da Meire em 04/11 com dados reais**, depois de resolvidas D51 a D56 | 12.3 |
| D58 | Perfil **Gestor de área**, separado do ADMIN, com visão de TI/Projetos, DP e, temporariamente, RH; entra no grupo de salário por inclusão explícita; sua inclusão é aprovada por outra pessoa | 6.7 (S7 a S9) |
| — | **48 funcionalidades**: nova 48 (faixas salariais de referência). A 35 passa a ser "Grupos de usuários, perfis de acesso e sigilo". A 47 passa a se chamar **procuração temporária de gestor** (o termo no PeopleFlow é "procuração") | 6 |

**Marcados como [PROPOSTA] na v2.4 (não tratar como decisão):** grupos iniciais ADMIN, RH, DP, GESTOR e DIRETORIA;
três permissões distintas de salário (S2); sem exceção por usuário (S3); ADMIN sem salário (S4); dupla checagem na troca
de membros dos grupos de salário (S5); aprovador da inclusão do Gestor de área (AAV) e data de revisão (S8, S9); RH
aprova enquanto não houver gestor no centro de custo (A3); tamanho mínimo da senha 12 (L6); validade curta do link e da
senha provisória (L3); segundo fator (L9); amostra aleatória por empresa (C5); campos do registro da carga (C8); CPF
inválido na conferência automática (C4); faixas: base, percentis, tolerância e alcance (6.7); comparação por faixa
abaixo/acima (F1, F2, F3).

**Em aberto na v2.4:** retenção dos dados da IA (C9, P-27); serviço de e-mail do TI (D53); valores das faixas (D55);
D46 (confirmação do desenvolvimento, até 16/10 — `../estimativa-onda1-16-10.md`); D48, D49, D50.

## 2. Impacto no que já foi construído (M0, dados fictícios)

| Funcionalidade | Impacto da v2.4 | Situação |
|---|---|---|
| 35 Perfis → **Grupos de usuários** | O mecanismo já é grupo × módulo × ação, com a pessoa em mais de um grupo (P-47). Muda: nome "grupo", grupos iniciais (proposta), "ver salário" como permissão, Gestor de área, gestão de usuários pelo TI com e-mail | A construir (estimativa b5, b6) |
| 37 Dupla checagem | Hoje o portão D10 aplica direto em desenvolvimento e recusa no ambiente real. A D51 define quem aprova: falta a fila de aprovação | A construir (b1) |
| 39 Cadastro | Novos campos: CPF (restrito), código da empresa, nome, centro de custo, departamento e turno; **chave CPF + empresa** (hoje: matrícula, política de teste) | A construir (b2) |
| 40 Importador | Lê **Excel** (hoje só CSV, P-66 superada); tudo ou nada (P-36 respondida: hoje a política é exigida só na gravação); conferência de 20% e aprovação cruzada; gravação | A construir (b3, b4) |
| 41 eSocial | Chave CPF + empresa (P-45). A 1.0 **não compara salário** (F4) — coerente com o que existe (P-72). O salário só aparece a grupos com "ver salário" | Ajuste (b8); leitor real (b9) |
| LGPD | Mínimo na Onda 1 (D56) | A construir (b7) |
| Homologação | Teste de 04/11 com dados reais (D57) exige ambiente próprio com controle de acesso | A construir (b10) |

Nada do que foi construído precisa ser desfeito. Nenhum código foi alterado nesta rebaseline.

## 3. Regra desta sessão de desenvolvimento (mantida)
**Nenhum dado real e nenhuma conversão de PDF são feitos pelo agente de desenvolvimento.** A conversão dos relatórios
do Alterdata pelo Claude (D52, C1) é tarefa do DP, com uso aprovado pelo Tadeu, **depois do registro LGPD completo**
(inclusive a retenção, ainda em aberto — C9/P-27). Testes e desenvolvimento seguem só com dados fictícios.
