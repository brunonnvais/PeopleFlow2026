# PeopleFlow — página para a mentoria do Thiago

*16/10/2026 · Bruno (desenvolvimento, com apoio de IA) · reunião do projeto de 16/10 (R-10).*

O PeopleFlow é o sistema de gestão de pessoas do Grupo Serbom: cerca de 493 colaboradores e até 25 usuários (DP, RH,
diretoria e gestores). O primeiro aceite é em 12/11, e o primeiro teste com o DP é em 04/11. Queremos a sua opinião
sobre as escolhas abaixo antes de entrar dado real.

## Arquitetura
- **Stack:** Node.js 24 com Express 5; front-end em JavaScript puro e CSS, sem framework; MySQL 8.4 com Prisma 6
  (migrations do Prisma). Testes com `node --test` (unidade e integração em MySQL real descartável) e Playwright com
  Edge.
- **Organização:**
  - núcleo puro (`src/server/core`), com as regras de negócio e sem Express nem Prisma;
  - adaptadores em memória e Prisma, que passam pela mesma suíte de contrato;
  - composição num único ponto (`composition.js`);
  - nenhuma regra de negócio no navegador.
- **Gate:** `npm run ci` (lint, formatação, varredura de segredos, testes e `npm audit`). Merge só fast-forward, depois
  do teste no navegador.

## Segurança
| Tema | Como está hoje |
|---|---|
| **Sessão** | JWT HS256 no cookie `__Host-pf_session` (HttpOnly, Secure, SameSite=Strict). O token só tem identificadores (`sub`, `sv`, `at`, `iat`, `exp`); grupos e permissões vêm do banco a cada requisição. A versão de sessão (`sv`) por usuário derruba todas as sessões ao sair, trocar a senha ou inativar. 30 min renováveis, limite absoluto de 10 h. Requisições que alteram dados exigem `Origin` igual ao do sistema |
| **Senha** | scrypt (N = 2^15, r = 8, p = 1), sal por senha, comparação em tempo constante. Composição forte, sem repetir as 5 últimas, troca a cada 90 dias (política interna; o NIST recomenda contra, e a decisão do Tadeu foi manter). Senha provisória de 24 h. Link de "esqueci a senha" de 30 min, uso único, só o hash SHA-256 no banco. Limite de tentativas por origem e por login, **em memória** |
| **Autorização** | Matriz grupo × módulo × ação, sempre no servidor. Grupos são dados, nunca `if (perfil == ...)`. Escopo pela identidade autenticada, nunca por IDs vindos do navegador |
| **Trilha (F37)** | Toda alteração passa por uma fila de aprovação (dupla checagem; quem gera não aprova) e fica na trilha na mesma transação, com antes e depois. A trilha é append-only também no banco (triggers recusam UPDATE e DELETE). Valores sensíveis mascarados na leitura |
| **LGPD** | Registro de tratamentos × base legal (art. 7º), confirmado pelo encarregado pela fila. Retenção provisória de 90 dias das linhas lidas na carga. Trilha de acesso a CPF sem máscara e a salário. O sistema **recusa dado real** enquanto o registro estiver incompleto. O desenvolvimento não usa dado real com IA; a conversão dos PDFs da carga pelo Claude é feita pelo DP, com o uso aprovado pelo encarregado (C9) |
| **Homologação** | Pasta, banco (`pf_homolog`, com trava nos dois sentidos), porta e segredos próprios. Node e MySQL só em 127.0.0.1; Nginx HTTPS na 8443; HSTS; faixa "HOMOLOGAÇÃO" em todas as telas; só sobe numa tag aprovada (PM2). Primeiro administrador por comando, com troca no 1º acesso. Cópia diária cifrada (AES-256-GCM) com teste de restauração. Root do MySQL só dentro do container. Roteiro em `docs/homologacao/roteiro-de-subida.md` |

## Onde queremos a sua opinião
1. **JWT no cookie com versão de sessão no banco** × sessão no servidor (tabela de sessões): vale a troca para quem tem
   até 25 usuários?
2. **Limite de tentativas em memória**, que zera ao reiniciar: aceitável com uma instância só, ou já levar para o banco?
3. **scrypt com N = 2^15:** parâmetros adequados para o servidor da homologação? Vale migrar para Argon2id?
4. **Segundo fator** para quem vê salário ou exporta (P-82, em aberto): TOTP próprio ou esperar um provedor da casa?
5. **Certificado:** mkcert com a raiz instalada pelo TI nas máquinas dos testadores × autoridade interna. E a guarda da
   `rootCA-key.pem`.
6. **Chave da cópia de segurança** (`PF_BACKUP_KEY`): ela fica no `.env` e uma cópia com o TI. Qual seria um arranjo
   melhor sem cofre corporativo?
7. **Dados embaralhados para o teste** (P-112, em `planos/p112-dados-embaralhados.md`): HMAC determinístico
   irreversível × reversível com chave. Faz sentido, ou é melhor dado real com o registro LGPD completo?
8. **Trilha append-only por trigger** com `DEFINER` da conta da aplicação: ponto fraco que não estamos vendo? (A
   restauração exige root ou `SET_ANY_DEFINER`.)
9. **Dependências:** SheetJS CE pelo pacote do fornecedor (fora do npm) e @xmldom/xmldom com checagens extras de XXE e
   entidades. Mais alguma proteção para arquivos enviados por usuários?
10. **Uma máquina só para a homologação com dado real**, rede interna, sem túnel externo: o que mais exigiria antes de
    04/11?
