@echo off
rem Double-click once in the project folder. It updates the database in .env now, and by itself after every git pull or merge here.
cd /d "%~dp0.."
node "changed database script\auto-update.cjs" --install
pause
