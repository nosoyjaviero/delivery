@echo off
setlocal
set "APP_URL="
title Iniciar Enatega

:menu
set "APP_WEB_MODE="
set "APP_PORT="
set "APP_VENDOR_MODE="
set "APP_IS_WEB=false"
set "APP_IS_ADMIN=false"
set "APP_NEXT_DIST_DIR="
set "APK_VENDOR_MODE="
set "NEXT_PUBLIC_VENDOR_MODE="
set "EXPO_PUBLIC_VENDOR_MODE="
set "NEXT_PUBLIC_SINGLE_VENDOR_SERVER_URL="
set "NEXT_PUBLIC_SINGLE_VENDOR_WS_SERVER_URL="
set "NEXT_PUBLIC_SINGLE_VENDOR_REST_URL="
set "NEXT_PUBLIC_SINGLE_VENDOR_ENABLED="
set "EXPO_PUBLIC_GRAPHQL_URL="
set "EXPO_PUBLIC_WS_GRAPHQL_URL="
set "APP_WEB_STARTED="
cls
echo ========================================
echo         INICIAR ENATEGA
echo ========================================
echo.
echo  1. Web de pedidos (multivendedor)
echo  2. Panel multivendedor
echo  3. Panel monovendedor
echo  4. Aplicacion de tienda (Expo)
echo  5. App de cliente multivendedor (Expo)
echo  6. App de repartidor (Expo)
echo  7. Iniciar backend (Django)
echo  8. App de cliente multivendedor en navegador
echo  9. App de repartidor en navegador
echo  A. App de tienda en navegador
echo  B. Generar APK local de cliente
echo  C. Generar APK local de repartidor
echo  D. Generar APK local de tienda
echo  E. Liberar espacio (limpieza segura)
echo  F. App de cliente monovendedor (Expo)
echo  G. App de cliente monovendedor en navegador
echo  H. Generar APK local de cliente monovendedor
echo  I. Web de pedidos monovendedor
echo  J. Prueba remota de repartidor (Cloudflare)
echo  K. Portal de negocios
echo  L. Web de repartidor en React
echo  M. Iniciar varias apps por Internet
echo  0. Salir
echo.
choice /C 123456789ABCDEFGHIJKLM0 /N /M "Selecciona una opcion: "
if errorlevel 23 exit /b 0
if errorlevel 22 goto remote_batch
if errorlevel 21 goto rider_browser_web
if errorlevel 20 goto business_portal
if errorlevel 19 goto rider_remote
if errorlevel 18 goto single_web
if errorlevel 17 goto customer_single_apk
if errorlevel 16 goto customer_single_web
if errorlevel 15 goto customer_single
if errorlevel 14 goto cleanup_generated
if errorlevel 13 goto store_apk
if errorlevel 12 goto rider_apk
if errorlevel 11 goto customer_apk
if errorlevel 10 goto store_web
if errorlevel 9 goto rider_web
if errorlevel 8 goto customer_web
if errorlevel 7 goto backend
if errorlevel 6 goto rider
if errorlevel 5 goto customer
if errorlevel 4 goto store
if errorlevel 3 goto single_admin
if errorlevel 2 goto multi_admin
if errorlevel 1 goto web
goto menu

:backend
choice /C LI /N /M "Iniciar backend en modo [L]ocal o por [I]nternet? "
if errorlevel 2 goto backend_remote
if not exist "%~dp0backend\start.bat" (
    echo.
    echo No se encontro backend\start.bat.
    pause
    goto menu
)
start "Enatega Django API" /D "%~dp0backend" cmd /k start.bat
echo.
echo Backend iniciado en otra ventana.
echo Espera a que indique "API lista" antes de abrir un panel o app.
pause
goto menu

:backend_remote
if not exist "%~dp0scripts\start-app-cloudflare.ps1" (
    echo.
    echo No se encontro scripts\start-app-cloudflare.ps1.
    pause
    goto menu
)
start "Internet - Backend Enatega" powershell -NoExit -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-app-cloudflare.ps1" -BackendOnly
echo Revisa la ventana de Internet para confirmar el inicio.
pause
goto menu

:remote_batch
if not exist "%~dp0scripts\start-app-cloudflare.ps1" (
    echo No se encontro scripts\start-app-cloudflare.ps1.
    pause
    goto menu
)
start "Internet - Varias apps Enatega" powershell -NoExit -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-app-cloudflare.ps1" -InteractiveBatch
echo Selecciona las aplicaciones en la nueva ventana.
pause
goto menu

