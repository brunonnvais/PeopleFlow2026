# PeopleFlow — Roteiro de subida da homologação (b10)

> **1.1-A11 (22/10/2026):** para o TI, este roteiro foi substituído pelo **pacote Docker** e pelo **Guia de instalação para o TI**
> (`docs/homologacao/Guia-de-instalacao-PeopleFlow-TI.docx`; plano em `docs/planos/1.1-a11-pacote-ti.md`). Continua valendo como
> referência das regras (dado real, LGPD, acessos) e dos passos que são nossos.
>
> **1.2.2 (13/11/2026, revisão técnica de 07/11, item 2.8): caminho antigo aposentado.** `deploy/homologacao/` (PM2, Nginx, proxy local) e `scripts/homolog-backup.js` saíram do repositório. Os comandos com eles nesta seção não existem mais e ficam só como histórico. A homologação é o pacote Docker do TI (`deploy/pacote-ti`); a cópia de segurança é a do pacote (`deploy/pacote-ti/backup/copia-seguranca.sh`, seção 7).

*Versão para revisão do Bruno · 16/10/2026.* **Ninguém além do Bruno acessa a homologação antes desta revisão.** O
roteiro vale para a máquina ou o servidor que o TI entregar (Windows; se for Linux, os passos são os mesmos, com os
comandos equivalentes indicados). Arquivos de apoio em `deploy/homologacao/` e `scripts/`.

> **Regras que valem do primeiro ao último dia**
> 1. **Nenhum usuário fictício** na homologação e **nenhuma senha de desenvolvimento** reaproveitada. A senha dos
>    usuários fictícios de desenvolvimento apareceu em chat em 15/10: foi tratada como exposta e **trocada no dev em
>    16/10** (seção 2.6).
> 2. **Dado real só depois do passo LGPD da seção 5** (registro completo **dentro da homologação**, confirmado pelo
>    Tadeu, com data e responsável) **e** da cópia de segurança com restauração testada (seção 7). Até lá, o sistema
>    recusa sozinho a origem com dado real.
> 3. **Só as pessoas da seção 6 acessam.** Qualquer outra, só por pedido aprovado.
> 4. Nenhum segredo (senha, chave, `.env`) vai para Git, e-mail, chat, print ou relatório.

## 0. O que depende do TI (e até quando)

| # | O que o TI entrega | Precisa chegar até | Para quê | Se atrasar |
|---|---|---|---|---|
| T1 | **Máquina ou servidor** dedicado, ligado 24 h nos dias de teste: Windows 10/11 Pro ou Server, 4 núcleos, 8 GB de RAM, 40 GB livres, **sem suspensão automática** | **27/10** | Rodar a homologação (rodar dados reais no computador do Bruno não é recomendado) | Teste de 04/11 com dados fictícios na máquina do Bruno (Especificação Funcional v2.4, `PeopleFlow_Especificacao_Funcional_v2.4.pdf`, Seção 11) |
| T2 | **Nome fixo na rede interna** (ex.: `peopleflow-homolog`) e **IP fixo** | 27/10 | Endereço dos testadores e do certificado | Idem |
| T3 | **Certificado HTTPS** para esse nome (da autoridade interna da empresa, preferível) **ou** autorização para usar o mkcert, com a raiz instalada pelo TI nas máquinas dos testadores (seção 3.4) | 27/10 | Conexão segura; o login exige HTTPS | Idem |
| T4 | **Regra de firewall**: entrada **só na TCP 8443**, só da rede interna (perfil de domínio/privado). Nada para 5090 nem 3311 | 27/10 | Só o proxy HTTPS fica visível na rede | Idem |
| T5 | **Instalação**: Docker Desktop (ou MySQL 8.4 como serviço), Node.js 24 LTS, Git, Nginx para Windows e PM2 (`npm i -g pm2`); **conta de serviço** para rodar o PM2 | 27/10 | Executar o sistema | Idem |
| T6 | **Destino da cópia de segurança** (pasta de rede ou sistema de backup da casa), com guarda de 14 dias | 27/10 | Cópia diária cifrada | **Sem dado real** enquanto não houver cópia e restauração testada |
| T7 | **Serviço de e-mail** (D53): servidor SMTP (ou API da casa), porta, usuário técnico, remetente (ex.: `peopleflow@...`) e se exige TLS (**com cifra: TLS ou STARTTLS**; relay sem cifra exige decisão, V-7; certificado da autoridade interna: V-6) | **29/10** | Senha provisória, "esqueci a senha" e criação dos logins de quem testa | Sem e-mail, criar usuário responde 503: **só as duas pessoas iniciais (Tadeu e Antonio Augusto) entram**. O adaptador de envio é feito quando o TI disser o tipo de serviço |
| T8 | Como o código chega à máquina: **remoto Git da casa** (Azure DevOps, GitHub da empresa) **ou** cópia por arquivo (`git bundle`) | 27/10 | Atualizar a versão de forma rastreável | Cópia por arquivo |
| T9 | **Quem administra a máquina** (console, RDP/SSH): nomes, para o registro da seção 11 | 27/10 | Saber quem pode ver o banco e o `.env` | Bruno não sobe a homologação sem essa lista |

