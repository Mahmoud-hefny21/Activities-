@echo off
rem Double-click: shows what would be fixed, then saves it only after you type the database name.
cd /d "%~dp0.."
node "changed database script\fix-club-data.cjs"
if errorlevel 1 goto end
echo.
echo To save these fixes, make a backup, then type the database name shown above. Press Enter to cancel.
set "DB="
set /p DB=Database name: 
if not defined DB goto end
node "changed database script\fix-club-data.cjs" --apply --database "%DB%"
:end
pause
