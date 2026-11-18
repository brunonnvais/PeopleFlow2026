# Branches remotas — relatório (18/11/2026)

Só relatório: nada foi apagado. "Já está em develop" = o último commit da branch já faz parte da develop. PR aberto: nenhum PR existia no GitHub em 18/11 (sem refs/pull). Total: 121 branches (120 do levantamento + a feature/finalidade-controladoria, criada em 18/11).

## Fora da develop (24)

| Branch | Último commit | Já está em develop | PR aberto | Sugestão | Por quê |
|---|---|---|---|---|---|
| `1.1-login-trilha` | 2026-11-10 | não | não | apagar | Conteúdo já na develop por outra branch (mesmos patches); só o histórico difere |
| `1.1-sec2` | 2026-11-04 | não | não | apagar | Substituída pela 1.1-sec2-v2, já na develop |
| `1.1-sec2-bibliotecas` | 2026-11-04 | não | não | apagar | Mesma coisa da 1.1-sec2; substituída pela 1.1-sec2-v2 |
| `1.2.1-tela-custo` | 2026-11-12 | não | não | apagar | Mesmo patch entrou pela 1.2.1-tela-custo-sobre-main |
| `docs/guia-pacote-homolog` | 2026-10-28 | não | não | apagar | Patches já na develop (via guia-pacote-homolog-2 e posteriores) |
| `docs/guia-pacote-homolog-2` | 2026-10-29 | não | não | apagar | Patches já na develop |
| `docs/plano-carga-vertice` | 2026-11-04 | não | não | apagar | Conteúdo idêntico ao da develop |
| `docs/ponto-d28-afd-aej` | 2026-11-04 | não | não | ver com o Bruno | 1 commit só aqui (pergunta P-150a ao Fabiano, 04/11); o texto do ponto D28 evoluiu nas branches seguintes |
| `docs/ponto-validacao-04-11` | 2026-11-04 | não | não | ver com o Bruno | Validação de 04/11 do ponto D28 e PDF que a develop não tem; superada pela ponto-validacao-06-11? |
| `docs/ponto-validacao-06-11` | 2026-11-09 | não | não | ver com o Bruno | 10 commits só aqui: revisão final do documento D28 para o Tadeu (09/11), Word e PDF |
| `docs/roteiro-meire-ajustes` | 2026-11-04 | não | não | apagar | Roteiro do teste de 04/11 (já feito); duplicada pela -v2 |
| `docs/roteiro-meire-ajustes-v2` | 2026-11-06 | não | não | ver com o Bruno | Roteiro do teste de 04/11, já feito; só registro histórico |
| `docs/roteiro-meire-ficticio` | 2026-10-27 | não | não | ver com o Bruno | Correções do ensaio do kit fictício (27/10); o 8443 é só dado real desde 28/10 |
| `docs/roteiros-menu-agrupado` | 2026-11-16 | não | não | ver com o Bruno | 7 commits só aqui: roteiros de 09/11, plano B e troca de nomes por papéis em textos da especificação |
| `docs/termo-aceite-onda1` | 2026-11-04 | não | não | apagar | Conteúdo idêntico ao da develop |
| `docs/vertice-o-que-o-peopleflow-espera` | 2026-11-05 | não | não | ver com o Bruno | Resumo para a Alessandra (Vértice), .md e .docx, que a develop não tem |
| `ensaio/ui-login-sobre-122` | 2026-11-13 | não | não | apagar | Ensaio; o login novo entrou pela ui-login-v2 (patches já na develop) |
| `feature/decisao-salario-esocial` | 2026-11-17 | não | não | manter | Decisão AI e plano do salário pelo eSocial (16–17/11); falta PR |
| `feature/finalidade-controladoria` | 2026-11-18 | não | não | manter | AA-18a: texto da finalidade e da tela de custo; espera a confirmação do Tadeu e o "Pode mergear" |
| `feature/decisoes-tadeu-16-11` | 2026-11-17 | não | não | manter | Decisões AG, AH e AJ (16–18/11); falta PR |
| `feature/guias-piloto` | 2026-11-17 | não | não | manter | Guias do piloto e da Controladoria; falta PR |
| `fix/e2e-limpa-trilha` | 2026-11-16 | não | não | manter | Correção do E2E (trilha acumulada); falta PR |
| `fix/gestor-sem-salario-equipe` | 2026-11-16 | não | não | manter | AG-6: GESTOR sem salário da equipe; falta PR |
| `fix/texto-rescisao` | 2026-11-16 | não | não | manter | Texto da rescisão (Meire, 16/11); falta PR |

## Já na develop (97)

