@echo off
cd /d "%~dp0"
netstat -ano | findstr /R /C:":3000 .*LISTENING" >nul
if %errorlevel%==0 (
  start "" http://localhost:3000
  exit /b
)
start "Matchday Server" cmd /k node server.js
timeout /t 2 /nobreak >nul
start "" http://localhost:3000
