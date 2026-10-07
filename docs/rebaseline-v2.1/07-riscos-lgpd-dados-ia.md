> **Origem:** documento da R0, escrito em 07/10/2026 no repositório do PROTÓTIPO .NET (`C:\Projetos\PeopleFlow`, branch `rebaseline/peopleflow-v2.1`). Caminhos de código, testes e ADRs citados aqui referem-se àquele repositório (tag `prototype/v2.0-dotnet-sprint3-approved`), não a este.

# 07 — Riscos de LGPD, dados reais e uso de IA

## Regra vigente nesta fase
**Nenhum dado real** (relatórios do Alterdata, Funcionarios.xls, políticas salariais, XML do eSocial, PDFs do FLIT) é processado, enviado a modelo de IA externo ou carregado em qualquer ambiente do PeopleFlow até que os itens da seção 2 estejam registrados e aprovados. Protótipos e testes usam **somente dados sintéticos**, identificados como tais.

## 1. Onde a v2.1 prevê IA com dado pessoal
| Uso | Fonte | Dado | Situação na v2.1 |
|---|---|---|---|
| Carga inicial dos 493 (F40, D38) | Relatórios do Alterdata em PDF | Pessoal e **salarial** | "Ferramenta de IA e regra de retenção: a registrar (Seção 11)" |
| Ponte do ponto (F05, D28) | PDF do FLIT | Jornada por pessoa | Rotina recorrente (fechamento semanal) — "ponto único de falha" (Seção 11) |
| Perfil da vaga (F11, 7.2) | Dados da vaga | **Nenhum dado pessoal** (regra da v2.1) | API Anthropic [PROPOSTA]; confirmar termos de uso/retenção |

## 2. O que precisa ser registrado ANTES de usar dado real com IA
| Item | Pergunta | Responsável sugerido |
|---|---|---|
| Ferramenta | Qual IA (produto, modelo, versão)? Interface web ou API? | Antonio Tadeu / Bruno |
| Contrato/plano | Plano corporativo com termos que vedem treino com os dados? Quem assina? | Antonio Tadeu / Jurídico |
| Retenção | Por quanto tempo o fornecedor guarda o arquivo/prompt? Há "zero retention"? | Fornecedor + Jurídico |
| Base legal | Execução de contrato/obrigação legal (cadastro de empregados)? Necessidade de aviso aos titulares? | Jurídico / DPO |
| Autorização | Quem autoriza o envio (DP? RH? Diretoria?) e registro dessa autorização | Antonio Tadeu |
| Minimização | Enviar só as colunas necessárias? Mascarar CPF? Converter localmente em vez de IA? | Bruno / DP |
| Local de processamento | Onde os PDFs e CSVs ficam durante e depois da conversão; descarte | Bruno / TI |
| Conferência humana | Contagem + amostra pelo DP antes de gravar (D38 obrigatório); tamanho da amostra | Meire |
| Responsável LGPD | Quem responde pelo tratamento (encarregado/DPO) | Diretoria |
| Incidente | O que fazer se um arquivo vazar ou for enviado indevidamente | TI / Jurídico |

## 3. Riscos e mitigação
| Risco | Mitigação proposta |
|---|---|
| IA erra um dígito sem avisar (CPF, data, salário) | Validação linha a linha no importador (CPF por dígito verificador, datas) + conferência obrigatória por contagem e amostra (D38) |
| Dado salarial dos relatórios exposto a quem não deve | Importador não grava salário no F39 (não é campo do F39); sigilo no servidor; descarte dos arquivos |
| Retenção indevida no fornecedor de IA | Plano corporativo com retenção controlada, ou conversão local sem IA |
| PDFs e CSVs esquecidos em máquinas/pastas | Pasta controlada, prazo de descarte, registro de quem baixou |
| Ambiente de teste com dados reais (exigido pela homologação com "dados reais", 9.2) | Ambiente de homologação com o mesmo controle de acesso de produção; nunca em máquina de desenvolvimento; nunca em teste automatizado (trava de banco de teste) |
| XML do eSocial com remuneração (S-1200) | Permissão específica (DP) + nível de sigilo; payload filtrado no servidor; sem salário em log/URL |
| Testes automatizados com dado real | Proibido: bancos de teste explícitos (`*_test`/`pf_it_*`/`pf_e2e_*` ou padrão equivalente) e host que aborta se apontar para outro banco |
| Biometria (P2P) | Só o evento de acesso, nunca imagem ou template (P4) |

## 4. Para a R0
Nenhum dado real foi aberto, lido, convertido ou enviado. Os PDFs da baseline (especificação e backlog) não contêm dados de colaboradores.
