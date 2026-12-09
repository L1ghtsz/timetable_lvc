@echo off
setlocal EnableExtensions
chcp 65001 >nul

for %%I in ("%~dp0..") do set "ROOT=%%~fI"
cd /d "%ROOT%"

echo ============================================================
echo   ระบบจัดตารางสอนอัตโนมัติ (อาชีวะ) - ตั้งค่าสภาพแวดล้อม (Setup)
echo   Vocational Timetable - Environment Setup
echo ============================================================
echo.

set "PYTHON_EXE="

:: 1. Try py launcher with Python 3.12
where py >nul 2>&1
if %errorlevel%==0 (
    for /f "delims=" %%P in ('py -3.12 -c "import sys; print(sys.executable)" 2^>nul') do (
        if exist "%%P" set "PYTHON_EXE=%%P"
    )
)

:: 2. Try standard Python 3.12 install locations
if not defined PYTHON_EXE (
    if exist "%LocalAppData%\Programs\Python\Python312\python.exe" (
        set "PYTHON_EXE=%LocalAppData%\Programs\Python\Python312\python.exe"
    )
)
if not defined PYTHON_EXE (
    if exist "%ProgramFiles%\Python312\python.exe" (
        set "PYTHON_EXE=%ProgramFiles%\Python312\python.exe"
    )
)
if not defined PYTHON_EXE (
    if exist "C:\Python312\python.exe" (
        set "PYTHON_EXE=C:\Python312\python.exe"
    )
)

:: 3. Try python on PATH (verify Python 3.12, not Windows Store stub)
if not defined PYTHON_EXE (
    for /f "delims=" %%P in ('python -c "import sys; assert sys.version_info[:2]==(3,12); print(sys.executable)" 2^>nul') do (
        if exist "%%P" set "PYTHON_EXE=%%P"
    )
)

if not defined PYTHON_EXE (
    echo [ERROR] ไม่พบ Python 3.12 ในเครื่องนี้
    echo         Python 3.12 was not found on this machine.
    echo กรุณาติดตั้ง Python 3.12 แล้วรันไฟล์นี้อีกครั้ง
    echo %cmdcmdline% | find /i "%~0" >nul && pause
    exit /b 1
)

:: Check Node.js
where node >nul 2>&1
if errorlevel 1 (
    if exist "%ProgramFiles%\nodejs\node.exe" (
        set "PATH=%ProgramFiles%\nodejs;%PATH%"
    )
)
where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] ไม่พบ Node.js ในเครื่องนี้
    echo         Node.js was not found on this machine.
    echo กรุณาติดตั้ง Node.js LTS (เช่น winget install OpenJS.NodeJS.LTS) แล้วรันใหม่
    echo %cmdcmdline% | find /i "%~0" >nul && pause
    exit /b 1
)

echo [1/4] พบ Python 3.12 และ Node.js / Found Python 3.12 and Node.js:
echo       Python: "%PYTHON_EXE%"
for /f "delims=" %%N in ('node -v') do echo       Node:   %%N
echo.

if not exist "%ROOT%\.venv\Scripts\python.exe" (
    echo [2/4] กำลังสร้าง Virtual Environment (.venv)...
    "%PYTHON_EXE%" -m venv "%ROOT%\.venv"
    if errorlevel 1 (
        echo [ERROR] สร้าง .venv ไม่สำเร็จ / Failed to create .venv.
        echo %cmdcmdline% | find /i "%~0" >nul && pause
        exit /b 1
    )
) else (
    echo [2/4] พบ .venv อยู่แล้ว ข้ามการสร้างใหม่ / Reusing existing .venv.
)
echo.

echo [3/4] กำลังติดตั้งแพ็กเกจ Python จาก engine\requirements.txt...
"%ROOT%\.venv\Scripts\python.exe" -m pip install -r "%ROOT%\engine\requirements.txt"
if errorlevel 1 (
    echo [ERROR] ติดตั้งแพ็กเกจ Python ไม่สำเร็จ / Failed to install Python packages.
    echo %cmdcmdline% | find /i "%~0" >nul && pause
    exit /b 1
)
echo.

:: Note for PowerShell users: Windows PowerShell may block npm.ps1 under Restricted execution policy.
:: This script runs in cmd.exe with `call npm`, or use `npm.cmd` in PowerShell.
echo [4/4] กำลังติดตั้งแพ็กเกจ Node.js (server และ web)...
if exist "%ROOT%\server\package-lock.json" (
    pushd "%ROOT%\server"
    call npm ci
    if errorlevel 1 ( popd & goto :npm_fail )
    popd
) else if exist "%ROOT%\server\package.json" (
    pushd "%ROOT%\server"
    call npm install
    if errorlevel 1 ( popd & goto :npm_fail )
    popd
) else (
    echo       [SKIP] ยังไม่มี server\package.json
)

if exist "%ROOT%\web\package-lock.json" (
    pushd "%ROOT%\web"
    call npm ci
    if errorlevel 1 ( popd & goto :npm_fail )
    popd
) else if exist "%ROOT%\web\package.json" (
    pushd "%ROOT%\web"
    call npm install
    if errorlevel 1 ( popd & goto :npm_fail )
    popd
) else (
    echo       [SKIP] ยังไม่มี web\package.json
)

echo.
echo ============================================================
echo   ตั้งค่าเสร็จสมบูรณ์! / Setup completed successfully!
echo   เริ่มต้นใช้งานโดยรัน docs\start.bat
echo   Run docs\start.bat to start the web application.
echo ============================================================
echo %cmdcmdline% | find /i "%~0" >nul && pause
exit /b 0

:npm_fail
echo [ERROR] ติดตั้งแพ็กเกจ Node.js ไม่สำเร็จ / Failed to install Node.js packages.
echo %cmdcmdline% | find /i "%~0" >nul && pause
exit /b 1
