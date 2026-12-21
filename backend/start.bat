@echo off
setlocal
cd /d "%~dp0"

where py >nul 2>nul
if errorlevel 1 (
    echo Python no esta instalado. Instala Python 3.12 y vuelve a intentarlo.
    pause
    exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
    py -3.12 -m venv .venv
    if errorlevel 1 (
        echo No se pudo crear el entorno virtual.
        pause
        exit /b 1
    )
)

call ".venv\Scripts\activate.bat"
python -m pip install -r requirements.txt
if errorlevel 1 (
    echo No se pudieron instalar las dependencias de Django.
    pause
    exit /b 1
)

if not exist ".env" copy ".env.example" ".env" >nul

python manage.py check
if errorlevel 1 (
    echo Django no pudo cargar la configuracion o sus dependencias.
    echo Revisa el error anterior antes de continuar.
    pause
    exit /b 1
)

findstr /C:"DATABASE_URL=postgresql://enatega:enatega-local@127.0.0.1:5432/enatega_dev" ".env" >nul
if errorlevel 1 goto migrate

call :ensure_docker_installed
if errorlevel 1 (
    call :fallback_to_local_postgres
    if errorlevel 1 (
        pause
        exit /b 1
    )
    goto migrate
)

where docker >nul 2>nul
if errorlevel 1 (
    echo No se encontro el comando docker despues de instalar Docker Desktop.
    call :fallback_to_local_postgres
    if errorlevel 1 (
        pause
        exit /b 1
    )
    goto migrate
)

call :ensure_docker
if errorlevel 1 (
    call :fallback_to_local_postgres
    if errorlevel 1 (
        pause
        exit /b 1
    )
    goto migrate
)

docker compose version >nul 2>&1
if errorlevel 1 (
    echo Docker Compose no esta disponible. Revisa la instalacion de Docker Desktop.
    call :fallback_to_local_postgres
    if errorlevel 1 (
        pause
        exit /b 1
    )
    goto migrate
)

for /f "delims=" %%P in ('powershell -NoProfile -Command "$port = 5432; while ($port -lt 5500) { $listener = [System.Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $port); try { $listener.Start(); $listener.Stop(); Write-Output $port; break } catch { $listener.Stop(); $port++ } }"') do set "POSTGRES_PORT=%%P"
if not defined POSTGRES_PORT (
    echo No se encontro un puerto libre entre 5432 y 5499 para PostgreSQL.
    call :fallback_to_local_postgres
    if errorlevel 1 (
        pause
        exit /b 1
    )
    goto migrate
)
set "DATABASE_URL=postgresql://enatega:enatega-local@127.0.0.1:%POSTGRES_PORT%/enatega_dev"

echo PostgreSQL usara el puerto local %POSTGRES_PORT%.
echo Iniciando PostgreSQL con Docker Compose...
docker compose up -d db
if errorlevel 1 (
    echo No se pudo iniciar PostgreSQL con Docker Compose.
    echo Revisa Docker Desktop y vuelve a intentarlo.
    call :fallback_to_local_postgres
    if errorlevel 1 (
        pause
        exit /b 1
    )
    goto migrate
)

echo Esperando a que PostgreSQL este listo...
set /a postgres_attempts=0
:wait_for_postgres
docker compose exec -T db pg_isready -U enatega -d enatega_dev >nul 2>&1
if not errorlevel 1 goto migrate
set /a postgres_attempts+=1
if %postgres_attempts% GEQ 30 (
    echo PostgreSQL no estuvo listo despues de 60 segundos.
    echo Revisa los logs con: docker compose logs db
    call :fallback_to_local_postgres
    if errorlevel 1 (
        pause
        exit /b 1
    )
    goto migrate
)
timeout /t 2 /nobreak >nul
goto wait_for_postgres

:migrate
python manage.py migrate
if errorlevel 1 (
    echo No se pudieron aplicar las migraciones.
    echo Revisa el error anterior y confirma que PostgreSQL este iniciado y configurado.
    pause
    exit /b 1
)

set "ENATEGA_PREVIOUS_DJANGO_DEBUG=%DJANGO_DEBUG%"
set "DJANGO_DEBUG=true"

python manage.py seed_demo_users
if errorlevel 1 (
    echo No se pudieron preparar las cuentas demo.
    pause
    exit /b 1
)

python manage.py seed_single_vendor_demo
if errorlevel 1 (
    echo No se pudieron preparar los datos demo monovendedor.
    pause
    exit /b 1
)

python manage.py seed_multivendor_demo
if errorlevel 1 (
    echo No se pudieron preparar los datos demo multivendedor.
    pause
    exit /b 1
)

python manage.py convert_prices_to_crc
if errorlevel 1 (
    echo No se pudieron convertir los precios vigentes a colones.
    echo Comprueba la conexion a Internet y vuelve a iniciar el backend.
    pause
    exit /b 1
)

