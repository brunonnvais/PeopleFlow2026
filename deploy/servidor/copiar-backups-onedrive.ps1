<#
.SINOPSE
  PeopleFlow — leva as copias de seguranca ja baixadas do CT101 (C:\Users\bsnovais\peopleflow-backups\servidor\) para a pasta
  restrita no OneDrive da empresa (NSI-350) e confere o sha256 de cada uma (o da origem contra o do destino).

    .\deploy\servidor\copiar-backups-onedrive.ps1 -Destino '<pasta restrita do OneDrive>'
    .\deploy\servidor\copiar-backups-onedrive.ps1 -Destino '<pasta>' -Desde 20261230     (so as copias desse dia em diante)

  - So copia as copias cifradas (*.sql.gz.enc) e o .hmac de cada uma. Nunca decifra nada e nunca leva a chave da copia
    (backup_key), que fica fora do OneDrive.
  - So copia o que ainda nao esta no destino. Arquivo que ja esta la com sha256 diferente para tudo, sem sobrescrever.
  - Nao apaga nada, nem na origem nem no destino. Quanto tempo guardar no OneDrive esta no roteiro (roteiro-backup-onedrive-e-restauracao.md).
  - Rode depois do baixar-backups.ps1.
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$Destino,
  [string]$Origem = 'C:\Users\bsnovais\peopleflow-backups\servidor',
  # So as copias a partir deste momento (AAAAMMDD ou AAAAMMDD-HHMMSS, a data que vem no nome). Vazio: todas.
  [string]$Desde = ''
)
$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $Origem -PathType Container)) { throw "Origem nao encontrada: $Origem. Rode antes o baixar-backups.ps1." }
# A pasta do OneDrive e criada e restringida pelo Bruno no OneDrive; o script nao cria pasta, para nao gravar no lugar errado.
if (-not (Test-Path -LiteralPath $Destino -PathType Container)) { throw "Destino nao encontrado: $Destino. Crie a pasta restrita no OneDrive primeiro." }
$origemCheia = (Resolve-Path -LiteralPath $Origem).Path.TrimEnd('\')
$destinoCheio = (Resolve-Path -LiteralPath $Destino).Path.TrimEnd('\')
if ($destinoCheio -ieq $origemCheia) { throw 'Origem e destino sao a mesma pasta.' }

if ($Desde -and $Desde -notmatch '^\d{8}(-\d{6})?$') { throw 'Desde: use AAAAMMDD ou AAAAMMDD-HHMMSS.' }
$padrao = '^pf_homolog(_pilotos)?-(\d{8}-\d{6})[0-9a-z.-]*\.sql\.gz\.enc(\.hmac)?$'
$copiados = 0; $jaLa = 0
foreach ($arquivo in Get-ChildItem -LiteralPath $origemCheia -File | Sort-Object Name) {
  if ($arquivo.Name -notmatch $padrao) { continue }
  if ($Desde -and $Matches[2].Substring(0, $Desde.Length) -lt $Desde) { continue }
  $alvo = Join-Path $destinoCheio $arquivo.Name
  $sha = (Get-FileHash -LiteralPath $arquivo.FullName -Algorithm SHA256).Hash.ToLower()
  if (Test-Path -LiteralPath $alvo) {
    $shaLa = (Get-FileHash -LiteralPath $alvo -Algorithm SHA256).Hash.ToLower()
    if ($shaLa -ne $sha) { throw "sha256 diferente em $($arquivo.Name) (origem $sha, OneDrive $shaLa). Nada foi sobrescrito: confira a mao." }
    $jaLa++
    continue
  }
  Copy-Item -LiteralPath $arquivo.FullName -Destination $alvo
  $shaLa = (Get-FileHash -LiteralPath $alvo -Algorithm SHA256).Hash.ToLower()
  if ($shaLa -ne $sha) { throw "sha256 diferente depois de copiar $($arquivo.Name) (origem $sha, OneDrive $shaLa)." }
  Write-Host ("ok  {0}  {1}" -f $sha.Substring(0, 16), $arquivo.Name)
  $copiados++
}
Write-Host ("Pronto: {0} arquivo(s) copiado(s), {1} ja estava(m) no OneDrive com o mesmo sha256." -f $copiados, $jaLa)
