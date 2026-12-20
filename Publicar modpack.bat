@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Publicando o modpack do Cobble Legacy para os jogadores...
echo (mods, resource packs, shaders e configs que estao na pasta "modpack")
echo.
call npm run modpack:publish
echo.
pause
