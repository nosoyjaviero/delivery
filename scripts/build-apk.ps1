param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('customer', 'rider', 'store')]
  [string]$App,
  [ValidateSet('MULTI', 'SINGLE')]
  [string]$VendorMode = 'MULTI'
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false

function Invoke-CapturedProcess {
  param(
    [Parameter(Mandatory = $true)]
    [string]$FilePath,
    [string[]]$Arguments = @(),
    [string[]]$InputLines = @(),
    [switch]$RawArguments
  )

  $startInfo = New-Object System.Diagnostics.ProcessStartInfo
  $startInfo.FileName = $FilePath
  if ($RawArguments) {
    $startInfo.Arguments = $Arguments -join ' '
  } else {
    $startInfo.Arguments = ($Arguments | ForEach-Object {
        '"' + $_.Replace('"', '\"') + '"'
      }) -join ' '
  }
  $startInfo.UseShellExecute = $false
  $startInfo.CreateNoWindow = $true
  $startInfo.RedirectStandardOutput = $true
  $startInfo.RedirectStandardError = $true
  $startInfo.RedirectStandardInput = $true

  $process = New-Object System.Diagnostics.Process
  $process.StartInfo = $startInfo
  if (-not $process.Start()) {
    throw "No se pudo iniciar '$FilePath'."
  }

  $stdoutTask = $process.StandardOutput.ReadToEndAsync()
  $stderrTask = $process.StandardError.ReadToEndAsync()
  foreach ($line in $InputLines) {
    $process.StandardInput.WriteLine($line)
  }
  $process.StandardInput.Close()
  $process.WaitForExit()

  $result = [pscustomobject]@{
    ExitCode = $process.ExitCode
    Output   = @($stdoutTask.GetAwaiter().GetResult(), $stderrTask.GetAwaiter().GetResult()) -join [Environment]::NewLine
  }
  $process.Dispose()
  return $result
}

function Invoke-SdkManager {
  param(
    [Parameter(Mandatory = $true)]
    [string]$SdkManagerPath,
    [Parameter(Mandatory = $true)]
    [string]$SdkRoot,
    [Parameter(Mandatory = $true)]
    [string[]]$SdkArguments,
    [string[]]$InputLines = @()
  )

  $command = '""{0}" "--sdk_root={1}" {2}"' -f
    $SdkManagerPath,
    $SdkRoot,
    (($SdkArguments | ForEach-Object { '"' + $_.Replace('"', '\"') + '"' }) -join ' ')
  $commandArguments = @('/d /s /c ' + $command)
  $result = Invoke-CapturedProcess -FilePath $env:ComSpec -Arguments $commandArguments -InputLines $InputLines -RawArguments
  if ($result.Output) {
    Write-Host $result.Output
  }
  if ($result.ExitCode -ne 0) {
    throw "Android SDK Manager termino con codigo $($result.ExitCode). Revisa la salida anterior."
  }
}

function Find-Jdk17Home {
  $javaCandidates = [System.Collections.Generic.List[string]]::new()
  if ($env:JAVA_HOME) {
    $javaCandidates.Add((Join-Path $env:JAVA_HOME 'bin\java.exe'))
  }
  $javaCommand = Get-Command java.exe -ErrorAction SilentlyContinue
  if ($javaCommand) {
    $javaCandidates.Add($javaCommand.Source)
  }

  foreach ($installationRoot in @(
      (Join-Path $env:ProgramFiles 'Eclipse Adoptium'),
      (Join-Path $env:ProgramFiles 'Microsoft'),
      (Join-Path $env:LOCALAPPDATA 'Programs\Eclipse Adoptium'),
      (Join-Path $env:LOCALAPPDATA 'Programs\Microsoft')
    )) {
    if (Test-Path -LiteralPath $installationRoot -PathType Container) {
      Get-ChildItem -LiteralPath $installationRoot -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match 'jdk-?17|17.*jdk' } |
        ForEach-Object { $javaCandidates.Add((Join-Path $_.FullName 'bin\java.exe')) }
    }
  }

  foreach ($candidate in ($javaCandidates | Select-Object -Unique)) {
    if (-not (Test-Path -LiteralPath $candidate -PathType Leaf)) {
      continue
    }
    $versionResult = Invoke-CapturedProcess -FilePath $candidate -Arguments @('-version')
    if ($versionResult.ExitCode -eq 0 -and $versionResult.Output -match 'version "17(?:\.|")') {
      $jdkHomeCandidate = Split-Path (Split-Path $candidate -Parent) -Parent
      if (Test-Path -LiteralPath (Join-Path $jdkHomeCandidate 'bin\javac.exe') -PathType Leaf) {
        return $jdkHomeCandidate
      }
    }
  }
  return $null
}

