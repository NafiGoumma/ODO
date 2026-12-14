@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ODO - Selcuk test API - durduruluyor...
docker compose -f docker-compose.selcuk.yml down
echo Durduruldu. Veriler korunur. Demo kurulum - BASLAT-DOCKER.bat - bundan etkilenmez.
pause
