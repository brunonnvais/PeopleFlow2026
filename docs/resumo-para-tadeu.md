# PeopleFlow — onde estamos na primeira entrega (M0)

> **SUPERADO em 14/10/2026 (tarde):** o Tadeu respondeu as perguntas abaixo (Especificação v2.4, D51 a D58). Mantido só como histórico. O que vai ao Tadeu agora é `estimativa-onda1-16-10.md`.

*14/10/2026 · para o Antonio Tadeu · preparado pelo Bruno.* Tudo o que está abaixo já funciona **só com dados fictícios**
(algumas dezenas de colaboradores inventados). Nenhum dado real entrou no sistema. A pauta completa, com opções e
recomendações, está com o Bruno.

**Posso mostrar tudo isso funcionando numa conversa de 30 minutos.**

## O que o sistema já faz (com dados fictícios)
- **Entrar no sistema** com usuário e senha próprios, inclusive pelo celular.
- **Lista de colaboradores** com busca, filtros e ordenação; o DP baixa a lista em planilha.
- **Cadastro do colaborador pelo DP:** cadastrar, corrigir e desligar, mostrando todos os erros de uma vez.
- **Histórico de alterações:** quem mudou o quê, quando, de qual valor para qual.
- **Perfis de acesso:** criar perfis e escolher o que cada um pode ver e fazer; a mudança vale na hora, e o sistema nunca
  fica sem alguém que administre os acessos.
- **Conferência da planilha da carga:** o DP envia a planilha e vê, **antes de gravar**, quantas linhas estão certas e
  um relatório de erros (datas inválidas, campos vazios, matrícula repetida). Nada é gravado.
- **Checagem do eSocial:** o DP envia os arquivos baixados do portal e vê as diferenças com o cadastro (admitido sem
  admissão no eSocial, desligado sem desligamento, função ou data diferentes). Nada é gravado e nenhum salário aparece.

## O que está travado, e por quê
| O que falta | Depende de |
|---|---|
| **Gravar qualquer alteração de verdade** (no sistema real, toda alteração é recusada até haver a segunda checagem) | Pergunta 1 |
| **Gravar a carga dos 493** (hoje só a conferência funciona) | Perguntas 1, 2 e 4, mais o registro LGPD e as perguntas 7 a 9 abaixo |
| **Usar dados reais** (planilha dos 493, arquivos do eSocial) | Registro LGPD (pergunta 10 da lista abaixo) |
| **A Meire e a Ivonilda entrarem com o próprio login** | Pergunta 5 |
| **Comparar salário com o eSocial** e casar o eSocial com o cadastro | Pergunta 6 |
| **Confirmar que a Onda 1 com a etapa de estrutura e aprovações cabe até 12/11** (sua decisão de 14/10) | Estimativa de horas do desenvolvimento, em andamento |

## Perguntas, por prioridade
1. **Quem confere e aprova as alterações?** A regra é "toda alteração exige dupla checagem e aprovação". Outra pessoa
   do DP, o RH ou o gestor? Na carga: aprovar linha a linha ou o arquivo inteiro? *(pauta 1)*
2. **Se a planilha da carga tiver linhas com erro:** grava as certas e devolve as erradas, ou não grava nada até tudo
   estar certo? Matrícula repetida sempre vai para decisão humana. *(pauta 9)*
3. **O teste da Meire em 04/11 é com dados fictícios ou reais?** Sem as respostas 1 e 10, o teste da Meire em 04/11 só
   pode ser com dados fictícios. *(pauta 22)*
4. **Quem gera o arquivo dos 493 e em que formato?** Hoje é o Funcionarios.xls (Excel). O Alterdata exporta direto em
   planilha simples (CSV), ou o DP salva assim pelo Excel? Se o Alterdata exportar, dispensa converter PDF com IA.
   Pela versão 2.3, o arquivo também traz empresa, centro de custo, departamento e turno de cada pessoa: esses dados
   entram já na carga ou só na etapa seguinte? *(pauta 24 e 35)*
5. **Como cada pessoa recebe o acesso?** Quem cria o login da Meire, como a senha chega até ela, quem ajuda quem
   esquecer a senha? E o login do colaborador fica ligado ao cadastro dele? *(pauta 15 e 16)*
6. **eSocial:** com que valor do cadastro se compara o salário do eSocial, e quem pode ver salários? E o que liga um
   arquivo do eSocial a um colaborador: a matrícula, a matrícula com a empresa ou o CPF? *(P-28, P-48 e pauta 2)*

**Também na pauta (menos urgentes):**
7. A unidade é obrigatória? *(pauta 3)*
8. Guardamos o CPF? *(pauta 4)*
9. O nome entra no cadastro? *(pauta 6)*
10. Responsável LGPD e ferramenta antes de qualquer dado real. *(pauta 10)*
11. Quais outros cadastros o RH mantém, além de feriados, tipos de efeito e etiquetas de regime. *(pauta 7)*
12. Como tratar desligamento e readmissão. *(pauta 5)*
13. Quem é o primeiro aprovador (o gestor do centro de custo ou o superior imediato) e se delegação e procuração são a
    mesma coisa. *(pauta 36 e 37)*

**Já funcionam do jeito recomendado (só confirmar):** quem baixa planilhas, quem vê o histórico, quem administra
acessos e os perfis oficiais *(pauta 11 a 14, 17 a 20, 23)*.