function New-TemporaryBuildDrive {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Path
  )

  $substCommand = Get-Command subst.exe -ErrorAction SilentlyContinue
  if (-not $substCommand) {
    throw 'La ruta del proyecto es demasiado larga para CMake y no se encontro subst.exe. Mueve el repositorio a una carpeta corta, por ejemplo C:\Enatega, y vuelve a compilar.'
  }

  $usedDrives = @(
    Get-PSDrive -PSProvider FileSystem | ForEach-Object { $_.Name }
  )
  foreach ($driveCode in 90..68) {
    $letter = [char]$driveCode
    if ($usedDrives -contains [string]$letter) {
      continue
    }

    & $substCommand.Source "$letter`:" $Path
    if ($LASTEXITCODE -eq 0) {
      return [pscustomobject]@{
        Drive = "$letter`:"
        Root  = "$letter`:\"
      }
    }
  }

  throw 'No se pudo crear una unidad temporal para acortar la ruta del proyecto. Mueve el repositorio a una carpeta corta, por ejemplo C:\Enatega, y vuelve a compilar.'
}

function Remove-TemporaryBuildDrive {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Drive
  )

  $substCommand = Get-Command subst.exe -ErrorAction SilentlyContinue
  if ($substCommand) {
    & $substCommand.Source $Drive /d
    if ($LASTEXITCODE -ne 0) {
      Write-Warning "No se pudo quitar la unidad temporal $Drive. Puedes quitarla manualmente con: subst $Drive /d"
    }
  }
}

function Set-ReanimatedCmakeObjectPathLimit {
  param(
    [Parameter(Mandatory = $true)]
    [string]$CmakeFile
  )

  if (-not (Test-Path -LiteralPath $CmakeFile -PathType Leaf)) {
    throw "No se encontro CMakeLists.txt de react-native-reanimated en '$CmakeFile'."
  }

  $originalBytes = [IO.File]::ReadAllBytes($CmakeFile)
  $contents = [Text.Encoding]::UTF8.GetString($originalBytes)
  $projectLine = [regex]::Match($contents, '(?im)^\s*project\s*\(')
  if (-not $projectLine.Success) {
    throw "No se encontro la declaracion project() en '$CmakeFile'; no se modifico el archivo."
  }

  $patchedContents = $contents.Insert(
    $projectLine.Index,
    "set(CMAKE_OBJECT_PATH_MAX 128)`r`n"
  )
  [IO.File]::WriteAllText(
    $CmakeFile,
    $patchedContents,
    [Text.UTF8Encoding]::new($false)
  )
  return [pscustomobject]@{
    Path = $CmakeFile
    Bytes = $originalBytes
  }
}

function Restore-FileBytes {
  param(
    [Parameter(Mandatory = $true)]
    [pscustomobject]$Backup
  )

  [IO.File]::WriteAllBytes($Backup.Path, $Backup.Bytes)
}

function Install-Jdk17 {
  $jdkHome = Find-Jdk17Home
  if ($jdkHome) {
    return $jdkHome
  }

  $wingetCommand = Get-Command winget.exe -ErrorAction SilentlyContinue
  if (-not $wingetCommand) {
    throw 'No se encontro JDK 17 y winget no esta disponible. Instala Eclipse Temurin JDK 17 y vuelve a elegir la opcion del APK.'
  }

  Write-Host 'No se encontro un JDK 17 completo. Instalando Eclipse Temurin JDK 17 con winget...'
  $installResult = Invoke-CapturedProcess -FilePath $wingetCommand.Source -Arguments @(
    'install',
    '--exact',
    '--id',
    'EclipseAdoptium.Temurin.17.JDK',
    '--silent',
    '--accept-source-agreements',
    '--accept-package-agreements'
  )
  if ($installResult.Output) {
    Write-Host $installResult.Output
  }
  if ($installResult.ExitCode -ne 0) {
    throw "No se pudo instalar JDK 17 con winget (codigo $($installResult.ExitCode))."
  }

  $jdkHome = Find-Jdk17Home
  if (-not $jdkHome) {
    throw 'winget termino, pero no se pudo detectar un JDK 17 con javac.exe. Cierra y vuelve a abrir el lanzador e intenta otra vez.'
  }
  return $jdkHome
}

