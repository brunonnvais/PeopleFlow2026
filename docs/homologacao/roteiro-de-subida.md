# PeopleFlow — Roteiro de subida da homologação (b10)

*Rascunho para revisão do Bruno · 16/10/2026.* **Ninguém além do Bruno acessa a homologação antes desta revisão.** O
roteiro vale para a máquina ou o servidor que o TI entregar (Windows; se for Linux, os passos são os mesmos, com os
comandos equivalentes). Arquivos de apoio em `deploy/homologacao/`.

> **Dados reais:** a homologação nasce **vazia** e só com usuários e empresas **fictícios**. Dado real (a carga dos 493 e o
> XML do eSocial) só entra quando, nesta ordem:
> 1. o registro LGPD estiver completo e confirmado pelo encarregado (b7; a tela "LGPD" mostra "Registro completo");
> 2. o Tadeu autorizar;
> 3. você aprovar por escrito.
>
> Até lá, o sistema recusa a origem com dado real sozinho.

## 0. O que depende do TI (e até quando)

| # | O que o TI entrega | Precisa chegar até | Para quê | Se atrasar |
|---|---|---|---|---|
| T1 | **Máquina ou servidor** dedicado, ligado 24 h nos dias de teste: Windows 10/11 Pro ou Server, 4 núcleos, 8 GB de RAM, 40 GB livres, **sem suspensão automática** | **27/10** | Rodar a homologação (rodar dados reais no computador do Bruno não é recomendado) | Teste de 04/11 com dados fictícios na máquina do Bruno (Seção 11 da v2.4) |
| T2 | **Nome fixo na rede interna** (ex.: `peopleflow-homolog`) e **IP fixo** | 27/10 | Endereço dos testadores e do certificado | Idem |
| T3 | **Certificado HTTPS** para esse nome (da autoridade interna da empresa) **ou** autorização para usar o mkcert, com a raiz instalada pelo TI nas máquinas dos testadores | 27/10 | Conexão segura; o login exige HTTPS | Idem |
| T4 | **Regra de firewall**: entrada **só na TCP 8443**, só da rede interna (perfil de domínio/privado). Nada para 5090 nem 3311 | 27/10 | Só o proxy HTTPS fica visível na rede | Idem |
| T5 | **Instalação** na máquina: Docker Desktop (ou MySQL 8.4 como serviço), Node.js 24 LTS, Git, Nginx para Windows e PM2 (`npm i -g pm2`); conta de serviço para rodar o PM2 | 27/10 | Executar o sistema | Idem |
| T6 | **Destino da cópia de segurança** (pasta de rede ou sistema de backup da casa), **cifrado** | 27/10 | Cópia diária do banco | Sem dado real enquanto não houver cópia |
| T7 | **Serviço de e-mail** (D53): servidor SMTP (ou API da casa), porta, usuário técnico, remetente (ex.: `peopleflow@...`) e se exige TLS | **29/10** | Senha provisória, "esqueci a senha" e criação dos logins da Meire e da Ivonilda | Sem e-mail, criar usuário responde 503 e só os usuários fictícios entram. **O adaptador de envio é feito quando o TI disser o tipo de serviço** |
| T8 | Como o código chega à máquina: um **remoto Git da casa** (Azure DevOps, GitHub da empresa) **ou** cópia por arquivo (`git bundle`) | 27/10 | Atualizar a versão de forma rastreável | Cópia por arquivo |

## 1. Preparar a pasta e o código (na tag aprovada)
1. Criar `C:\peopleflow-homolog\` com as subpastas `app`, `certificados` e `logs`.
2. Trazer o código **na tag aprovada** (ex.: `checkpoint/m0-b10-homologacao-approved`). Nunca a partir de uma branch.
   - Sem remoto: na máquina do Bruno, `git bundle create peopleflow.bundle --all`; na homologação,
     `git clone peopleflow.bundle C:\peopleflow-homolog\app`.
   - Depois: `git checkout checkpoint/m0-b10-homologacao-approved`.
3. `npm ci`, depois `npx prisma generate`.

## 2. Banco (só local, usuário próprio)
1. Copiar `deploy/homologacao/env.homologacao.example` para `C:\peopleflow-homolog\app\.env`.
2. Preencher **na máquina**, sem colar em lugar nenhum:
   - `PF_PUBLIC_ORIGIN=https://<nome-da-maquina>:8443`;
   - `PF_DB_USER` e as senhas, todas novas e diferentes das de desenvolvimento;
   - `PF_JWT_SECRET` (48 bytes);
   - `PF_DEV_USERS_PASSWORD`.
3. Subir o banco: `docker compose -f deploy/homologacao/docker-compose.homolog.yml --env-file .env up -d`. A porta 3311 só
   escuta em 127.0.0.1.
