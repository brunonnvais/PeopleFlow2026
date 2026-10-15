# Servidor de desenvolvimento (`npm run dev`)

## Log em arquivo
Tudo o que o servidor escreve vai para a tela **e** para `logs/dev-server-AAAA-MM-DD.log` (pasta fora do Git, no
`.gitignore`). O supervisor (`scripts/dev-server.js`) também registra:

- `servidor iniciado (pid …)` a cada partida;
- `servidor saiu (código X, sinal Y)` quando o servidor termina, com o código de saída ou o sinal;
- `alteração em …: reiniciando.` quando reinicia por mudança em `src/server`;
- `supervisor recebeu SIGINT/SIGTERM` e `supervisor saiu (código …)` quando o próprio supervisor termina.

**Como ler uma queda:** abra o arquivo do dia e veja as últimas linhas.

- Uma linha `servidor saiu (código 1…)` precedida de erro: o erro está logo acima.
- Nenhuma linha de saída depois do último pedido: o processo foi **encerrado de fora**, sem chance de escrever (no Windows,
  encerrar o processo à força não avisa o Node). Exemplos: o terminal fechou, a tarefa que o abriu terminou, alguém usou
  "Finalizar tarefa", a máquina hibernou.

O log segue as regras do logger do servidor: nunca contém senha, token nem valores digitados (só operação, caminho,
situação e tempo).

## Ocorrência de 15/10/2026 (servidor caiu sem erro)
- **O que aconteceu:** durante o QA do b2, o `npm run dev` parou de responder sem nenhuma mensagem de erro; a última linha
  era um `GET /login` com 200.
- **Causa provável (não confirmada):** o servidor foi aberto por uma tarefa em segundo plano da sessão do assistente
  (Claude Code). Quando essa tarefa terminou, o processo foi encerrado junto, de fora, sem passar por erro do PeopleFlow.
  Isso combina com a ausência total de mensagem e com o código de saída da tarefa (1), sem erro no servidor.
- **Como foi resolvido:** o servidor foi aberto como processo independente da sessão
  (PowerShell: `Start-Process npm.cmd -ArgumentList 'run','dev' -WorkingDirectory C:\Projetos\PeopleFlow-v21 -WindowStyle Hidden`)
  e seguiu respondendo.
- **Para a próxima vez:** com o log em arquivo, uma queda causada pelo PeopleFlow deixa o erro e o código de saída em
  `logs/`; uma queda sem nenhuma linha final indica encerramento de fora.
