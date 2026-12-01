param(
    [switch]$Status,
    [switch]$NoBrowser,
    [ValidateSet('All', 'Frontend', 'Backend', 'AI', 'PLANK')]
    [string]$Service = 'All'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

# Load local secrets without printing their values.
$envFile = Join-Path $root '.env'
if (Test-Path $envFile) {
    foreach ($entry in Get-Content $envFile) {
        if ([string]::IsNullOrWhiteSpace($entry) -or $entry.TrimStart().StartsWith('#')) {
            continue
        }
        $pair = $entry -split '=', 2
        if ($pair.Count -ne 2) { continue }

        $name = $pair[0].Trim()
        $value = $pair[1].Trim().Trim('"').Trim("'")
        if ($name -match '^[A-Za-z_][A-Za-z0-9_]*$' -and
            [string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name, 'Process'))) {
            Set-Item -Path ("Env:" + $name) -Value $value
        }
    }
}

if ([string]::IsNullOrWhiteSpace($env:MOTIONBOOK_DB_URL)) {
    $env:MOTIONBOOK_DB_URL = 'jdbc:postgresql://127.0.0.1:55433/motionbook'
}

function Test-Port([int]$port) {
    $listener = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue
    return $null -ne $listener
}

function Show-Status {
    foreach ($entry in @(
        @{ Name = 'Frontend'; Port = 5173; Url = 'http://127.0.0.1:5173' },
        @{ Name = 'Backend'; Port = 8081; Url = 'http://127.0.0.1:8081' },
        @{ Name = 'AI'; Port = 8000; Url = 'http://127.0.0.1:8000/internal/health' },
        @{ Name = 'PLANK'; Port = 8769; Url = 'http://127.0.0.1:8769' }
    )) {
        $state = if (Test-Port $entry.Port) { 'RUNNING' } else { 'STOPPED' }
        Write-Host ("{0,-8} | {1,4} | {2,-7} | {3}" -f $entry.Name, $entry.Port, $state, $entry.Url)
    }
}

function Ensure-Database {
    if ($env:MOTIONBOOK_DB_URL -notmatch '127\.0\.0\.1:55433') {
        Write-Host 'Using the database configured in MOTIONBOOK_DB_URL.'
        return
    }

    & docker info --format '{{.ServerVersion}}' | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Start Docker Desktop first.' }

    & docker volume inspect motionbook_home_pgdata *> $null
    if ($LASTEXITCODE -ne 0) {
        & docker volume create motionbook_home_pgdata | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'Could not create the MotionBook database volume.' }
    }

    $compose = Join-Path $root 'backend/compose.yaml'
    & docker compose -f $compose up -d db
    if ($LASTEXITCODE -ne 0) { throw 'Could not start the MotionBook database.' }

    for ($i = 0; $i -lt 45; $i++) {
        & docker exec motionbook-home-db pg_isready -U motionbook_dev -d motionbook *> $null
        if ($LASTEXITCODE -eq 0) { return }
        Start-Sleep -Seconds 1
    }
    throw 'MotionBook database did not become ready within 45 seconds.'
}

