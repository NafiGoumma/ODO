@echo off
chcp 65001 >nul
echo ODS durduruluyor...
for %%P in (5000 5173) do (
  for /f "tokens=5" %%I in ('netstat -ano ^| findstr /r /c:":%%P .*LISTENING"') do taskkill /F /T /PID %%I >nul 2>&1
)
taskkill /FI "WINDOWTITLE eq ODS API*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq ODS Client*" /T /F >nul 2>&1
docker stop ods-mongo >nul 2>&1
echo Durduruldu. Veriler korunur.
ping -n 3 127.0.0.1 >nul
