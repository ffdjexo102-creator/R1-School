# R1 Studio — dev helper (PowerShell, Windows)
# Starts Theia browser app on :3001. Run from r1-studio/ with Node 20 + Yarn.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot/..
if (!(Get-Command yarn -ErrorAction SilentlyContinue)) { throw 'yarn not found — install Node 20 and enable corepack' }
yarn build:extensions
yarn build:browser
yarn --cwd browser-app start
Pop-Location