function Run-Service([string]$name) {
    switch ($name) {
        'Frontend' {
            Set-Location (Join-Path $root 'frontend')
            if (-not (Test-Path 'package.json')) { throw 'frontend/package.json is missing.' }
            if (-not (Test-Path 'node_modules/vite/bin/vite.js')) {
                Write-Host 'Frontend dependencies missing; running npm ci...'
                & npm.cmd ci
                if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' }
            }
            Write-Host 'Starting frontend on 127.0.0.1:5173'
            & npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
            if ($LASTEXITCODE -ne 0) { throw 'Frontend exited with an error.' }
        }
        'Backend' {
            # The dedicated loopback-only local launcher enables simulated purchases for UI testing.
            # A production backend started independently retains demo-enabled=false.
            if ([string]::IsNullOrWhiteSpace($env:MOTIONBOOK_DEMO_PURCHASES_ENABLED)) {
                $env:MOTIONBOOK_DEMO_PURCHASES_ENABLED = 'true'
            }
            Set-Location (Join-Path $root 'backend')
            if ([string]::IsNullOrWhiteSpace($env:JAVA_HOME)) {
                $java = Get-Command java.exe -ErrorAction SilentlyContinue
                if ($java) {
                    $env:JAVA_HOME = Split-Path (Split-Path $java.Source -Parent) -Parent
                }
            }

            if (Test-Path '.\mvnw.cmd') {
                Write-Host 'Starting backend with the project Maven Wrapper on 127.0.0.1:8081'
                & .\mvnw.cmd -B spring-boot:run
            } elseif (Get-Command mvn.cmd -ErrorAction SilentlyContinue) {
                Write-Host 'Starting backend with Maven on 127.0.0.1:8081'
                & mvn.cmd -B spring-boot:run
            } elseif (Get-Command mvn -ErrorAction SilentlyContinue) {
                Write-Host 'Starting backend with Maven on 127.0.0.1:8081'
                & mvn -B spring-boot:run
            } else {
                throw 'Backend Maven Wrapper is missing. Restore backend/mvnw.cmd.'
            }
            if ($LASTEXITCODE -ne 0) { throw 'Backend exited with an error.' }
        }
        'AI' {
            # Enable the exploratory push-up route only for the local research launcher.
            $env:MOTIONBOOK_STUDIO_RESEARCH_LAB_ENABLED = '1'
            Set-Location (Join-Path $root 'ai-server')
            $python = Join-Path $root 'ai-server/.venv/Scripts/python.exe'
            if (-not (Test-Path $python)) {
                throw 'AI Python environment missing. Create ai-server/.venv and install requirements-dev.txt.'
            }
            if (-not (Test-Path 'server/app.py')) { throw 'AI entrypoint is missing.' }
            if (-not (Test-Path (Join-Path $root 'yolo26n-pose.pt'))) {
                Write-Warning 'yolo26n-pose.pt is missing. YOLO video review cannot run until the model is installed.'
            }
            Write-Host 'Starting AI on 127.0.0.1:8000'
            & $python -m uvicorn server.app:app --host 127.0.0.1 --port 8000 --workers 1
            if ($LASTEXITCODE -ne 0) { throw 'AI exited with an error.' }
        }
        'PLANK' {
            if ([string]::IsNullOrWhiteSpace($env:MOTIONBOOK_PLANK_INTERNAL_KEY)) {
                throw 'MOTIONBOOK_PLANK_INTERNAL_KEY is required.'
            }
            if ([string]::IsNullOrWhiteSpace($env:MOTIONBOOK_PLANK_PROTOTYPE_DIR)) {
                throw 'MOTIONBOOK_PLANK_PROTOTYPE_DIR must point to the unchanged PLANK research CLI.'
            }
            $launcher = Join-Path $root 'ai-server/run-plank-service.ps1'
            & $launcher
            if ($LASTEXITCODE -ne 0) { throw 'PLANK service exited with an error.' }
        }
    }
}

Write-Host 'MotionBook development servers'
Show-Status
if ($Status) { exit 0 }

if ($Service -eq 'All' -or $Service -eq 'Backend') {
    try { Ensure-Database } catch { Write-Error $_; exit 1 }
}

if ($Service -ne 'All') {
    try { Run-Service $Service }
    catch { Write-Error $_; exit 1 }
    exit 0
}

$services = @(
    @{ Name = 'Frontend'; Port = 5173 },
    @{ Name = 'Backend'; Port = 8081 },
    @{ Name = 'AI'; Port = 8000 }
)
if (-not [string]::IsNullOrWhiteSpace($env:MOTIONBOOK_PLANK_INTERNAL_KEY) -and
    -not [string]::IsNullOrWhiteSpace($env:MOTIONBOOK_PLANK_PROTOTYPE_DIR)) {
    $services += @{ Name = 'PLANK'; Port = 8769 }
} else {
    Write-Host 'Skipping PLANK: set MOTIONBOOK_PLANK_INTERNAL_KEY and MOTIONBOOK_PLANK_PROTOTYPE_DIR to enable it.'
}
foreach ($entry in $services) {
    if (Test-Port $entry.Port) {
        Write-Host ("Skipping {0}: port {1} is already in use." -f $entry.Name, $entry.Port)
        continue
    }
    $argumentLine = '-NoProfile -NoExit -ExecutionPolicy Bypass -File "' + $PSCommandPath + '" -Service ' + $entry.Name
    Start-Process -FilePath 'powershell.exe' -ArgumentList $argumentLine -WorkingDirectory $root | Out-Null
    Write-Host ("Opened {0} server window." -f $entry.Name)
}

if (-not $NoBrowser) {
    Start-Process 'http://127.0.0.1:5173' | Out-Null
}
Write-Host ''
Write-Host 'Server windows stay open. Re-run with -Status to check ports.'
