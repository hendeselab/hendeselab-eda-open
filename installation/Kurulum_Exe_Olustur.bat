@echo off
setlocal
echo ================================================================
echo   HendeseLab EDA - Windows Kurulum (.exe) Olusturucu
echo ================================================================
echo.

cd /d "%~dp0.."

where node >nul 2>nul
if errorlevel 1 (
  echo [HATA] Node.js bulunamadi. Lutfen https://nodejs.org adresinden Node.js 20+ kurun.
  pause
  exit /b 1
)

echo [1/4] Bagimliliklar yukleniyor...
call npm install --no-audit --no-fund
if errorlevel 1 goto :fail

echo [2/4] TypeScript dogrulamasi calistiriliyor...
call npm run lint
if errorlevel 1 goto :fail

echo [3/4] Uretim arayuzu derleniyor (ELECTRON_BUILD=true)...
set "ELECTRON_BUILD=true"
call npm run build
if errorlevel 1 goto :fail

echo [4/4] Windows kurulum (.exe) paketleniyor -^> installation\ ...
set "CSC_IDENTITY_AUTO_DISCOVERY=false"
set "CSC_LINK="
set "WIN_CSC_LINK="
call npm install --no-save --no-audit --no-fund electron@33 electron-builder@25
if errorlevel 1 goto :fail
call npx electron-builder --win --config electron-builder.yml --publish never
if errorlevel 1 goto :fail

echo.
echo [TAMAM] Kurulum dosyalari "installation" klasorunde olusturuldu!
explorer "%~dp0"
pause
exit /b 0

:fail
echo.
echo [HATA] Derleme sirasinda bir sorun olustu. Yukaridaki ciktiyi kontrol edin.
pause
exit /b 1
