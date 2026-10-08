# Respostas da Priscila — padrão técnico do ImobGest (08/10/2026)

Transcrição das respostas recebidas por Bruno Novais. Nenhum valor de segredo foi informado (só nomes de variáveis).

## Back-end
- Node.js com **Express** no back-end. Banco **SQL Server**.
- Acesso a dados misto: partes antigas com `mssql`/`poolPromise`; implementações novas com **Prisma Client 6.19.1**.
- Alterações estruturais por **migrations do Prisma** (`backend/prisma/migrations`), com `schema.prisma`, `prisma validate`, `prisma generate` e `prisma migrate deploy/status` no fluxo de atualização.

## Autenticação, sessão e login único
- Autenticação por **JWT**. Login em `POST /api/login`; o token é salvo no `localStorage` do navegador e enviado em `Authorization: Bearer <token>`.
- O token carrega informações do usuário/perfil e o contexto de empresa (`empresa_id`/`empresa_sigla`). `/api/usuarios/me` recupera o usuário logado. Sessão stateless no servidor.
- Sem evidência de SSO (Entra ID, AD, OAuth): login próprio do ImobGest, com usuário/senha e JWT.

## Padrão de API
- Prefixo `/api/...`. Exemplos: `/api/login`, `/api/usuarios`, `/api/usuarios/me`, `/api/imoveis`, `/api/pendencias-aprovacao`, `/api/cidades`, `/api/cartorios`, `/api/proprietarios`.

## CI/CD, deploy e segredos
- Deploy operacional/manual, sem pipeline de CI/CD documentado.
- Homologação: frontend servido por **Nginx** (porta 4001); backend por **PM2** (`cadastro-homolog`, porta 5001); Nginx faz proxy de `/api/` para `127.0.0.1:5001`; build React em `frontend/frontend/build`; **Cloudflare Tunnel** expõe o ambiente externo.
- Arquivos: `.env`, `.env.development`, `.env.production`. Variáveis: `DATABASE_URL`, `DB_*`, `JWT_SECRET`, `FRONTEND_URL`, `TURNSTILE_SECRET_KEY`, `REACT_APP_TURNSTILE_SITE_KEY`.

## Biblioteca de componentes
- Não existe biblioteca interna publicada como pacote. O projeto reutiliza Material UI, React Icons, Font Awesome e componentes próprios no repositório (Header, Sidebar, CentralInteracao, BuscarMatricula etc.), com CSS e temas compartilhados na aplicação.

## Tema claro
- Há alternância de tema (`ThemeContext`, classe `.dark` no elemento raiz, botão sol/lua no Header), mas o visual está muito mais consolidado no tema escuro; o tema MUI está em `mode: "dark"`.
