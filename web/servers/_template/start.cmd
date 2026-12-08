@echo off
chcp 65001 >nul
REM Windows 双击启动脚本：先 init（可设置 SKIP_INIT=1 跳过），再启动 API。
REM 与同目录 start.sh / start.ps1 行为一致。
setlocal
cd /d "%~dp0..\.."

set "SERVER_DIR=%~dp0"
if "%SERVER_DIR:~-1%"=="\" set "SERVER_DIR=%SERVER_DIR:~0,-1%"

where node >nul 2>nul
if errorlevel 1 (
  echo [deploy] 未找到 node，请先安装 Node.js ^(^>=20.19 或 ^>=22.12^)
  pause
  exit /b 1
)

if not "%SKIP_INIT%"=="1" (
  node scripts\deploy\init.mjs --server-dir "%SERVER_DIR%"
  if errorlevel 1 (
    echo.
    echo [deploy] 初始化失败，按任意键退出...
    pause >nul
    exit /b 1
  )
)

node scripts\deploy\run.mjs --server-dir "%SERVER_DIR%"
if errorlevel 1 (
  echo.
  echo [deploy] 启动失败，按任意键退出...
  pause >nul
  exit /b 1
)

endlocal
