@echo off
rem Double-click after taking the branch. It does everything by itself, on the database in .env:
rem the missing tables and columns, and all the data fixes. Running it again changes nothing.
cd /d "%~dp0.."
call node scripts\sync-packages.cjs
node "changed database script\fix-club-data.cjs" --auto
echo.
if errorlevel 1 (echo Something was not saved. Read the message above, then double-click this file again.) else (echo Done. Restart the site so it reads the new data.)
pause
