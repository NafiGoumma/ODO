@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ODO durduruluyor...
docker compose down
echo Durduruldu. Veriler korunur.
pause
