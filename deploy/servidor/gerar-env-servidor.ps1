<#
.SINOPSE
  PeopleFlow — gera AQUI os segredos do CT101, em C:\Users\bsnovais\.segredos\peopleflow-servidor\ (fora do Git). Nunca
  mostra um valor na tela.

.DESCRICAO
  - Senhas NOVAS (servidor novo nao herda credencial): conta do app (pf_app), conta da copia (pf_backup) e a assinatura da
    sessao (PF_JWT_SECRET). Consequencia: todos entram de novo depois da mudanca (a sessao da 8443 nao vale no CT101).
  - COPIADOS da 8443, sem mostrar (sem eles o dado nao abre do outro lado):
      cost_key     -> PF_COST_KEY      (cifra dos valores individuais do custo de pessoal)
      scramble_key -> PF_SCRAMBLE_KEY  (mascara do salario na homologacao, AA-17)
      backup_key   -> segredos\backup_key (cifra das copias: a copia da 8443 so restaura no CT101 com a mesma chave)
    lidos do volume "pf-homologacao_segredos" por um container descartavel, direto para arquivo.
  - Do .env da 8443 (sem mostrar): PF_VERTICE_URL, PF_VERTICE_CHAVE, PF_EMBARALHAR_DADO_REAL, PF_MASCARAR_SALARIO.
  - Do .env de desenvolvimento da PeopleFlow-v21: PF_P2P_TOKEN (so no servidor; nunca no Git; PF_P2P_SOURCE fica vazio:
    a leitura do P2P continua desligada ate a aprovacao do encarregado, AK-6).
  - SMTP e PF_TRUST_PROXY ficam para preencher (dependem da conta de e-mail e do IP do firewall do Henrique).
  Recusa sobrescrever uma pasta existente: trocar uma senha aqui sem trocar no banco derruba o sistema.

    .\deploy\servidor\gerar-env-servidor.ps1 -Endereco https://peopleflow.serbom.com.br
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory)][ValidatePattern('^https://[a-z0-9.-]+$')][string]$Endereco,
  [string]$Pasta = 'C:\Users\bsnovais\.segredos\peopleflow-servidor',
  [string]$Env8443 = 'C:\Projetos\PeopleFlow-v21\dist\PeopleFlow-homologacao\.env',
  [string]$EnvDev = 'C:\Projetos\PeopleFlow-v21\.env',
  [string]$Volume = 'pf-homologacao_segredos'
)
$ErrorActionPreference = 'Stop'
if (Test-Path $Pasta) { throw "$Pasta ja existe. Nada foi feito (trocar senha aqui sem trocar no banco derruba o sistema)." }

function Novo-Segredo([int]$bytes) {
  $buffer = New-Object byte[] $bytes
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($buffer)
  return [Convert]::ToBase64String($buffer).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}
function Valor([string]$arquivo, [string]$nome) {
  $linha = Get-Content $arquivo | Where-Object { $_ -match "^$nome=" } | Select-Object -First 1
  if (-not $linha) { return '' }
  return ($linha -replace "^$nome=", '').Trim('"')
}
function Do-Volume([string]$nome) {
  # Container descartavel, so leitura do volume; o valor vai do container direto para a variavel, nunca para a tela.
  $valor = docker run --rm -v "${Volume}:/s:ro" mysql:8.4.11 cat "/s/$nome"
  if ($LASTEXITCODE -ne 0 -or -not $valor) { throw "Nao consegui ler $nome do volume $Volume." }
  return ($valor | Out-String).Trim()
}

New-Item -ItemType Directory -Path $Pasta | Out-Null
New-Item -ItemType Directory -Path (Join-Path $Pasta 'segredos') | Out-Null

$appPassword = Novo-Segredo 32
$backupPassword = Novo-Segredo 32
$linhas = @(
  '# PeopleFlow — homologacao no CT101 da Lustoza. Gerado pelo gerar-env-servidor.ps1. NUNCA no Git, nunca no chat.',
  'PF_ENV=homologacao',
  'PF_HTTP_PORT=5090',
  'PF_BIND_HOST=0.0.0.0',
  "PF_PUBLIC_ORIGIN=$Endereco",
  '# IP do firewall do Henrique, como o CT101 o ve (o X-Forwarded-For so vale vindo dele). Preencher antes de ligar os limites.',
  'PF_TRUST_PROXY=loopback',
  'PF_LIMITE_IP_LOGIN=0',
  'PF_LIMITE_IP_ESQUECI_SENHA=0',
  'PF_LIMITE_IP_LINK=0',
  'PF_LOG_LEVEL=info',
  'PF_DB_HOST=127.0.0.1',
  'PF_DB_PORT=3306',
  'PF_DB_NAME=pf_homolog',
  'PF_DB_USER=pf_app',
  "PF_DB_PASSWORD=$appPassword",
  "PF_JWT_SECRET=$(Novo-Segredo 48)",
  "PF_COST_KEY=$(Do-Volume 'cost_key')",
  "PF_SCRAMBLE_KEY=$(Do-Volume 'scramble_key')",
  "PF_EMBARALHAR_DADO_REAL=$(Valor $Env8443 'PF_EMBARALHAR_DADO_REAL')",
  "PF_MASCARAR_SALARIO=$(Valor $Env8443 'PF_MASCARAR_SALARIO')",
  "PF_VERTICE_URL=$(Valor $Env8443 'PF_VERTICE_URL')",
  "PF_VERTICE_CHAVE=$(Valor $Env8443 'PF_VERTICE_CHAVE')",
  '# SMTP do Microsoft 365 (conta a definir pelo Bruno; ver docs/homologacao/publicacao-lustoza.md)',
  'PF_SMTP_HOST=',
  'PF_SMTP_PORT=',
  'PF_SMTP_SECURITY=',
  'PF_SMTP_USER=',
  'PF_SMTP_PASSWORD=',
  'PF_SMTP_FROM=',
  '# P2P: so a chave; a leitura continua desligada (AK-6)',
  'PF_P2P_SOURCE=',
  "PF_P2P_TOKEN=$(Valor $EnvDev 'PF_P2P_TOKEN')"
)
$utf8 = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText((Join-Path $Pasta 'peopleflow.env'), (($linhas -join "`n") + "`n"), $utf8)
[System.IO.File]::WriteAllText((Join-Path $Pasta 'segredos\backup_key'), (Do-Volume 'backup_key'), $utf8)
[System.IO.File]::WriteAllText((Join-Path $Pasta 'segredos\backup.cnf'), "[client]`nuser=pf_backup`npassword=$backupPassword`n", $utf8)

# Conferencia sem mostrar valor: cada variavel obrigatoria preenchida?
$faltam = @('PF_DB_PASSWORD', 'PF_JWT_SECRET', 'PF_COST_KEY', 'PF_SCRAMBLE_KEY', 'PF_VERTICE_URL', 'PF_VERTICE_CHAVE') |
  Where-Object { -not (Valor (Join-Path $Pasta 'peopleflow.env') $_) }
if ($faltam) { Write-Warning "Vazias: $($faltam -join ', ')" }
Write-Host "Segredos gerados em $Pasta (nenhum valor mostrado)." -ForegroundColor Green
Write-Host 'Para enviar ao CT101: docs/homologacao/publicacao-lustoza.md, secao "Segredos".' -ForegroundColor DarkGray
