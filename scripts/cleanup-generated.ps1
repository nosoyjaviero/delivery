param(
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..')).TrimEnd('\')
$apps = @(
  'enatega-multivendor-app',
  'enatega-multivendor-rider',
  'enatega-multivendor-store',
  'enatega-multivendor-web',
  'enatega-multivendor-admin',
  'enatega-singlevendor-admin'
)
$generatedNames = @(
  'node_modules',
  '.expo',
  '.expo-shared',
  '.expo-web-validation',
  '.next',
  '.next-single',
  'web-build',
  'coverage',
  'android\app\build',
  'android\app\.cxx',
  'android\build',
  'android\.gradle',
  'ios\Pods'
)
$targets = [System.Collections.Generic.List[string]]::new()

foreach ($app in $apps) {
  foreach ($relativePath in $generatedNames) {
    $path = Join-Path (Join-Path $root $app) $relativePath
    if (Test-Path -LiteralPath $path -PathType Container) {
      $targets.Add([System.IO.Path]::GetFullPath($path))
    }
  }
}

$gradleCaches = Join-Path $HOME '.gradle\caches'
if (Test-Path -LiteralPath $gradleCaches -PathType Container) {
  foreach ($versionCache in Get-ChildItem -LiteralPath $gradleCaches -Directory) {
    foreach ($transformCache in Get-ChildItem -LiteralPath $versionCache.FullName -Directory -Filter 'transforms*') {
      $targets.Add([System.IO.Path]::GetFullPath($transformCache.FullName))
    }
  }
}

$targets = @($targets | Sort-Object -Unique)
if ($targets.Count -eq 0) {
  Write-Host 'No se encontraron carpetas regenerables para limpiar.'
  exit 0
}

Write-Host ''
Write-Host 'Se limpiaran unicamente estas carpetas generadas:'
$targets | ForEach-Object { Write-Host "  $_" }
Write-Host ''
Write-Host 'Se conservaran el codigo, archivos .env, APKs, Android SDK y datos de Docker.'
Write-Host 'Cierra antes las apps y compilaciones de Enatega para evitar archivos bloqueados.'
if ($DryRun) {
  Write-Host 'Prueba en seco: no se elimino ningun archivo.'
  exit 0
}
$confirmation = Read-Host 'Escribe BORRAR para confirmar'
if ($confirmation -cne 'BORRAR') {
  Write-Host 'Limpieza cancelada.'
  exit 0
}

$allowedRoots = @($root, [System.IO.Path]::GetFullPath($gradleCaches).TrimEnd('\'))
$failures = 0
foreach ($path in $targets) {
  $fullPath = [System.IO.Path]::GetFullPath($path).TrimEnd('\')
  $isAllowed = $false
  foreach ($allowedRoot in $allowedRoots) {
    $prefix = $allowedRoot.TrimEnd('\') + '\'
    if ($fullPath.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase)) {
      $isAllowed = $true
      break
    }
  }
  if (-not $isAllowed -or $fullPath -eq $root) {
    Write-Host "Se rechazo una ruta fuera del alcance permitido: $fullPath" -ForegroundColor Red
    $failures++
    continue
  }

  $item = Get-Item -LiteralPath $fullPath -Force
  if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
    Write-Host "Se omitio una carpeta que es un enlace o punto de reanalisis: $fullPath" -ForegroundColor Red
    $failures++
    continue
  }

  try {
    Remove-Item -LiteralPath $fullPath -Recurse -Force -ErrorAction Stop
    Write-Host "Eliminado: $fullPath"
  } catch {
    Write-Host "No se pudo eliminar '$fullPath': $($_.Exception.Message)" -ForegroundColor Red
    $failures++
  }
}

if ($failures -gt 0) {
  Write-Host "La limpieza termino con $failures error(es). Revisa las rutas indicadas." -ForegroundColor Red
  exit 1
}

$drive = Get-PSDrive -Name (Split-Path -Qualifier $root).TrimEnd(':')
Write-Host ''
Write-Host ('Limpieza terminada. Espacio libre ahora: {0:N2} GB.' -f ($drive.Free / 1GB))
