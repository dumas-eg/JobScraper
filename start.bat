@echo off
setlocal
pushd "%~dp0"

if not exist "backend\.venv\Scripts\python.exe" (
    echo Falta el entorno virtual. Ejecuta las instrucciones del README.md.
    popd
    exit /b 1
)
if not exist "frontend\node_modules\.bin\vite.cmd" (
    echo Faltan las dependencias del frontend. Ejecuta npm ci en frontend.
    popd
    exit /b 1
)

start "JobMatch backend" /D "%CD%" "%ComSpec%" /k backend\.venv\Scripts\python.exe -m uvicorn backend.api.main:app --host 127.0.0.1 --port 8000
start "JobMatch frontend" /D "%CD%\frontend" "%ComSpec%" /k npm run dev -- --host 127.0.0.1 --port 5173 --strictPort

echo Frontend: http://127.0.0.1:5173/
echo Estado del backend: http://127.0.0.1:8000/health
popd
