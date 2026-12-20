<#
.SYNOPSIS
    One-command setup and launch script for AquaScout Phase-2 (Backend + Frontend).
#>
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "=== AquaScout Phase-2 One-Command Setup ===" -ForegroundColor Cyan

# 1. Backend virtual environment & dependencies
$BackendDir = Join-Path $Root "backend"
$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"
if (-not (Test-Path $VenvPython)) {
    Write-Host "Creating Python virtual environment..."
    python -m venv (Join-Path $BackendDir ".venv")
}
Write-Host "Installing backend requirements..."
& (Join-Path $BackendDir ".venv\Scripts\pip.exe") install -r (Join-Path $BackendDir "requirements.txt")

# 2. Frontend dependencies
$FrontendDir = Join-Path $Root "frontend"
Write-Host "Installing frontend npm packages..."
Push-Location $FrontendDir
npm install
Pop-Location

# 3. Run verification tests
Write-Host "Running backend tests & coverage..."
Push-Location $BackendDir
& $VenvPython -m pytest --cov=. --cov-report=term-missing
Pop-Location

Write-Host "Running frontend unit tests..."
Push-Location $FrontendDir
npx vitest run
Pop-Location

Write-Host "`nSetup & verification complete! Starting Backend (8000) and Frontend (5173)..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$BackendDir'; .\.venv\Scripts\uvicorn.exe main:app --host 0.0.0.0 --port 8000"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$FrontendDir'; npm run dev -- --host 127.0.0.1 --port 5173"
