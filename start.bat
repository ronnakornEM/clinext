@echo off
title Green Leaf Clinic - Launcher
echo ============================================
echo   Green Leaf Clinic System
echo ============================================
echo.

echo [1/3] Checking MySQL...
tasklist /FI "IMAGENAME eq mysqld.exe" 2>NUL | find /I "mysqld.exe" >NUL
if errorlevel 1 (
    echo   MySQL is not running. Start MySQL first ^(XAMPP Control Panel or Windows service^).
    pause
    exit /b 1
)
echo   MySQL is running.

echo [2/3] Starting PHP API on http://localhost:8080 ...
start "Clinic API (PHP)" /MIN cmd /c "cd /d %~dp0 && C:\xampp\php\php.exe -S localhost:8080 backend\public\index.php"

echo [3/3] Starting frontend on http://localhost:3000 ...
start "Clinic Frontend (Next.js)" /MIN cmd /c "cd /d %~dp0frontend && npm run dev"

echo.
echo   All started! Opening http://localhost:3000 ...
timeout /t 8 /nobreak >NUL
start http://localhost:3000
echo.
echo   Close the two minimized windows ("Clinic API" / "Clinic Frontend") to stop.
pause
