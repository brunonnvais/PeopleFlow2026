# Pilotos da Onda 2 (NSI-237) — preparação da instância dos pilotos

*16/12/2026. Para a equipe (Bruno); não vai para os pilotos.*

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
| 1 | Endereço HTTPS dos pilotos publicado (DNS, proxy, certificado) | Henrique | **Aguardando o Henrique** |
| 2 | Primeiro admin dos pilotos (`criar-primeiro-admin.js`, numa janela separada; a senha só o Bruno digita) | Bruno | **Aguardando o Bruno** (depende do item 1: o link provisório vale 24 h) |
| 3 | Cópia de segurança "antes-da-carga": `sudo /opt/peopleflow/backup.sh pf_homolog_pilotos antes-da-carga` | Bruno | Depois do item 2 |
| 4 | Usuários de apoio (fictícios: pedem e aprovam pelos papéis do roteiro) e os usuários reais dos pilotos (Meire, Ivonilda, os dois gestores), pela tela **Usuários**. O e-mail dos pilotos nunca vai para o Git nem para o chat | Bruno | Depois do item 2 |
| 5 | Permissões da Onda 2 pela tela **Grupos** (com aprovação), como no fim de cada roteiro ("Para a equipe") | Bruno + outro admin | Depois do item 4 |
| 6 | Gerar o kit: `node scripts/gerar-kit-pilotos-onda2.js --pasta <pasta fora do Git> --mes 2026-12` | Bruno | **Pronto** (script e teste no Git) |
| 7 | Carregar pelas telas, na ordem do `00-LEIA-ME.txt` do kit: empresas, DE → PARA, colaboradores (origem "Dados fictícios") | Bruno (envia) + outra pessoa (aprova) | Depois do item 5 |
| 8 | Tipos de ausência fictícios e os pedidos "já aprovados na primeira etapa" (roteiro da Meire, seção 3) | Bruno | Depois do item 7 |
| 9 | Cópia de segurança "pronto-para-15-01" e conferência: só CPFs da faixa fictícia dos pilotos (`conferir-banco.sh pf_homolog_pilotos`) | Bruno | Véspera |
| 10 | Mandar o link de acesso (e-mail da empresa) e entregar a senha provisória pessoalmente | Bruno | Véspera de cada teste |

Os saldos (`04-saldos-ferias-ficticios.csv`) e o arquivo de ponto (`05-aej-ficticio.txt`, `06-aej-com-erro.txt`) **não** são
carregados antes: a carga deles é um passo do teste da Meire.

## 3. Entre um teste e outro

- Cópia de segurança antes e depois de cada teste: `backup.sh pf_homolog_pilotos <rótulo>` (ex.: `depois-meire-15-01`).
- Os testes de 18 e 20/01 usam o que sobrou do anterior (o mesmo ambiente). Se algo quebrar, volta a cópia do dia.
- Correções: só com publicação aprovada pelo Bruno, até 26/01 (reteste).

## 4. Não depende de nós

| O quê | Quem | Bloqueia |
|---|---|---|
| Endereço HTTPS dos pilotos (DNS, proxy, certificado) e IP definitivo do proxy | Henrique | Item 1 (e o firewall do CT101) |
| Senha do primeiro admin dos pilotos | Bruno (digita, numa janela separada) | Item 2 |
| Regras da VA, refeição e VT (D5, ON2-14) | Meire | Seção 7 do roteiro da Meire (só estrutura) |
| Lista de quem é dispensado de registro de ponto (AL-10) | Maria Clara | Nada nos pilotos (lá é só fictício) |
| Credencial e respostas do CIDINT-4490 | Control iD | Leitura do RHiD com dado real (não entra nos pilotos) |