:rider_remote
call :ensure_node
if errorlevel 1 (
    pause
    goto menu
)
if not exist "%~dp0scripts\start-app-cloudflare.ps1" (
    echo.
    echo No se encontro scripts\start-app-cloudflare.ps1.
    pause
    goto menu
)
start "Internet - App de repartidor" powershell -NoExit -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-app-cloudflare.ps1" -Module "enatega-multivendor-rider" -AppName "App de repartidor" -Port 8087 -VendorMode "TOGGLE"
echo Revisa la ventana de Internet para confirmar el inicio.
pause
goto menu

:web
set "APP_DIR=enatega-multivendor-web"
set "APP_NAME=Web de pedidos multivendedor"
set "APP_PORT=3000"
set "APP_VENDOR_MODE=MULTI"
set "APP_IS_WEB=true"
set "NEXT_PUBLIC_VENDOR_MODE=MULTI"
set "APP_NEXT_DIST_DIR=.next"
set "APP_RUNTIME_BIN=next.cmd"
set "START_COMMAND=npm run dev -- --port 3000"
set "APP_URL=http://localhost:3000"
goto launch

:single_web
set "APP_DIR=enatega-multivendor-web"
set "APP_NAME=Web de pedidos monovendedor"
set "APP_PORT=3003"
set "APP_VENDOR_MODE=SINGLE"
set "APP_IS_WEB=true"
set "NEXT_PUBLIC_VENDOR_MODE=SINGLE"
set "NEXT_PUBLIC_SINGLE_VENDOR_SERVER_URL=http://127.0.0.1:8000/"
set "NEXT_PUBLIC_SINGLE_VENDOR_WS_SERVER_URL=ws://127.0.0.1:8000/"
set "NEXT_PUBLIC_SINGLE_VENDOR_REST_URL=http://127.0.0.1:8000/"
set "NEXT_PUBLIC_SINGLE_VENDOR_ENABLED=true"
set "APP_NEXT_DIST_DIR=.next-single"
set "APP_RUNTIME_BIN=next.cmd"
set "START_COMMAND=npm run dev -- --port 3003"
set "APP_URL=http://localhost:3003"
goto launch

:business_portal
set "APP_DIR=enatega-business-portal"
set "APP_NAME=Portal de negocios"
set "APP_PORT=3004"
set "APP_VENDOR_MODE=MULTI"
set "APP_IS_WEB=true"
set "APP_NEXT_DIST_DIR=.next"
set "APP_RUNTIME_BIN=next.cmd"
set "START_COMMAND=npm run dev -- --port 3004"
set "APP_URL=http://localhost:3004"
goto launch

:multi_admin
set "APP_DIR=enatega-multivendor-admin"
set "APP_NAME=Panel multivendedor"
set "APP_PORT=3001"
set "APP_VENDOR_MODE=MULTI"
set "APP_IS_WEB=true"
set "APP_IS_ADMIN=true"
set "APP_RUNTIME_BIN=next.cmd"
set "START_COMMAND=npm run dev -- --port 3001"
set "APP_URL=http://localhost:3001"
goto launch

:single_admin
set "APP_DIR=enatega-singlevendor-admin"
set "APP_NAME=Panel monovendedor"
set "APP_PORT=3002"
set "APP_VENDOR_MODE=SINGLE"
set "APP_IS_WEB=true"
set "APP_IS_ADMIN=true"
set "APP_RUNTIME_BIN=next.cmd"
set "START_COMMAND=npm run dev -- --port 3002"
set "APP_URL=http://localhost:3002"
goto launch

:store
set "APP_DIR=enatega-multivendor-store"
set "APP_NAME=Aplicacion de tienda"
set "APP_PORT=8082"
set "APP_VENDOR_MODE=TOGGLE"
set "APP_RUNTIME_BIN=expo.cmd"
set "START_COMMAND=npm start -- --dev-client --lan --clear --port 8082"
set "APP_CONNECTION_MODE=lan"
set "APP_URL="
goto launch

:customer
set "APP_DIR=enatega-multivendor-app"
set "APP_NAME=App de cliente multivendedor"
set "APP_PORT=8081"
set "APP_VENDOR_MODE=MULTI"
set "EXPO_PUBLIC_VENDOR_MODE=MULTI"
set "APP_RUNTIME_BIN=expo.cmd"
set "START_COMMAND=npm start -- --dev-client --lan --port 8081 --clear"
set "APP_CONNECTION_MODE=lan"
set "APP_URL="
goto launch

