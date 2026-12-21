param(
  [string]$Module,
  [string]$AppName = 'Enatega',
  [ValidateRange(1, 65535)]
  [int]$Port = 8000,
  [ValidateSet('MULTI', 'SINGLE', 'TOGGLE')]
  [string]$VendorMode = 'MULTI',
  [ValidateSet('true', 'false')]
  [string]$IsWeb = 'false',
  [ValidateSet('true', 'false')]
  [string]$IsAdmin = 'false',
  [switch]$BothWebModes,
  [switch]$InteractiveBatch,
  [switch]$BackendOnly
)

$ErrorActionPreference = 'Stop'
$script:isWebMode = $IsWeb -ieq 'true'
$script:isAdminMode = $IsAdmin -ieq 'true'
$repositoryRoot = Split-Path -Parent $PSScriptRoot
$backendDirectory = Join-Path $repositoryRoot 'backend'
$modules = @(
  'enatega-multivendor-app',
  'enatega-multivendor-rider',
  'enatega-multivendor-store',
  'enatega-multivendor-web',
  'enatega-multivendor-admin',
  'enatega-singlevendor-admin',
  'enatega-business-portal'
)
$script:activeTunnels = [System.Collections.Generic.List[object]]::new()

function Find-Cloudflared {
  $command = Get-Command cloudflared.exe -ErrorAction SilentlyContinue |
    Select-Object -First 1
  if (-not $command) {
    $command = Get-Command cloudflared -ErrorAction SilentlyContinue |
      Select-Object -First 1
  }
  if ($command) {
    return [string]$command.Source
  }

  foreach ($candidate in @(
      (Join-Path ${env:ProgramFiles(x86)} 'cloudflared\cloudflared.exe'),
      (Join-Path $env:ProgramFiles 'cloudflared\cloudflared.exe'),
      (Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links\cloudflared.exe'),
      (Join-Path $env:LOCALAPPDATA 'Enatega\bin\cloudflared.exe')
    )) {
    if ($candidate -and (Test-Path -LiteralPath $candidate -PathType Leaf)) {
      return $candidate
    }
  }
  return $null
}

function Install-CloudflaredFromOfficialRelease {
  $architecture = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString()
  $assetArchitecture = switch ($architecture) {
    'X64' { 'amd64'; break }
    'Arm64' {
      Write-Warning 'Cloudflare no ofrece un binario ARM64 en su publicacion actual; se usara x64 mediante la emulacion de Windows.'
      'amd64'
      break
    }
    'X86' { '386'; break }
    default { throw "Arquitectura de Windows no compatible con cloudflared: $architecture." }
  }
  $assetName = "cloudflared-windows-$assetArchitecture.exe"
  $headers = @{
    Accept = 'application/vnd.github+json'
    'User-Agent' = 'Enatega-Windows-Launcher'
  }
  $release = Invoke-RestMethod `
    -Uri 'https://api.github.com/repos/cloudflare/cloudflared/releases/latest' `
    -Headers $headers -ErrorAction Stop
  $asset = $release.assets | Where-Object { $_.name -eq $assetName } | Select-Object -First 1
  if (-not $asset -or -not $asset.browser_download_url) {
    throw "La version oficial no incluye el archivo requerido: $assetName."
  }

  $installDirectory = Join-Path $env:LOCALAPPDATA 'Enatega\bin'
  $destination = Join-Path $installDirectory 'cloudflared.exe'
  $temporaryFile = Join-Path ([System.IO.Path]::GetTempPath()) "cloudflared-$([Guid]::NewGuid().ToString('N')).exe"
  try {
    Write-Host "Descargando cloudflared $($release.tag_name) desde la publicacion oficial de Cloudflare..."
    Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $temporaryFile -Headers @{
      'User-Agent' = 'Enatega-Windows-Launcher'
    } -ErrorAction Stop

    $signature = Get-AuthenticodeSignature -FilePath $temporaryFile
    if ($signature.Status -ne 'Valid' -or
      $signature.SignerCertificate.Subject -notmatch 'CN="?Cloudflare, Inc\.?"?') {
      throw 'La firma digital del archivo no es valida o no pertenece a Cloudflare, Inc.; se cancelo la instalacion.'
    }

    New-Item -ItemType Directory -Path $installDirectory -Force | Out-Null
    Move-Item -LiteralPath $temporaryFile -Destination $destination -Force
    return $destination
  } finally {
    if (Test-Path -LiteralPath $temporaryFile) {
      Remove-Item -LiteralPath $temporaryFile -Force
    }
  }
}
function Ensure-Cloudflared {
  $path = Find-Cloudflared
  if ($path) {
    return $path
  }

  $downloadPage = 'https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/'
  $winget = Get-Command winget.exe -ErrorAction SilentlyContinue
  if ($winget) {
    Write-Host 'Cloudflared no esta instalado. Intentando instalarlo desde el catalogo oficial de WinGet...'
    $installOutput = @(& $winget.Source install --exact --id Cloudflare.cloudflared --silent --accept-source-agreements --accept-package-agreements 2>&1)
    $installExitCode = $LASTEXITCODE
    if ($installOutput) {
      $installOutput | ForEach-Object { Write-Host $_ }
    }
    if ($installExitCode -eq 0) {
      $path = Find-Cloudflared
      if ($path) {
        return $path
      }
    }
  }

  try {
    return Install-CloudflaredFromOfficialRelease
  } catch {
    Start-Process $downloadPage
    throw "No se pudo instalar cloudflared automaticamente. Se abrio la pagina oficial para instalarlo manualmente. Detalle: $($_.Exception.Message)"
  }
}

function Test-LocalPort {
  param([Parameter(Mandatory = $true)][int]$PortNumber)

  $client = [System.Net.Sockets.TcpClient]::new()
  try {
    $connection = $client.ConnectAsync('127.0.0.1', $PortNumber)
    try {
      [void]$connection.Wait(800)
    } catch {
    }
    return $client.Connected
  } finally {
    $client.Dispose()
  }
}

function Stop-ExistingEnategaBackend {
  param([Parameter(Mandatory = $true)][int]$PortNumber)

  if (-not (Test-LocalPort -PortNumber $PortNumber)) {
    return
  }

  $connections = @(
    Get-NetTCPConnection -LocalPort $PortNumber -State Listen -ErrorAction SilentlyContinue
  )
  $processIds = @(
    $connections |
      Select-Object -ExpandProperty OwningProcess -Unique
  )
  if ($processIds.Count -eq 0) {
    throw "El puerto $PortNumber esta ocupado, pero Windows no permitio identificar su proceso. Deten manualmente el servicio que lo usa y vuelve a iniciar."
  }

  $backendPython = [System.IO.Path]::GetFullPath(
    (Join-Path $backendDirectory '.venv\Scripts\python.exe')
  )
  $runserverPattern = '(?i)manage\.py["'']?\s+runserver\b.*(?:0\.0\.0\.0|127\.0\.0\.1|localhost):' +
    [regex]::Escape([string]$PortNumber) + '(?:\s|$)'
  $backendProcesses = @{}
  $backendOrder = [System.Collections.Generic.List[object]]::new()
  $otherProcesses = @()
  foreach ($processId in $processIds) {
    $chain = @()
    $foundBackendVenv = $false
    $currentId = $processId
    for ($depth = 0; $depth -lt 8 -and $currentId; $depth++) {
      $process = Get-CimInstance -ClassName Win32_Process `
        -Filter "ProcessId = $currentId" -ErrorAction Stop
      if (-not $process -or -not $process.ExecutablePath -or
        -not $process.CommandLine -or
        [System.IO.Path]::GetFileName($process.ExecutablePath) -ine 'python.exe' -or
        $process.CommandLine -notmatch $runserverPattern) {
        break
      }
      $chain += $process
      if ([System.IO.Path]::GetFullPath($process.ExecutablePath) -ieq $backendPython) {
        $foundBackendVenv = $true
      }
      $currentId = $process.ParentProcessId
    }
    if ($foundBackendVenv) {
      for ($index = $chain.Count - 1; $index -ge 0; $index--) {
        $member = $chain[$index]
        if (-not $backendProcesses.ContainsKey([int]$member.ProcessId)) {
          $backendProcesses[[int]$member.ProcessId] = $member
          $backendOrder.Add($member)
        }
      }
    } else {
      $otherProcesses += "PID $processId"
    }
  }

  if ($otherProcesses.Count -gt 0 -or $backendProcesses.Count -eq 0) {
    $owners = if ($otherProcesses.Count) { $otherProcesses -join ', ' } else { 'proceso desconocido' }
    throw "El puerto $PortNumber esta ocupado por $owners. No se detuvo ningun proceso; cierra el servicio manualmente y vuelve a iniciar."
  }

  Write-Warning "El backend local de Enatega ocupa el puerto $PortNumber. El modo Internet debe reiniciarlo para configurar el host y CORS del tunel."
  if ((Read-Host 'Escribe DETENER para cerrar solo ese backend y continuar') -cne 'DETENER') {
    throw 'Operacion cancelada. Deten el backend local con Ctrl+C o vuelve a iniciar el modo Internet.'
  }

  # Stop the autoreloader before its child so it cannot restart the server.
  foreach ($member in $backendOrder) {
    if (Get-Process -Id $member.ProcessId -ErrorAction SilentlyContinue) {
      try {
        Stop-Process -Id $member.ProcessId -ErrorAction Stop
      } catch {
        if (Get-Process -Id $member.ProcessId -ErrorAction SilentlyContinue) {
          throw
        }
      }
    }
  }
  for ($attempt = 0; $attempt -lt 20; $attempt++) {
    if (-not (Test-LocalPort -PortNumber $PortNumber)) {
      Write-Host 'Backend local detenido; se iniciara con la configuracion temporal de Internet.'
      return
    }
    Start-Sleep -Milliseconds 250
  }
  throw "El backend se detuvo, pero el puerto $PortNumber sigue ocupado. Deten manualmente el proceso restante y vuelve a iniciar."
}

function New-DjangoSecret {
  $bytes = New-Object byte[] 48
  $generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    $generator.GetBytes($bytes)
  } finally {
    $generator.Dispose()
  }
  return [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

function Read-TunnelOutput {
  param([string[]]$Paths)

  $output = [System.Collections.Generic.List[string]]::new()
  foreach ($path in $Paths) {
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
      continue
    }

    $readComplete = $false
    $lastReadError = $null
    for ($attempt = 0; $attempt -lt 5; $attempt++) {
      $stream = $null
      $reader = $null
      try {
        $stream = [System.IO.File]::Open(
          $path,
          [System.IO.FileMode]::Open,
          [System.IO.FileAccess]::Read,
          [System.IO.FileShare]::ReadWrite
        )
        $reader = [System.IO.StreamReader]::new(
          $stream,
          [System.Text.Encoding]::UTF8,
          $true
        )
        $output.Add($reader.ReadToEnd())
        $readComplete = $true
        break
      } catch [System.IO.IOException] {
        $lastReadError = $_.Exception
        if ($attempt -lt 4) {
          Start-Sleep -Milliseconds 100
        }
      } finally {
        if ($reader) {
          $reader.Dispose()
        } elseif ($stream) {
          $stream.Dispose()
        }
      }
    }

    if (-not $readComplete) {
      throw [System.IO.IOException]::new(
        "No se pudo leer el log '$path' porque sigue ocupado.",
        $lastReadError
      )
    }
  }

  return ($output -join [Environment]::NewLine)
}

function Start-QuickTunnel {
  param(
    [Parameter(Mandatory = $true)][string]$Name,
    [Parameter(Mandatory = $true)][int]$LocalPort
  )

  if ($script:cloudflaredPath -isnot [string] -or
    -not (Test-Path -LiteralPath $script:cloudflaredPath -PathType Leaf)) {
    throw 'No se resolvio una ruta valida al ejecutable cloudflared.'
  }

  $logName = "enatega-$Name-$([Guid]::NewGuid().ToString('N'))"
  $stdoutPath = Join-Path ([System.IO.Path]::GetTempPath()) "$logName.out.log"
  $stderrPath = Join-Path ([System.IO.Path]::GetTempPath()) "$logName.err.log"
  $process = Start-Process -FilePath $script:cloudflaredPath `
    -ArgumentList @('tunnel', '--url', "http://127.0.0.1:$LocalPort", '--no-autoupdate') `
    -RedirectStandardOutput $stdoutPath -RedirectStandardError $stderrPath `
    -WindowStyle Hidden -PassThru
  $tunnel = [pscustomobject]@{
    Name = $Name
    Process = $process
    Logs = @($stdoutPath, $stderrPath)
    Url = $null
  }
  [void]$script:activeTunnels.Add($tunnel)

  $lastLogReadError = $null
  for ($attempt = 0; $attempt -lt 60; $attempt++) {
    $process.Refresh()
    if ($process.HasExited) {
      break
    }
    try {
      $logs = Read-TunnelOutput -Paths $tunnel.Logs
    } catch [System.IO.IOException] {
      $lastLogReadError = $_.Exception
      Start-Sleep -Seconds 1
      continue
    }
    $match = [regex]::Match($logs, 'https://[a-zA-Z0-9-]+\.trycloudflare\.com')
    if ($match.Success) {
      $tunnel.Url = $match.Value
      return $tunnel
    }
    Start-Sleep -Seconds 1
  }

  $diagnosticsText = ''
  try {
    $diagnosticsText = Read-TunnelOutput -Paths $tunnel.Logs
  } catch [System.IO.IOException] {
    $lastLogReadError = $_.Exception
  }
  $diagnostics = ($diagnosticsText -split '\r?\n' |
    Select-Object -Last 12) -join [Environment]::NewLine
  if ($lastLogReadError) {
    $diagnostics += "`nNo se pudo leer completamente el log del tunel: $($lastLogReadError.Message)"
  }
  throw "No se pudo crear el tunel Cloudflare para $Name en 60 segundos.`n$diagnostics"
}

function Start-Backend {
  param(
    [Parameter(Mandatory = $true)][string]$AllowedHost,
    [string[]]$FrontendUrls = @()
  )

  $env:DJANGO_DEBUG = 'false'
  $env:DJANGO_SECRET_KEY = New-DjangoSecret
  $env:DJANGO_ALLOWED_HOSTS = "localhost,127.0.0.1,$AllowedHost"
  $env:DJANGO_CORS_ALLOWED_ORIGINS = $FrontendUrls -join ','

  Write-Host 'Iniciando Django con depuracion desactivada y hosts permitidos limitados...'
  $process = Start-Process -FilePath $env:ComSpec `
    -ArgumentList @('/k', 'call start.bat') `
    -WorkingDirectory $backendDirectory -PassThru
  Wait-ForPort -PortNumber 8000 -Process $process -Description 'Backend Django' -TimeoutSeconds 900
}

function Wait-ForPort {
  param(
    [Parameter(Mandatory = $true)][int]$PortNumber,
    [Parameter(Mandatory = $true)][System.Diagnostics.Process]$Process,
    [Parameter(Mandatory = $true)][string]$Description,
    [int]$TimeoutSeconds = 300
  )

  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  $lastNotice = Get-Date
  while ((Get-Date) -lt $deadline) {
    $Process.Refresh()
    if ($Process.HasExited) {
      throw "$Description termino antes de abrir el puerto $PortNumber. Revisa su ventana."
    }
    if (Test-LocalPort -PortNumber $PortNumber) {
      return
    }
    if (((Get-Date) - $lastNotice).TotalSeconds -ge 30) {
      Write-Host "Esperando que $Description responda en localhost:$PortNumber..."
      $lastNotice = Get-Date
    }
    Start-Sleep -Seconds 2
  }
  throw "$Description no respondio en localhost:$PortNumber despues de $TimeoutSeconds segundos. Revisa su ventana."
}

function Install-ModuleDependencies {
  param([Parameter(Mandatory = $true)][string]$Directory)

  $runtime = if ($Directory -in @('enatega-multivendor-web', 'enatega-multivendor-admin', 'enatega-singlevendor-admin', 'enatega-business-portal')) {
    'next.cmd'
  } else {
    'expo.cmd'
  }
  $modulePath = Join-Path $repositoryRoot $Directory
  $runtimePath = Join-Path $modulePath "node_modules\.bin\$runtime"
  if (-not (Test-Path -LiteralPath $runtimePath)) {
    Write-Host "Instalando dependencias de $script:AppName con npm ci..."
    Push-Location $modulePath
    try {
      & npm ci
      if ($LASTEXITCODE -ne 0) {
        throw "npm ci termino con codigo $LASTEXITCODE."
      }
    } finally {
      Pop-Location
    }
  }
}

function Set-FrontendEnvironment {
  param([Parameter(Mandatory = $true)][string]$ApiUrl)

  $graphqlUrl = "$ApiUrl/graphql"
  $websocketUrl = $ApiUrl.Replace('https://', 'wss://') + '/graphql'
  $baseUrl = "$ApiUrl/"

  $env:NEXT_PUBLIC_SERVER_URL = $baseUrl
  $env:NEXT_PUBLIC_WS_SERVER_URL = $ApiUrl.Replace('https://', 'wss://') + '/'
  $env:NEXT_PUBLIC_MAPS_API_URL = $ApiUrl
  $env:NEXT_PUBLIC_SINGLE_VENDOR_SERVER_URL = $baseUrl
  $env:NEXT_PUBLIC_SINGLE_VENDOR_WS_SERVER_URL = $ApiUrl.Replace('https://', 'wss://') + '/'
  $env:NEXT_PUBLIC_SINGLE_VENDOR_REST_URL = $baseUrl
  $env:NEXT_PUBLIC_API_URL = $baseUrl
  $env:NEXT_PUBLIC_VENDOR_MODE = if ($VendorMode -eq 'TOGGLE') { '' } else { $VendorMode }
  if ($VendorMode -eq 'SINGLE') {
    $env:NEXT_PUBLIC_SINGLE_VENDOR_ENABLED = 'true'
  } else {
    $env:NEXT_PUBLIC_SINGLE_VENDOR_ENABLED = 'false'
  }

  $env:EXPO_PUBLIC_GRAPHQL_URL = $graphqlUrl
  $env:EXPO_PUBLIC_LOCAL_RIDER_BANK_API = if ($Module -eq 'enatega-multivendor-rider') { 'true' } else { '' }
  $env:EXPO_PUBLIC_WS_GRAPHQL_URL = $websocketUrl
  $env:EXPO_PUBLIC_SERVER_URL = $baseUrl
  $env:EXPO_PUBLIC_REST_URL = $baseUrl
  $env:EXPO_PUBLIC_MAPS_API_URL = $ApiUrl
  $env:EXPO_PUBLIC_SINGLE_VENDOR_GRAPHQL_URL = $graphqlUrl
  $env:EXPO_PUBLIC_SINGLE_VENDOR_WS_GRAPHQL_URL = $websocketUrl
  $env:EXPO_PUBLIC_SINGLE_VENDOR_REST_URL = $baseUrl
  $env:EXPO_PUBLIC_SINGLE_VENDOR_ENABLED = if ($VendorMode -eq 'SINGLE') { 'true' } else { 'false' }
  $env:ENATEGA_NEXT_ALLOWED_DEV_ORIGINS = ''
  if ($VendorMode -eq 'TOGGLE') {
    $env:EXPO_PUBLIC_VENDOR_MODE = ''
  } else {
    $env:EXPO_PUBLIC_VENDOR_MODE = $VendorMode
  }
}

function Start-Frontend {
  param(
    [Parameter(Mandatory = $true)][string]$Directory,
    [Parameter(Mandatory = $true)][int]$FrontendPort,
    [bool]$WebMode,
    [string]$FrontendName = $script:AppName,
    [string]$FrontendVendorMode,
    [string]$FrontendUrl
  )

  $isNext = $Directory -in @('enatega-multivendor-web', 'enatega-multivendor-admin', 'enatega-singlevendor-admin', 'enatega-business-portal')
  if ($isNext) {
    $env:NEXT_PUBLIC_VENDOR_MODE = $FrontendVendorMode
    $env:NEXT_PUBLIC_SINGLE_VENDOR_ENABLED = if ($FrontendVendorMode -eq 'SINGLE') { 'true' } else { 'false' }
    $env:ENATEGA_NEXT_ALLOWED_DEV_ORIGINS = if ($FrontendUrl) { ([uri]$FrontendUrl).Host } else { '' }
    $command = "npm run dev -- --port $FrontendPort"
  } elseif ($WebMode) {
    $command = "npm run web -- --port $FrontendPort"
  } else {
    $command = "npm start -- --dev-client --tunnel --port $FrontendPort"
  }

  Write-Host "Iniciando $FrontendName..."
  $process = Start-Process -FilePath $env:ComSpec `
    -ArgumentList @('/k', $command) `
    -WorkingDirectory (Join-Path $repositoryRoot $Directory) -PassThru
  Wait-ForPort -PortNumber $FrontendPort -Process $process -Description $FrontendName
}

if ($InteractiveBatch -and ($BackendOnly -or $BothWebModes)) {
  throw 'InteractiveBatch no se puede combinar con BackendOnly ni BothWebModes.'
}

$apps = @()
if ($InteractiveBatch) {
  $availableApps = [ordered]@{
    '1' = @{ Directory = 'enatega-multivendor-web'; Name = 'Web multivendedor'; Port = 3000; Mode = 'MULTI'; Web = $true }
    '2' = @{ Directory = 'enatega-multivendor-admin'; Name = 'Panel multivendedor'; Port = 3001; Mode = 'MULTI'; Web = $true; Admin = $true }
    '3' = @{ Directory = 'enatega-singlevendor-admin'; Name = 'Panel monovendedor'; Port = 3002; Mode = 'SINGLE'; Web = $true; Admin = $true }
    '4' = @{ Directory = 'enatega-multivendor-store'; Name = 'App de tienda'; Port = 8082; Mode = 'TOGGLE'; Web = $false }
    '5' = @{ Directory = 'enatega-multivendor-app'; Name = 'App de cliente multivendedor'; Port = 8081; Mode = 'MULTI'; Web = $false }
    '6' = @{ Directory = 'enatega-multivendor-rider'; Name = 'App de repartidor'; Port = 8087; Mode = 'TOGGLE'; Web = $false }
    '8' = @{ Directory = 'enatega-multivendor-app'; Name = 'Cliente multivendedor en navegador'; Port = 8083; Mode = 'MULTI'; Web = $true }
    '9' = @{ Directory = 'enatega-multivendor-rider'; Name = 'Repartidor en navegador'; Port = 8084; Mode = 'TOGGLE'; Web = $true }
    'A' = @{ Directory = 'enatega-multivendor-store'; Name = 'Tienda en navegador'; Port = 8085; Mode = 'TOGGLE'; Web = $true }
    'F' = @{ Directory = 'enatega-multivendor-app'; Name = 'App de cliente monovendedor'; Port = 8088; Mode = 'SINGLE'; Web = $false }
    'G' = @{ Directory = 'enatega-multivendor-app'; Name = 'Cliente monovendedor en navegador'; Port = 8086; Mode = 'SINGLE'; Web = $true }
    'I' = @{ Directory = 'enatega-multivendor-web'; Name = 'Web monovendedor'; Port = 3003; Mode = 'SINGLE'; Web = $true }
    'K' = @{ Directory = 'enatega-business-portal'; Name = 'Portal de negocios'; Port = 3004; Mode = 'MULTI'; Web = $true }
    'L' = @{ Directory = 'enatega-multivendor-rider'; Name = 'Web de repartidor'; Port = 8089; Mode = 'TOGGLE'; Web = $true }
  }
  Write-Host 'Elige las aplicaciones que compartiran una API temporal:'
  foreach ($key in $availableApps.Keys) {
    Write-Host "  $key. $($availableApps[$key].Name)"
  }
  $selection = (Read-Host 'Opciones separadas por coma, por ejemplo 1,I,K').Split(',')
  $keys = @($selection | ForEach-Object { $_.Trim().ToUpperInvariant() })
  if ($keys.Count -eq 0 -or @($keys | Where-Object { -not $availableApps.Contains($_) }).Count -gt 0) {
    throw 'Seleccion no valida. Usa las opciones indicadas, separadas por comas.'
  }
  if (@($keys | Select-Object -Unique).Count -ne $keys.Count) {
    throw 'No repitas opciones en la misma sesion.'
  }
  $apps = @($keys | ForEach-Object { $availableApps[$_] })
} elseif (-not $BackendOnly) {
  if ($BothWebModes) {
    $apps = @(
      @{ Directory = $Module; Name = 'Web multivendedor'; Port = 3000; Mode = 'MULTI'; Web = $true },
      @{ Directory = $Module; Name = 'Web monovendedor'; Port = 3003; Mode = 'SINGLE'; Web = $true }
    )
  } else {
    $apps = @(@{ Directory = $Module; Name = $AppName; Port = $Port; Mode = $VendorMode; Web = $script:isWebMode; Admin = $script:isAdminMode })
  }
}

if (-not $BackendOnly -and
  (-not (Get-Command node -ErrorAction SilentlyContinue) -or
    -not (Get-Command npm -ErrorAction SilentlyContinue))) {
  throw 'No se encontro Node.js/npm. Instala Node.js LTS y vuelve a intentarlo.'
}
if (-not $BackendOnly -and -not $InteractiveBatch -and $Module -notin $modules) {
  throw "Modulo de Enatega no reconocido: $Module."
}
if ($BothWebModes -and
  ($Module -ne 'enatega-multivendor-web' -or -not $script:isWebMode)) {
  throw 'BothWebModes solo se puede usar para las webs multivendedor/monovendedor.'
}
if (-not (Test-Path -LiteralPath (Join-Path $backendDirectory 'start.bat'))) {
  throw 'No se encontro backend\start.bat.'
}
if (-not $BackendOnly) {
  foreach ($app in $apps) {
    if (Test-LocalPort -PortNumber $app.Port) {
      throw "El puerto $($app.Port) ya esta ocupado. Cierra primero la aplicacion local y vuelve a intentarlo."
    }
  }
}
if (@($apps | Where-Object { $_.Admin }).Count -gt 0) {
  Write-Warning 'Vas a publicar un panel administrativo. Cualquier persona con la URL temporal podra abrirlo; Cloudflare Quick Tunnel no añade autenticacion.'
  if ((Read-Host 'Escribe PUBLICAR para confirmar la exposicion temporal') -cne 'PUBLICAR') {
    Write-Host 'Operacion cancelada; no se inicio ningun tunel.'
    exit 0
  }
}

Stop-ExistingEnategaBackend -PortNumber 8000

$script:AppName = $AppName
$script:frontendUrls = @()
$script:cloudflaredPath = Ensure-Cloudflared
foreach ($directory in @($apps | ForEach-Object { $_.Directory } | Select-Object -Unique)) {
  Install-ModuleDependencies -Directory $directory
}

try {
  Write-Host 'Creando un tunel temporal para la API local...'
  $apiTunnel = Start-QuickTunnel -Name 'api' -LocalPort 8000
  $apiUrl = $apiTunnel.Url
  $apiHost = ([uri]$apiUrl).Host
  $apiWebSocketUrl = $apiUrl.Replace('https://', 'wss://') + '/graphql'
  Write-Host "URL temporal de la API: $apiUrl"
  Write-Host 'URLs para configurar la app movil (el lanzador las inyecta al iniciar Expo):'
  Write-Host "  EXPO_PUBLIC_GRAPHQL_URL=$apiUrl/graphql"
  Write-Host "  EXPO_PUBLIC_WS_GRAPHQL_URL=$apiWebSocketUrl"
  Write-Host "  EXPO_PUBLIC_SINGLE_VENDOR_GRAPHQL_URL=$apiUrl/graphql"
  Write-Host "  EXPO_PUBLIC_SINGLE_VENDOR_WS_GRAPHQL_URL=$apiWebSocketUrl"
  Write-Host "  EXPO_PUBLIC_MAPS_API_URL=$apiUrl"
  Write-Host 'El lanzador las configura en Expo automaticamente; no las copies a .env para esta sesion temporal.'

  $webApps = @($apps | Where-Object { $_.Web })
  foreach ($webApp in $webApps) {
    Write-Host "Creando un tunel temporal para $($webApp.Name) en localhost:$($webApp.Port)..."
    $frontendTunnel = Start-QuickTunnel -Name "app-$($webApp.Port)" -LocalPort $webApp.Port
    $webApp.Url = $frontendTunnel.Url
    Write-Host "URL PUBLICA DE $($webApp.Name): $($webApp.Url)"
  }
  $script:frontendUrls = @($webApps | ForEach-Object { $_.Url })

  Start-Backend -AllowedHost $apiHost -FrontendUrls $script:frontendUrls

  if (-not $BackendOnly) {
    foreach ($app in $apps) {
      $Module = $app.Directory
      $VendorMode = $app.Mode
      Set-FrontendEnvironment -ApiUrl $apiUrl
      Start-Frontend `
        -Directory $app.Directory `
        -FrontendPort $app.Port `
        -WebMode $app.Web `
        -FrontendName $app.Name `
        -FrontendVendorMode $app.Mode `
        -FrontendUrl $app.Url
      if ($app.Web) {
        Start-Process $app.Url
      } else {
        Write-Host "El QR/enlace de $($app.Name) aparecera en su ventana de Expo."
      }
    }
    Write-Host 'Comparte las URLs y QR solo con personas autorizadas; no compartas la URL de la API.'
  } else {
    Write-Host ''
    Write-Host "API PUBLICA TEMPORAL: $apiUrl"
    Write-Host 'Comparte la URL solo con usuarios autorizados.'
  }

  Write-Host ''
  Write-Host 'El equipo, Django, Expo/Next y las ventanas de Cloudflare deben permanecer activos.'
  Write-Host 'No se modificaron los archivos .env; las URLs y la clave son temporales para esta ejecucion.'
  Write-Host 'Solo se publican las aplicaciones elegidas y la API; PostgreSQL no se publica.'
  Write-Host 'Deten Django y las apps con Ctrl+C en sus ventanas; presiona Enter aqui para cerrar los tuneles.'
  [void](Read-Host 'Acceso temporal activo')
} finally {
  foreach ($tunnel in $script:activeTunnels) {
    $tunnel.Process.Refresh()
    if (-not $tunnel.Process.HasExited) {
      Stop-Process -Id $tunnel.Process.Id -Force
    }
    Remove-Item -LiteralPath $tunnel.Logs -Force -ErrorAction SilentlyContinue
  }
}
