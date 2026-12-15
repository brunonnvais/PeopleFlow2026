<#
.SINOPSE
  PeopleFlow — baixa as copias de seguranca do CT101 para C:\Users\bsnovais\peopleflow-backups\servidor\ e confere o sha256
  de cada uma (o do servidor contra o da copia local). So as que ainda nao estao aqui. Nunca decifra nada.

    .\deploy\servidor\baixar-backups.ps1
#>
[CmdletBinding()]
param(
  [string]$Servidor = 'peopleflow-hmg',
  [string]$Destino = 'C:\Users\bsnovais\peopleflow-backups\servidor'
)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Destino | Out-Null

# O deploy le a pasta das copias pelo sudo curto (sudoers-deploy): lista e sha256, nada mais.
$linhas = ssh $Servidor 'sudo /opt/peopleflow/listar-backups.sh'
if ($LASTEXITCODE -ne 0) { throw 'Nao consegui listar as copias no servidor.' }
foreach ($linha in $linhas) {
  $sha, $nome = $linha -split '\s+', 2
  if (-not $nome -or $nome -notmatch '^pf_homolog(_pilotos)?-[0-9a-z.-]+\.sql\.gz\.enc(\.hmac)?$') { continue }
  $local = Join-Path $Destino $nome
  if (-not (Test-Path $local)) {
    ssh $Servidor "sudo /opt/peopleflow/listar-backups.sh copiar $nome" > $null
    scp "${Servidor}:/tmp/peopleflow-copia/$nome" $local
    if ($LASTEXITCODE -ne 0) { throw "Falha ao baixar $nome" }
    ssh $Servidor "sudo /opt/peopleflow/listar-backups.sh limpar" > $null
  }
  $aqui = (Get-FileHash $local -Algorithm SHA256).Hash.ToLower()
  if ($aqui -ne $sha) { throw "sha256 diferente em $nome (servidor $sha, aqui $aqui). Apague a copia local e baixe de novo." }
  Write-Host ("ok  {0}  {1}" -f $sha.Substring(0, 16), $nome)
}
