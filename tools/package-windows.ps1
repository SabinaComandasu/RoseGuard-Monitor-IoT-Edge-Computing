# Builds the self-contained Windows package: dist-windows\RoseGuard-Windows.zip
# Contents: RoseGuard.exe (backend + web app), node\node.exe, nodered\ (gateway).
# Nothing needs to be installed on the target PC. Run from the repo root:
#   powershell -ExecutionPolicy Bypass -File tools\package-windows.ps1
$ErrorActionPreference = 'Stop'
$root  = Split-Path $PSScriptRoot -Parent
$stage = Join-Path $root 'dist-windows'
$out   = Join-Path $stage 'RoseGuard'
$zip   = Join-Path $stage 'RoseGuard-Windows.zip'

if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory $out | Out-Null

# 1. Web app. Same origin as the backend; no secrets baked in (.env.portable.local
#    overrides .env.local, so the Groq key from .env.local never reaches the build).
Write-Host '== Building web app'
$envFile = Join-Path $root 'frontend\.env.portable.local'
Set-Content $envFile -Encoding ascii -Value @('VITE_GROQ_KEY=', 'VITE_API_URL=/api', 'VITE_HUB_URL=/hubs/biometrics')
Push-Location (Join-Path $root 'frontend')
try {
  npx vite build --mode portable --base / --outDir (Join-Path $out 'wwwroot') --emptyOutDir
  if ($LASTEXITCODE -ne 0) { throw 'web build failed' }
} finally { Pop-Location; Remove-Item $envFile -Force }
if (Select-String -Path (Join-Path $out 'wwwroot\assets\*.js') -Pattern 'gsk_' -Quiet) { throw 'A Groq key ended up in the web build' }
Remove-Item (Join-Path $out 'wwwroot\config.js') -ErrorAction SilentlyContinue   # served by the backend

# 2. Backend: one self-contained exe, no .NET install needed.
Write-Host '== Publishing backend'
dotnet publish (Join-Path $root 'backend\RoseGuard.API') -c Release -r win-x64 --self-contained true `
  -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -p:DebugType=none -o $out
if ($LASTEXITCODE -ne 0) { throw 'dotnet publish failed' }
Move-Item (Join-Path $out 'RoseGuard.API.exe') (Join-Path $out 'RoseGuard.exe')
Remove-Item (Join-Path $out 'appsettings.Development.json') -ErrorAction SilentlyContinue   # personal, never shipped
$prod = [ordered]@{
  Portable = $true
  Logging  = @{ LogLevel = @{ Default = 'Warning'; RoseGuard = 'Information'; 'Microsoft.Hosting.Lifetime' = 'Information' } }
}
# The default user's profile comes from the local, gitignored appsettings.Development.json
# (LocalUser section), so it is in the package but never in the repo.
$devSettings = Join-Path $root 'backend\RoseGuard.API\appsettings.Development.json'
if (Test-Path $devSettings) {
  $localUser = (Get-Content $devSettings -Raw | ConvertFrom-Json).LocalUser
  if ($localUser) { $prod.LocalUser = $localUser; Write-Host "   default user: $($localUser.FirstName) $($localUser.LastName)" }
}
Set-Content (Join-Path $out 'appsettings.Production.json') -Encoding utf8 -Value ($prod | ConvertTo-Json -Depth 5)
# The Groq key for the AI features comes from the local, gitignored frontend\.env.local.
# It goes into settings.json next to the exe (served at runtime), never into the web build.
$groqKey = ''
$envLocal = Join-Path $root 'frontend\.env.local'
if (Test-Path $envLocal) {
  $line = Select-String -Path $envLocal -Pattern '^VITE_GROQ_KEY=(.*)$' | Select-Object -First 1
  if ($line) { $groqKey = $line.Matches[0].Groups[1].Value.Trim() }
}
Write-Host ("   Groq key: " + $(if ($groqKey) { 'included' } else { 'not found, AI features need settings.json' }))
Set-Content (Join-Path $out 'settings.json') -Encoding utf8 -Value (@{ GroqKey = $groqKey } | ConvertTo-Json)

# 3. Node.js runtime for Node-RED.
Write-Host '== Copying Node.js'
New-Item -ItemType Directory (Join-Path $out 'node') | Out-Null
Copy-Item (Get-Command node).Source (Join-Path $out 'node\node.exe')

# 4. Node-RED gateway with a clean install of its packages.
Write-Host '== Installing Node-RED gateway'
$nr = Join-Path $out 'nodered'
New-Item -ItemType Directory $nr | Out-Null
foreach ($f in 'flows.json', 'settings.js', 'package.json', 'package-lock.json') { Copy-Item (Join-Path $root "nodered\$f") $nr }
Push-Location $nr
try { npm ci --omit=dev --no-audit --no-fund; if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' } } finally { Pop-Location }

# 5. Instructions.
Copy-Item (Join-Path $root 'tools\HOW-TO-RUN.txt') $out

# 6. Zip.
Write-Host '== Zipping'
Push-Location $stage
try { tar -a -c -f $zip RoseGuard } finally { Pop-Location }
'{0} ({1:N0} MB)' -f $zip, ((Get-Item $zip).Length / 1MB)
