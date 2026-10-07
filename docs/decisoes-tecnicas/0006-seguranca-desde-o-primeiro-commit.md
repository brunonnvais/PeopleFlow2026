# ADR 0006 — Segurança desde o primeiro commit

- **Classificação:** [DECISÃO TÉCNICA DE SEGURANÇA]
- **Situação:** Aceita

## Decisão
- **Nenhum segredo no Git**: `.gitignore` bloqueia `.env*` (exceto `.env.example` sem valores), chaves e planilhas; varredura de segredos no `npm run ci`.
- **Configuração por ambiente** e **banco de teste isolado** (ADR 0004).
- **Logs sem dado pessoal, salarial ou segredo**: mascaramento por chave (CPF, salário, remuneração, senha, token, cookie, autorização, nascimento, RG) e de CPF em texto livre; log de acesso registra só o caminho (nunca a query string).
- **Cabeçalhos HTTP**: CSP restritiva (`default-src 'self'`, sem scripts inline, `frame-ancestors 'none'`), `nosniff`, `no-referrer`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy`.
- **Arquivos estáticos** protegidos contra path traversal; métodos de escrita recusados enquanto não há API.
- **Erros**: mensagem genérica ao usuário com código de correlação; detalhe (mascarado) só no log.
- **Front-end** cria elementos com `textContent` (nunca `innerHTML` com dado).
- **Dependências** fixadas (`--save-exact`) e verificadas com `npm audit`.
- **Autorização futura sempre no servidor**; o front-end nunca é barreira de segurança.
- **Autenticação**: nenhuma decisão definitiva até o padrão da casa (`docs/padrao-imobgest-pendente.md`, item 6).
- **Dados reais e IA**: proibidos até o registro LGPD (`docs/rebaseline-v2.1/07-riscos-lgpd-dados-ia.md`).
