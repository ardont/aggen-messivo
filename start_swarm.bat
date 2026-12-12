@echo off
setlocal
cd /d "%~dp0"

echo Starting / verifying detached Swarm Stack...
python "%~dp0control-center\start_detached.py"

echo.
echo Waiting for services to come up...
powershell.exe -NoLogo -NoProfile -Command "Start-Sleep -Seconds 10"

python "%~dp0control-center\swarm_session.py" ensure

echo ===================================================
echo Swarm Stack launch sequence complete.
echo Dashboard: http://localhost:8501
echo ===================================================
