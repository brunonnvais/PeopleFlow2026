# Pilotos da Onda 2 (NSI-237) — preparação da instância dos pilotos

*16/12/2026, revisto em 17/12 (subida e usuários: `roteiro-subida-pilotos-onda2.md`). Para a equipe (Bruno); não vai para os pilotos.*

| Data | Quem | Roteiro |
|---|---|---|
| 15/01/2027 | Meire (DP) | `roteiro-teste-meire-onda2-15-01.md` |
| 18/01/2027 | Ivonilda (RH) | `roteiro-teste-ivonilda-onda2-18-01.md` |
| 20/01/2027 | Gestores | `roteiro-teste-gestores-onda2-20-01.md` |
| 26/01/2027 | Reteste das correções | `roteiro-reteste-onda2-26-01.md` |
| 27/01/2027 | Aceite | `termo-aceite-onda2-27-01.md` |

## 1. Onde

- **Instância dos pilotos:** CT101, porta **5091**, serviço `peopleflow-pilotos`, banco `pf_homolog_pilotos`. É separada da
  homologação de dado real (5090) e do 8443. Criada em 15/12, com a versão 1.3.0. Hoje tem só os centros de custo do simulador
  e nenhum usuário, colaborador ou dado real.
- **Endereço para os pilotos:** `https://peopleflow-teste.serbom.com.br` (proposto no `docs/pedido-henrique-pilotos.md`, na
  branch do servidor). **Não depende de nós, aguardando o Henrique:** DNS, proxy e certificado. Sem esse endereço, o login não
  funciona (o servidor só aceita a origem HTTPS configurada).
- **Versão:** a que estiver aprovada e publicada nos pilotos na semana do teste. O que entrar no develop depois de 15/12 (ex.: a
  leitura do RHiD, NSI-12) só aparece se for publicado. **Nada é publicado sem o Bruno.**

## 2. Ordem da preparação (antes de 15/01)

| # | O quê | Quem | Situação |
|---|---|---|---|
| 1 | Endereço HTTPS dos pilotos publicado (DNS, proxy, certificado). Em 17/12 o nome **não resolve**; o que pedir: `roteiro-subida-pilotos-onda2.md`, seção 0 | Henrique | **Aguardando o Henrique** |
| 2 | Primeiro admin dos pilotos e quem aprova o acesso sensível (DIRETORIA): `scripts/usuarios-pilotos-onda2.js --etapa primeiro-admin` monta o comando de `criar-primeiro-admin.js` (prévia); a senha só o Bruno digita, numa janela separada | Bruno | **Aguardando o Bruno** (depende do item 1: a provisória vale 24 h) e de quem será a DIRETORIA dos pilotos |
| 3 | Cópia de segurança "antes-da-carga": `sudo /opt/peopleflow/backup.sh pf_homolog_pilotos antes-da-carga` | Bruno | Depois do item 2 |
| 4 | Usuários: Meire (DP), Ivonilda (RH), Gestor A (GESTOR + Visualiza salário), Gestor B (GESTOR) e os 3 de apoio (RH que pede, RH que aprova, DP), pela API e pela fila: `scripts/usuarios-pilotos-onda2.js --etapa usuarios` (prévia; `--criar` só com o "pode criar"). E-mails num arquivo fora do Git (modelo `pilotos-onda2-pessoas.modelo.json`). **Bloqueio:** sem envio de e-mail na instância, criar usuário dá 503 (D53) — `roteiro-subida-pilotos-onda2.md`, seção 4 | Bruno (pede) + RH/Diretoria (aprovam) | Depois do item 2 e do envio de e-mail |
| 5 | Permissões da Onda 2 (o "Para a equipe" de cada roteiro): `--etapa permissoes` (prévia; `--criar` vira um pedido por grupo) | Bruno + outra pessoa (aprova) | Depois do item 4 |
| 6 | Gerar o kit: `node scripts/gerar-kit-pilotos-onda2.js --pasta <pasta fora do Git> --mes 2026-12` | Bruno | **Pronto** (script e teste no Git) |
| 7 | Carregar pelas telas, na ordem do `00-LEIA-ME.txt` do kit: empresas, DE → PARA, colaboradores (origem "Dados fictícios") | Bruno (envia) + outra pessoa (aprova) | Depois do item 5 |
| 8 | Tipos de ausência fictícios (Férias, Afastamento médico, Folga abonada), pela tela, com aprovação. Os pedidos da seção 3 do roteiro da Meire **não** são criados antes: férias só com saldo, então vão no passo 2.7, durante o teste (seção 4 abaixo) | Bruno | Depois do item 7 |
| 9 | Cópia de segurança "pronto-para-15-01" e conferência: só CPFs da faixa fictícia dos pilotos (`conferir-banco.sh pf_homolog_pilotos`) | Bruno | Véspera |
| 10 | Mandar o link de acesso (e-mail da empresa) e entregar a senha provisória pessoalmente | Bruno | Véspera de cada teste |