4. Migrações: `node --env-file=.env scripts/db-migrate.js`. A trava recusa qualquer banco que não seja `pf_homolog`.
5. Acesso inicial: `node --env-file=.env scripts/dev-seed.js`. Cria só os usuários e as empresas **fictícios**; nenhum
   colaborador.

## 3. Aplicação (PM2) e proxy (Nginx)
1. `pm2 start deploy/homologacao/ecosystem.config.cjs`, depois `pm2 save`.
   - O processo **só sobe numa tag `checkpoint/...-approved`**.
   - A versão aparece na faixa.
   - O Node escuta só em 127.0.0.1:5090.
2. Copiar `deploy/homologacao/nginx-peopleflow-homolog.conf` para a configuração do Nginx, trocando o nome da máquina e os
   caminhos do certificado (T3). Iniciar o Nginx.
3. Firewall (T4): conferir que a única regra de entrada nova é a TCP 8443.

## 4. Conferência antes de qualquer acesso (Bruno)
**De outra máquina da rede:**
- [ ] `https://<nome-da-maquina>:8443` abre **sem aviso de certificado**;
- [ ] as portas 5090 e 3311 **não respondem**.

**Na tela:**
- [ ] aparece a faixa "HOMOLOGAÇÃO — ambiente de teste · versão checkpoint/…-approved", no login e depois do login;
- [ ] entrar com `admin.ficticio` pede a troca de senha só se ela estiver vencida;
- [ ] a tela "LGPD" mostra "Registro incompleto" (a homologação nasce sem base legal confirmada);
- [ ] "Ferramentas de teste" **não aparece** no menu, e `/api/dev/caixa-de-saida` responde 404;
- [ ] a importação de `11-excel-valido-50-linhas.xlsx` com a origem **fictícia** funciona; com a origem **Alterdata**,
  é recusada com "Dados reais só com o registro LGPD completo".

**Por baixo:**
- [ ] o cookie de sessão é `__Host-`, **Secure**, **HttpOnly**, **SameSite=Strict** (DevTools → Application);
- [ ] o `logs/homolog-out.log` não tem senha, CPF nem conteúdo de arquivo;
- [ ] a primeira cópia de segurança roda (`backup-pf-homolog.ps1 -Destino <T6>`), e **uma restauração de teste** num banco
  descartável funciona.

## 5. Quem acessa
- **Até o e-mail do TI (T7):** só os usuários fictícios (`admin.ficticio`, `rh.ficticio`, `dp.ficticio`…), com a senha
  da homologação entregue **pessoalmente** pelo Bruno a quem for testar. Nunca por e-mail, chat ou print.
- **Depois do e-mail:** o ADMIN cria os logins reais (Meire, Ivonilda) pela tela Usuários (dupla checagem). A senha
  provisória chega por e-mail e é trocada no primeiro acesso. Os usuários fictícios são **inativados** antes do primeiro
  dado real.
- Lista de quem recebeu acesso, com data, mantida pelo Bruno.

## 6. Cópia de segurança e retenção
- **Diária**, pelo Agendador de Tarefas: `powershell -File deploy\homologacao\backup-pf-homolog.ps1 -Destino <T6>`.
  Guarda 14 dias.
- **Retenção LGPD** (P-104, provisória de 90 dias): roda sozinha ao iniciar e a cada 24 h. Cada execução fica na trilha.

## 7. Atualizar a versão
1. `pm2 stop peopleflow-homolog`.
2. Cópia de segurança (passo 6).
3. `git fetch`, depois `git checkout checkpoint/<nova>-approved`. Sem remoto: `git fetch peopleflow.bundle` antes.
4. `npm ci`, depois `npx prisma generate`, depois `node --env-file=.env scripts/db-migrate.js`.
5. `pm2 start deploy/homologacao/ecosystem.config.cjs --update-env`, e conferir a versão na faixa.

**Voltar à versão anterior:** checkout da tag anterior e restauração da cópia de segurança feita no passo 2.

## 8. Desligar
- Fora das janelas de teste: `pm2 stop peopleflow-homolog` e parar o Nginx.
- Ao fim da homologação: remover a regra de firewall, a raiz do mkcert das máquinas dos testadores (se usada) e os
  usuários fictícios.

## Riscos
| Risco | Mitigação |
|---|---|
| Dado real digitado ou enviado antes da hora | Faixa fixa; origem real recusada sem o registro LGPD; roteiro dos testadores repete a regra |
| Versão errada no ar | PM2 só sobe numa tag aprovada; versão na faixa |
| Exposição na rede | Só a 8443, só da rede interna; Node e banco só em 127.0.0.1; sem túnel para fora |
| Máquina desligada ou suspensa | Máquina dedicada do TI, sem suspensão (T1) |
| Perda de dados | Cópia diária cifrada (T6) e restauração testada antes do primeiro uso |
| Limitador de tentativas e sessões | O limitador zera ao reiniciar; trocar `PF_JWT_SECRET` derruba todas as sessões (usar se houver suspeita) |
