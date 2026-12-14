@echo off
chcp 65001 >nul
title ODO Docker - Selcuk test API
cd /d "%~dp0"

docker info >nul 2>&1
if errorlevel 1 (
  echo Docker calismiyor. Docker Desktop'i acin, "Engine running" yazisini bekleyin ve tekrar deneyin.
  pause
  exit /b 1
)

echo ODO - Selcuk test API - hazirlaniyor. Ilk calistirma internet ister ve birkac dakika surebilir...
echo Not: demo veri yuklenmez; kullanicilar universite esitlemesiyle gelir.
docker compose -f docker-compose.selcuk.yml up --build -d --wait
if errorlevel 1 (
  echo.
  echo HATA: Baslatilamadi. Ayrintilar icin:  docker compose -f docker-compose.selcuk.yml logs api
  pause
  exit /b 1
)

echo.
echo ODO hazir: http://localhost:8081
echo Giris: Selcuk test API hesaplari - e-posta ve sifre universitenin test sayfasinda.
echo Ilk esitleme birkac dakika surebilir; ogrenciler gorunmuyorsa biraz bekleyip sayfayi yenileyin.
start "" http://localhost:8081
pause
