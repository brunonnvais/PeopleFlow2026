# ADR 0008 — Login próprio do PeopleFlow com JWT em cookie HttpOnly

- **Classificação:** decisões do responsável F-01 (cada plataforma com seu login) e F-03 (cookie HttpOnly) + [DECISÃO TÉCNICA DE SEGURANÇA] nos detalhes
- **Situação:** Aceita na M0-A3 (08/10/2026). Padrão da casa adaptado (`../padrao-casa/respostas-priscila-2026-10-08.md`).

## Decisão
| Tema | Padrão da casa (ImobGest) | PeopleFlow |
|---|---|---|
| Login | Próprio, usuário/senha, `POST /api/login` | Igual (F-01). Login normalizado (minúsculas, sem espaços nas pontas) |
| Usuário logado | `/api/usuarios/me` | Igual: login e perfis ativos, lidos do banco a cada requisição |
| Token | JWT no `localStorage`, `Authorization: Bearer` | JWT HS256 em cookie **`__Host-pf_session` HttpOnly, Secure, SameSite=Strict**, Path=/ (F-03) |
| Conteúdo do token | Usuário, perfil e empresa | **Só a identidade** (`sub`), a versão de sessão (`sv`) e o instante do login (`at`). Perfis e permissões vêm do banco (F35, P4). Empresa: P-49 |
| Validade | Não informada | 30 minutos, renovada só em chamadas de API (deslizante, a partir da metade), com **máximo absoluto de 10 h** desde o login |
| Sair | Não informado (stateless) | Incrementa a **versão de sessão** do usuário no banco: todos os tokens anteriores dele deixam de valer (inclusive cópias) |
| Biblioteca | Não informada | `jsonwebtoken` 9.0.3 — [ASSUNÇÃO TÉCNICA TEMPORÁRIA] |
| Turnstile | Cloudflare Turnstile no login | **Pendente**: precisa das chaves do ambiente |

## Proteções
- Senha com **scrypt** (sal aleatório, comparação em tempo constante); política mínima de 12 caracteres ao definir senha.
- Falha **sempre genérica** ("Usuário ou senha inválidos."), inclusive para usuário inexistente ou inativo, com tempo de resposta equalizado.
- **Limite de tentativas** contado antes da verificação (requisições simultâneas não escapam): 5 por origem + login e 30 por origem (qualquer login) em 15 minutos → 429. Não há limite só por login, para ninguém bloquear a conta de outra pessoa. Memória limitada (login longo não vira chave; teto de chaves). Estado em memória: vários processos exigirão estado compartilhado (pendente da topologia de produção).
- **IP do cliente** via `trust proxy` (padrão: só o Nginx local, `loopback`; configurável em `PF_TRUST_PROXY`). Atrás do Cloudflare Tunnel, confirmar na implantação qual cabeçalho traz o IP real.
- **CSRF:** `SameSite=Strict` + requisições que alteram estado só da mesma origem (`Origin`/`Referer`; origem completa quando `PF_PUBLIC_ORIGIN` estiver definida); login só aceita JSON.
- Sessão **revalidada no banco a cada requisição** (usuário ativo + versão de sessão): inativação e "Sair" valem na hora.
- Retorno após o login só para caminho interno.
- Nenhuma senha, hash ou login em log ou resposta; `PF_JWT_SECRET` só em variável de ambiente (o servidor não sobe sem ele).

## Consequências
- Provisionamento de usuários: por enquanto só o `npm run db:seed:dev` (desenvolvimento, usuários fictícios). Cadastro/gestão de usuários e recuperação de senha **não existem** (fluxos não definidos).
- E2E cria o próprio usuário fictício no banco descartável `pf_test_e2e`, com senha aleatória por execução.
