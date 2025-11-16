@echo off
echo Starting MOMents Backend Server...
echo.

REM Activate virtual environment
call venv\Scripts\activate

REM Start the server
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

pause
