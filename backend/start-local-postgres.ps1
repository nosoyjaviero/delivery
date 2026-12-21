param([switch]$ConfigureOnly)

$ErrorActionPreference = "Stop"
trap {
    Write-Host "`nNo se pudo completar la configuracion: $($_.Exception.Message)" -ForegroundColor Red
    Read-Host "Presiona Enter para cerrar"
    exit 1
}

$backendDir = $PSScriptRoot
$envFile = Join-Path $backendDir ".env"
$exampleEnvFile = Join-Path $backendDir ".env.example"
$databaseUrl = "postgresql://enatega:enatega-local-win@127.0.0.1:5432/enatega_dev"
$postgresDownloadUrl = "https://www.enterprisedb.com/downloads/postgres-postgresql-downloads"

function Find-PostgresInstaller {
    $downloads = Join-Path $env:USERPROFILE "Downloads"
    Get-ChildItem -LiteralPath $downloads -File -Filter "postgresql-16*-windows-x64.exe" -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending |
        Select-Object -First 1
}

function Start-VerifiedPostgresInstaller {
    param($Installer)

    $signature = Get-AuthenticodeSignature -LiteralPath $Installer.FullName
    if ($signature.Status -ne "Valid" -or $signature.SignerCertificate.Subject -notmatch "EnterpriseDB Corporation") {
        throw "El instalador local no tiene una firma valida de EnterpriseDB: $($Installer.FullName)"
    }

    if ($Installer.Name -eq "postgresql-16.16-4-windows-x64.exe") {
        $installerHash = (Get-FileHash -LiteralPath $Installer.FullName -Algorithm SHA256).Hash
        if ($installerHash -ne "499B2596036FDD5303114F46A76B14BDC8C24F6F6AAE1474038DDBE02D200F43") {
            throw "El SHA-256 del instalador PostgreSQL 16.16-4 no coincide con el publicado."
        }
    }

    Write-Host "Se usara el instalador verificado: $($Installer.FullName)"
    Write-Host "En el instalador, define una contrasena para el usuario postgres y usa el puerto 5432."
    $installerProcess = Start-Process -FilePath $Installer.FullName -Verb RunAs -Wait -PassThru
    if ($installerProcess.ExitCode -ne 0) {
        throw "El instalador de PostgreSQL termino con codigo $($installerProcess.ExitCode)."
    }
}

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    $arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
    if ($ConfigureOnly) {
        $arguments += " -ConfigureOnly"
    }
    $elevatedProcess = Start-Process -FilePath "powershell.exe" -Verb RunAs -ArgumentList $arguments -Wait -PassThru
    exit $elevatedProcess.ExitCode
}

$psqlCommand = Get-Command psql -ErrorAction SilentlyContinue
$psqlPath = if ($psqlCommand) { $psqlCommand.Source } else { $null }
if (-not $psqlPath) {
    $psqlPath = Join-Path $env:ProgramFiles "PostgreSQL\16\bin\psql.exe"
}

if (-not (Test-Path -LiteralPath $psqlPath)) {
    $localInstaller = Find-PostgresInstaller

    if ($localInstaller) {
        Start-VerifiedPostgresInstaller -Installer $localInstaller
    }
    else {
        $wingetCommand = Get-Command winget -ErrorAction SilentlyContinue
        $wingetExitCode = 1
        if ($wingetCommand) {
            Write-Host "No se encontro un instalador local. Se intentara instalar PostgreSQL 16 desde winget."
            winget install --interactive --exact --id PostgreSQL.PostgreSQL.16 --accept-source-agreements --accept-package-agreements
            $wingetExitCode = $LASTEXITCODE
        }

        if ($wingetExitCode -eq 0) {
            $psqlPath = Join-Path $env:ProgramFiles "PostgreSQL\16\bin\psql.exe"
            if (-not (Test-Path -LiteralPath $psqlPath)) {
                throw "winget termino, pero no se encontro psql.exe. Revisa la instalacion de PostgreSQL 16."
            }
        }
        else {
            Write-Host "No se pudo instalar PostgreSQL con winget (codigo $wingetExitCode). Se abrira la descarga oficial."
            Write-Host "Descarga PostgreSQL 16 para Windows x86-64. El script esperara aqui y abrira el instalador cuando este listo."
            Start-Process -FilePath $postgresDownloadUrl

            do {
                Read-Host "Cuando termine la descarga en Downloads, presiona Enter"
                $localInstaller = Find-PostgresInstaller
                if (-not $localInstaller) {
                    Write-Host "Aun no encuentro postgresql-16*-windows-x64.exe en Downloads."
                }
                else {
                    $signature = Get-AuthenticodeSignature -LiteralPath $localInstaller.FullName
                    if ($signature.Status -ne "Valid" -or $signature.SignerCertificate.Subject -notmatch "EnterpriseDB Corporation") {
                        Write-Host "El archivo aun no tiene una firma valida de EnterpriseDB. Espera a que termine la descarga y vuelve a presionar Enter."
                        $localInstaller = $null
                    }
                }
            } while (-not $localInstaller)

            Start-VerifiedPostgresInstaller -Installer $localInstaller
        }
    }

    if (-not $psqlPath) {
        $psqlPath = Join-Path $env:ProgramFiles "PostgreSQL\16\bin\psql.exe"
    }
    if (-not (Test-Path -LiteralPath $psqlPath)) {
        throw "No se encontro psql.exe despues de instalar. Comprueba la instalacion de PostgreSQL 16."
    }
}

