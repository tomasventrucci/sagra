param(
    [Parameter(Mandatory = $true)][string]$Payload,
    [Parameter(Mandatory = $true)][string]$RequestFile,
    [string]$ComponentSource,
    [switch]$AllowDownload,
    [switch]$EnablePrivateFirewall
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = Join-Path $env:ProgramData 'SagraSoft'
$marker = Join-Path $root 'installed.json'
$configDir = Join-Path $root 'config'
$envFile = Join-Path $configDir 'server.env'
$serviceDir = Join-Path $root 'service'
$serviceExe = Join-Path $serviceDir 'SagraSoft.exe'
$serviceXml = Join-Path $serviceDir 'SagraSoft.xml'
$pgRoot = Join-Path $root 'postgresql'
$pgData = Join-Path $root 'postgres-data'
$pgService = 'SagraSoftPostgres'
$pgBin = Join-Path $pgRoot 'bin'
$pgOwned = $true
$appService = 'SagraSoft'
$pgPort = 55432
$appPort = 3000
$isUpdate = Test-Path -LiteralPath $marker -PathType Leaf
$oldXml = $null
$serviceStopped = $false
$components = $null

function New-Secret {
    $bytes = New-Object byte[] 32
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return ([BitConverter]::ToString($bytes)).Replace('-', '').ToLowerInvariant()
}
function Protect-Directory([string]$Directory) {
    New-Item -ItemType Directory -Force -Path $Directory | Out-Null
    & icacls.exe $Directory /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Impossibile proteggere la cartella di configurazione.' }
}
function Test-PortFree([int]$Port) {
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Any, $Port)
    try { $listener.Start(); return $true } catch { return $false } finally { $listener.Stop() }
}
function Invoke-NodeJson([string]$Script, [hashtable]$Configuration) {
    $processInfo = New-Object System.Diagnostics.ProcessStartInfo
    $processInfo.FileName = Join-Path $Payload 'runtime\node.exe'
    $processInfo.Arguments = '"' + $Script + '"'
    $processInfo.UseShellExecute = $false
    $processInfo.CreateNoWindow = $true
    $processInfo.RedirectStandardInput = $true
    $processInfo.RedirectStandardOutput = $true
    $processInfo.RedirectStandardError = $true
    $processInfo.StandardOutputEncoding = New-Object System.Text.UTF8Encoding($false)
    $processInfo.StandardErrorEncoding = New-Object System.Text.UTF8Encoding($false)
    $process = [System.Diagnostics.Process]::Start($processInfo)
    $inputBytes = [System.Text.Encoding]::UTF8.GetBytes(($Configuration | ConvertTo-Json -Compress))
    $process.StandardInput.BaseStream.Write($inputBytes, 0, $inputBytes.Length)
    $process.StandardInput.Close()
    $output = $process.StandardOutput.ReadToEnd()
    $errorText = $process.StandardError.ReadToEnd()
    $process.WaitForExit()
    if ($process.ExitCode -ne 0) { throw "Configurazione database non riuscita: $errorText" }
    if ($output) { Write-Host $output.Trim() }
}
function Wait-App {
    for ($i = 0; $i -lt 40; $i++) {
        try {
            $response = Invoke-WebRequest -Uri "http://127.0.0.1:$appPort/api/users" -UseBasicParsing -TimeoutSec 2
            if ($response.StatusCode -eq 200) { return }
        } catch { Start-Sleep -Seconds 1 }
    }
    throw "Il servizio non risponde dopo l'avvio."
}
function Write-ServiceConfig([string]$ReleasePath) {
    $exe = [Security.SecurityElement]::Escape((Join-Path $ReleasePath 'runtime\node.exe'))
    $server = [Security.SecurityElement]::Escape((Join-Path $ReleasePath 'server\dist\server.js'))
    $envPath = [Security.SecurityElement]::Escape($envFile)
    $logPath = [Security.SecurityElement]::Escape((Join-Path $root 'logs'))
    $dependency = if ($pgService) { '<depend>' + [Security.SecurityElement]::Escape($pgService) + '</depend>' } else { '' }
    $xml = @"
<service>
  <id>SagraSoft</id><name>SagraSoft</name><description>Server locale SagraSoft</description>
  <executable>$exe</executable><arguments>"$server"</arguments>
  <env name="SAGRASOFT_ENV_FILE" value="$envPath" />
  <logpath>$logPath</logpath><log mode="roll" />
  <startmode>Automatic</startmode>$dependency
  <onfailure action="restart" delay="10 sec" />
</service>
"@
    [System.IO.File]::WriteAllText($serviceXml, $xml, (New-Object System.Text.UTF8Encoding($false)))
}

