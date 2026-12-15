# Roteiro — subida da 1.3.0 (Ondas 2 e 3) no CT101

> **Rascunho de 14/12/2026. NÃO EXECUTAR.** Nada sobe no CT101 sem ordem do Bruno, e nada é mergeado sem "Pode mergear".
> Procedimento do servidor: `docs/homologacao/publicacao-lustoza.md` (branch `deploy/servidor-lustoza`): `backup.sh`,
> `instalar.sh` (roda **só** `prisma migrate deploy`), `restaurar.sh`. Nenhum passo mexe no banco por fora da migração e da tela.

> ## ⚠ AVISO
> **O GESTOR DEIXA DE VER O SALÁRIO DA EQUIPE ATÉ SER INCLUÍDO EM "VISUALIZA SALÁRIO".**
> A migração desta versão tira "Salário da minha equipe × ver" do grupo GESTOR (AG-6, Tadeu 16/11 e 10/12). Logo depois da
> subida, nenhum gestor vê salário. Cada gestor que deve ver precisa ser incluído no grupo "Visualiza salário" pela tela Grupos,
> com pedido e aprovação de outra pessoa (acesso sensível). Combinar com os gestores do piloto **antes** da subida.

## O que a migração `20261214090000_grupos_tadeu_10_12` faz

Num banco que já tem os grupos oficiais (o CT101). Num banco novo, não faz nada.

- Cria os grupos **sem membros**:
  - "Visualiza salário" (`VISUALIZA_SALARIO`): Salário da minha equipe × ver. O alcance (P-153) está [A CONFIRMAR COM O TADEU].
  - "Segurança" (`SEGURANCA`): Presentes agora × ver e exportar.
  - "Gestão de pessoas — Tadeu e AAV" (`GESTAO_PESSOAS`): Ponto × ver, Férias e ausências × ver, Presentes agora × ver e
    exportar.
- Dá as permissões novas aos grupos que já existem:
  - RH e DP: "Ponto e ocorrências (todos os colaboradores)" × ver, "Férias e ausências" × ver, "Ver CID e anexo do atestado" × ver ([A CONFIRMAR COM O TADEU]),
    Presentes agora × ver e exportar, e Dispensa de registro de ponto × editar.
  - GESTOR: "Ponto e ocorrências da minha equipe" × ver, "Férias e ausências da minha equipe" × ver.
- Tira "Salário da minha equipe × ver" do GESTOR (o aviso acima).
- Se já existir um grupo com o mesmo código ou nome (criado pela tela), a migração não cria outro e não falha. O passo 4
  confere isso.
- Pessoas nunca entram nos grupos pela migração. A mudança fica registrada na tabela de migrações (`_prisma_migrations`), não
  na trilha F37: anotar a subida na seção 11 da publicação. Testes: MIG-TC-001 e MIG-TC-002, em MySQL 8.4, com dados
  fictícios.

## Pré-requisitos

1. "Pode mergear" do Bruno para as branches da 1.3.0, nesta ordem: `feature/onda2-ferias-ponto` e depois
   `feature/onda3-presenca-painel`. Os 3 commits da `fix/gestor-sem-salario-equipe` já estão na Onda 3 (cherry-pick); a fix
   pode entrar antes ou ser fechada, sem conflito de conteúdo.
2. Tag `checkpoint/1.3.0` e pacote montado na branch de deploy.
3. **Lista de quem entra em cada grupo, decidida antes da subida, sem nomes no Git nem no chat:**
   - Visualiza salário: os gestores do piloto que devem ver o salário da equipe.
   - Gestão de pessoas: Tadeu e AAV.
   - Segurança: quem o Tadeu indicar.
4. Quem pede e quem aprova cada inclusão: o ADMIN pede; outra pessoa aprova (D51). O "Visualiza salário" passa pela etapa de
   acesso sensível.

## Passos

1. **Cópia antes:** `ssh peopleflow-hmg 'sudo /opt/peopleflow/backup.sh antes-1.3.0'`, depois
   `.\deploy\servidor\baixar-backups.ps1` (o sha256 é conferido). Anotar o nome da cópia: é o ponto de volta.
2. **Avisar os gestores do piloto** (o aviso acima) e conferir que ninguém está usando o sistema.
3. **Instalar:** `sudo /opt/peopleflow/instalar.sh <pacote 1.3.0>`.
   - **Verificação:** o log do `migrate deploy` lista as migrações das Ondas 2 e 3, até `20261214090000_grupos_tadeu_10_12`;
     `/health/live` responde 200; a faixa mostra a 1.3.0.
4. **Conferir pela tela Grupos** (login ADMIN):
   - os 3 grupos novos aparecem com o tipo **"Decisão do Tadeu, 10/12"** e **0 pessoas**;
   - o GESTOR **sem** "Salário da minha equipe";
   - a DIRETORIA como era (sem ponto, ausências nem "Presentes agora").
   - Se algum dos 3 grupos não apareceu (já havia um com o mesmo nome), **parar** e avisar o Bruno.
5. **Incluir as pessoas pela tela Grupos**, uma inclusão por pedido, cada uma aprovada por outra pessoa.
   - **Verificação:** um gestor incluído em "Visualiza salário" volta a ver o salário da equipe (e só dela); um gestor ainda
     não incluído não vê.
6. **Cópia depois:** `backup.sh depois-1.3.0` e `baixar-backups.ps1`.
7. Anotar na seção 11 da publicação: hora, versão, cópias antes e depois, e quantas inclusões foram pedidas e aprovadas (só
   totais).

## Voltar atrás

- **Só a aplicação** (o padrão): instalar o pacote anterior. As tabelas e os grupos novos ficam no banco, sem uso. **O GESTOR
  continua sem "Salário da minha equipe"**: a versão anterior não devolve a permissão. Se for preciso, concedê-la de novo ao
  GESTOR pela tela Grupos, com pedido e aprovação.
- **Aplicação e banco** (só com ordem do Bruno): restaurar a cópia do passo 1, como na seção 4 da publicação. Tudo o que foi
  lançado depois dela se perde.
