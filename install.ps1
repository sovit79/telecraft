$ErrorActionPreference = "Stop"

$RepoUrl = if ($env:TELECRAFT_REPO) { $env:TELECRAFT_REPO } else { "https://github.com/sovit79/telecraft.git" }
$TargetDir = if ($env:TELECRAFT_DIR) { $env:TELECRAFT_DIR } else { "telecraft" }
$Profile = $env:TELECRAFT_PROFILE

Write-Host "Installing TeleCraft from $RepoUrl..." -ForegroundColor Cyan

if (Test-Path (Join-Path $TargetDir ".git")) {
  Write-Host "Updating existing $TargetDir..."
  git -C $TargetDir pull --ff-only
} else {
  git clone $RepoUrl $TargetDir
}

Push-Location $TargetDir
try {
  npm.cmd install
  npm.cmd run build

  if ($Profile) {
    node dist/cli/index.js init --profile $Profile
  } else {
    node dist/cli/index.js init
  }
} finally {
  Pop-Location
}
