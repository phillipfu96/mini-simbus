@echo off
setlocal
cd /d "%~dp0"

echo [1/4] Installing dependencies...
python -m pip install -r requirements.txt pyinstaller
if errorlevel 1 (
    echo ERROR: Dependency install failed.
    if /I not "%~1"=="--nopause" pause
    exit /b 1
)

echo.
echo [2/4] Running unit tests...
python -m unittest test_mcdu.py -v
if errorlevel 1 (
    echo ERROR: FMS tests failed. Aborting build.
    if /I not "%~1"=="--nopause" pause
    exit /b 1
)
python -m unittest discover -s tests -v
if errorlevel 1 (
    echo ERROR: Aircraft system tests failed. Aborting build.
    if /I not "%~1"=="--nopause" pause
    exit /b 1
)

if not exist "mcdu_nav.db" (
    echo.
    echo [3/4] mcdu_nav.db not found. Downloading worldwide navdata...
    python import_navdata.py
    if errorlevel 1 (
        echo ERROR: Failed to build mcdu_nav.db.
        if /I not "%~1"=="--nopause" pause
        exit /b 1
    )
)

echo.
echo [4/4] Building dist\MiniSimbus_A320.exe...
python -m PyInstaller --noconfirm --clean --onefile --windowed --name MiniSimbus_A320 --add-data "mcdu_nav.db;." --add-data "ui;ui" --collect-submodules webview app.py
if errorlevel 1 (
    echo ERROR: PyInstaller build failed.
    if /I not "%~1"=="--nopause" pause
    exit /b 1
)

echo.
echo Done! Built: %cd%\dist\MiniSimbus_A320.exe
if /I not "%~1"=="--nopause" pause
