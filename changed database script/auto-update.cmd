@echo off
rem Double-click on the computer that reaches the original database. It keeps the database in .env up to date with the branch.
cd /d "%~dp0.."
node "changed database script\auto-update.cjs" --watch
pause
