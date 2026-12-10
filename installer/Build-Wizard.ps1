param(
    [Parameter(Mandatory = $true)][string]$Destination,
    [ValidateSet('Online', 'Offline', 'Both')][string]$Mode = 'Both',
    [string]$DependencyDirectory,
    [string]$InnoCompiler,
    [string]$Version = '1.0.0'
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if (-not $DependencyDirectory) { $DependencyDirectory = Join-Path $PSScriptRoot 'assets' }
if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw 'La versione deve essere nel formato numero.numero.numero.' }
if (Test-Path -LiteralPath $Destination) { throw 'La destinazione esiste già; scegline una nuova.' }
if (-not $InnoCompiler) {
    $candidates = @(
        (Join-Path ${env:ProgramFiles} 'Inno Setup 7\ISCC.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'Inno Setup 7\ISCC.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'Inno Setup 6\ISCC.exe'),
        (Join-Path ${env:ProgramFiles} 'Inno Setup 6\ISCC.exe')
    )
    $InnoCompiler = $candidates | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
}
if (-not $InnoCompiler -or -not (Test-Path -LiteralPath $InnoCompiler -PathType Leaf)) { throw 'Compilatore Inno Setup non trovato.' }
New-Item -ItemType Directory -Path $Destination | Out-Null
$output = (Resolve-Path -LiteralPath $Destination).Path
$payload = Join-Path $output 'payload'
$components = Join-Path $output 'components'
& (Join-Path $PSScriptRoot 'Build-Payload.ps1') -Destination $payload
if ($Mode -in @('Offline', 'Both')) {
    & (Join-Path $PSScriptRoot 'Resolve-Dependencies.ps1') -SourceDirectory $DependencyDirectory -Destination $components
}
$script = Join-Path $PSScriptRoot 'SagraSoft.iss'
$common = @("/DPayloadDir=$payload", "/DOutputDir=$output", "/DBuildVersion=$Version", $script)
if ($Mode -in @('Online', 'Both')) {
    & $InnoCompiler @common
    if ($LASTEXITCODE -ne 0) { throw 'Compilazione del wizard online non riuscita.' }
}
if ($Mode -in @('Offline', 'Both')) {
    & $InnoCompiler "/DPayloadDir=$payload" "/DOutputDir=$output" "/DBuildVersion=$Version" '/DOfflineBundle' "/DAssetsDir=$components" $script
    if ($LASTEXITCODE -ne 0) { throw 'Compilazione del wizard offline non riuscita.' }
}
Write-Host "Wizard generati in: $output"
