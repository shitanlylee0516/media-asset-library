@echo off
chcp 65001 >nul
echo ========================================
echo   媒体素材库 - 一键部署脚本
echo ========================================
echo.

echo [1/5] 检查 Node.js...
node --version >nul 2>&1
if errorlevel 1 (
    echo 错误: 未安装 Node.js
    echo 请先从 https://nodejs.org 下载安装
    pause
    exit /b 1
)
echo   Node.js 已安装

echo.
echo [2/5] 安装依赖...
call npm install
if errorlevel 1 (
    echo 错误: 依赖安装失败
    pause
    exit /b 1
)
echo   依赖安装完成

echo.
echo [3/5] 构建项目...
call npm run build
if errorlevel 1 (
    echo 错误: 构建失败
    pause
    exit /b 1
)
echo   构建完成

echo.
echo [4/5] 安装 PM2...
call npm install -g pm2
if errorlevel 1 (
    echo 警告: PM2 安装失败，但可以继续
)
echo   PM2 安装完成

echo.
echo [5/5] 配置开机自启动...
set "STARTUP_BAT=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\media-library.bat"
echo @echo off > "%STARTUP_BAT%"
echo cd /d "%%~dp0" >> "%STARTUP_BAT%"
echo npx pm2 start ecosystem.config.js >> "%STARTUP_BAT%"
echo. >> "%STARTUP_BAT%"
echo 开机自启动已配置

echo.
echo ========================================
echo   部署完成！
echo ========================================
echo.
echo 启动服务请双击: 启动素材库.bat
echo 局域网访问: http://localhost:3000
echo.
echo 电脑重启后会自动启动服务
echo.
pause
