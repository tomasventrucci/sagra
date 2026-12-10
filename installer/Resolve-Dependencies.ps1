param(
    [Parameter(Mandatory = $true)][string]$Destination,
    [string]$SourceDirectory,
    [string[]]$ComponentId,
    [switch]$AllowDownload
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$manifest = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'dependencies.json') | ConvertFrom-Json
if ($manifest.schemaVersion -ne 1) { throw 'Versione del manifest non supportata.' }
New-Item -ItemType Directory -Force -Path $Destination | Out-Null

foreach ($component in $manifest.components) {
    if ($ComponentId -and $component.id -notin $ComponentId) { continue }
    if ($component.fileName -ne [System.IO.Path]::GetFileName($component.fileName) -or $component.sha256 -notmatch '^[a-f0-9]{64}$') {
        throw 'Manifest dipendenze non valido.'
    }
    $target = Join-Path $Destination $component.fileName
    $valid = { param($file) (Test-Path -LiteralPath $file -PathType Leaf) -and ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ieq $component.sha256) }
    if (& $valid $target) { Write-Host "$($component.id): componente verificato."; continue }
    $source = if ($SourceDirectory) { Join-Path $SourceDirectory $component.fileName } else { $null }
    if ($source -and (& $valid $source)) {
        Copy-Item -LiteralPath $source -Destination $target -Force
    } elseif ($AllowDownload) {
        $uri = [System.Uri]$component.url
        if ($uri.Scheme -ne 'https' -or $uri.Host -notin @('get.enterprisedb.com', 'github.com')) { throw 'Indirizzo dipendenza non consentito.' }
        $temporary = "$target.download"
        try {
            Invoke-WebRequest -Uri $uri.AbsoluteUri -OutFile $temporary -UseBasicParsing
            if (-not (& $valid $temporary)) { throw "Checksum non valido per $($component.id)." }
            Move-Item -LiteralPath $temporary -Destination $target -Force
        } finally {
            if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary -Force }
        }
    } else {
        throw "Componente $($component.fileName) mancante o non verificato. Fornisci il file esatto oppure abilita il download."
    }
    if (-not (& $valid $target)) { throw "Verifica finale fallita per $($component.id)." }
    Write-Host "$($component.id): componente verificato."
}
