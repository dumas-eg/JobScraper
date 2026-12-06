@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "JOBMATCH_INSTALL_STATUS=1"
set "JOBMATCH_INSTALL_ROOT_READY="

echo Instalador de JobMatch
echo.
pushd "%~dp0" >nul 2>&1
if errorlevel 1 goto project_error
set "JOBMATCH_INSTALL_ROOT_READY=1"
if not exist "backend\requirements.txt" goto project_error
if not exist "frontend\package-lock.json" goto project_error

echo [1/4] Comprobando Python 3.11, Node.js y npm...
set "JOBMATCH_INSTALL_PYTHON="
py -3.11 -c "import sys; sys.exit(sys.version_info[:2] != (3, 11))" >nul 2>&1
if not errorlevel 1 set "JOBMATCH_INSTALL_PYTHON=py -3.11"
if not defined JOBMATCH_INSTALL_PYTHON (
    python -c "import sys; sys.exit(sys.version_info[:2] != (3, 11))" >nul 2>&1
    if not errorlevel 1 set "JOBMATCH_INSTALL_PYTHON=python"
)
if not defined JOBMATCH_INSTALL_PYTHON goto python_error

node --version >nul 2>&1
if errorlevel 1 goto node_error
node -e "const v = process.versions.node; const [major, minor] = v.split('.').map(Number); const supported = (major === 20 && minor >= 19) || (major === 22 && minor >= 12) || major > 22; process.exit(supported && !v.includes('-') && ['x64', 'arm64'].includes(process.arch) ? 0 : 1)"
if errorlevel 1 goto node_error

set "JOBMATCH_INSTALL_NPM_VERSION="
for /f "delims=" %%V in ('npm.cmd --version 2^>nul') do if not defined JOBMATCH_INSTALL_NPM_VERSION set "JOBMATCH_INSTALL_NPM_VERSION=%%V"
if not defined JOBMATCH_INSTALL_NPM_VERSION goto npm_error
node -e "const v = process.env.JOBMATCH_INSTALL_NPM_VERSION; process.exit(/^\d+\.\d+\.\d+$/.test(v) && Number(v.split('.')[0]) >= 7 ? 0 : 1)"
if errorlevel 1 goto npm_error

echo [2/4] Preparando el entorno virtual e instalando el backend...
set "JOBMATCH_INSTALL_VENV=backend\.venv\Scripts\python.exe"
if not exist "%JOBMATCH_INSTALL_VENV%" (
    %JOBMATCH_INSTALL_PYTHON% -m venv "backend\.venv"
    if errorlevel 1 goto venv_error
)
"%JOBMATCH_INSTALL_VENV%" -c "import sys; sys.exit(sys.version_info[:2] != (3, 11) or sys.prefix == sys.base_prefix)" >nul 2>&1
if errorlevel 1 goto venv_error
"%JOBMATCH_INSTALL_VENV%" -m pip --version >nul 2>&1
if errorlevel 1 (
    "%JOBMATCH_INSTALL_VENV%" -m ensurepip
    if errorlevel 1 goto backend_error
)
"%JOBMATCH_INSTALL_VENV%" -m pip --require-virtualenv --disable-pip-version-check install -r "backend\requirements.txt"
if errorlevel 1 goto backend_error

echo [3/4] Instalando el frontend con las versiones de package-lock.json...
call npm.cmd --prefix "frontend" ci --include=dev
if errorlevel 1 goto frontend_error

echo [4/4] Preparando la configuracion local...
if exist "backend\.env" goto configure_gemini
rem El modo xb evita sobrescribir el archivo incluso si otra instalacion lo crea.
"%JOBMATCH_INSTALL_VENV%" -c "from pathlib import Path; data = Path('backend/.env.example').read_bytes(); target = Path('backend/.env').open('xb'); target.write(data); target.close()"
if errorlevel 1 goto env_error
echo Se creo backend\.env.
goto ask_gemini

:configure_gemini
echo Se conserva backend\.env.

:ask_gemini
echo.
echo Gemini es opcional. Puedes configurarlo ahora, mas tarde o continuar sin el.
choice /C SN /N /M "Abrir backend\.env en el Bloc de notas? [S/N] "
if errorlevel 2 goto success
if not errorlevel 1 goto success
start "" "%SystemRoot%\System32\notepad.exe" "%CD%\backend\.env"
if errorlevel 1 echo Abre backend\.env manualmente con un editor de texto.

:success
echo.
echo Instalacion completada. Ejecuta start.bat para iniciar JobMatch.
set "JOBMATCH_INSTALL_STATUS=0"
goto finish

:project_error
echo Error: no se pudo abrir una copia completa del proyecto.
echo Extrae todo el ZIP y ejecuta install.bat desde la carpeta que contiene start.bat.
goto finish

:python_error
echo Error: falta una instalacion funcional de Python 3.11.
echo Descarga Python 3.11.9 para Windows de https://www.python.org/downloads/release/python-3119/
echo Habilita el lanzador py o la opcion Add python.exe to PATH y vuelve a ejecutar install.bat.
goto finish

:node_error
echo Error: Node.js no esta disponible o no es compatible.
echo Instala Node.js 20.19 o posterior de la serie 20, o Node.js 22.12 o posterior.
echo Descarga la version para Windows x64 o ARM64 de https://nodejs.org/en/download/
goto finish

:npm_error
echo Error: npm no esta disponible o su version es anterior a la 7.
echo Instala Node.js para Windows con el componente npm y vuelve a ejecutar install.bat.
goto finish

:venv_error
echo Error: no se pudo preparar backend\.venv con Python 3.11.
echo Si la carpeta ya existe y esta danada o usa otra version, renombrala y vuelve a ejecutar install.bat.
goto finish

:backend_error
echo Error: no se pudieron instalar las dependencias del backend.
echo Revisa los mensajes de pip y la conexion a Internet antes de reintentar.
goto finish

:frontend_error
echo Error: npm ci no pudo instalar las dependencias del frontend.
echo Revisa los mensajes de npm y la conexion a Internet antes de reintentar.
goto finish

:env_error
echo Error: no se pudo crear backend\.env. Revisa que exista backend\.env.example y que la carpeta permita escritura.

:finish
if defined JOBMATCH_INSTALL_ROOT_READY popd
echo.
echo Presiona cualquier tecla para cerrar.
pause >nul
exit /b %JOBMATCH_INSTALL_STATUS%
