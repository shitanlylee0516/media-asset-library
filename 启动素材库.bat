@echo off
cd /d "%~dp0"
npx pm2 delete media-library >nul 2>&1
npx pm2 start ecosystem.config.js
echo 媒体素材库已启动: http://localhost:3000
pause