Os saldos (`04-saldos-ferias-ficticios.csv`) e o arquivo de ponto (`05-aej-ficticio.txt`, `06-aej-com-erro.txt`) **não** são
carregados antes: a carga deles é um passo do teste da Meire.

## 3. Entre um teste e outro

- Cópia de segurança antes e depois de cada teste: `backup.sh pf_homolog_pilotos <rótulo>` (ex.: `depois-meire-15-01`).
- Os testes de 18 e 20/01 usam o que sobrou do anterior (o mesmo ambiente). Se algo quebrar, volta a cópia do dia.
- Correções: só com publicação aprovada pelo Bruno, até 26/01 (reteste).

## 4. Massa de teste pela carga (scripts/carga-pilotos-onda2.js) — comandos prontos, NÃO rodados

Alternativa às telas para os itens 7 e 8 e para os passos de envio dos roteiros. Usa a API do próprio sistema: as mesmas
prévias e a mesma fila das telas; **nada direto no banco**. **Sem `--enviar` só mostra a prévia** (nada é gravado); com
`--enviar`, vira pedido na Central e **outra pessoa aprova pela tela** (o script nunca aprova). Só aceita a instância dos
pilotos (`https://peopleflow-teste.serbom.com.br`); recusa qualquer outro endereço (homologação de dado real 5090, 8443).
Os dados vêm do kit fictício (CPFs da faixa própria dos pilotos; a planilha de saldos é conferida antes de sair).

Na máquina do Bruno, na pasta do código, com o usuário de **apoio** do RH (fictício) já com a senha trocada:

```bash
read -rs PF_CARGA_SENHA && export PF_CARGA_SENHA   # janela separada; a senha não aparece nem fica no histórico
P="node scripts/carga-pilotos-onda2.js --endereco https://peopleflow-teste.serbom.com.br --usuario <login de apoio do RH> --mes 2026-12"

$P --etapa colaboradores            # prévia: 40 linhas, 40 novas, 0 com erro
$P --etapa colaboradores --enviar   # → conferência e aprovação na tela (outra pessoa)      [item 7]
# 15/01, roteiro da Meire:
$P --etapa saldos                   # passo 2.2 (prévia)
$P --etapa saldos --enviar          # passo 2.2 → a Meire aprova (2.3–2.4)
$P --etapa pedidos-meire            # passo 2.7 (prévia: férias da F-0001 de 08 a 14/12; folga da F-0002 em 17/12)
$P --etapa pedidos-meire --enviar   # passo 2.7 → primeira etapa aprovada pela tela por outra pessoa
$P --etapa ponto                    # passo 4.1 (prévia; e confere que o 06-aej-com-erro é recusado)
$P --etapa ponto --enviar           # passo 4.2 → a Meire aprova (4.3–4.4)
# antes de 20/01, roteiro dos gestores (item 4 de "Para a equipe"):
$P --etapa pedidos-gestores --pessoa "Pessoa Fictícia NNN"            # prévia (alguém da equipe A)
$P --etapa pedidos-gestores --pessoa "Pessoa Fictícia NNN" --enviar   # com o anexo 07 → RH e DP aprovam pela tela
unset PF_CARGA_SENHA
```

Os passos 4.5 e 4.6 da Meire (reenviar o mesmo AEJ e o com erro) continuam pela tela, com ela olhando. Testes: CARGA-TC-001 a
004 (unitários) e CARGA-HTTP-TC-001 (servidor real, MySQL de teste).

## 5. Não depende de nós

| O quê | Quem | Bloqueia |
|---|---|---|
| Endereço HTTPS dos pilotos (DNS, proxy, certificado) e IP definitivo do proxy | Henrique | Item 1 (e o firewall do CT101) |
| Caixa `peopleflow@serbom.com.br` (SMTP) — ou a decisão do Bruno por um SMTP de teste só no CT101 | TI / Bruno | Item 4 (criar os usuários pela fila) |
| Quem é a DIRETORIA dos pilotos (aprova o acesso sensível: usuários de RH, DP e Visualiza salário) | Bruno | Itens 2 e 4 |
| Senha do primeiro admin dos pilotos | Bruno (digita, numa janela separada) | Item 2 |
| Regras da VA, refeição e VT (D5, ON2-14) | Meire | Seção 7 do roteiro da Meire (só estrutura) |
| Relatório de férias do Alterdata (saldos iniciais reais) | Meire | Nada nos pilotos (passo 2.8 "não testar ainda"); a carga real |
| Complemento dos PJ e terceiros (planilha de 26/11) | Meire | Nada nos pilotos (seção 8 do roteiro da Meire, conversa) |
| Lista de quem é dispensado de registro de ponto (AL-10) | Maria Clara | Nada nos pilotos (lá é só fictício) |
| Credencial e respostas do CIDINT-4490 | Control iD | Leitura do RHiD com dado real (não entra nos pilotos) |
