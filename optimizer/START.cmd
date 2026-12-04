@echo off
rem Optimizator: run as administrator
net session >nul 2>&1
if %errorlevel% neq 0 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
chcp 65001 >nul
title Optimizator
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0PCOpt.ps1"
if errorlevel 1 (
  echo.
  pause
)
exit
