$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$Root = Split-Path -Parent $PSScriptRoot
Push-Location $Root
try {
  Write-Host "=== TeleCraft v0.2.0 검증 시작 ===" -ForegroundColor Cyan

  Write-Host "[1/5] TypeScript 타입체크 (npm run typecheck)..." -ForegroundColor Yellow
  npm.cmd run typecheck
  if ($LASTEXITCODE -ne 0) { throw "typecheck failed" }

  Write-Host "[2/5] 프로덕션 빌드 (npm run build)..." -ForegroundColor Yellow
  npm.cmd run build
  if ($LASTEXITCODE -ne 0) { throw "build failed" }

  Write-Host "[3/5] 단위/통합 테스트 (npm test)..." -ForegroundColor Yellow
  npm.cmd test
  if ($LASTEXITCODE -ne 0) { throw "tests failed" }

  Write-Host "[4/5] CLI 버전 및 프로필 확인..." -ForegroundColor Yellow
  node dist/cli/index.js --version
  if ($LASTEXITCODE -ne 0) { throw "cli --version failed" }
  node dist/cli/index.js profiles | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "cli profiles failed" }

  Write-Host "[5/5] CLI 제로토큰 UX 데모 확인..." -ForegroundColor Yellow
  node dist/cli/index.js demo --fast | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "cli demo failed" }

  Write-Host "=== TeleCraft 검증 ALL PASS ===" -ForegroundColor Green
} finally {
  Pop-Location
}
