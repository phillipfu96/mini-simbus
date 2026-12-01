@echo off
setlocal
cd /d "%~dp0"

echo [1/3] Running unit tests...
python -m unittest test_mcdu.py -v
if errorlevel 1 (
    echo.
    echo ERROR: Tests failed. Aborting build.
    if /I not "%~1"=="--nopause" pause
    exit /b 1
)

if not exist "mcdu_nav.db" (
    echo.
    echo [1.5/3] mcdu_nav.db not found. Downloading worldwide navdata...
    python import_navdata.py
    if errorlevel 1 (
        echo ERROR: Failed to build mcdu_nav.db.
        if /I not "%~1"=="--nopause" pause
        exit /b 1
    )
)

echo.
echo [2/3] Checking PyInstaller...
python -m PyInstaller --version >nul 2>&1
if errorlevel 1 (
    echo Installing PyInstaller...
    python -m pip install pyinstaller
    if errorlevel 1 (
        echo ERROR: Could not install PyInstaller.
        if /I not "%~1"=="--nopause" pause
        exit /b 1
    )
)

echo.
echo [3/3] Building dist\A320_MCDU.exe...
python -m PyInstaller --noconfirm --clean --onefile --windowed --name A320_MCDU --add-data "mcdu_nav.db;." main.py
if errorlevel 1 (
    echo.
    echo ERROR: PyInstaller build failed.
    if /I not "%~1"=="--nopause" pause
    exit /b 1
)

echo.
echo Done! Built: %cd%\dist\A320_MCDU.exe
if /I not "%~1"=="--nopause" pause
