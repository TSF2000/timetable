@echo off
REM 薄壳：只定位自身目录，把服务器目录交给稳定层。
setlocal
set "SERVER_DIR=%~dp0"
if "%SERVER_DIR:~-1%"=="\" set "SERVER_DIR=%SERVER_DIR:~0,-1%"
node "%~dp0..\..\scripts\deploy\launch.mjs" --server-dir "%SERVER_DIR%" %*
endlocal
