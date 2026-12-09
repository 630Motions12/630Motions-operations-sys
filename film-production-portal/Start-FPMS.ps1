# Starts the TypeScript CRM, film portal, and API development servers.
[CmdletBinding()]
param([string]$ProjectPath = "")
$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($ProjectPath)) {
    if (-not [string]::IsNullOrWhiteSpace($PSCommandPath)) {
        $ProjectPath = Split-Path -Parent (Split-Path -Parent $PSCommandPath)
    } else {
        $ProjectPath = (Get-Location).Path
    }
}
if (-not (Test-Path -LiteralPath $ProjectPath -PathType Container)) {
    throw "Project folder not found: $ProjectPath"
}
$ProjectPath = (Resolve-Path -LiteralPath $ProjectPath).Path
if (-not (Test-Path -LiteralPath (Join-Path $ProjectPath "package.json") -PathType Leaf)) {
    throw "The unified project package.json was not found in: $ProjectPath"
}

$node = Get-Command "node.exe" -ErrorAction SilentlyContinue
$npm = Get-Command "npm.cmd" -ErrorAction SilentlyContinue
if (-not $node -or -not $npm) {
    throw "Node.js 20+ and npm 10+ are required. Install Node.js, restart VS Code, then run this script again."
}

Write-Host "Node: $(& $node.Source --version)" -ForegroundColor Cyan
Write-Host "Project: $ProjectPath" -ForegroundColor Cyan
Write-Host "Film portal: http://localhost:5173/film-production/" -ForegroundColor Green
Write-Host "API health:  http://localhost:4000/api/film/health" -ForegroundColor Green
Write-Host "Stop all development servers with Ctrl+C." -ForegroundColor DarkGray

Push-Location $ProjectPath
try {
    & $npm.Source run dev
    if ($LASTEXITCODE -ne 0) { throw "The unified development servers exited with code $LASTEXITCODE." }
}
finally {
    Pop-Location
}
