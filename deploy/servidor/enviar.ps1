<#
.SINOPSE
  PeopleFlow — monta o pacote AQUI (num container Linux) e instala no CT101 da Lustoza.

.DESCRICAO
  O CT101 tem 1 GB de memoria e 1 CPU: nada e compilado la. O pacote sai de um commit gravado (git archive), e o que
  viaja e o .tar.gz pronto, com o sha256 ao lado (o instalar.sh confere antes de abrir).

    .\deploy\servidor\enviar.ps1                         # pacote do HEAD
    .\deploy\servidor\enviar.ps1 -Versao checkpoint/1.2.10-...
    .\deploy\servidor\enviar.ps1 -Pacote dist\servidor\peopleflow-...tar.gz   # reenviar um pacote ja montado
    .\deploy\servidor\enviar.ps1 -Banco pf_homolog_pilotos -Pacote dist\servidor\peopleflow-...tar.gz  # ambiente dos pilotos (5091)

  Antes de rodar: sem uso da tela nos 10 minutos anteriores e uma copia de seguranca com rotulo
  (ssh peopleflow-hmg 'sudo /opt/peopleflow/backup.sh antes-<versao>'), baixada com o baixar-backups.ps1.
  VOLTAR: ssh peopleflow-hmg 'sudo /opt/peopleflow/instalar.sh /opt/peopleflow/releases/<pacote anterior>'
#>
[CmdletBinding()]
param(
  [string]$Servidor = 'peopleflow-hmg',
  [string]$Versao = 'HEAD',
  [string]$Pacote = '',
  [ValidateSet('pf_homolog', 'pf_homolog_pilotos')][string]$Banco = 'pf_homolog'
)

$ErrorActionPreference = 'Continue' # a checagem de verdade e o $LASTEXITCODE (o docker escreve progresso no stderr)
$raiz = Resolve-Path (Join-Path $PSScriptRoot '..\..') -ErrorAction Stop
Set-Location $raiz

if (-not $Pacote) {
  Write-Host "== 1/3 Montando o pacote ($Versao) ==" -ForegroundColor Cyan
  node deploy/servidor/montar-pacote.mjs --versao $Versao
  if ($LASTEXITCODE -ne 0) { throw 'A montagem falhou. Nada foi enviado.' }
  $Pacote = (Get-ChildItem dist\servidor\peopleflow-*.tar.gz | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
}

if (-not (Test-Path $Pacote)) { throw "Pacote nao encontrado: $Pacote" }
if (-not (Test-Path "$Pacote.sha256")) { throw "Falta o $Pacote.sha256 (o instalar.sh confere o pacote por ele)." }
$nome = Split-Path $Pacote -Leaf
$mb = [math]::Round((Get-Item $Pacote).Length / 1MB, 1)

Write-Host "== 2/3 Enviando $nome ($mb MB) ==" -ForegroundColor Cyan
scp $Pacote "$Pacote.sha256" "${Servidor}:/opt/peopleflow/releases/"
if ($LASTEXITCODE -ne 0) { throw 'Falha no scp. Nada foi instalado.' }

Write-Host '== 3/3 Instalando no servidor ==' -ForegroundColor Cyan
ssh $Servidor "sudo /opt/peopleflow/instalar.sh /opt/peopleflow/releases/$nome $Banco"
$codigo = $LASTEXITCODE
if ($codigo -eq 0) {
  Write-Host "No ar: $nome ($Banco)" -ForegroundColor Green
  $servico = if ($Banco -eq 'pf_homolog') { 'peopleflow' } else { 'peopleflow-pilotos' }
  Write-Host "  Log: ssh $Servidor 'sudo journalctl -u $servico -n 200 --no-pager'" -ForegroundColor DarkGray
} else {
  Write-Host "A instalacao falhou (codigo $codigo). A versao anterior esta em /opt/peopleflow/app.anterior." -ForegroundColor Red
  exit $codigo
}