try {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    if (-not ([Security.Principal.WindowsPrincipal]$identity).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Sono necessari i privilegi di amministratore Windows.' }
    $Payload = (Resolve-Path -LiteralPath $Payload).Path
    if (-not (Test-Path -LiteralPath (Join-Path $Payload 'runtime\node.exe'))) { throw 'Payload applicativo incompleto.' }
    # Get-Content in Windows PowerShell 5 aggiunge proprieta' alle righe;
    # ConvertTo-Json le serializzerebbe come oggetti anziche' stringhe.
    $request = [System.IO.File]::ReadAllLines($RequestFile, [System.Text.Encoding]::UTF8)
    if (-not $isUpdate -and ($request.Count -lt 7 -or $request[0].Trim().Length -eq 0 -or $request[0].Trim().Length -gt 80 -or $request[1] -notmatch '^\d{4}$' -or $request[2] -notin @('dedicated','existing'))) { throw 'Dati di installazione non validi.' }

    if (-not $isUpdate) {
        if ((Test-Path -LiteralPath $root) -or (Get-Service -Name $appService,$pgService -ErrorAction SilentlyContinue)) { throw 'Esiste già una cartella o un servizio SagraSoft non riconosciuto. Nessun dato è stato modificato.' }
        $pgOwned = $request[2] -eq 'dedicated'
        if (-not (Test-PortFree $appPort)) { throw 'La porta 3000 è già in uso. Libera la porta prima di procedere.' }
        if ($pgOwned) {
            $existingPgAccount = $false
            try {
                $account = New-Object System.Security.Principal.NTAccount($env:COMPUTERNAME, 'SagraSoftPg')
                $null = $account.Translate([System.Security.Principal.SecurityIdentifier])
                $existingPgAccount = $true
            } catch [System.Security.Principal.IdentityNotMappedException] { }
            if ($existingPgAccount) { throw 'Esiste già un account Windows SagraSoftPg. Nessun dato è stato modificato.' }
            if (-not (Test-PortFree $pgPort)) { throw 'La porta 55432 è già in uso. Libera la porta prima di procedere.' }
            $postgresServices = @(Get-Service -ErrorAction Stop | Where-Object { $_.Name -match '^postgresql' })
            $postgresRegistry = @('HKLM:\SOFTWARE\PostgreSQL\Installations', 'HKLM:\SOFTWARE\WOW6432Node\PostgreSQL\Installations') | Where-Object { Test-Path -LiteralPath $_ }
            if ($postgresServices.Count -or $postgresRegistry) { throw "PostgreSQL risulta già installato. Riavvia il wizard e scegli l'istanza esistente per evitare modifiche alla configurazione presente." }
        } else {
            $pgPort = 0
            if (-not [int]::TryParse($request[3], [ref]$pgPort) -or $pgPort -lt 1 -or $pgPort -gt 65535) { throw 'Porta PostgreSQL non valida.' }
            $pgBin = [System.IO.Path]::GetFullPath($request[4])
            if (-not (Test-Path -LiteralPath (Join-Path $pgBin 'pg_dump.exe') -PathType Leaf) -or -not (Test-Path -LiteralPath (Join-Path $pgBin 'pg_restore.exe') -PathType Leaf)) { throw 'Cartella degli strumenti PostgreSQL non valida.' }
            if (-not $request[5]) { throw 'Inserisci la password PostgreSQL.' }
            $pgService = if ($request[6] -ne '-') { $request[6] } else { '' }
            if ($pgService -and ($pgService -notmatch '^[A-Za-z0-9_.-]{1,100}$' -or -not (Get-Service -Name $pgService -ErrorAction SilentlyContinue))) { throw 'Servizio PostgreSQL non trovato.' }
            $dumpVersion = & (Join-Path $pgBin 'pg_dump.exe') --version
            if ($LASTEXITCODE -ne 0 -or $dumpVersion -notmatch '(\d+)\.\d+') { throw 'Impossibile determinare la versione degli strumenti PostgreSQL.' }
            try { Invoke-NodeJson (Join-Path $Payload 'installer\bootstrap-db.cjs') @{ port=$pgPort; adminPassword=$request[5]; appPassword=(New-Secret); adminName=$request[0]; adminPin=$request[1]; pgDumpMajor=[int]$Matches[1]; checkOnly=$true } }
            catch { throw "Verifica preliminare PostgreSQL: $($_.Exception.Message)" }
        }
        $components = Join-Path ([System.IO.Path]::GetTempPath()) ('SagraSoft-components-' + [Guid]::NewGuid().ToString('N'))
        $resolveArgs = @{ Destination = $components }
        if (-not $pgOwned) { $resolveArgs.ComponentId = @('winsw') }
        if ($ComponentSource -and (Test-Path -LiteralPath $ComponentSource -PathType Container)) { $resolveArgs.SourceDirectory = $ComponentSource }
        if ($AllowDownload) { $resolveArgs.AllowDownload = $true }
        & (Join-Path $Payload 'installer\Resolve-Dependencies.ps1') @resolveArgs
        New-Item -ItemType Directory -Path $root | Out-Null
        Protect-Directory $root
        Protect-Directory $configDir
        $adminPassword = if ($pgOwned) { New-Secret } else { $request[5] }
        $appPassword = New-Secret
        if ($pgOwned) {
            $servicePassword = (New-Secret) + 'Aa1!'
            $optionFile = Join-Path $configDir 'postgres-install.options'
            $options = @(
                'mode=unattended', 'unattendedmodeui=none', 'enable-components=server,commandlinetools',
                'create_shortcuts=0', 'enable_acledit=1', "prefix=$($pgRoot.Replace('\','/'))", "datadir=$($pgData.Replace('\','/'))",
                "serverport=$pgPort", "servicename=$pgService", 'serviceaccount=SagraSoftPg', "servicepassword=$servicePassword", "superpassword=$adminPassword"
            )
            [System.IO.File]::WriteAllLines($optionFile, $options, (New-Object System.Text.UTF8Encoding($false)))
            try {
                $postgresInstaller = Join-Path $components 'postgresql-15.20-3-windows-x64.exe'
                $process = Start-Process -FilePath $postgresInstaller -ArgumentList @('--optionfile', ('"' + $optionFile + '"')) -Wait -PassThru -WindowStyle Hidden
                if ($process.ExitCode -ne 0) { throw "Installazione PostgreSQL non riuscita (codice $($process.ExitCode))." }
            } finally { if (Test-Path -LiteralPath $optionFile) { Remove-Item -LiteralPath $optionFile -Force } }
            $postgresConf = Join-Path $pgData 'postgresql.conf'
            Add-Content -LiteralPath $postgresConf -Value "`n# SagraSoft: database accessibile solo localmente`nlisten_addresses = '127.0.0.1'"
            Restart-Service -Name $pgService -ErrorAction Stop
            (Get-Service -Name $pgService).WaitForStatus('Running', [TimeSpan]::FromSeconds(60))
        }
        $dumpVersion = & (Join-Path $pgBin 'pg_dump.exe') --version
        if ($LASTEXITCODE -ne 0 -or $dumpVersion -notmatch '(\d+)\.\d+') { throw 'Impossibile determinare la versione degli strumenti PostgreSQL.' }
        $pgDumpMajor = [int]$Matches[1]
        try { Invoke-NodeJson (Join-Path $Payload 'installer\bootstrap-db.cjs') @{ port=$pgPort; adminPassword=$adminPassword; appPassword=$appPassword; adminName=$request[0]; adminPin=$request[1]; pgDumpMajor=$pgDumpMajor } }
        catch { throw "Creazione del database: $($_.Exception.Message)" }
        $envLines = @("PORT=$appPort", 'DB_HOST=127.0.0.1', "DB_PORT=$pgPort", 'DB_NAME=sagrasoft', 'DB_USER=sagrasoft_app', "DB_PASSWORD=$appPassword")
        [System.IO.File]::WriteAllLines($envFile, $envLines, (New-Object System.Text.UTF8Encoding($false)))
        if ($pgOwned) { [System.IO.File]::WriteAllText((Join-Path $configDir 'postgres-admin.secret'), $adminPassword, (New-Object System.Text.UTF8Encoding($false))) }
        New-Item -ItemType Directory -Force -Path $serviceDir | Out-Null
        Protect-Directory (Join-Path $root 'logs')
        Protect-Directory (Join-Path $root 'backups')
        Copy-Item -LiteralPath (Join-Path $components 'WinSW-x64.exe') -Destination $serviceExe
    } else {
        if (-not (Test-Path -LiteralPath $envFile) -or -not (Test-Path -LiteralPath $serviceExe) -or -not (Get-Service -Name $appService -ErrorAction SilentlyContinue)) { throw 'Installazione esistente incompleta: aggiornamento interrotto.' }
        $installed = Get-Content -Raw -LiteralPath $marker | ConvertFrom-Json
        $pgPort = [int]$installed.pgPort
        $pgBin = [System.IO.Path]::GetFullPath([string]$installed.pgBin)
        $pgService = [string]$installed.pgService
        $pgOwned = [bool]$installed.pgOwned
        if ($pgPort -lt 1 -or $pgPort -gt 65535 -or -not (Test-Path -LiteralPath (Join-Path $pgBin 'pg_dump.exe') -PathType Leaf) -or -not (Test-Path -LiteralPath (Join-Path $pgBin 'pg_restore.exe') -PathType Leaf)) { throw 'Strumenti PostgreSQL non disponibili.' }
        $releaseRoot = [System.IO.Path]::GetFullPath((Join-Path $root 'releases') + '\')
        $previousRelease = [System.IO.Path]::GetFullPath([string]$installed.release)
        if (-not $previousRelease.StartsWith($releaseRoot, [StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $previousRelease -PathType Container)) { throw 'Configurazione installazione non valida.' }
        $envMap = @{}
        foreach ($line in Get-Content -LiteralPath $envFile) { if ($line -match '^([A-Z_]+)=(.*)$') { $envMap[$Matches[1]] = $Matches[2] } }
        if ($envMap.DB_HOST -ne '127.0.0.1' -or $envMap.DB_NAME -ne 'sagrasoft' -or $envMap.DB_USER -ne 'sagrasoft_app' -or $envMap.DB_PORT -ne "$pgPort" -or $envMap.DB_PASSWORD -notmatch '^[a-f0-9]{64}$') { throw 'Configurazione database non riconosciuta.' }
        $oldXml = [System.IO.File]::ReadAllText($serviceXml)
        Stop-Service -Name $appService -ErrorAction Stop
        $serviceStopped = $true
        (Get-Service -Name $appService).WaitForStatus('Stopped', [TimeSpan]::FromSeconds(45))
        $backupPath = Join-Path (Join-Path $root 'backups') ('sagrasoft-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [Guid]::NewGuid().ToString('N') + '.dump')
        Invoke-NodeJson (Join-Path $Payload 'installer\check-update.cjs') @{ port=$pgPort; database='sagrasoft'; user='sagrasoft_app'; password=$envMap.DB_PASSWORD; pgDumpPath=(Join-Path $pgBin 'pg_dump.exe'); pgRestorePath=(Join-Path $pgBin 'pg_restore.exe'); backupPath=$backupPath }
    }

    $release = Join-Path (Join-Path $root 'releases') ((Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $release -Force | Out-Null
    Copy-Item -Path (Join-Path $Payload '*') -Destination $release -Recurse -Force
    Write-ServiceConfig $release
    if (-not $isUpdate) {
        & $serviceExe install
        if ($LASTEXITCODE -ne 0) { throw 'Registrazione del servizio SagraSoft non riuscita.' }
    }
    Start-Service -Name $appService -ErrorAction Stop
    (Get-Service -Name $appService).WaitForStatus('Running', [TimeSpan]::FromSeconds(45))
    Wait-App
    if ($EnablePrivateFirewall -and -not (Get-NetFirewallRule -Name 'SagraSoft-Private-TCP-3000' -ErrorAction SilentlyContinue)) {
        New-NetFirewallRule -Name 'SagraSoft-Private-TCP-3000' -DisplayName 'SagraSoft (rete privata)' -Direction Inbound -Action Allow -Protocol TCP -LocalPort $appPort -Profile Private | Out-Null
    }
    $markerTemp = Join-Path $root ('installed-' + [Guid]::NewGuid().ToString('N') + '.tmp')
    $markerData = @{ release=$release; pgPort=$pgPort; pgBin=$pgBin; pgService=$pgService; pgOwned=$pgOwned; installedAt=(Get-Date).ToUniversalTime().ToString('o') } | ConvertTo-Json
    [System.IO.File]::WriteAllText($markerTemp, $markerData, (New-Object System.Text.UTF8Encoding($false)))
    if ($isUpdate) {
        $markerBackup = Join-Path $root ('installed-backup-' + [Guid]::NewGuid().ToString('N') + '.tmp')
        [System.IO.File]::Replace($markerTemp, $marker, $markerBackup)
        Remove-Item -LiteralPath $markerBackup -Force -ErrorAction SilentlyContinue
    }
    else { [System.IO.File]::Move($markerTemp, $marker) }
    $serviceStopped = $false
    Write-Host 'Installazione completata.'
} catch {
    if ($isUpdate -and $serviceStopped) {
        try {
            Stop-Service -Name $appService -ErrorAction SilentlyContinue
            (Get-Service -Name $appService).WaitForStatus('Stopped', [TimeSpan]::FromSeconds(45))
            if ($null -ne $oldXml) { [System.IO.File]::WriteAllText($serviceXml, $oldXml, (New-Object System.Text.UTF8Encoding($false))) }
            Start-Service -Name $appService -ErrorAction Stop
            (Get-Service -Name $appService).WaitForStatus('Running', [TimeSpan]::FromSeconds(45))
            Wait-App
        } catch { Write-Error 'Impossibile riavviare la versione precedente: verifica il servizio SagraSoft.' -ErrorAction Continue }
    }
    $failureMessage = $_.Exception.Message
    try { [System.IO.File]::WriteAllText(($RequestFile + '.error'), $failureMessage, (New-Object System.Text.UTF8Encoding($false))) } catch { }
    Write-Error $failureMessage -ErrorAction Continue
    exit 1
} finally {
    if (Test-Path -LiteralPath $RequestFile) { Remove-Item -LiteralPath $RequestFile -Force }
    if ($components -and (Test-Path -LiteralPath $components -PathType Container)) {
        $resolvedComponents = (Resolve-Path -LiteralPath $components).Path
        $resolvedTemp = (Resolve-Path -LiteralPath ([System.IO.Path]::GetTempPath())).Path.TrimEnd('\')
        if ([System.IO.Path]::GetDirectoryName($resolvedComponents).TrimEnd('\') -eq $resolvedTemp -and
            [System.IO.Path]::GetFileName($resolvedComponents) -match '^SagraSoft-components-[a-f0-9]{32}$') {
            Remove-Item -LiteralPath $resolvedComponents -Recurse -Force -ErrorAction SilentlyContinue
        }
    }
}
