@echo off
setlocal EnableExtensions
chcp 65001 >nul

for %%I in ("%~dp0..") do set "ROOT=%%~fI"
cd /d "%ROOT%"
if not defined PORT set "PORT=8000"

echo ============================================================
echo   ระบบจัดตารางสอนอัตโนมัติ (อาชีวะ)
echo   กำลังเริ่มต้นเซิร์ฟเวอร์ที่ http://localhost:%PORT%
echo ============================================================
echo.

if not exist "%ROOT%\.venv\Scripts\python.exe" (
    echo [ERROR] ไม่พบ .venv กรุณารัน docs\setup.bat ก่อน
    echo         Virtual environment not found. Please run docs\setup.bat first.
    echo %cmdcmdline% | find /i "%~0" >nul && pause
    exit /b 1
)

where node >nul 2>&1
if errorlevel 1 (
    if exist "%ProgramFiles%\nodejs\node.exe" (
        set "PATH=%ProgramFiles%\nodejs;%PATH%"
    )
)
where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] ไม่พบ Node.js กรุณารัน docs\setup.bat หรือติดตั้ง Node.js LTS
    echo %cmdcmdline% | find /i "%~0" >nul && pause
    exit /b 1
)

if not exist "%ROOT%\server\node_modules" (
    echo [ERROR] ไม่พบ server\node_modules กรุณารัน docs\setup.bat ก่อน
    echo %cmdcmdline% | find /i "%~0" >nul && pause
    exit /b 1
)

if not exist "%ROOT%\web\dist\index.html" (
    if exist "%ROOT%\web\package.json" (
        echo กำลัง build หน้าเว็บ ^(web\dist^)...
        pushd "%ROOT%\web"
        if not exist "node_modules" call npm ci
        call npm run build
        if errorlevel 1 (
            popd
            echo [ERROR] build หน้าเว็บไม่สำเร็จ / Failed to build web frontend.
            echo %cmdcmdline% | find /i "%~0" >nul && pause
            exit /b 1
        )
        popd
    )
)

set "ENGINE_PYTHON=%ROOT%\.venv\Scripts\python.exe"

echo กำลังเปิดเซิร์ฟเวอร์... กด Ctrl+C เพื่อหยุดการทำงาน
echo Starting server... Press Ctrl+C to stop.
echo.

start "" /b cmd /c "ping -n 3 127.0.0.1 >nul & start "" http://localhost:%PORT%"
node "%ROOT%\server\index.js"

if errorlevel 1 (
    echo.
    echo [ERROR] เซิร์ฟเวอร์หยุดทำงานด้วยข้อผิดพลาด / Server exited with an error.
    echo %cmdcmdline% | find /i "%~0" >nul && pause
    exit /b 1
)
exit /b 0