$postgresServices = @(Get-Service | Where-Object { $_.Name -like "postgresql*" })
if ($postgresServices.Count -eq 0) {
    throw "No se encontro el servicio de PostgreSQL. Comprueba que PostgreSQL 16 se haya instalado."
}

foreach ($service in $postgresServices) {
    if ($service.Status -ne "Running") {
        Start-Service -Name $service.Name
    }
}

$pgIsReady = Join-Path (Split-Path -Parent $psqlPath) "pg_isready.exe"
if (Test-Path -LiteralPath $pgIsReady) {
    $ready = $false
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        & $pgIsReady -h 127.0.0.1 -p 5432 -q
        if ($LASTEXITCODE -eq 0) {
            $ready = $true
            break
        }
        Start-Sleep -Seconds 2
    }
    if (-not $ready) {
        throw "PostgreSQL no respondio en 127.0.0.1:5432. Comprueba el puerto y el servicio."
    }
}

$securePassword = Read-Host "Escribe la contrasena del usuario administrador postgres" -AsSecureString
$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try {
    $adminPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
}
finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
}

$previousPgPassword = $env:PGPASSWORD
$env:PGPASSWORD = $adminPassword
try {
    $connectionArgs = @(
        "-X", "-w", "-v", "ON_ERROR_STOP=1",
        "-h", "127.0.0.1", "-p", "5432",
        "-U", "postgres", "-d", "postgres"
    )

    & $psqlPath @connectionArgs -tAc "SELECT 1;" *> $null
    if ($LASTEXITCODE -ne 0) {
        throw "No se pudo conectar como postgres. Revisa la contrasena y que PostgreSQL escuche en el puerto 5432."
    }

    $roleExists = (& $psqlPath @connectionArgs -tAc "SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'enatega');").Trim()
    if ($LASTEXITCODE -ne 0) {
        throw "No se pudo comprobar el usuario de la base de datos."
    }

    if ($roleExists -eq "t") {
        & $psqlPath @connectionArgs -c "ALTER ROLE enatega WITH LOGIN PASSWORD 'enatega-local-win';" *> $null
    }
    else {
        & $psqlPath @connectionArgs -c "CREATE ROLE enatega WITH LOGIN PASSWORD 'enatega-local-win';" *> $null
    }
    if ($LASTEXITCODE -ne 0) {
        throw "No se pudo crear o configurar el usuario enatega."
    }

    $databaseExists = (& $psqlPath @connectionArgs -tAc "SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'enatega_dev');").Trim()
    if ($LASTEXITCODE -ne 0) {
        throw "No se pudo comprobar la base de datos enatega_dev."
    }

    if ($databaseExists -eq "t") {
        & $psqlPath @connectionArgs -c "ALTER DATABASE enatega_dev OWNER TO enatega;" *> $null
        if ($LASTEXITCODE -ne 0) {
            throw "La base enatega_dev existe, pero no se pudo asignar al usuario enatega."
        }
        Write-Host "La base enatega_dev ya existia; se conservaron sus datos."
    }
    else {
        & $psqlPath @connectionArgs -c "CREATE DATABASE enatega_dev OWNER enatega;" *> $null
        if ($LASTEXITCODE -ne 0) {
            throw "No se pudo crear la base de datos enatega_dev."
        }
    }
}
finally {
    if ($null -eq $previousPgPassword) {
        Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
    }
    else {
        $env:PGPASSWORD = $previousPgPassword
    }
    $adminPassword = $null
}

if (-not (Test-Path -LiteralPath $envFile)) {
    Copy-Item -LiteralPath $exampleEnvFile -Destination $envFile
}

$envLines = [System.IO.File]::ReadAllLines($envFile)
$databaseLineFound = $false
for ($index = 0; $index -lt $envLines.Length; $index++) {
    if ($envLines[$index] -match "^DATABASE_URL=") {
        $envLines[$index] = "DATABASE_URL=$databaseUrl"
        $databaseLineFound = $true
    }
}
if (-not $databaseLineFound) {
    $envLines += "DATABASE_URL=$databaseUrl"
}

$backupFile = "$envFile.pre-local-postgres-$(Get-Date -Format 'yyyyMMdd-HHmmss').bak"
Copy-Item -LiteralPath $envFile -Destination $backupFile
[System.IO.File]::WriteAllLines($envFile, $envLines, [System.Text.UTF8Encoding]::new($false))
Write-Host "Se actualizo DATABASE_URL en backend\.env (respaldo: $backupFile)."

if ($ConfigureOnly) {
    Write-Host "PostgreSQL local quedo configurado; el iniciador aplicara las migraciones y continuara."
    exit 0
}

Write-Host "Iniciando el backend. La primera ejecucion puede tardar mientras instala dependencias y aplica migraciones."
Push-Location $backendDir
try {
    & $env:ComSpec /d /c "`"$(Join-Path $backendDir 'start.bat')`""
    if ($LASTEXITCODE -ne 0) {
        throw "start.bat termino con codigo $LASTEXITCODE."
    }
}
finally {
    Pop-Location
}
