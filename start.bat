@echo off
chcp 65001 >nul
title ODS Baslatici
cd /d "%~dp0"

echo [1/5] Docker kontrol ediliyor...
docker info >nul 2>&1
if not errorlevel 1 goto dockerok
echo Docker calismiyor, Docker Desktop baslatiliyor...
rem Docker'in takildigi eski soket klasorlerini kenara al (veri kaybi olmaz)
if exist "%LOCALAPPDATA%\Docker\run" ren "%LOCALAPPDATA%\Docker\run" "run.old-%RANDOM%"
if exist "%LOCALAPPDATA%\docker-secrets-engine" ren "%LOCALAPPDATA%\docker-secrets-engine" "docker-secrets-engine.old-%RANDOM%"
start "" "C:\Program Files\Docker\Docker\Docker Desktop.exe"
set /a tries=0
:waitdocker
ping -n 6 127.0.0.1 >nul
docker info >nul 2>&1
if not errorlevel 1 goto dockerok
set /a tries+=1
if %tries% lss 48 goto waitdocker
echo.
echo HATA: Docker baslatilamadi. Docker Desktop'i elle acip "Engine running" yazisini bekleyin, sonra tekrar deneyin.
pause
exit /b 1

:dockerok
echo [2/5] Eski ODS surecleri kapatiliyor...
for %%P in (5000 5173) do (
  for /f "tokens=5" %%I in ('netstat -ano ^| findstr /r /c:":%%P .*LISTENING"') do taskkill /F /T /PID %%I >nul 2>&1
)

echo [3/5] MongoDB baslatiliyor...
rem Guvenlik: veritabani yalnizca bu bilgisayardan erisilebilir olmali (veriler volume icinde korunur)
docker port ods-mongo 2>nul | findstr /c:"0.0.0.0" >nul && (echo MongoDB aga acik, yalnizca bu bilgisayara acik olacak sekilde yeniden olusturuluyor... & docker rm -f ods-mongo >nul)
rem Islem destegi olmayan eski kapsayici yeniden olusturulur (veriler ods-mongo-data volume icinde korunur)
docker inspect ods-mongo --format "{{json .Config.Cmd}}" 2>nul | findstr /c:"mongod" >nul && (docker inspect ods-mongo --format "{{json .Config.Cmd}}" | findstr /c:"--replSet" >nul || docker rm -f ods-mongo >nul)
docker start ods-mongo >nul 2>&1
if errorlevel 1 docker run -d --name ods-mongo -p 127.0.0.1:27017:27017 -v ods-mongo-data:/data/db --restart unless-stopped mongo:7 --replSet rs0 --bind_ip_all
rem Toplu danisman atamasi tek islem olarak kaydedilir: tek sunuculu replica set bir kez baslatilir
set /a m=0
:waitrs
ping -n 3 127.0.0.1 >nul
docker exec ods-mongo mongosh --quiet --eval "try { rs.status() } catch (e) { rs.initiate({_id:'rs0',members:[{_id:0,host:'127.0.0.1:27017'}]}) }; if (!db.hello().isWritablePrimary) quit(1)" >nul 2>&1
if not errorlevel 1 goto rsok
set /a m+=1
if %m% lss 30 goto waitrs
echo.
echo HATA: MongoDB hazir olmadi. "docker logs ods-mongo" ciktisina bakin.
pause
exit /b 1
:rsok

echo [4/5] API ve arayuz baslatiliyor...
rem API izleme kipinde (npm run dev) calistirilmaz: Windows'ta bir dosyanin yalnizca okunmasi bile sunucuyu yeniden baslatabilir.
rem Kod degistirirken: backend klasorunde "npm run dev".
start "ODS API" cmd /k "cd /d "%~dp0backend" && npm start"
start "ODS Client" cmd /k "cd /d "%~dp0frontend" && npm run dev"

echo [5/5] Hazir olmasi bekleniyor...
set /a n=0
:waitsvc
ping -n 3 127.0.0.1 >nul
curl.exe -s -f -o nul http://localhost:5000/api/health
if errorlevel 1 goto notyet
curl.exe -s -f -o nul http://localhost:5173
if errorlevel 1 goto notyet
goto ready
:notyet
set /a n+=1
if %n% lss 60 goto waitsvc
echo.
echo UYARI: API veya arayuz zamaninda acilmadi. "ODS API" penceresindeki hata mesajina bakin.
pause
exit /b 1

:ready
echo.
echo ODS hazir: http://localhost:5173/giris
echo Demo sifre: Demo1234  (hesaplar icin TEST_HESAPLARI.md)
start "" http://localhost:5173/giris