:customer_single
set "APP_DIR=enatega-multivendor-app"
set "APP_NAME=App de cliente monovendedor"
set "APP_PORT=8088"
set "APP_VENDOR_MODE=SINGLE"
set "EXPO_PUBLIC_VENDOR_MODE=SINGLE"
set "APP_RUNTIME_BIN=expo.cmd"
set "START_COMMAND=npm start -- --dev-client --lan --port 8088 --clear"
set "APP_CONNECTION_MODE=lan"
set "APP_URL="
goto launch

:rider
set "APP_DIR=enatega-multivendor-rider"
set "APP_NAME=App de repartidor"
set "APP_PORT=8087"
set "APP_VENDOR_MODE=TOGGLE"
set "APP_RUNTIME_BIN=expo.cmd"
set "START_COMMAND=npm start -- --dev-client --lan --port 8087"
set "APP_CONNECTION_MODE=lan"
set "APP_URL="
goto launch

:customer_web
set "APP_DIR=enatega-multivendor-app"
set "APP_NAME=App de cliente multivendedor en navegador"
set "APP_PORT=8083"
set "APP_VENDOR_MODE=MULTI"
set "APP_IS_WEB=true"
set "EXPO_PUBLIC_VENDOR_MODE=MULTI"
set "APP_RUNTIME_BIN=expo.cmd"
set "START_COMMAND=npm run web -- --port 8083 --clear"
set "APP_URL=http://localhost:8083"
set "APP_WEB_MODE=true"
goto launch

:customer_single_web
set "APP_DIR=enatega-multivendor-app"
set "APP_NAME=App de cliente monovendedor en navegador"
set "APP_PORT=8086"
set "APP_VENDOR_MODE=SINGLE"
set "APP_IS_WEB=true"
set "EXPO_PUBLIC_VENDOR_MODE=SINGLE"
set "APP_RUNTIME_BIN=expo.cmd"
set "START_COMMAND=npm run web -- --port 8086 --clear"
set "APP_URL=http://localhost:8086"
set "APP_WEB_MODE=true"
goto launch

:rider_web
set "APP_DIR=enatega-multivendor-rider"
set "APP_NAME=App de repartidor en navegador"
set "EXPO_PUBLIC_LOCAL_RIDER_BANK_API=true"
set "EXPO_PUBLIC_GRAPHQL_URL=http://127.0.0.1:8000/graphql"
set "EXPO_PUBLIC_WS_GRAPHQL_URL=ws://127.0.0.1:8000/graphql"
set "APP_PORT=8084"
set "APP_VENDOR_MODE=TOGGLE"
set "APP_IS_WEB=true"
set "APP_RUNTIME_BIN=expo.cmd"
set "START_COMMAND=npm run web -- --port 8084"
set "APP_URL=http://localhost:8084"
set "APP_WEB_MODE=true"
goto launch

:rider_browser_web
set "APP_DIR=enatega-multivendor-rider"
set "APP_NAME=Web de repartidor (React)"
set "EXPO_PUBLIC_LOCAL_RIDER_BANK_API=true"
set "EXPO_PUBLIC_GRAPHQL_URL=http://127.0.0.1:8000/graphql"
set "EXPO_PUBLIC_WS_GRAPHQL_URL=ws://127.0.0.1:8000/graphql"
set "APP_PORT=8089"
set "APP_VENDOR_MODE=TOGGLE"
set "APP_IS_WEB=true"
set "APP_RUNTIME_BIN=expo.cmd"
set "START_COMMAND=npm run web -- --port 8089"
set "APP_URL=http://localhost:8089"
set "APP_WEB_MODE=true"
goto launch

:store_web
set "APP_DIR=enatega-multivendor-store"
set "APP_NAME=App de tienda en navegador"
set "APP_PORT=8085"
set "APP_VENDOR_MODE=TOGGLE"
set "APP_IS_WEB=true"
set "APP_RUNTIME_BIN=expo.cmd"
set "START_COMMAND=npm run web -- --port 8085"
set "APP_URL=http://localhost:8085"
set "APP_WEB_MODE=true"
goto launch

:customer_apk
set "APK_APP=customer"
set "APK_VENDOR_MODE=MULTI"
goto build_apk

:customer_single_apk
set "APK_APP=customer"
set "APK_VENDOR_MODE=SINGLE"
goto build_apk

:rider_apk
set "APK_APP=rider"
goto build_apk

:store_apk
set "APK_APP=store"
goto build_apk