| Branch | Último commit | Já está em develop | PR aberto | Sugestão |
|---|---|---|---|---|
| `feature/m0-b0-headless` | 2026-10-07 | sim | não | apagar |
| `feature/f10-identidade` | 2026-10-08 | sim | não | apagar |
| `feature/m0-a2-house-standard` | 2026-10-08 | sim | não | apagar |
| `feature/m0-a3-login` | 2026-10-08 | sim | não | apagar |
| `feature/m0-f38-grid` | 2026-10-08 | sim | não | apagar |
| `docs/m0-notas-pos-f39` | 2026-10-09 | sim | não | apagar |
| `feature/m0-f35-perfis` | 2026-10-09 | sim | não | apagar |
| `feature/m0-f37-historico` | 2026-10-09 | sim | não | apagar |
| `feature/m0-f39-cadastro` | 2026-10-09 | sim | não | apagar |
| `docs/manutencao-pauta-decisoes` | 2026-10-13 | sim | não | apagar |
| `docs/resumo-para-tadeu` | 2026-10-13 | sim | não | apagar |
| `feature/m0-f40-previa` | 2026-10-13 | sim | não | apagar |
| `feature/m0-f41-leitura` | 2026-10-13 | sim | não | apagar |
| `docs/rebaseline-v2.4` | 2026-10-14 | sim | não | apagar |
| `docs/estimativa-numeros` | 2026-10-15 | sim | não | apagar |
| `feature/m0-b1-aprovacoes` | 2026-10-15 | sim | não | apagar |
| `feature/m0-b2-cadastro-campos-folha` | 2026-10-15 | sim | não | apagar |
| `feature/m0-b5-usuarios` | 2026-10-15 | sim | não | apagar |
| `feature/m0-b6-grupos` | 2026-10-15 | sim | não | apagar |
| `docs/reuniao-2026-10-16` | 2026-10-16 | sim | não | apagar |
| `docs/roteiro-senha-admin` | 2026-10-16 | sim | não | apagar |
| `feature/m0-b10-homologacao` | 2026-10-16 | sim | não | apagar |
| `feature/m0-b3b4-carga-excel` | 2026-10-16 | sim | não | apagar |
| `feature/m0-b7-lgpd` | 2026-10-16 | sim | não | apagar |
| `feature/m0-b8b9-esocial` | 2026-10-16 | sim | não | apagar |
| `fix/menu-fecha-na-carga` | 2026-10-16 | sim | não | apagar |
| `chore/dev-db-restart` | 2026-10-17 | sim | não | apagar |
| `feature/1.1-a-centros-de-custo` | 2026-10-17 | sim | não | apagar |
| `feature/1.1-b-cadastros-rh` | 2026-10-17 | sim | não | apagar |
| `feature/1.1-c-gestor-centro-custo` | 2026-10-18 | sim | não | apagar |
| `feature/1.1-d-organograma` | 2026-10-18 | sim | não | apagar |
| `docs/de-para-centros-de-custo` | 2026-10-19 | sim | não | apagar |
| `docs/decisoes-tadeu-19-10` | 2026-10-19 | sim | não | apagar |
| `docs/retorno-meire-19-10` | 2026-10-19 | sim | não | apagar |
| `docs/roteiros-testes-e-estimativa-23-10` | 2026-10-19 | sim | não | apagar |
| `feature/1.1-a1-cadastro-rh` | 2026-10-19 | sim | não | apagar |
| `feature/1.1-a5a6-embaralhamento-salario` | 2026-10-19 | sim | não | apagar |
| `feature/1.1-ajustes-04-11` | 2026-10-19 | sim | não | apagar |
| `feature/1.1-f8-cargos` | 2026-10-19 | sim | não | apagar |
| `fix/1.1-f8-aprovacao-salario` | 2026-10-19 | sim | não | apagar |
| `feature/1.1-a10-de-para` | 2026-10-20 | sim | não | apagar |
| `feature/1.1-a13-cargos-alterdata` | 2026-10-20 | sim | não | apagar |
| `feature/1.1-a14-empresas-inscricao` | 2026-10-20 | sim | não | apagar |
| `feature/1.1-a15-cnpj-alfanumerico` | 2026-10-20 | sim | não | apagar |
| `feature/1.1-a7-email` | 2026-10-20 | sim | não | apagar |
| `feature/1.1-a8-reenviar-email` | 2026-10-20 | sim | não | apagar |
| `feature/1.1-a9-pendencias` | 2026-10-20 | sim | não | apagar |
| `feature/1.1-s1-salario-alcances` | 2026-10-20 | sim | não | apagar |
| `feature/1.1-c1c2-organograma` | 2026-10-21 | sim | não | apagar |
| `feature/1.1-c4-central` | 2026-10-21 | sim | não | apagar |
| `feature/1.1-a11-pacote-ti` | 2026-10-22 | sim | não | apagar |
| `feature/1.1-c4-emenda` | 2026-10-22 | sim | não | apagar |
| `feature/1.1-b2-vertice` | 2026-10-23 | sim | não | apagar |
| `feature/1.1-c4-procuracao` | 2026-10-26 | sim | não | apagar |
| `feature/1.1-c4-matriz` | 2026-10-27 | sim | não | apagar |
| `feat/1.1-e-dado-real-homolog` | 2026-10-28 | sim | não | apagar |
| `feat/1.1-f1-aguardando` | 2026-10-28 | sim | não | apagar |
| `feat/1.1-t-tema-claro` | 2026-10-28 | sim | não | apagar |
| `docs/p-140-transferencia` | 2026-10-29 | sim | não | apagar |
| `docs/roteiro-meire-04-11` | 2026-10-29 | sim | não | apagar |
| `feat/1.1-f2-prestadora` | 2026-10-29 | sim | não | apagar |
| `feat/1.1-g-esocial-1000` | 2026-10-29 | sim | não | apagar |
| `feat/1.1-g2-esocial-varios-zips` | 2026-10-29 | sim | não | apagar |
| `docs/guia-pacote-homolog-3` | 2026-10-30 | sim | não | apagar |
| `docs/lgpd-ad3-aviso-descarte` | 2026-10-30 | sim | não | apagar |
| `docs/lgpd-quem-ve-checagem` | 2026-10-30 | sim | não | apagar |
| `docs/carga-vertice` | 2026-11-04 | sim | não | apagar |
| `docs/ponto-d28` | 2026-11-04 | sim | não | apagar |
| `docs/roteiro-09-11` | 2026-11-04 | sim | não | apagar |
| `docs/roteiro-ivonilda-06-11` | 2026-11-04 | sim | não | apagar |
| `docs/termo-aceite-onda1-main` | 2026-11-04 | sim | não | apagar |
| `feat/menu-agrupado` | 2026-11-04 | sim | não | apagar |
| `sec/e-sec-2-minimatch` | 2026-11-04 | sim | não | apagar |
| `1.1-ajustes-rh` | 2026-11-10 | sim | não | apagar (tem worktree local: wt-ajustes-rh) |
| `1.1-olho-senha` | 2026-11-10 | sim | não | apagar (tem worktree local: wt-olho) |
| `1.1-sec2-v2` | 2026-11-10 | sim | não | apagar (tem worktree local: PeopleFlow-v21) |
| `1.1-vertice-chave` | 2026-11-10 | sim | não | apagar (tem worktree local: wt-vertice-chave) |
| `docs/registro-vertice-8443` | 2026-11-10 | sim | não | apagar (tem worktree local: wt-registro) |
| `1.1-backup-duplicado` | 2026-11-11 | sim | não | apagar (tem worktree local: wt-backup-duplicado) |
| `1.1-carga-cc` | 2026-11-11 | sim | não | apagar (tem worktree local: wt-carga-cc) |
| `1.1-chave-cofre` | 2026-11-11 | sim | não | apagar (tem worktree local: wt-chave-cofre) |
| `1.1-mascara-salario` | 2026-11-11 | sim | não | apagar (tem worktree local: wt-mascara-salario) |
| `1.1-ajustes-visualizacao` | 2026-11-12 | sim | não | apagar (tem worktree local: wt-ajustes-visualizacao) |
| `1.2-esocial-custo` | 2026-11-12 | sim | não | apagar (tem worktree local: wt-esocial-custo) |
| `1.2.2-backup` | 2026-11-13 | sim | não | apagar (tem worktree local: wt-backup) |
| `1.2.2-certificado` | 2026-11-13 | sim | não | apagar (tem worktree local: wt-certificado) |
| `1.2.2-esec` | 2026-11-13 | sim | não | apagar (tem worktree local: wt-esec) |
| `1.2.2-login-limites` | 2026-11-13 | sim | não | apagar (tem worktree local: wt-login-limites) |
| `1.2.2-matricula-repetida` | 2026-11-13 | sim | não | apagar (tem worktree local: wt-matricula-repetida) |
| `1.2.2-zeros-carga` | 2026-11-13 | sim | não | apagar (tem worktree local: wt-zeros-carga) |
| `ui-login-escuro` | 2026-11-13 | sim | não | apagar (tem worktree local: wt-ui-login-escuro) |
| `ui-login-v2` | 2026-11-13 | sim | não | apagar (tem worktree local: wt-ui-login) |
| `develop` | 2026-11-16 | sim | não | manter (principal) |
| `feature/fluxo-regra-sem-protecao` | 2026-11-16 | sim | não | apagar (tem worktree local: wt-fluxo) |
| `feature/tela-custo-prototipo` | 2026-11-16 | sim | não | apagar |
| `feature/ui-login-ajustes` | 2026-11-16 | sim | não | apagar |
| `main` | 2026-11-16 | sim | não | manter (principal) |
