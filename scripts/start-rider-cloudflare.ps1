$ErrorActionPreference = 'Stop'
$launcher = Join-Path $PSScriptRoot 'start-app-cloudflare.ps1'

& $launcher `
  -Module 'enatega-multivendor-rider' `
  -AppName 'App de repartidor' `
  -Port 8087 `
  -VendorMode 'TOGGLE'