## 1. Preparar a pasta e o código (na tag aprovada)
1. Criar `C:\peopleflow-homolog\` com as subpastas `app`, `certificados`, `logs` e `segredos`.
   - `segredos` guarda só as senhas provisórias das duas pessoas iniciais, por pouco tempo (seção 4).
   - Ela recebe a mesma proteção do `.env` (seção 2.3).
2. Trazer o código **na tag aprovada** (ex.: `checkpoint/m0-b10-homologacao-approved`). Nunca a partir de uma branch.
   - Sem remoto: na máquina do Bruno, `git bundle create peopleflow.bundle --all`; na homologação,
     `git clone peopleflow.bundle C:\peopleflow-homolog\app`.
   - Depois: `git checkout checkpoint/m0-b10-homologacao-approved`.
3. `npm ci`, depois `npx prisma generate`.

## 2. Segredos e banco
1. Copiar `deploy/homologacao/env.homologacao.example` para `C:\peopleflow-homolog\app\.env`. O `.env` está no
   `.gitignore` e **nunca** é versionado; o modelo só tem nomes.
2. Preencher **na máquina**, sem colar em lugar nenhum. **Todos os valores são novos e diferentes dos de
   desenvolvimento**:
   - `PF_PUBLIC_ORIGIN=https://<nome-da-maquina>:8443` (obrigatório e em `https`; sem ele o servidor não sobe);
   - `PF_DB_USER`, `PF_DB_PASSWORD`, `MYSQL_ROOT_PASSWORD`;
   - `PF_JWT_SECRET` (48 bytes);
   - `PF_BACKUP_KEY` (32 bytes). **Uma cópia dessa chave fica com o TI, fora da máquina** (cofre de senhas da casa):
     sem ela, nenhuma cópia de segurança pode ser restaurada.
   - `PF_SCRAMBLE_KEY` (1.1-A5, P-112, variante A): gerada **pelo TI** no próprio servidor, com o comando do modelo,
     antes da primeira carga real. ~~Não guardar cópia em lugar nenhum (nem no cofre)~~ — **mudou com a AA-17 (Bruno,
     11/11):** a chave passa a ser **guardada no cofre do TI**, com o TI como responsável (ver o item 1.1-mascara-salario
     abaixo). Na 1.1-A5 (CPF e salário embaralhados), sem a chave ninguém voltava ao CPF ou ao salário reais. Sem a chave, a homologação recusa a carga e a checagem do eSocial com dado real ("Dados reais só
     entram embaralhados nos testes (P-112)…").
   - **1.1-E (AA-2, 28/10):** a homologação passou a usar **dado real sem embaralhamento** (decisão do Tadeu). No `.env`
     do servidor, `PF_EMBARALHAR_DADO_REAL=nao` (trocar a versão do pacote não muda um `.env` já instalado: a linha precisa
     ser acrescentada à mão). Com `nao`, a `PF_SCRAMBLE_KEY` não é usada. **Nunca trocar essa configuração com dados já
     carregados:** o CPF guardado e o do XML do eSocial deixam de casar. No 8443, a troca para `nao` acontece só depois de
     restaurar a cópia da manhã de 04/11 (kit apagado) e antes da carga real.
   - **1.1-mascara-salario (AA-17, 10/11):** com `PF_MASCARAR_SALARIO=sim` no `.env`, a carga troca o salário pelo valor
     mascarado na leitura (CPF e nome reais). Exige `PF_EMBARALHAR_DADO_REAL=nao` e a chave do embaralhamento
     (`docker compose run --rm gerar-chave`); sem ela, o servidor não sobe. **Não apagar a chave enquanto a máscara estiver
     ligada.** **Cópia no cofre do TI (AA-17, Bruno, 11/11; responsável: o TI):** a chave fica no volume interno
     `segredos` (arquivo `scramble_key`) e uma cópia vai para o cofre de senhas da empresa, fora da máquina. Na AA-17 ela
     só calcula o salário mascarado a partir do CPF, e o salário real não sai dela. Com a cópia, um volume perdido é
     recriado com a mesma chave e os mesmos valores mascarados. Quem copia lê o arquivo na própria máquina
     (`docker compose run --rm gerar-chave cat /segredos/scramble_key`) e o leva direto para o cofre, sem chat, e-mail, print ou arquivo.
     No 8443 a chave já existia em 11/11. Plano `docs/planos/1.1-mascara-salario.md`.
   - **Chave do custo de pessoal (`PF_COST_KEY`, 1.2-esocial-custo):** cifra em repouso os valores individuais do custo de
     pessoal quando a máscara (AA-17) está desligada. Não vai no `.env`: o serviço `segredos` a gera sozinho na primeira
     subida da versão 1.2 (`docker compose up -d`), no volume interno `segredos` do projeto (`pf-homologacao_segredos`),
     **arquivo `/segredos/cost_key`**, e o app a recebe na subida. Sem ela, o sistema sobe, mas a importação do custo é
     recusada. **Cópia no cofre do TI (Bruno copia):** sem a chave, os valores cifrados não voltam (como a `backup_key`).
     Para copiar, mostrar o arquivo na própria máquina (`docker compose run --rm gerar-chave cat /segredos/cost_key`) e
     levar direto para o cofre, sem chat, e-mail, print ou arquivo. Nunca apagar nem trocar a chave com custo importado.
     Plano `docs/planos/1.2-esocial-custo.md`.
   - Gerar cada valor com o comando do próprio modelo. Não existe `PF_DEV_USERS_PASSWORD` na homologação.
   - **E-mail do TI (1.1-A7, T7, em 29/10):** `PF_SMTP_HOST`, `PF_SMTP_PORT`, `PF_SMTP_SECURITY` (`tls` ou `starttls`;
     `none` é recusado), `PF_SMTP_USER`/`PF_SMTP_PASSWORD` (se o TI exigir; os dois juntos) e `PF_SMTP_FROM`. É **só
     configuração**: reiniciar o servidor (`pm2 restart`). Configuração errada = o servidor não sobe e diz qual variável
     (nunca o valor da senha). Conferir: criar um usuário de teste do Bruno pela tela; aprovado, o e-mail chega e, em
     **Usuários › E-mails de acesso**, aparece "Entregue". Se ficar "Aguardando"/"Falhou", o motivo é o código do erro do
     SMTP (ex.: ESOCKET, EAUTH): conferir com o TI. O texto do e-mail sai do banco depois da entrega.
     Certificado do SMTP da autoridade interna: `NODE_EXTRA_CA_CERTS` com a raiz interna (V-6), nunca desligar a conferência.
     Se o TI só tiver relay sem cifra (porta 25), parar e falar com o Bruno (V-7).
3. **Proteger o `.env`** (o equivalente a permissão 600: só o dono lê e escreve):
   - Windows: `icacls .env /inheritance:r /grant:r "<conta-de-serviço>:(R,W)" "<Bruno>:(R,W)"`. Conferir com
     `icacls .env`: só essas duas contas podem aparecer.
   - Linux: `chmod 600 .env` e `chown <conta-de-serviço> .env`.
   - Aplicar o mesmo à pasta `segredos`.
4. Subir o banco: `docker compose -f deploy/homologacao/docker-compose.homolog.yml --env-file .env up -d`. A porta 3311
   só escuta em 127.0.0.1.
5. Migrações: `node --env-file=.env scripts/db-migrate.js`.
   - A trava recusa qualquer banco que não seja `pf_homolog`.
   - O servidor da homologação **se recusa a subir** se o `.env` apontar para o banco de desenvolvimento
     ("ABORTADO: homologação exige o banco pf_homolog").
   - O desenvolvimento e os testes, por sua vez, recusam `pf_homolog`.
6. **Senha de desenvolvimento exposta (feito em 16/10, registrado aqui):**
   - a senha dos usuários fictícios do dev foi trocada no `.env` de desenvolvimento por um valor novo, aleatório e não
     exibido;
   - os 6 usuários fictícios de dev foram atualizados (`npm run db:seed:dev`);
   - na homologação ela **não existe**: o `scripts/dev-seed.js` só roda em desenvolvimento e recusa a homologação.

## 3. Aplicação (PM2) e proxy HTTPS (Nginx)

> **1.2.2 (13/11/2026, revisão técnica de 07/11, item 2.8): caminho antigo aposentado.** `deploy/homologacao/` (PM2, Nginx, proxy local) e `scripts/homolog-backup.js` saíram do repositório. Os comandos com eles nesta seção não existem mais e ficam só como histórico. A homologação é o pacote Docker do TI (`deploy/pacote-ti`); a cópia de segurança é a do pacote (`deploy/pacote-ti/backup/copia-seguranca.sh`, seção 7).
1. `pm2 start deploy/homologacao/ecosystem.config.cjs`, depois `pm2 save` (com a conta de serviço).
   - O processo **só sobe numa tag `checkpoint/...-approved`**.
   - A versão aparece na faixa.
   - O Node escuta só em 127.0.0.1:5090.
2. Copiar `deploy/homologacao/nginx-peopleflow-homolog.conf` para a configuração do Nginx, trocando o nome da máquina e
   os caminhos do certificado (T3). Iniciar o Nginx.
3. Firewall (T4): conferir que a única regra de entrada nova é a TCP 8443.
4. **Se o certificado for do mkcert** (só se o TI não tiver autoridade interna):
   1. Na máquina da homologação, `mkcert -install` e `mkcert -cert-file certificados\homolog.pem -key-file
      certificados\homolog-key.pem <nome-da-maquina>`. A raiz é **própria desta máquina**; não é a da máquina do
      Bruno.
   2. `mkcert -CAROOT` mostra a pasta da raiz. Dela, **só o `rootCA.pem`** (certificado público) sai da máquina.
      **O `rootCA-key.pem` nunca sai da máquina** e fica com a mesma proteção do `.env`: quem tem essa chave consegue
      falsificar certificados que as máquinas dos testadores aceitariam.
   3. O TI instala o `rootCA.pem` **nas máquinas da Meire e da Ivonilda** (e nas das demais pessoas da seção 6) em
      "Autoridades de Certificação Raiz Confiáveis" do computador:
      - por GPO (Configuração do Computador → Políticas → Configurações do Windows → Configurações de Segurança →
        Políticas de Chave Pública), ou
      - na máquina, como administrador: `certutil -addstore -f Root rootCA.pem`.
      Chrome e Edge usam esse repositório; nada a fazer no navegador.
   4. O `rootCA.pem` vai ao TI por pasta interna ou pendrive, nunca por e-mail externo ou chat. Mesmo sendo público,
      isso evita que alguém troque o arquivo no caminho.
   5. Ao fim da homologação, o TI remove a raiz dessas máquinas (seção 10).

## 4. Pessoas iniciais (comando no servidor)
Sem e-mail, sem administrador e sem Diretoria, ninguém poderia criar nem aprovar o primeiro acesso (entrar em grupo com
salário é acesso sensível e a Diretoria aprova, P-143). Por isso **duas pessoas** são criadas **por comando, na máquina, numa
só execução**, já ativas e sem a fila. É a **única exceção à dupla checagem**, e fica na trilha como "comando de
inicialização no servidor". Os e-mails corporativos estão na **pasta de entrada** (não nos documentos).

```
node --env-file=.env scripts/criar-primeiro-admin.js ^
  --email <e-mail do Antonio Tadeu> --grupos ADMIN,GESTOR_AREA --arquivo C:\peopleflow-homolog\segredos\senha-tadeu.txt ^
  --email <e-mail do Antonio Augusto> --grupos DIRETORIA --arquivo C:\peopleflow-homolog\segredos\senha-antonio-augusto.txt
```

- **Decisões:** T-02 (Tadeu, 19/10) — o administrador do sistema é o **Antonio Tadeu**, também titular do Gestor de área
  (S7); P-143 (Bruno, 20/10) — o **Antonio Augusto** (Diretoria, dono da empresa) é criado junto e **aprova os demais acessos**, criados pela
  tela Usuários com o e-mail. **Correção AA-9 (Bruno, 28/10).** O gestor da área piloto (a definir pela Ivonilda, D48) é
  criado pela tela no grupo **GESTOR**.
- Cria os grupos oficiais, se ainda não existirem.
- Cada pessoa tem o **próprio arquivo** de senha provisória; uma das duas precisa estar no grupo ADMIN.
- Os arquivos são criados **antes** de gravar no banco: se um já existir ou a pasta não aceitar, nada é criado. No Windows, a proteção do arquivo é a **permissão da pasta `segredos`** (seção 2), não o modo do arquivo.
- A senha provisória:
  - é gerada aleatoriamente e vale 24 h;
  - **não aparece na tela**: vai só para o arquivo, criado com acesso restrito e sem sobrescrever outro;
  - o sistema **exige a troca no primeiro acesso**.
- **Provisória vencida antes do 1º acesso (U-5, Bruno 20/10):** o mesmo comando renova a senha provisória de **uma** das duas
  pessoas, só se ela **ainda não fez o 1º acesso**: `node --env-file=.env scripts/criar-primeiro-admin.js --renovar <e-mail> --arquivo C:\peopleflow-homolog\segredos\senha-<nome>-2.txt`.
  Vai uma provisória nova (24 h) num **arquivo novo** (o comando não sobrescreve outro); a anterior deixa de valer e uma
  sessão aberta com ela cai. Quem já tem senha definitiva é recusado (usa "Esqueci a senha"). Não cria usuário nem muda
  grupos; fica na trilha, sem a senha.
- **Recusa** se já houver administrador ativo (por isso as duas pessoas vêm na mesma execução). A partir daí, todo usuário
  é criado pela tela Usuários, com dupla checagem e e-mail, e quem entra em grupo com salário é aprovado pelo Antonio Augusto.
- **Cada pessoa (Tadeu e Antonio Augusto)** abre o **próprio** arquivo **localmente, na máquina**, faz o primeiro acesso e troca a
  senha, e o arquivo é **apagado** no mesmo dia. A senha não é entregue a ninguém, nem em mãos (T-05); quem opera a máquina não
  abre o arquivo.
- **Regra do Bruno (16/10/2026):** no servidor do TI, o admin da homologação recebe uma **senha provisória nova**, gerada
  por este comando no próprio servidor e trocada no primeiro acesso.
  - **Nenhuma senha usada na cópia local de QA é reaproveitada**, nem a provisória nem a escolhida depois.
  - O banco do servidor nasce vazio. Nunca é uma cópia ou restauração do banco da cópia local.

## 5. Passo LGPD dentro da homologação (antes de qualquer dado real)
O registro LGPD feito no desenvolvimento **não vale** aqui: a homologação nasce com "Registro incompleto". **Refazer
nela**, pela tela "LGPD", e registrar abaixo:

| Etapa | Responsável | Data | Feito |
|---|---|---|---|
| Base legal (art. 7º) de cada tratamento preenchida na homologação | Bruno | __/__/____ | [ ] |
| Retenção conferida na homologação (T-10): as **cargas ficam guardadas para sempre** (sem limpeza); o prazo do registro LGPD (padrão **180 dias**) vale só para os **relatórios da checagem do eSocial** (P-133) | Bruno | __/__/____ | [ ] |
| Base legal e retenção **confirmadas pelo Tadeu** (encarregado); a confirmação passa pela fila de aprovação e fica na trilha | Tadeu | __/__/____ | [ ] |
| A tela "LGPD" mostra "Registro completo" | Bruno | __/__/____ | [ ] |
| Cópia de segurança e restauração testadas (seção 7) | Bruno | __/__/____ | [ ] |
| Tadeu autoriza o primeiro dado real | Tadeu | __/__/____ | [ ] |
| Bruno aprova por escrito a primeira carga real | Bruno | __/__/____ | [ ] |
| `PF_EMBARALHAR_DADO_REAL=nao` no `.env` (1.1-E, AA-2: dado real sem embaralhar; substitui a `PF_SCRAMBLE_KEY` na homologação), com o banco sem cargas (kit apagado) | Bruno | __/__/____ | [ ] |
| **Empresas do grupo (1.1-A14):** as 6 empresas da folha cadastradas **pela tela** (Meire ou RH pede, outra pessoa aprova): 00001–00005 pelo CNPJ completo (M-05) e o 00006 pelo CPF do empregador (na pasta de entrada; nunca em documento) e o CAEPF, se houver (P-142). Nenhuma vem do seed | Meire ou RH | __/__/____ | [ ] |
| ~~Depois do teste: `PF_SCRAMBLE_KEY` apagada do `.env`~~ — não se aplica desde a 1.1-E (AA-2): sem embaralhamento, não há valor embaralhado a proteger | — | — | — |

Enquanto a linha "Registro completo" não estiver marcada, a importação com origem real é recusada com "Dados reais só
com o registro LGPD completo".

**Embaralhamento (1.1-A5, P-112, Q-T3):** na homologação, toda carga e toda checagem do eSocial com dado real troca o CPF
e o salário por valores fictícios na leitura, antes de guardar qualquer coisa. A mesma pessoa vira sempre o mesmo CPF
(a carga e o eSocial continuam casando). As telas mostram "CPF e salário embaralhados (P-112)". O nome e os demais campos
ficam como vieram. Depois do aceite, o real entra numa carga nova, em produção, sem embaralhar. Com a chave
configurada, **tudo** o que entra é embaralhado, mesmo um arquivo marcado como "dados fictícios".

**Não trocar a chave no meio do teste:** com outra chave, a mesma pessoa vira outro CPF; a carga seguinte não reconhece os
já cadastrados (viram colaboradores novos, duplicados) e o eSocial deixa de casar. Trocar a chave = recomeçar a
homologação com o banco limpo.

## 6. Quem acessa
**Lista fechada:**
- Meire;
- Ivonilda;
- Tadeu;
- Bruno;
- os gestores das áreas piloto (nomes: __________, preenchidos pelo Bruno antes do primeiro acesso).

**Qualquer outra pessoa** só entra por **pedido registrado e aprovado pelo Bruno** (confirmado pelo Bruno em
16/10/2026). O pedido diz quem é, por quê e até
quando, e entra na tabela abaixo antes da criação do usuário. A criação pela tela ainda passa pela dupla checagem do
sistema.

- **Até o e-mail do TI (T7):** só as duas pessoas iniciais (seção 4) entram. Criar usuário responde 503, de propósito.
- **Depois do e-mail:** o ADMIN cria os logins pela tela Usuários (dupla checagem). A senha provisória chega por e-mail
  e é trocada no primeiro acesso.
- **E-mail não chegou ou a provisória venceu (24 h):** depois que o e-mail do TI estiver ligado (A7/T7), o ADMIN abre o
  usuário em Usuários e clica em **Reenviar e-mail de acesso** (1.1-A8): vai uma provisória nova e a anterior deixa de valer.
  Só para quem ainda não fez o primeiro acesso; fica na trilha, sem a senha. **Antes do e-mail do TI o botão não aparece.**
- **Atenção (Tadeu e Antonio Augusto, antes do e-mail do TI):** a provisória do comando inicial (seção 4) vale 24 h e, sem o e-mail,
  não há reenvio pela tela. Se um deles perder o prazo, renovar pelo comando (`--renovar`, seção 4).
- Quem sai da lista é **inativado** no mesmo dia.
- **Salário (1.1-S1, Q-T4 e T-16), conferir na tela Grupos antes de 04/11:** "Salário — ver" (alcance total) marcado nos
  grupos **RH, DP, Diretoria e Administrador**; "Salário da minha equipe — ver" no **Gestor**; em nenhum outro.
  **P-86 (Tadeu, 20/10):** o **Gestor de área não tem** "CPF do colaborador — ver" (vê o CPF mascarado). Se o banco da homologação já tiver sido semeado antes da 1.1-A14, tirar a permissão do grupo Gestor de área pela tela Grupos (dupla checagem): o seed só vale para banco vazio. A Meire
  (DP) só aprova a carga com salário se o DP tiver "Salário — ver". Quem administra os grupos **não** dá essas permissões
  a um grupo do qual faz parte (nem se inclui nele): outra pessoa com acesso a Grupos faz a mudança.
- **Atenção (P-143):** como esses grupos agora têm salário, **criar usuário ou trocar pessoas** em RH, DP, Diretoria,
  Administrador ou Gestor é "acesso sensível" e vai para a **Diretoria** aprovar (regra S5/P-93), não mais para o RH. Quem
  pede não aprova: é preciso uma segunda pessoa na Diretoria (ou a decisão da P-143) antes de cadastrar os pilotos.
- **Ao atualizar para a versão da 1.1-S1:** pedidos de carga que já estavam pendentes nasceram sem a regra do salário
  (N-1); reprove-os e peça que a carga seja enviada de novo.

| Pessoa | Papel no teste | Grupos | Pedido/aprovação | Liberado em | Inativado em |
|---|---|---|---|---|---|
| Antonio Tadeu | Administrador e Gestor de área | ADMIN, GESTOR_AREA | Seção 4 (comando inicial) | __/__ | |
| Antonio Augusto | Diretoria, dono da empresa (aprova os acessos e o registro LGPD) | DIRETORIA | Seção 4 (comando inicial) | __/__ | |
| Gestor da área piloto (a definir pela Ivonilda, D48) | Gestor do CC da área piloto (a definir) | GESTOR | Tela Usuários; o Antonio Augusto aprova | __/__ | |
| Bruno | Responsável | | Tela Usuários; o Antonio Augusto aprova | __/__ | |
| Meire | Piloto DP | | | | |
| Ivonilda | Piloto RH | | | | |
| Tadeu | Encarregado LGPD | | | | |

## 7. Cópia de segurança cifrada e teste de restauração

> **Vale hoje (pacote do TI, 1.2.2):**
> - **Cópia:** diária às `PF_BACKUP_HORA`, AES-256 + **HMAC-SHA256** do arquivo cifrado (`<cópia>.hmac`, ao lado). Cópia
>   agora: `docker compose -p pf-homologacao run --rm copia-agora`.
> - **Conferir uma cópia** (sem decifrar e sem tocar no banco):
>   `docker compose -p pf-homologacao run --rm testar-restauracao conferir [/copias/<arquivo>]`.
>   - "CÓPIA CONFERIDA" = o arquivo é o que foi gravado.
>   - "CÓPIA RECUSADA" ou "SEM CONFERÊNCIA" = não restaurar.
> - **Teste de restauração:** `docker compose -p pf-homologacao run --rm testar-restauracao`. Confere o HMAC antes de
>   decifrar.
> - **Restauração do banco em uso** (com a equipe, como na AA-16): rodar o `conferir` antes. As cópias de **antes da
>   1.2.2** não têm `.hmac`; restaurar uma delas só com decisão registrada na seção 11.
> - **Monitoramento do TI**, na pasta das cópias:
>   - `ULTIMA-COPIA-OK.txt` traz a data, a hora e o nome da última cópia boa. Se tiver mais de 1 dia, a cópia parou;
>   - `ULTIMA-COPIA-FALHOU.txt` só existe enquanto a última tentativa falhou.
>
> **1.2.2 (13/11/2026, revisão técnica de 07/11, item 2.8): caminho antigo aposentado.** `deploy/homologacao/` (PM2, Nginx, proxy local) e `scripts/homolog-backup.js` saíram do repositório. Os comandos com eles nesta seção não existem mais e ficam só como histórico. A homologação é o pacote Docker do TI (`deploy/pacote-ti`); a cópia de segurança é a do pacote (`deploy/pacote-ti/backup/copia-seguranca.sh`, seção 7).
- **Diária**, pelo Agendador de Tarefas (conta de serviço):
  `node --env-file=.env scripts/homolog-backup.js backup --destino <T6>`.
  - Gera o dump do banco **cifrado** (AES-256-GCM, chave `PF_BACKUP_KEY`).
  - Na tela aparecem só os nomes das tabelas e as contagens.
  - A guarda de 14 dias é do destino do TI; o script não apaga cópias antigas.
- **Teste de restauração obrigatório antes do primeiro dado real** (e depois uma vez por mês):
  `node --env-file=.env scripts/homolog-backup.js conferir --arquivo <copia.pfbak>`.
  - Decifra a cópia e a restaura num banco **temporário** (`pf_homolog_restauracao`).
  - Compara a quantidade de linhas de cada tabela com o banco em uso e apaga o temporário.
  - Só vale como aprovado se terminar com "Restauração conferida: todas as tabelas com a mesma quantidade". Anotar a
    data na seção 5.
  - Com a chave errada ou o arquivo alterado, a cópia **não abre**: é o esperado.
- **Retenção LGPD** (T-10, P-133): roda sozinha ao iniciar e a cada 24 h e apaga **só os relatórios da checagem do eSocial** mais antigos que o prazo do registro LGPD (padrão 180 dias); as cargas não são apagadas.
  - Vai para a trilha **só a execução que apaga linhas**, com a contagem e nunca os dados.
  - A execução que não encontra nada para apagar não altera dado e fica só no log técnico: "LGPD: limpeza por
    retenção.", com os dias e a quantidade apagada.

**O que vai para a trilha** (F37: toda alteração de dado, com usuário, data e valores antes e depois):
- as duas pessoas iniciais criadas por comando (seção 4);
- tudo o que passa pela fila de aprovação: pedido, decisão e a alteração aplicada (usuários, grupos, colaboradores,
  carga inicial, registro LGPD, empresas, gestores);
- a **troca de senha** pela própria pessoa e a **redefinição pelo link**: quem, quando e que a senha mudou, **nunca a
  senha nem o hash**;
- a limpeza por retenção que apagou linhas;
- o acesso a dado restrito (CPF sem máscara, salário; P-105).

**O que não vai para a trilha** (não altera dado): subir ou reiniciar o servidor, retenção sem nada a apagar, login,
recusas (importação com origem real recusada, criar usuário com 503 sem e-mail, permissão negada) e erros. Isso fica
só no log técnico (`logs/`), sem dado pessoal.

**Contas do banco e permissões mínimas:**

| Conta | Usada por | Permissões | Por quê |
|---|---|---|---|
| `PF_DB_USER` (criada pelo `mysql-init/01-pf-homolog.sh`) | Aplicação e migrações | `ALL PRIVILEGES ON pf_homolog.*`, e nada fora desse banco | As migrações criam tabelas, índices, chaves e triggers; a aplicação lê e grava. **Não** consegue criar outro banco: `CREATE DATABASE pf_homolog_restauracao` é recusado (conferido na cópia local em 16/10) |
| `root` do MySQL do container (`MYSQL_ROOT_PASSWORD`) | `homolog-backup.js` (backup, conferir, restaurar), sempre por `docker exec` na própria máquina | Todas | O `conferir` cria e apaga o banco temporário `pf_homolog_restauracao`. O `restaurar` apaga e recria o `pf_homolog`. Os triggers da trilha têm `DEFINER` da conta da aplicação, e recriá-los com outra conta exige o privilégio `SET_ANY_DEFINER` |

- Na cópia local, o `conferir` e o `restaurar` rodaram como `root`, porque o script usa essa conta.
- A senha do `root` só vai para o processo do `docker exec`, pela variável de ambiente; nunca aparece na linha de
  comando.
- **`root` só dentro do container (já configurado):** o `docker-compose.homolog.yml` traz `MYSQL_ROOT_HOST: localhost`.
  - Efeito: o `root` só entra pelo socket, dentro do container, que é o caminho do `docker exec` usado pelo script.
  - Pela porta 3311 ele é recusado. O MySQL vê o IP da rede do Docker:
    `Access denied for user 'root'@'172.31.0.1'`.
  - A configuração vale **na criação do volume**. Num volume já existente, o `root@'%'` continua até o volume ser
    recriado: cópia → `down -v` → `up` → `restaurar`.
  - O teste de saúde do container usa a **conta da aplicação** por TCP. Ele só passa depois da inicialização e não
    depende do `root`.
  - **Testado na cópia local em 16/10/2026**, com o volume recriado do zero: `restaurar`, `backup` e `conferir` sem
    erro, 14 tabelas iguais, 3 triggers recriados com o `DEFINER` da conta da aplicação, só `root@localhost`, e a
    conta da aplicação com acesso só ao `pf_homolog`.
- **Alternativa sem `root`**, se o TI preferir: uma conta `pf_backup` com
  - `SELECT, SHOW VIEW, TRIGGER, LOCK TABLES, PROCESS` em `pf_homolog.*`;
  - `ALL` em `pf_homolog_restauracao.*`;
  - `SET_ANY_DEFINER` global.
  O `restaurar` dessa forma exige também `ALL` em `pf_homolog.*`. O script hoje usa o `root`, e trocar de conta é
  uma mudança pequena, a pedir.

## 7-A. Certificado emitido pela CA interna do domínio (1.2.2, item 2.7)

> Vale para o pacote do TI (`deploy/pacote-ti`). O pedido do certificado à T.I. é do Bruno.

**Como o pacote se comporta hoje:**

| Certificado na pasta `certificado` | Homologação | Produção |
|---|---|---|
| Nenhum (o proxy gera um autoassinado) | Sobe. A tela mostra a faixa "Conexão com certificado de teste. Use só na rede interna." | **Não sobe.** O log do serviço `https` diz o que fazer |
| Autoassinado posto pelo TI | Igual: sobe, com a faixa | **Não sobe**, com a mesma mensagem |
| Emitido pela CA interna do domínio | Sobe, **sem a faixa** | Sobe |

**Pedido à T.I.:**
- Um certificado de servidor para o endereço do PeopleFlow, o mesmo do `PF_ENDERECO` no `.env`. O nome (ou o IP) tem de
  estar no campo "nomes alternativos" (subjectAltName), não só no CN.
- Emitido pela CA interna do domínio, a mesma em que as máquinas da rede já confiam pela política de grupo. Assim, nenhum
  navegador avisa.
- Formato PEM:
  - `cert.pem` com o certificado do servidor e, logo abaixo no mesmo arquivo, o da CA intermediária, se houver (a raiz
    não precisa ir);
  - `key.pem` com a chave privada, sem senha.
- A chave é gerada e fica com a T.I. Ela vai direto para a pasta do servidor e nunca passa por e-mail, chat ou pelo
  repositório.

**Instalar (T.I., no servidor do pacote):**
1. Antes de trocar, fazer uma cópia de segurança agora (seção 7).
2. Gravar `cert.pem` e `key.pem` na pasta `certificado` do pacote (a mesma ao lado do `docker-compose`). Deixar a chave
   legível só pelo dono (0600, ou só o administrador no Windows).
3. Reiniciar só o proxy: `docker compose -p pf-homologacao restart https` (sem `-f`).
4. Conferir no log: `docker compose -p pf-homologacao logs --tail 5 https` deve dizer `HTTPS em https://<endereço>:8443
   (certificado do TI)`, sem "autoassinado".

**Conferir na tela (de outra máquina da rede):**
- [ ] `https://<endereço>:8443` abre **sem aviso de certificado** no Edge;
- [ ] o cadeado mostra o certificado emitido pela CA interna;
- [ ] **a faixa "Conexão com certificado de teste" sumiu** (a da homologação continua).

**Se der errado:**
- A faixa continua: o `cert.pem` ainda é autoassinado, ou o proxy não foi reiniciado.
- O log diz "não é um certificado válido (PEM)": o arquivo está em outro formato (`.pfx` ou `.cer` binário). A T.I.
  converte para PEM.
- O navegador avisa "nome não confere": falta o endereço no subjectAltName.
- **Para voltar atrás**, tirar `cert.pem` e `key.pem` da pasta e reiniciar o `https`. Na homologação, o proxy volta ao
  autoassinado, com a faixa.

## 8. Conferência antes de qualquer acesso (Bruno)
**De outra máquina da rede:**
- [ ] `https://<nome-da-maquina>:8443` abre **sem aviso de certificado**;
- [ ] as portas 5090 e 3311 **não respondem**.

**Na tela:**
- [ ] a faixa "HOMOLOGAÇÃO — ambiente de teste · versão checkpoint/…-approved" aparece no login e em todas as telas;
- [ ] o primeiro acesso do administrador pede a troca da senha provisória;
- [ ] a tela "LGPD" mostra "Registro incompleto";
- [ ] "Ferramentas de teste" **não aparece**, e `/api/dev/caixa-de-saida` responde 404;
- [ ] criar usuário pela tela responde 503 enquanto não houver e-mail (T7);
- [ ] importar `11-excel-valido-50-linhas.xlsx` com a origem **Alterdata** é recusado com "Dados reais só com o registro
  LGPD completo".

**Por baixo:**
- [ ] o cookie de sessão é `__Host-`, **Secure**, **HttpOnly**, **SameSite=Strict** (DevTools → Application);
- [ ] a resposta traz `Strict-Transport-Security: max-age=31536000` (HSTS; DevTools → Network);
- [ ] `icacls .env` mostra só a conta de serviço e o Bruno;
- [ ] a primeira cópia cifrada e o `conferir` passam (seção 7).

**Amostra de log, depois do primeiro teste** (e de novo depois da primeira carga real):
- [ ] procurar CPF, valores e senhas nos logs. Os três comandos devem responder **Count 0**:
  - CPF, com limites que excluem dígito, letra e hífen. Só limitar por dígito ainda pega 11 dígitos dentro do id de
    correlação (UUID em hexadecimal), como apareceu na cópia local:
    `Select-String -Path logs\*.log -Pattern '(?<![0-9A-Za-z-])\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?![0-9A-Za-z])' | Measure-Object`;
  - valores em reais: `Select-String -Path logs\*.log -Pattern 'R\$\s?\d' | Measure-Object`;
  - senha, salário ou segredo **com valor** (nome seguido de `:` ou `=`), para não pegar rotas como
    `/api/senha` e `/api/senha/esqueci` no log de acesso:
    `Select-String -Path logs\*.log -Pattern '(senha|password|salari\w*|secret|token)"?\s*[:=]' | Measure-Object`.
- [ ] abrir as 50 últimas linhas e conferir a olho. O log de acesso grava só método, caminho (sem a query string),
  status, tempo e id de correlação.
- Anotar a data e o resultado aqui: __/__/____ · ______.
- Se aparecer dado pessoal: parar o PM2, apagar o log, corrigir antes de seguir e registrar como incidente LGPD com o
  Tadeu.

## 9. Atualizar a versão e voltar atrás

> **1.2.2 (13/11/2026, revisão técnica de 07/11, item 2.8): caminho antigo aposentado.** `deploy/homologacao/` (PM2, Nginx, proxy local) e `scripts/homolog-backup.js` saíram do repositório. Os comandos com eles nesta seção não existem mais e ficam só como histórico. A homologação é o pacote Docker do TI (`deploy/pacote-ti`); a cópia de segurança é a do pacote (`deploy/pacote-ti/backup/copia-seguranca.sh`, seção 7). A atualização vale pelo §9-A e pelo Guia do TI.
**Atualizar:**
1. `pm2 stop peopleflow-homolog`.
2. Cópia de segurança **antes** de atualizar: `scripts/homolog-backup.js backup` (seção 7). Anotar o nome do arquivo.
3. Trazer a versão nova:
   - Com remoto: `git fetch --tags`, depois `git checkout checkpoint/<nova>-approved`.
   - Sem remoto: o bundle é **gerado de novo a cada versão** na máquina do Bruno (`git bundle create peopleflow.bundle
     --all`), porque o anterior não tem a tag nova. Na homologação:
     `git fetch <caminho>\peopleflow.bundle "+refs/tags/*:refs/tags/*" "+refs/heads/*:refs/heads/*"`. Sem esse
     refspec, o `git fetch` não garante trazer a tag nova. Depois:
     `git checkout checkpoint/<nova>-approved`.
   - Conferir com `git describe --tags --exact-match`: deve mostrar a tag nova.
4. `npm ci`, depois `npx prisma generate`, depois `node --env-file=.env scripts/db-migrate.js`.
5. `pm2 start deploy/homologacao/ecosystem.config.cjs --update-env`, e conferir a versão na faixa.

**Voltar à versão anterior (rollback):**
1. `pm2 stop peopleflow-homolog`.
2. Cópia de segurança do estado atual. Ela serve para entender o problema, não para voltar.
3. `git checkout checkpoint/<anterior>-approved`, depois `npm ci` e `npx prisma generate`.
4. Restaurar o banco com a cópia feita no passo 2 da atualização:
   `node --env-file=.env scripts/homolog-backup.js restaurar --arquivo <copia-anterior.pfbak> --confirmar pf_homolog`.
   O comando recusa sem `--confirmar pf_homolog`.
5. `pm2 start ...` e conferir a versão na faixa.

**O que acontece com os dados:**
- As migrações só andam para frente. A versão anterior **não roda** sobre o banco já migrado, por isso o banco volta
  junto com o código.
- **Tudo o que foi lançado entre a cópia anterior e o rollback é perdido** no banco restaurado: aprovações, cargas,
  usuários criados e registros da trilha.
- O que foi perdido fica guardado na cópia do passo 2 do rollback.
- O Bruno avisa as pessoas da seção 6 do período perdido, e o rollback é anotado na seção 11 (data, de qual versão para
  qual, motivo).

## 9-A. Subida de 16/11: máscara, custo de pessoal (1.2) e cargas

Pacote Docker do 8443, projeto `pf-homologacao`, pasta `dist\PeopleFlow-homologacao`. Siga os passos **em ordem** e só avance
quando a verificação do passo atual der o resultado esperado. Nenhum passo mexe no banco por fora da tela.

**Pré-requisitos (antes de 16/11):**

- Merge da `1.1-ajustes-visualizacao`, para a tela LGPD ler a máscara em tempo de execução; ela entra no passo b.
- Merge da `1.2-esocial-custo` (rebase sobre a anterior) e a tag `checkpoint/1.2-esocial-custo`.
- Os dois merges só com o "Pode mergear" do Bruno.

### a. Cópia de segurança antes de tudo

1. Conferir que ninguém está usando o sistema. Este comando conta as requisições dos últimos 10 min:
   `docker compose -p pf-homologacao logs app --since 10m | grep '"message":"http"' | grep -v /health/ | wc -l`.
2. Fazer a cópia: `docker compose -p pf-homologacao run --rm copia-agora`.
3. Testar a restauração dessa cópia: `docker compose -p pf-homologacao run --rm testar-restauracao`.
   Tem de terminar com "RESTAURAÇÃO OK". O teste precisa ser **antes** do passo c: depois da 1.2, o banco em uso tem 4
   tabelas a mais e uma cópia antiga daria "RESTAURAÇÃO DIFERENTE".
4. Anotar o nome do arquivo `pf_homolog-AAAAMMDD-HHMMSS.sql.gz.enc`. É o ponto de volta.

**Verificação:** arquivo anotado e "RESTAURAÇÃO OK".

### b. Máscara do salário ligada e verificada, ANTES de qualquer importação real

1. Guardar o `.env`, o monitor, o primeiro-acesso e o certificado em `C:\Projetos\pf-homolog-copias-config\<data-hora>`
   (o roteiro de sempre).
2. No `.env`, `PF_MASCARAR_SALARIO=sim`. A linha `PF_EMBARALHAR_DADO_REAL=nao` continua, e a chave do embaralhamento já
   existe desde 11/11. Para conferir só se existe:
   `docker compose -p pf-homologacao run --rm gerar-chave test -f /segredos/scramble_key && echo existe`.
3. Subir a versão com a `1.1-ajustes-visualizacao`, pelo roteiro de sempre:
   - `node scripts/montar-pacote-ti.js --versao checkpoint/<tag>`;
   - devolver a configuração e conferir com `cmp`;
   - conferir que o override do `smtp-teste` continua no `COMPOSE_FILE`;
   - `docker compose -p pf-homologacao up -d`, **sem `-f`**.
4. **Verificação:**
   - `docker compose -p pf-homologacao ps`: tudo "running"/"healthy".
   - O log de subida do app traz "salário MASCARADO na leitura da carga (PF_MASCARAR_SALARIO=sim, AA-17)".
   - Na tela **Segurança › LGPD**, o item "Remuneração" diz "o salário exibido é sintético … HMAC … R$ 1.500,00 e R$ 15.000,00 … o salário real nunca é gravado".
   - **Se a tela não disser isso, PARAR**: nada de importação real.

### c. Subida da 1.2 (custo de pessoal)

1. Nova cópia (passo a.2) e anotar o nome.
2. Montar e subir a tag da 1.2 pelo roteiro de sempre (como em b.3).
3. **Verificação:**
   - `docker compose -p pf-homologacao logs app | grep -i "migration"`: aplicou `20261112090000_personnel_cost`, e na
     próxima subida aparece "No pending migrations".
   - Tela **Departamento Pessoal › Custo de pessoal · eSocial** abre para quem tem a permissão.
   - Faixa com a versão nova; `PF_VERSION`, `NODE_EXTRA_CA_CERTS` e o login (200) como sempre.
4. **`cost_key`:** o serviço `segredos` gera a chave na própria subida, no volume `pf-homologacao_segredos`, arquivo
   `/segredos/cost_key`.
   - Conferir só se existe: `docker compose -p pf-homologacao run --rm gerar-chave test -f /segredos/cost_key && echo existe`.
   - **Lembrete ao Bruno:** copiar para o cofre do TI. Mostrar na própria máquina
     (`docker compose -p pf-homologacao run --rm gerar-chave cat /segredos/cost_key`) e levar direto ao cofre, sem chat,
     e-mail, print ou arquivo.
   - Com a máscara ligada, os valores individuais nem são cifrados (são sintéticos). Mesmo assim a cópia vale para quando a
     máscara for desligada.
5. **Permissões pela tela Grupos**, com pedido e aprovação; nada direto no banco:
   - DP: "Custo de pessoal (eSocial)" × ver, criar, editar e aprovar; "Custo — visão individual" × ver e exportar.
   - ADMIN: "Custo de pessoal (eSocial)" × ver e criar.
   - DIRETORIA: "Custo de pessoal (eSocial)" × ver; "Custo — visão individual" × ver (consultar a tabela). **Sem**
     importar, editar, aprovar nem exportar (AA-18, Diretoria, 12/11/2026).
   - ADMIN **sem** a visão individual (AA-18 decidida): só a conferência agregada.
   - **Antes de pedir, conferir quem está no grupo DIRETORIA** (tela Grupos › DIRETORIA › pessoas): todos ali passam a ver o
     custo individual. Qualquer ajuste de membros também vai pela tela, com pedido e aprovação.
   - Cada pedido é aprovado por **outra pessoa** (D51); a visão individual é sensível e passa pela etapa de acesso sensível.
   - **Verificação:** o detalhe de cada grupo mostra as caixas marcadas, depois de aprovado.

### d. Carga do DE → PARA de centros de custo pela tela

1. **Cadastros do RH › DE → PARA de centros de custo › Planilha**. O DP envia a planilha confirmada pela Ivonilda; o RH
   aprova (Q2).
2. **Verificação:** a lista do DE → PARA tem as linhas da planilha, e o pedido aparece aprovado em **Aprovações**.

### e. Reenvio da folha de 28/10 (centros de custo + salários mascarados)

1. **Pessoas › Importar colaboradores**, origem "Planilha do RH", feita pelo RH.
2. Na prévia, conferir:
   - o aviso de **salário mascarado**;
   - as linhas como "preenche" (centro de custo e salário de quem já está cadastrado);
   - nenhuma linha nova inesperada.
3. Enviar. O DP confere a amostra e aprova; a etapa de salário exige "Salário × ver".
4. **Verificação:**
   - Na ficha de 2 ou 3 pessoas, o centro de custo está preenchido e o salário aparece com o aviso "mascarado".
   - Na trilha, nenhum salário real (a regra da AA-17).

### f. Importação de agosto do eSocial pelo ADMIN; a Meire confere e aprova

1. **Departamento Pessoal › Custo de pessoal · eSocial**, feita pelo ADMIN (a T.I.).
   - Os 2 .zip de agosto, modo **Substituir**, "Incluir verbas rescisórias" marcado.
   - Competência mista: confirmar **08/2026**.
2. **Verificação na conferência:**
   - 0 rejeitados; 465 S-1200 e 32 S-2299 vigentes; 0 retornos órfãos.
   - "fora do cadastro" com os desligados; diferenças conhecidas em destaque.
   - Aviso "valores individuais SINTÉTICOS".
3. A Meire (`froliveira@serbom.com.br`, grupo DP) abre a conferência, confere e aprova o pedido "Aprovar e liberar" em
   **Aprovações**. O ADMIN que importou não aprova (D51).
4. **Verificação:** situação "Aprovada" com o login e a hora; o Excel da tabela sai com o rodapé "Aprovado por … em …".

### Voltar atrás (rollback) da 1.2

Conferido em 12/11 num banco descartável: a versão anterior (`main`) roda sobre o banco já migrado para a 1.2
("No pending migrations", código 0). As 4 tabelas `cost_*` ficam no banco sem uso. Há duas opções:

1. **Só a aplicação** (o padrão, sem perda de dados):
   - Cópia agora (a.2), para análise.
   - Montar e subir a tag anterior, pelo roteiro de sempre.
   - **Verificação:** faixa com a versão anterior, login 200, "No pending migrations"; o menu sem "Custo de pessoal".
   - O que foi lançado nos passos d e e continua valendo. O custo importado fica parado nas tabelas `cost_*` até a 1.2 voltar.
2. **Aplicação e banco** (só se o banco tiver sido danificado):
   - Restaurar a cópia do passo c.1 (o banco volta ao estado de antes da 1.2).
   - **Tudo o que foi lançado depois dela se perde.**
   - A restauração do banco em uso não tem comando pronto no pacote Docker: fazer com a equipe do PeopleFlow, como na
     restauração de 28/10 (AA-16), e anotar na seção 11.

Em qualquer volta, a `cost_key` e a `scramble_key` ficam no volume. **Não apagar.**

### O que o Bruno precisa providenciar (sem senha em lugar nenhum)

| Passo | Quem age | O que precisa |
|---|---|---|
| Pré | Bruno | "Pode mergear" da `1.1-ajustes-visualizacao` e da `1.2-esocial-custo` |
| a | Bruno, na máquina do 8443 | Acesso ao Docker do 8443; ninguém usando o sistema |
| b | Bruno | Editar o `.env` (`PF_MASCARAR_SALARIO=sim`); login ADMIN para ver a tela LGPD |
| c | Bruno | Copiar a `cost_key` para o cofre do TI. Pedidos de permissão: login ADMIN (Grupos × editar) para pedir. A aprovação é de outra pessoa (D51); para a visão individual (sensível), a etapa de acesso sensível (Diretoria: Tadeu ou Antonio Augusto) |
| d | Meire (DP) envia; Ivonilda (RH) aprova | A planilha do DE → PARA confirmada pela Ivonilda |
| e | RH envia; Meire (DP, com "Salário × ver") confere e aprova | A planilha da folha de 28/10 |
| f | Bruno ou outro ADMIN importa; Meire aprova | Os 2 .zip de agosto (pasta da Ivonilda); a Meire no grupo DP (confirmado em 12/11) com as permissões do passo c aprovadas |


## 10. Desligar
- Fora das janelas de teste: `pm2 stop peopleflow-homolog` e parar o Nginx.
- Ao fim da homologação:
  - remover a regra de firewall;
  - remover a raiz do mkcert das máquinas dos testadores, se usada;
    - **atenção ao HSTS de 1 ano:** o navegador lembra que o nome da homologação só aceita HTTPS válido;
    - depois que a raiz sai, esse nome fica **bloqueado** no Chrome e no Edge dessas máquinas, sem opção de "continuar
      mesmo assim", até o HSTS vencer;
    - para reaproveitar o nome, usar um certificado de autoridade confiável ou limpar o HSTS do nome em cada navegador
      (`chrome://net-internals/#hsts` ou `edge://net-internals/#hsts` → "Delete domain security policies").
  - inativar todos os usuários;
  - guardar a última cópia cifrada com o TI pelo prazo da retenção;
  - apagar o volume do banco (`docker compose ... down -v`) **só** depois da autorização do Tadeu.

## 11. Acesso ao servidor (console, RDP/SSH) e onde fica registrado
- **Quem pode entrar na máquina:** só as pessoas listadas abaixo (T9).
  - Quem entra na máquina consegue ler o `.env`, o banco e as cópias. Por isso a lista é curta e nominal.
  - Nenhuma conta compartilhada: cada pessoa entra com a própria conta do domínio.
- **Onde fica registrado:**
  1. nesta tabela, versionada no Git (só nomes e datas, nunca senhas). Mudar a tabela é commit com a data;
  2. no log de segurança do Windows da máquina: eventos 4624 (logon; tipo 10 = RDP) e 4625 (falha). O Bruno confere
     uma vez por semana durante a homologação: Visualizador de Eventos → Logs do Windows → Segurança;
  3. no Linux: `/var/log/auth.log` e `last`.

| Pessoa | Tipo de acesso | Para quê | Liberado em | Retirado em |
|---|---|---|---|---|
| Bruno | Console/RDP | Subida, atualização, cópias, rollback | __/__ | |
| (TI — nome) | Console/RDP (administrador) | Sistema operacional, firewall, certificado | __/__ | |

**Rollbacks e incidentes:**

| Data | O quê | Quem | Observação |
|---|---|---|---|
| | | | |

**Origens externas conectadas (trilha e LGPD):**

| Data | Origem | Ambiente da origem | O que entra | Decisão | Observação |
|---|---|---|---|---|---|
| 10/11/2026 | Vértice, centros de custo (`checkpoint/1.1-vertice-chave`, chave fixa `X-Api-Key` só no `.env` do servidor) | `corp-dev-api`: base de desenvolvimento do Vértice, sistema sem produção | Centros de custo **provisórios**, quando a leitura funcionar (dado da empresa, sem dado pessoal) | Bruno, 10/11 | Na subida, a leitura respondeu HTTP 500 (corpo vazio): sincronização "falhou", nada gravado, 0 centros de custo; aguardando a correção do Vértice/FKL. Cópias antes e depois: `pf_homolog-20261110-124038` e `pf_homolog-20261110-124837` |

## Riscos
| Risco | Mitigação |
|---|---|
| Dado real digitado ou enviado antes da hora | Faixa fixa; origem real recusada sem o registro LGPD completo na homologação (seção 5); a regra é repetida às pessoas da seção 6 |
| Senha ou segredo de dev reaproveitado | Sem usuários fictícios; todos os valores novos (seção 2); senha de dev exposta já trocada |
| Versão errada no ar | PM2 só sobe numa tag aprovada; versão na faixa |
| Banco errado | Trava em `pf_homolog`; o servidor não sobe apontando para o dev |
| Exposição na rede | Só a 8443, só da rede interna; Node e banco só em 127.0.0.1; HSTS; cookie `__Host-` Secure; sem túnel para fora |
| Chave da raiz do mkcert vazada | `rootCA-key.pem` nunca sai da máquina; preferir certificado da autoridade interna |
| Máquina desligada ou suspensa | Máquina dedicada do TI, sem suspensão (T1) |
| Perda de dados | Cópia diária cifrada (T6), restauração testada antes do primeiro dado real e todo mês; chave com o TI |
| Dado pessoal em log | Log sem query string; amostra conferida (seção 8) |
| Acesso indevido à máquina | Lista nominal e log de segurança conferido toda semana (seção 11) |
| Suspeita de sessão comprometida | Trocar `PF_JWT_SECRET` e reiniciar: derruba todas as sessões |
