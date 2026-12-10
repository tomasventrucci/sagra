param(
    [Parameter(Mandatory = $true)][string]$Destination,
    [string]$NodeExe = (Get-Command node.exe -ErrorAction Stop).Source
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$repo = Split-Path -Parent $PSScriptRoot
$node = (Resolve-Path -LiteralPath $NodeExe).Path
$compiler = Join-Path $repo 'server\node_modules\typescript\bin\tsc'
$clientCompiler = Join-Path $repo 'client\node_modules\typescript\bin\tsc'
$vite = Join-Path $repo 'client\node_modules\vite\bin\vite.js'
foreach ($required in @($node, $compiler, $clientCompiler, $vite, (Join-Path $repo 'server\node_modules\pg\package.json'))) {
    if (-not (Test-Path -LiteralPath $required -PathType Leaf)) { throw "Componente di build mancante: $required" }
}
if (Test-Path -LiteralPath $Destination) { throw 'La destinazione esiste già. Scegli una nuova cartella vuota: non vengono sovrascritti file.' }
$arch = & $node -p 'process.arch'
if ($LASTEXITCODE -ne 0 -or $arch -ne 'x64') { throw 'È richiesto un runtime Node.js Windows x64.' }

New-Item -ItemType Directory -Path $Destination | Out-Null
$target = (Resolve-Path -LiteralPath $Destination).Path
$serverTarget = Join-Path $target 'server'
$clientTarget = Join-Path $target 'client\dist'
New-Item -ItemType Directory -Force -Path $serverTarget, $clientTarget, (Join-Path $target 'installer'), (Join-Path $target 'runtime') | Out-Null

& $node $compiler -p (Join-Path $repo 'server\tsconfig.json') --outDir (Join-Path $serverTarget 'dist') --incremental false
if ($LASTEXITCODE -ne 0) { throw 'Compilazione server non riuscita.' }
& $node $clientCompiler --noEmit -p (Join-Path $repo 'client\tsconfig.app.json')
if ($LASTEXITCODE -ne 0) { throw 'Verifica TypeScript del client non riuscita.' }
Push-Location (Join-Path $repo 'client')
try {
    & $node $vite build --outDir $clientTarget --emptyOutDir
    if ($LASTEXITCODE -ne 0) { throw 'Compilazione client non riuscita.' }
} finally { Pop-Location }

& $node (Join-Path $PSScriptRoot 'copy-production.cjs') (Join-Path $repo 'server') (Join-Path $serverTarget 'node_modules')
if ($LASTEXITCODE -ne 0) { throw 'Copia delle dipendenze di produzione non riuscita.' }
New-Item -ItemType Directory -Force -Path (Join-Path $serverTarget 'src\db') | Out-Null
Copy-Item -LiteralPath (Join-Path $repo 'server\src\db\init.sql') -Destination (Join-Path $serverTarget 'src\db\init.sql')
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'bootstrap-db.cjs'), (Join-Path $PSScriptRoot 'check-update.cjs'), (Join-Path $PSScriptRoot 'Apply-Installation.ps1'), (Join-Path $PSScriptRoot 'Resolve-Dependencies.ps1'), (Join-Path $PSScriptRoot 'dependencies.json'), (Join-Path $PSScriptRoot 'README.md') -Destination (Join-Path $target 'installer')
Copy-Item -LiteralPath $node -Destination (Join-Path $target 'runtime\node.exe')
Write-Host "Payload applicativo creato in: $target"
Write-Host 'Non contiene dati demo, file .env o componenti di installazione esterni. Non è ancora un installer completo.'