function Install-AndroidSdkRequirements {
  $sdkCandidates = @(
    $env:ANDROID_SDK_ROOT,
    $env:ANDROID_HOME,
    (Join-Path $env:LOCALAPPDATA 'Android\Sdk')
  ) | Where-Object { $_ } | Select-Object -Unique
  $existingRoots = @($sdkCandidates | Where-Object { Test-Path -LiteralPath $_ -PathType Container })
  $sdkRoot = $existingRoots |
    Where-Object {
      (Test-Path -LiteralPath (Join-Path $_ 'platforms\android-36\android.jar')) -and
      (Test-Path -LiteralPath (Join-Path $_ 'cmdline-tools\latest\bin\sdkmanager.bat'))
    } |
    Select-Object -First 1
  if (-not $sdkRoot) {
    $sdkRoot = $existingRoots |
      Where-Object { Test-Path -LiteralPath (Join-Path $_ 'cmdline-tools\latest\bin\sdkmanager.bat') } |
      Select-Object -First 1
  }
  if (-not $sdkRoot) {
    $sdkRoot = $existingRoots | Select-Object -First 1
  }
  if (-not $sdkRoot) {
    $sdkRoot = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
    New-Item -ItemType Directory -Path $sdkRoot -Force | Out-Null
  }

  $sdkManager = Join-Path $sdkRoot 'cmdline-tools\latest\bin\sdkmanager.bat'
  if (-not (Test-Path -LiteralPath $sdkManager -PathType Leaf)) {
    $downloadUrl = 'https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip'
    $temporaryDirectory = Join-Path $env:TEMP ('enatega-android-tools-' + [guid]::NewGuid().ToString('N'))
    $archivePath = Join-Path $temporaryDirectory 'commandlinetools.zip'
    $extractPath = Join-Path $temporaryDirectory 'extracted'
    try {
      New-Item -ItemType Directory -Path $extractPath -Force | Out-Null
      Write-Host 'Descargando Android Command-line Tools oficiales de Google...'
      Invoke-WebRequest -Uri $downloadUrl -OutFile $archivePath -UseBasicParsing
      Expand-Archive -LiteralPath $archivePath -DestinationPath $extractPath -Force

      $downloadedTools = Join-Path $extractPath 'cmdline-tools'
      if (-not (Test-Path -LiteralPath (Join-Path $downloadedTools 'bin\sdkmanager.bat') -PathType Leaf)) {
        throw 'El paquete descargado no contiene cmdline-tools\bin\sdkmanager.bat.'
      }
      $targetTools = Join-Path $sdkRoot 'cmdline-tools\latest'
      if (Test-Path -LiteralPath $targetTools) {
        $backupTools = $targetTools + '.incomplete-' + [guid]::NewGuid().ToString('N')
        Move-Item -LiteralPath $targetTools -Destination $backupTools
      }
      New-Item -ItemType Directory -Path (Split-Path $targetTools -Parent) -Force | Out-Null
      Move-Item -LiteralPath $downloadedTools -Destination $targetTools
      $sdkManager = Join-Path $targetTools 'bin\sdkmanager.bat'
    } finally {
      if (Test-Path -LiteralPath $temporaryDirectory) {
        Remove-Item -LiteralPath $temporaryDirectory -Recurse -Force
      }
    }
  }

  $requiredSdkPaths = @(
    'platforms\android-36\android.jar',
    'build-tools\36.0.0\aapt.exe',
    'build-tools\36.0.0\apksigner.bat',
    'platform-tools\adb.exe'
  )
  $missingSdkPaths = @($requiredSdkPaths | Where-Object { -not (Test-Path -LiteralPath (Join-Path $sdkRoot $_) -PathType Leaf) })
  if ($missingSdkPaths.Count -gt 0) {
    $licenseAnswers = @('y') * 100
    Write-Host 'Aceptando las licencias del Android SDK para esta cuenta de Windows...'
    Invoke-SdkManager -SdkManagerPath $sdkManager -SdkRoot $sdkRoot -SdkArguments @('--licenses') -InputLines $licenseAnswers
    Write-Host 'Instalando Android SDK Platform 36, Build Tools 36.0.0 y Platform Tools...'
    Invoke-SdkManager -SdkManagerPath $sdkManager -SdkRoot $sdkRoot -SdkArguments @(
      'platforms;android-36',
      'build-tools;36.0.0',
      'platform-tools'
    )
  }

  foreach ($relativePath in $requiredSdkPaths) {
    if (-not (Test-Path -LiteralPath (Join-Path $sdkRoot $relativePath) -PathType Leaf)) {
      throw "Android SDK Manager termino, pero sigue faltando '$relativePath' en '$sdkRoot'."
    }
  }
  return $sdkRoot
}

