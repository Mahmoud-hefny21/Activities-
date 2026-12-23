@echo off
rem Double-click after taking the branch: updates the database in .env to match this version, and fixes its data.
rem Nothing is saved until you type the database name.
cd /d "%~dp0.."
call node scripts\sync-packages.cjs
node "changed database script\fix-club-data.cjs"
if errorlevel 1 goto end
echo.
echo To save this, stop the site, then type the database name shown above. A full backup is made first. Press Enter to cancel.
set "DB="
set /p DB=Database name: 
if not defined DB goto end
node "changed database script\fix-club-data.cjs" --apply --database "%DB%"
if not errorlevel 2 goto done
set "OK="
set /p OK=Did you make a backup yourself? Type YES to go on without one, or press Enter to cancel: 
if /i not "%OK%"=="YES" goto end
node "changed database script\fix-club-data.cjs" --apply --database "%DB%" --have-backup
:done
echo.
echo Start the site again so it reads the new data.
:end
pause
