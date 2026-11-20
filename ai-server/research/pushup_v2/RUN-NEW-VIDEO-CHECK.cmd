@echo off
chcp 65001 >nul
setlocal
set "PY=D:\academy\motionbook\ai-server\.venv\Scripts\python.exe"
set "WORK=D:\academy\motionbook\ai-server\research\pushup_v2\workflow.py"
set "VIDEO_DIR=C:\Users\M\Downloads\push_up\push_up\incoming-new-videos"
if not exist "%VIDEO_DIR%" mkdir "%VIDEO_DIR%"
if not exist "%PY%" (
  echo Python environment not found.
  pause
  exit /b 1
)
"%PY%" "%WORK%" scan --video-dir "%VIDEO_DIR%" --source-id new-human-captures
if errorlevel 1 (
  echo Scan failed.
  pause
  exit /b 1
)
"%PY%" "%WORK%" evaluate --extract-missing
if errorlevel 1 (
  echo Evaluation failed.
  pause
  exit /b 1
)
echo.
echo Unreviewed videos are excluded from scores.
echo Look at the new-pushup-video-inbox.jsonl file.
pause