if ($App -ne 'customer' -and $VendorMode -ne 'MULTI') {
  Write-Error 'El modo monovendedor solo se admite para la app de cliente.'
  exit 1
}

$env:EXPO_PUBLIC_VENDOR_MODE = $VendorMode

$appDirectories = @{
  customer = 'enatega-multivendor-app'
  rider    = 'enatega-multivendor-rider'
  store    = 'enatega-multivendor-store'
}
$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$appDirectory = Join-Path $root $appDirectories[$App]
$issues = [System.Collections.Generic.List[string]]::new()

if (-not (Test-Path -LiteralPath (Join-Path $appDirectory 'package.json'))) {
  Write-Error "No se encontro el proyecto Expo '$appDirectory'."
  exit 1
}

$nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
$npmCommand = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $nodeCommand -or -not $npmCommand) {
  $issues.Add('Instala Node.js LTS y npm; el lanzador puede instalar Node.js con winget.')
}

$drive = Get-PSDrive -Name (Split-Path -Qualifier $appDirectory).TrimEnd(':')
$freeSpaceGb = $drive.Free / 1GB
if ($freeSpaceGb -lt 12) {
  $issues.Add(('{0} solo tiene {1:N2} GB libres; libera al menos 12 GB antes de compilar para no dejar una compilacion incompleta.' -f $drive.Name, $freeSpaceGb))
}

$javaHome = $null
$sdkRoot = $null
if ($freeSpaceGb -ge 12) {
  try {
    $javaHome = Install-Jdk17
  } catch {
    $issues.Add($_.Exception.Message)
  }

  if ($javaHome) {
    $env:JAVA_HOME = $javaHome
    $env:PATH = (Join-Path $javaHome 'bin') + [IO.Path]::PathSeparator + $env:PATH
    try {
      $sdkRoot = Install-AndroidSdkRequirements
    } catch {
      $issues.Add($_.Exception.Message)
    }
  } else {
    $issues.Add('No se preparo Android SDK porque se necesita JDK 17 para ejecutar su instalador. Vuelve a elegir la opcion despues de instalar Java.')
  }
} else {
  $issues.Add('Se omitio la instalacion de JDK y Android SDK porque el disco del proyecto tiene menos de 12 GB libres.')
}

if ($sdkRoot) {
  $env:ANDROID_HOME = $sdkRoot
  $env:ANDROID_SDK_ROOT = $sdkRoot
}
if ($javaHome) {
  $env:JAVA_HOME = $javaHome
  $env:PATH = (Join-Path $javaHome 'bin') + [IO.Path]::PathSeparator + $env:PATH
}

if ($issues.Count -gt 0) {
  Write-Host ''
  Write-Host 'No se inicio la compilacion. Corrige estos requisitos:'
  foreach ($issue in $issues) {
    Write-Host " - $issue"
  }
  exit 1
}

$expoCommand = Join-Path $appDirectory 'node_modules\.bin\expo.cmd'
if (
  $issues.Count -eq 0 -and
  -not (Test-Path -LiteralPath $expoCommand) -and
  (Test-Path -LiteralPath (Join-Path $appDirectory 'package-lock.json'))
) {
  Push-Location $appDirectory
  try {
    Write-Host 'Instalando las dependencias bloqueadas por package-lock.json con npm ci...'
    & $npmCommand.Source ci
    if ($LASTEXITCODE -ne 0) {
      $issues.Add("npm ci termino con codigo $LASTEXITCODE.")
    }
  } finally {
    Pop-Location
  }
}

