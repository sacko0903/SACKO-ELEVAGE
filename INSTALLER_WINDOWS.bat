@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo =============================================
echo   SACKO ELEVAGE - CONSTRUCTION INSTALLATEUR
echo =============================================
where node >nul 2>nul || (echo Node.js est requis. Installez la version LTS depuis https://nodejs.org puis relancez ce fichier.& pause & exit /b 1)
where npm >nul 2>nul || (echo npm est introuvable.& pause & exit /b 1)
echo Installation des composants...
call npm install
if errorlevel 1 (echo Echec de npm install.& pause & exit /b 1)
echo Construction de l'installateur Windows 64 bits...
call npm run dist:win
if errorlevel 1 (echo Echec de la construction. Consultez les messages ci-dessus.& pause & exit /b 1)
echo.
echo Terminé. Le fichier .exe se trouve dans le dossier dist.
start "" "%~dp0dist"
pause