if defined ENATEGA_PREVIOUS_DJANGO_DEBUG (
    set "DJANGO_DEBUG=%ENATEGA_PREVIOUS_DJANGO_DEBUG%"
) else (
    set "DJANGO_DEBUG="
)
set "ENATEGA_PREVIOUS_DJANGO_DEBUG="

echo.
echo API lista en http://127.0.0.1:8000/graphql
echo Para detenerla, presiona Ctrl+C.
python manage.py runserver 0.0.0.0:8000
exit /b %ERRORLEVEL%

:fallback_to_local_postgres
choice /C SN /N /M "Docker no pudo continuar. Deseas configurar PostgreSQL local sin Docker? [S/N] "
if errorlevel 2 exit /b 1

echo Configurando PostgreSQL local para continuar con la opcion 7...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-local-postgres.ps1" -ConfigureOnly
if errorlevel 1 exit /b 1
exit /b 0

:ensure_docker_installed
call :refresh_docker_path
where docker >nul 2>nul
if not errorlevel 1 exit /b 0

echo Docker Desktop no esta instalado.
where winget >nul 2>nul
if errorlevel 1 (
    echo No se encontro winget para instalar Docker Desktop.
    echo Instala Docker Desktop desde https://www.docker.com/products/docker-desktop/
    exit /b 1
)

choice /C SN /N /M "Deseas instalar Docker Desktop ahora? Puede solicitar permisos de administrador. [S/N] "
if errorlevel 2 exit /b 1

echo Instalando Docker Desktop con winget...
winget install --interactive --exact --id Docker.DockerDesktop --accept-source-agreements --accept-package-agreements
set "DOCKER_INSTALL_EXIT=%ERRORLEVEL%"
set /a docker_cli_attempts=0

:wait_for_docker_cli
call :refresh_docker_path
where docker >nul 2>nul
if not errorlevel 1 (
    if not "%DOCKER_INSTALL_EXIT%"=="0" echo Aviso: winget devolvio el codigo %DOCKER_INSTALL_EXIT%, pero el comando docker ya esta disponible.
    exit /b 0
)
set /a docker_cli_attempts+=1
if %docker_cli_attempts% GEQ 15 goto docker_cli_not_found
timeout /t 2 /nobreak >nul
goto wait_for_docker_cli

:docker_cli_not_found
echo No se pudo confirmar la instalacion del comando docker.
if not "%DOCKER_INSTALL_EXIT%"=="0" echo winget devolvio el codigo de salida %DOCKER_INSTALL_EXIT%.
if "%DOCKER_INSTALL_EXIT%"=="-1978335226" (
    echo WinGet no pudo iniciar el instalador elevado (0x8A150006).
    echo No abras otra copia mientras Windows indique que hay una instalacion en curso.
    echo Reinicia Windows y vuelve a intentar con el iniciador o el instalador oficial.
    exit /b 1
)
echo Si Docker Desktop aparece instalado, reinicia Windows y vuelve a iniciar el backend.
echo Si no aparece instalado, ejecuta de nuevo la instalacion desde winget o instalalo manualmente.
exit /b 1

:refresh_docker_path
if exist "%ProgramFiles%\Docker\Docker\resources\bin\docker.exe" set "PATH=%ProgramFiles%\Docker\Docker\resources\bin;%PATH%"
if exist "%LOCALAPPDATA%\Programs\Docker\Docker\resources\bin\docker.exe" set "PATH=%LOCALAPPDATA%\Programs\Docker\Docker\resources\bin;%PATH%"
exit /b 0

:ensure_docker
docker info >nul 2>&1
if not errorlevel 1 exit /b 0

echo Docker esta instalado pero no esta iniciado. Abriendo Docker Desktop...
if exist "%ProgramFiles%\Docker\Docker\Docker Desktop.exe" (
    start "" "%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
) else if exist "%LOCALAPPDATA%\Programs\Docker\Docker\Docker Desktop.exe" (
    start "" "%LOCALAPPDATA%\Programs\Docker\Docker\Docker Desktop.exe"
) else (
    echo No se encontro Docker Desktop. Inicia Docker Desktop manualmente.
    exit /b 1
)

set /a docker_attempts=0
:wait_for_docker
docker info >nul 2>&1
if not errorlevel 1 (
    echo Docker esta listo.
    exit /b 0
)
set /a docker_attempts+=1
if %docker_attempts% GEQ 60 (
    echo Docker Desktop no estuvo listo despues de 5 minutos.
    echo Abre Docker Desktop, espera a que indique que esta funcionando y reintenta.
    exit /b 1
)
timeout /t 5 /nobreak >nul
goto wait_for_docker