:build_apk
if not defined APK_VENDOR_MODE set "APK_VENDOR_MODE=MULTI"
call :ensure_node
if errorlevel 1 (
    pause
    goto menu
)
if not exist "%~dp0scripts\build-apk.ps1" (
    echo.
    echo No se encontro scripts\build-apk.ps1.
    pause
    goto menu
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build-apk.ps1" -App "%APK_APP%" -VendorMode "%APK_VENDOR_MODE%"
if errorlevel 1 (
    echo.
    echo No se genero un APK verificado. Corrige los requisitos que indico el diagnostico.
)
pause
goto menu

:cleanup_generated
if not exist "%~dp0scripts\cleanup-generated.ps1" (
    echo.
    echo No se encontro scripts\cleanup-generated.ps1.
    pause
    goto menu
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\cleanup-generated.ps1"
if errorlevel 1 echo Revisa los errores de limpieza indicados arriba.
pause
goto menu

:launch
choice /C LI /N /M "Modo [L]ocal o por [I]nternet? "
if errorlevel 2 goto launch_remote
goto launch_local

:launch_remote
call :ensure_node
if errorlevel 1 (
    pause
    goto menu
)
if not exist "%~dp0scripts\start-app-cloudflare.ps1" (
    echo.
    echo No se encontro scripts\start-app-cloudflare.ps1.
    pause
    goto menu
)
if /I not "%APP_DIR%"=="enatega-multivendor-web" goto launch_remote_single
choice /C SN /N /M "Iniciar tambien la otra web (opcion 1/I) en Internet? [S]i / [N]o: "
if errorlevel 2 goto launch_remote_single
start "Internet - %APP_NAME%" powershell -NoExit -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-app-cloudflare.ps1" -Module "%APP_DIR%" -AppName "%APP_NAME%" -Port %APP_PORT% -VendorMode "%APP_VENDOR_MODE%" -IsWeb "%APP_IS_WEB%" -IsAdmin "%APP_IS_ADMIN%" -BothWebModes
goto launch_remote_result

:launch_remote_single
start "Internet - %APP_NAME%" powershell -NoExit -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-app-cloudflare.ps1" -Module "%APP_DIR%" -AppName "%APP_NAME%" -Port %APP_PORT% -VendorMode "%APP_VENDOR_MODE%" -IsWeb "%APP_IS_WEB%" -IsAdmin "%APP_IS_ADMIN%"
:launch_remote_result
echo Revisa la ventana de Internet para confirmar el inicio.
pause
goto menu

:launch_local
call :ensure_node
if errorlevel 1 (
    pause
    goto menu
)

if not exist "%~dp0%APP_DIR%\package.json" (
    echo.
    echo No se encontro el modulo "%APP_DIR%".
    pause
    goto menu
)

pushd "%~dp0%APP_DIR%"

if /I "%APP_DIR%"=="enatega-multivendor-web" call :ensure_next_env
if /I "%APP_DIR%"=="enatega-multivendor-admin" call :ensure_next_env
if /I "%APP_DIR%"=="enatega-singlevendor-admin" call :ensure_next_env
if /I "%APP_DIR%"=="enatega-business-portal" call :ensure_next_env
if errorlevel 1 (
    echo.
    echo No se pudo preparar la configuracion local de la API.
    popd
    pause
    goto menu
)

if not exist "node_modules\.bin\%APP_RUNTIME_BIN%" goto install_app_dependencies
if defined APP_WEB_MODE (
    if not exist "node_modules\react-native-web\package.json" goto install_app_dependencies
    if not exist "node_modules\react-dom\package.json" goto install_app_dependencies
    if not exist "node_modules\@expo\metro-runtime\package.json" goto install_app_dependencies
)
if exist "node_modules\.bin\%APP_RUNTIME_BIN%" goto check_extra_dependency
goto install_app_dependencies

:check_extra_dependency
if /I not "%APP_DIR%"=="enatega-multivendor-store" goto dependencies_ready
if exist "node_modules\@expo\ngrok" goto dependencies_ready

:install_app_dependencies
echo.
echo Instalando las dependencias de %APP_NAME% con npm ci...
call npm ci
if errorlevel 1 (
    echo.
    echo No se pudieron instalar las dependencias.
    popd
    pause
    goto menu
)

:dependencies_ready

if defined APP_WEB_MODE goto launch_expo_web
if defined APP_URL goto launch_web

echo.
echo Iniciando %APP_NAME%...
if not defined APP_URL (
    echo Abre el QR o la URL que aparezca en esta ventana con la app Enatega instalada.
    echo Expo Go no es compatible; manten abierta esta ventana mientras uses la app.
    if /I "%APP_CONNECTION_MODE%"=="tunnel" (
        echo La conexion usa un tunel; el telefono y este equipo necesitan internet.
    ) else (
        echo La conexion LAN requiere que el telefono y este equipo esten en la misma red.
    )
)
echo Para detenerlo, presiona Ctrl+C.
echo.
call %START_COMMAND%
set "APP_EXIT_CODE=%ERRORLEVEL%"
popd

echo.
if not "%APP_EXIT_CODE%"=="0" echo El programa termino con el codigo %APP_EXIT_CODE%.
pause
goto menu

:launch_expo_web
powershell -NoProfile -Command "try { $response = Invoke-WebRequest -Uri '%APP_URL%' -UseBasicParsing -TimeoutSec 2; if ($response.StatusCode -lt 500) { exit 0 } } catch { exit 1 }; exit 1" >nul 2>&1
if not errorlevel 1 goto web_ready
goto start_web_server

:launch_web
if not defined APP_NEXT_DIST_DIR set "APP_NEXT_DIST_DIR=.next"
if exist "%APP_NEXT_DIST_DIR%\dev\lock" (
    powershell -NoProfile -Command "$path = Join-Path (Get-Location) '%APP_NEXT_DIST_DIR%\dev\lock'; try { $stream = [System.IO.File]::Open($path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None); $stream.Dispose(); exit 0 } catch { exit 1 }" >nul 2>&1
    if errorlevel 1 (
        echo.
        echo %APP_NAME% ya esta iniciado. Esperando a que responda...
        goto wait_for_web
    )
)

:start_web_server
echo.
echo Iniciando %APP_NAME% en %APP_URL%...
set "APP_WEB_STARTED=1"
start "%APP_NAME%" /D "%CD%" cmd /k "%START_COMMAND%"
if defined APP_WEB_MODE echo Espera a que Expo termine de compilar la app web...

:wait_for_web
set /a WEB_WAIT=0
:check_web
powershell -NoProfile -Command "try { $response = Invoke-WebRequest -Uri '%APP_URL%' -UseBasicParsing -TimeoutSec 2; if ($response.StatusCode -lt 500) { exit 0 } } catch { exit 1 }; exit 1" >nul 2>&1
if not errorlevel 1 goto web_ready
set /a WEB_WAIT+=1
if %WEB_WAIT% GEQ 60 goto web_start_failed
timeout /t 2 /nobreak >nul
goto check_web

:web_ready
echo.
if defined APP_WEB_MODE if defined APP_WEB_STARTED goto expo_web_opened
echo %APP_NAME% esta listo. Abriendo %APP_URL%...
start "" "%APP_URL%"
goto web_ready_done

:expo_web_opened
echo %APP_NAME% esta listo. Expo abrira la app web en el navegador.

:web_ready_done
popd
pause
goto menu

:ensure_node
where node >nul 2>nul
if not errorlevel 1 goto check_npm

echo Node.js no esta instalado. Se intentara instalar Node.js LTS con winget...
where winget >nul 2>nul
if errorlevel 1 (
    echo No se encontro winget. Instala Node.js LTS desde https://nodejs.org/ y vuelve a intentarlo.
    exit /b 1
)
winget install --exact --id OpenJS.NodeJS.LTS --silent --accept-source-agreements --accept-package-agreements
if errorlevel 1 (
    echo No se pudo instalar Node.js. Revisa winget y vuelve a intentarlo.
    exit /b 1
)
if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%ProgramFiles%\nodejs;%PATH%"
if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "PATH=%LOCALAPPDATA%\Programs\nodejs;%PATH%"
where node >nul 2>nul
if errorlevel 1 (
    echo Node.js se instalo, pero Windows aun no lo encuentra. Reinicia y vuelve a intentarlo.
    exit /b 1
)

:check_npm
where npm >nul 2>nul
if not errorlevel 1 exit /b 0
if exist "%ProgramFiles%\nodejs\npm.cmd" set "PATH=%ProgramFiles%\nodejs;%PATH%"
where npm >nul 2>nul
if not errorlevel 1 exit /b 0
echo No se encontro npm despues de instalar Node.js.
echo Reinicia Windows y vuelve a iniciar Enatega.
exit /b 1

:ensure_next_env
if exist ".env.local" exit /b 0
if not exist ".env.example" (
    echo No se encontro .env.example para configurar la API local.
    exit /b 1
)
copy ".env.example" ".env.local" >nul
if errorlevel 1 exit /b 1
echo Se creo .env.local con la direccion del backend local.
exit /b 0

:web_start_failed
echo.
echo No se pudo confirmar que %APP_NAME% respondiera en %APP_URL%.
echo Revisa la ventana del servidor para ver el error de inicio.
popd
pause
goto menu
