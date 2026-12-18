param(
    [switch]$Restart,
    [string]$BuildDirectory
)

$ErrorActionPreference = 'Stop'

if (-not $env:YUNNAO_DB_URL) {
    throw 'Set YUNNAO_DB_URL to the PostgreSQL JDBC URL before starting the backends.'
}
if (-not $env:JWT_SECRET -or [Text.Encoding]::UTF8.GetByteCount($env:JWT_SECRET) -lt 32) {
    throw 'Set JWT_SECRET to a private signing key of at least 32 bytes.'
}

$project = Split-Path -Parent $PSScriptRoot
$java = 'D:\jdk17\jdk-17.0.19+10\bin\java.exe'
if (-not $BuildDirectory -and (Test-Path -LiteralPath (Join-Path $project '.local\build\main\cloud-brain-diagnosis-1.0.0.jar'))) {
    $BuildDirectory = '.local\build'
}
if ($BuildDirectory) {
    $buildRoot = (Resolve-Path -LiteralPath (Join-Path $project $BuildDirectory)).Path
    $mainJar = Join-Path $buildRoot 'main\cloud-brain-diagnosis-1.0.0.jar'
    $aiJar = Join-Path $buildRoot 'ai\brain-ai-svc-1.0.0.jar'
} else {
    $mainJar = Join-Path $project 'target\cloud-brain-diagnosis-1.0.0.jar'
    $aiJar = Join-Path $project 'brain-ai-svc\target\brain-ai-svc-1.0.0.jar'
}

foreach ($path in @($java, $mainJar, $aiJar)) {
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
        throw "File not found: $path"
    }
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
foreach ($jar in $mainJar, $aiJar) {
    $zip = [IO.Compression.ZipFile]::OpenRead($jar)
    try {
        if (-not ($zip.Entries | Where-Object FullName -Like 'BOOT-INF/lib/*' | Select-Object -First 1)) {
            throw "Build a runnable Spring Boot jar before restarting: $jar"
        }
    } finally {
        $zip.Dispose()
    }
}

$listeners = @(Get-NetTCPConnection -LocalPort 18080,8081 -State Listen -ErrorAction SilentlyContinue)
foreach ($listener in $listeners) {
    $processId = $listener.OwningProcess
    $process = Get-CimInstance Win32_Process -Filter "ProcessId=$processId"
    $name = if ($listener.LocalPort -eq 18080) { 'cloud-brain-diagnosis' } else { 'brain-ai-svc' }
    if ($process.ExecutablePath -ne $java -or $process.CommandLine -notmatch "[\\/]$name-1\.0\.0\.jar\b") {
        throw "Port $($listener.LocalPort) is being used by another application."
    }
}
if ($listeners.Count -gt 0 -and -not $Restart) { throw 'Cloud backends are already running. Use -Restart to replace them.' }

$rdsSecretFile = Join-Path $project '.local\rds.dpapi'
$password = if (Test-Path -LiteralPath $rdsSecretFile) {
    Get-Content -LiteralPath $rdsSecretFile | ConvertTo-SecureString
} else {
    Read-Host 'Enter the yunnao_app RDS password' -AsSecureString
}
if ($password.Length -eq 0) {
    $password.Dispose()
    throw 'Enter the RDS database password.'
}

$env:YUNNAO_DB_USER = 'yunnao_app'
$env:MAIN_SERVICE_URL = 'http://127.0.0.1:18080'
$env:AI_SERVICE_URL = 'http://127.0.0.1:8081'
try {
    $env:YUNNAO_DB_PASSWORD = [pscredential]::new('yunnao_app', $password).GetNetworkCredential().Password
    $driver = Get-ChildItem -Path "$env:USERPROFILE\.m2\repository\org\postgresql\postgresql\*\postgresql-*.jar" -File |
        Where-Object Name -NotMatch '(sources|javadoc)\.jar$' | Sort-Object Name -Descending | Select-Object -First 1
    if (-not $driver) { throw 'PostgreSQL JDBC driver was not found in the Maven cache.' }
    & $java -cp $driver.FullName (Join-Path $PSScriptRoot 'CheckRdsConnection.java')
    if ($LASTEXITCODE -ne 0) { throw 'RDS connection preflight failed; existing backends were kept running.' }
    $deepseekFile = Join-Path $project '.local\deepseek.dpapi'
    if (Test-Path -LiteralPath $deepseekFile) {
        $deepseek = Get-Content -LiteralPath $deepseekFile | ConvertTo-SecureString
        $env:DEEPSEEK_API_KEY = [pscredential]::new('deepseek', $deepseek).GetNetworkCredential().Password
        $deepseek.Dispose()
    }
    foreach ($processId in ($listeners.OwningProcess | Sort-Object -Unique)) {
        $oldProcess = Get-Process -Id $processId -ErrorAction SilentlyContinue
        if ($oldProcess) {
            Stop-Process -InputObject $oldProcess
            if (-not $oldProcess.WaitForExit(10000)) { throw 'A previous backend process is still stopping.' }
        }
    }

    $ai = Start-Process -FilePath $java -WorkingDirectory $project -ArgumentList '-jar', ('"' + $aiJar + '"'), '--server.port=8081', '--server.address=127.0.0.1' -WindowStyle Hidden -RedirectStandardOutput "$env:TEMP\yunnao-ai.log" -RedirectStandardError "$env:TEMP\yunnao-ai-error.log" -PassThru
    $main = Start-Process -FilePath $java -WorkingDirectory $project -ArgumentList '-jar', ('"' + $mainJar + '"'), '--server.port=18080', '--server.address=127.0.0.1' -WindowStyle Hidden -RedirectStandardOutput "$env:TEMP\yunnao-main.log" -RedirectStandardError "$env:TEMP\yunnao-main-error.log" -PassThru
    Write-Host "Launch requested. Main PID: $($main.Id) on 18080. AI PID: $($ai.Id) on 8081."
} finally {
    Remove-Item Env:YUNNAO_DB_PASSWORD -ErrorAction SilentlyContinue
    Remove-Item Env:DEEPSEEK_API_KEY -ErrorAction SilentlyContinue
    $password.Dispose()
}
