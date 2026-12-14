@echo off
chcp 65001 >nul
title ODO Docker
cd /d "%~dp0"

docker info >nul 2>&1
if errorlevel 1 (
  echo Docker calismiyor. Docker Desktop'i acin, "Engine running" yazisini bekleyin ve tekrar deneyin.
  pause
  exit /b 1
)

echo ODO hazirlaniyor. Ilk calistirma internet ister ve birkac dakika surebilir...
docker compose up --build -d --wait
if errorlevel 1 (
  echo.
  echo HATA: Baslatilamadi. Ayrintilar icin:  docker compose logs
  pause
  exit /b 1
)

echo.
echo ODO hazir: http://localhost:8080
echo Demo sifre: Demo1234   (hesaplar: TEST_HESAPLARI.md)
start "" http://localhost:8080
pause
