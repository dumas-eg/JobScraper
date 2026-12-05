@echo off
set "ROOT=C:\Users\User\Desktop\jobscraper (1)\jobscraper"
cd /d "%ROOT%"

start "Backend" cmd /k "cd /d "%ROOT%" && .\backend\.venv\Scripts\python.exe -m uvicorn backend.api.main:app --host 127.0.0.1 --port 8000"
start "Frontend" cmd /k "cd /d "%ROOT%\frontend" && npm run dev -- --host 127.0.0.1"

start "http://127.0.0.1:5173/" http://127.0.0.1:5173/

echo Proyecto iniciado.
echo Backend: http://127.0.0.1:8000/health
echo Frontend: http://127.0.0.1:5173/
exit