if (-not (Test-Path -LiteralPath $expoCommand)) {
  $issues.Add('Faltan dependencias locales de Expo. Ejecuta npm ci en la carpeta de esta app y vuelve a intentar.')
}

$expoConfig = $null
if (Test-Path -LiteralPath $expoCommand) {
  Push-Location $appDirectory
  try {
    $configOutput = @(& $expoCommand config --type public --json 2>&1)
    if ($LASTEXITCODE -ne 0) {
      $configOutput | Select-Object -Last 20 | ForEach-Object { Write-Host $_ }
      $issues.Add('Expo no pudo cargar la configuracion publica. Revisa el error anterior; no se modifico ningun ID ni archivo.')
    } else {
      try {
        $expoConfig = ($configOutput -join [Environment]::NewLine) | ConvertFrom-Json -ErrorAction Stop
      } catch {
        $issues.Add("La configuracion Expo no devolvio JSON valido: $($_.Exception.Message)")
      }
    }

    $compatibilityOutput = @(& $expoCommand install --check 2>&1)
    if ($LASTEXITCODE -ne 0) {
      $compatibilityOutput | ForEach-Object { Write-Host $_ }
      $issues.Add('Las versiones de dependencias no coinciden con el SDK Expo. Revisa la lista anterior y actualiza con expo install --fix antes de compilar.')
    }
  } finally {
    Pop-Location
  }
}

if ($expoConfig) {
  Write-Host ''
  Write-Host "Expo: slug='$($expoConfig.slug)' owner='$($expoConfig.owner)' package='$($expoConfig.android.package)'"
  Write-Host "ID EAS actual: '$($expoConfig.extra.eas.projectId)'"
  Write-Host 'La compilacion local no inicia sesion en Expo y no necesita ese ID. No borres ni reemplaces el ID para corregir un APK local.'

  if (-not $expoConfig.android.package) {
    $issues.Add('Falta android.package en la configuracion Expo.')
  }

  $googleServicesFile = if ($App -eq 'customer' -and $VendorMode -eq 'SINGLE') {
    'google-services.singlevendor.json'
  } else {
    'google-services.json'
  }
  $googleServicesPath = Join-Path $appDirectory $googleServicesFile
  if (-not (Test-Path -LiteralPath $googleServicesPath)) {
    $issues.Add("Falta $googleServicesPath. Registra el package '$($expoConfig.android.package)' en Firebase, descarga su google-services.json y guardalo con ese nombre.")
  } else {
    try {
      $googleServices = Get-Content -LiteralPath $googleServicesPath -Raw | ConvertFrom-Json -ErrorAction Stop
      $firebasePackages = @(
        $googleServices.client | ForEach-Object {
          $_.client_info.android_client_info.package_name
        }
      )
      if ($expoConfig.android.package -notin $firebasePackages) {
        $issues.Add("google-services.json no contiene el package '$($expoConfig.android.package)'. Descarga la configuracion Firebase para esa app Android.")
      }
    } catch {
      $issues.Add("google-services.json no es JSON valido: $($_.Exception.Message)")
    }
  }
}

$env:JAVA_HOME = $javaHome
$env:ANDROID_HOME = $sdkRoot
$env:ANDROID_SDK_ROOT = $sdkRoot
$env:CMAKE_BUILD_PARALLEL_LEVEL = '2'

$buildDirectory = $appDirectory
$temporaryBuildDrive = $null
$reanimatedCmakeBackup = $null
if ($appDirectory.Length -gt 75) {
  $temporaryBuildDrive = New-TemporaryBuildDrive -Path $root
  $buildDirectory = Join-Path $temporaryBuildDrive.Root $appDirectories[$App]
  Write-Host "Ruta larga detectada; compilando desde la unidad temporal $($temporaryBuildDrive.Drive)."
}
$buildExpoCommand = Join-Path $buildDirectory 'node_modules\.bin\expo.cmd'
if (-not (Test-Path -LiteralPath $buildExpoCommand -PathType Leaf)) {
  if ($temporaryBuildDrive) {
    Remove-TemporaryBuildDrive -Drive $temporaryBuildDrive.Drive
  }
  Write-Error 'No se encontro Expo a traves de la ruta temporal de compilacion.'
}

