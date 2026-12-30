# Roteiro: cópia do backup no OneDrive e teste de restauração (NSI-350)

**Para:** Bruno (T.I.). **Servidor:** CT101 (homologação e pilotos). **Escrito em:** 30/12/2026. **Prazo da demanda:** 08/01/2027.

**Por que:** hoje as cópias do banco ficam em dois lugares, o CT101 e o computador do Bruno. Se o computador quebrar junto com o servidor, perde-se tudo. A NSI-350 pede uma cópia **fora do computador do Bruno** e um **teste de restauração registrado**.

**Decisões já tomadas:**
- **Destino da cópia:** uma pasta restrita no OneDrive da empresa (recado do Bruno, 30/12/2026, 10:35).
- **Teste de restauração no CT101:** só com autorização do Bruno no chat do robô (mesmo recado).

O roteiro tem duas partes, que podem ser feitas em dias diferentes. Nenhuma das duas mexe no banco em uso.

---

## O que já existe

| O quê | Onde | Observação |
|---|---|---|
| Cópia diária às 02:00, além das cópias antes e depois de cada publicação | CT101, `/var/backups/peopleflow/` | As 14 mais novas de cada banco. Cifradas com AES-256, cada uma com o seu `.hmac` |
| Download para o computador | `deploy/servidor/baixar-backups.ps1` | Vai para `C:\Users\bsnovais\peopleflow-backups\servidor\` e confere o sha256 |
| Teste de restauração | `sudo /opt/peopleflow/restaurar.sh testar <cópia>` | Restaura num banco temporário (`pf_homolog_restauracao`), mostra as contagens e o sha256 por tabela e apaga o temporário no fim. Não toca no `pf_homolog` nem no `pf_homolog_pilotos`. Está no sudo sem senha do `deploy` (`sudoers-deploy`) |
| **Novo:** cópia para o OneDrive | `deploy/servidor/copiar-backups-onedrive.ps1` | Copia só as cópias cifradas e o `.hmac` e confere o sha256. Não apaga nada |

---

## Parte 1. Cópia no OneDrive

### 1.1 Preparar a pasta (uma vez)

1. No OneDrive da empresa, crie uma pasta só para isso, por exemplo `PeopleFlow - cópias de segurança`.
2. **Acesso:** só o Bruno. Não compartilhe com grupos, e nada de link "qualquer pessoa com o link".
   - *[SUGESTÃO]* Se a T.I. quiser um segundo dono para o caso de o Bruno faltar, que seja uma pessoa nomeada da T.I. Isso é decisão do Bruno.
3. Deixe a pasta **sincronizada no computador**. O script grava na pasta local do OneDrive, e o próprio OneDrive envia.

### 1.2 A chave da cópia NÃO vai junto

- As cópias são cifradas e só abrem com a `backup_key`, que está em `/opt/peopleflow/segredos/backup_key` no CT101.
- **A chave nunca vai para a mesma pasta das cópias.** Se for, quem acessar a pasta abre os dados.
- **Atenção:** se o CT101 for perdido, as cópias do OneDrive só servem se a chave estiver guardada em **outro lugar**.
  - *[SUGESTÃO]* Guardar a chave no cofre de senhas da T.I. (ou outro lugar seguro que o Bruno escolher), com acesso só do Bruno.
  - Isso é decisão do Bruno, e quem copia a chave é ele. O robô não mexe em chave.
  - Confira onde a chave está guardada hoje. Se ela só existe no CT101, este é o ponto mais importante da NSI-350.

### 1.3 Copiar (depois de cada `baixar-backups.ps1`)

No PowerShell, na raiz do repositório:

```powershell
.\deploy\servidor\baixar-backups.ps1
.\deploy\servidor\copiar-backups-onedrive.ps1 -Destino '<caminho local da pasta do OneDrive>'
```

- O primeiro comando baixa do CT101 o que ainda falta. O segundo copia para o OneDrive o que ainda não está lá.
- Cada arquivo copiado aparece como `ok <sha256> <nome>`, e no fim vem o total.
- Se aparecer "sha256 diferente", **pare**. O script não sobrescreve nada. Compare os dois arquivos antes de qualquer coisa.
- A `backup_key` e qualquer outro arquivo da pasta de origem são ignorados: só vão `pf_homolog-*.sql.gz.enc`, `pf_homolog_pilotos-*.sql.gz.enc` e os `.hmac`.

### 1.4 Quanto tempo guardar no OneDrive

- O script **não apaga nada**: o OneDrive vai acumulando.
- *[SUGESTÃO]* Guardar ao menos as cópias das últimas **4 semanas**, mais as de antes e depois de cada publicação dos últimos 3 meses.
  - Cada cópia tem hoje menos de 1 MB (homologação 650 KB, pilotos 25 KB), então o espaço não é problema.
  - Limpar à mão uma vez por mês.
- O prazo definitivo de retenção depende da regra de retenção de dados (LGPD), que está em aberto com o Tadeu (NSI-361). Até lá, não apague nada que esteja dentro do prazo sugerido acima.

### 1.5 Registro da Parte 1

Anote na NSI-350:
- a data da primeira cópia;
- quantos arquivos foram;
- o nome da cópia mais nova;
- onde a chave ficou guardada, **sem o valor**: só "cofre da T.I.", por exemplo.

---

## Parte 2. Teste de restauração (só com autorização do Bruno no chat do robô)

### 2.1 Escolher a cópia

1. Use a **cópia diária mais nova do `pf_homolog`**, por exemplo `pf_homolog-AAAAMMDD-020001.sql.gz.enc`. É a que mais importa, porque tem os dados da homologação.
2. **Confira que é a mesma do OneDrive:** o sha256 da cópia no OneDrive tem que ser igual ao do servidor. Para isso, compare a linha `ok` do `copiar-backups-onedrive.ps1` com a saída de `listar-backups.sh` abaixo.
   - Arquivos com o mesmo sha256 são idênticos byte a byte. Restaurar a cópia do servidor, portanto, prova que a cópia do OneDrive também restaura.
   - Assim a cópia não precisa voltar do OneDrive para o servidor.

### 2.2 Rodar no CT101

```bash
ssh peopleflow-hmg
sudo -n /opt/peopleflow/listar-backups.sh | grep pf_homolog-AAAAMMDD-020001     # sha256 da cópia no servidor
sudo -n /opt/peopleflow/conferir-banco.sh pf_homolog                           # o banco em uso, para comparar
sudo -n /opt/peopleflow/restaurar.sh testar /var/backups/peopleflow/pf_homolog-AAAAMMDD-020001.sql.gz.enc
```

**O que o `restaurar.sh testar` faz:**
1. confere o HMAC (cópia alterada ou corrompida é recusada antes de decifrar);
2. cria o banco temporário `pf_homolog_restauracao`;
3. restaura a cópia nele;
4. mostra as contagens e o sha256 por tabela;
5. **apaga o banco temporário**.

O banco temporário é criado e apagado pelo próprio script. Nada de dado aparece na tela, só nomes de tabelas, contagens e resumos sha256.

- Pode rodar com o sistema no ar.
- Leva menos de um minuto com o tamanho de hoje.

### 2.3 Como saber se deu certo

| Conferência | Resultado esperado |
|---|---|
| Última linha | `RESTAURAÇÃO DE TESTE OK. O banco temporário foi apagado.` |
| HMAC | `HMAC conferido: <nome da cópia>` |
| Tabelas e linhas | Mesmo número de tabelas do banco em uso. As linhas batem com as do banco em uso **na hora da cópia** |
| sha256 geral | Igual ao do `conferir-banco.sh pf_homolog` **se ninguém usou o sistema depois da cópia**. Se houve uso (login grava na trilha, por exemplo), o sha256 muda, e isso é normal: compare então as tabelas que não mudaram (cargos, centros de custo, colaboradores) |

**Se falhar:**
- o script apaga o temporário e mostra o erro;
- não tente de novo em outro banco;
- registre a mensagem (sem dado) na NSI-350 e avise o robô no recado.

*[SUGESTÃO]* Repetir com a cópia mais nova do `pf_homolog_pilotos`. São dados fictícios, só para provar que as duas rotações restauram.

### 2.4 Registro da Parte 2

Anote na NSI-350 (é o "teste de restauração registrado" que a demanda pede):
- data e hora;
- nome da cópia e o sha256 do arquivo (os 16 primeiros caracteres bastam);
- "HMAC conferido";
- número de tabelas e de linhas da restauração e do banco em uso;
- o sha256 geral dos dois, e se bateram (e, se não bateram, por que: uso depois da cópia);
- a última linha do script.

---

## Rotina sugerida depois da NSI-350

*[SUGESTÃO]*
- **Toda semana:** rodar `baixar-backups.ps1` e `copiar-backups-onedrive.ps1`.
- **Todo mês:** um `restaurar.sh testar` com a cópia mais nova, registrado no Cadence. Pode virar uma rotina no Cadence.

## O que este roteiro não faz

- Não carrega cópia no banco em uso. Isso é o `restaurar.sh carregar`, que só roda em banco vazio, com o serviço parado e por ordem do Bruno (ver `publicacao-lustoza.md`, "Voltar o banco").
- Não mexe em chave, senha nem acesso.
- Não envia nada por e-mail.
