# b10 — Cópia de segurança diária do banco da homologação (agendar no Agendador de Tarefas do Windows). Gera um arquivo
# compactado com data no destino informado pelo TI e apaga cópias com mais de 14 dias. A senha do root vem do .env da
# homologação (nunca é escrita aqui). A cifragem do destino é do TI (BitLocker ou o sistema de backup da casa).
param(
  [Parameter(Mandatory = $true)][string]$Destino,
  [string]$PastaHomologacao = 'C:\peopleflow-homolog\app'
)
$ErrorActionPreference = 'Stop'
$envFile = Join-Path $PastaHomologacao '.env'
$root = (Get-Content $envFile | Where-Object { $_ -match '^MYSQL_ROOT_PASSWORD=' }) -replace '^MYSQL_ROOT_PASSWORD=', ''
if (-not $root) { throw 'MYSQL_ROOT_PASSWORD ausente no .env da homologação.' }
$stamp = Get-Date -Format 'yyyy-MM-dd_HHmm'
$sql = Join-Path $env:TEMP "pf_homolog_$stamp.sql"
# O dump é gerado DENTRO do container e copiado como está (sem passar pelo PowerShell, que mudaria a codificação).
docker exec -e MYSQL_PWD=$root peopleflow-homolog-mysql sh -c "mysqldump -uroot --single-transaction --routines --triggers pf_homolog > /tmp/pf_homolog.sql"
docker cp peopleflow-homolog-mysql:/tmp/pf_homolog.sql $sql
docker exec peopleflow-homolog-mysql rm -f /tmp/pf_homolog.sql
Compress-Archive -Path $sql -DestinationPath (Join-Path $Destino "pf_homolog_$stamp.zip")
Remove-Item $sql
Get-ChildItem $Destino -Filter 'pf_homolog_*.zip' | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-14) } | Remove-Item
Write-Output "Cópia gerada: pf_homolog_$stamp.zip"