Push-Location $buildDirectory
try {
  Write-Host ''
  Write-Host 'Preparando el proyecto Android con Expo sin borrar personalizaciones nativas...'
  & $buildExpoCommand prebuild --platform android --no-install
  if ($LASTEXITCODE -ne 0) {
    Write-Error "Expo prebuild termino con codigo $LASTEXITCODE. Revisa los plugins y los archivos de configuracion indicados por Expo."
    exit 1
  }

  $gradleWrapper = Join-Path $buildDirectory 'android\gradlew.bat'
  if (-not (Test-Path -LiteralPath $gradleWrapper)) {
    Write-Error 'Expo termino, pero no genero android\gradlew.bat.'
    exit 1
  }

  $reanimatedCmake = Join-Path $buildDirectory 'node_modules\react-native-reanimated\android\CMakeLists.txt'
  $reanimatedCmakeBackup = Set-ReanimatedCmakeObjectPathLimit -CmakeFile $reanimatedCmake

  Push-Location (Join-Path $buildDirectory 'android')
  try {
    Write-Host 'Compilando APK standalone de pruebas (release, sin EAS)...'
    $gradleArguments = @(
      'assembleRelease',
      '--no-daemon',
      '--no-parallel',
      '--max-workers=2',
      '-Dorg.gradle.jvmargs=-Xmx3072m -XX:MaxMetaspaceSize=768m'
    )
    & $gradleWrapper @gradleArguments
    if ($LASTEXITCODE -ne 0) {
      Write-Error "Gradle termino con codigo $LASTEXITCODE. No se declaro exitoso ni se borro la salida para que puedas revisar el error."
      exit 1
    }
  } finally {
    Pop-Location
  }

  $apkDirectory = Join-Path $buildDirectory 'android\app\build\outputs\apk\release'
  $apkPath = Join-Path $apkDirectory 'app-release.apk'
  if (-not (Test-Path -LiteralPath $apkPath -PathType Leaf)) {
    $apkPath = Join-Path $apkDirectory 'app-release-unsigned.apk'
  }
  if (-not (Test-Path -LiteralPath $apkPath -PathType Leaf)) {
    Write-Error "Gradle termino, pero no se encontro el APK esperado en '$apkDirectory'."
    exit 1
  }

  $apksigner = Join-Path $sdkRoot 'build-tools\36.0.0\apksigner.bat'
  & $apksigner verify --verbose $apkPath
  if ($LASTEXITCODE -ne 0) {
    Write-Error "Se genero '$apkPath', pero no paso la verificacion de firma y no se puede marcar como instalable."
    exit 1
  }

  $aapt = Join-Path $sdkRoot 'build-tools\36.0.0\aapt.exe'
  $badging = @(& $aapt dump badging $apkPath)
  if ($LASTEXITCODE -ne 0 -or -not ($badging -match [regex]::Escape("name='$($expoConfig.android.package)'"))) {
    Write-Error "El APK no reporto el package Android esperado '$($expoConfig.android.package)'."
    exit 1
  }

  $apk = Get-Item -LiteralPath $apkPath
  $apkName = switch ($App) {
    'customer' {
      if ($VendorMode -eq 'SINGLE') {
        'enatega-customer-monovendor.apk'
      } else {
        'enatega-customer-multivendor.apk'
      }
    }
    'rider' { 'enatega-rider.apk' }
    'store' { 'enatega-store.apk' }
  }
  $apkOutputDirectory = Join-Path $root 'generated-apks'
  New-Item -ItemType Directory -Path $apkOutputDirectory -Force | Out-Null
  $apkOutputPath = Join-Path $apkOutputDirectory $apkName
  Copy-Item -LiteralPath $apkPath -Destination $apkOutputPath -Force

  Write-Host ''
  Write-Host "APK firmado y verificado: $($apk.FullName)"
  Write-Host "Copia independiente: $apkOutputPath"
  Write-Host ('Tamano: {0:N0} MB' -f ($apk.Length / 1MB))
  Write-Host 'Es una compilacion local para instalar/probar; no es una firma de publicacion para Google Play.'
  Write-Host 'Si una app debe usar el backend local, configura su URL con la IP LAN de esta PC; 127.0.0.1 del telefono no es esta computadora.'
} finally {
  if ($reanimatedCmakeBackup) {
    Restore-FileBytes -Backup $reanimatedCmakeBackup
  }
  Pop-Location
  if ($temporaryBuildDrive) {
    Remove-TemporaryBuildDrive -Drive $temporaryBuildDrive.Drive
  }
}
