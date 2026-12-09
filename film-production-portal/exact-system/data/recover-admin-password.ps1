param([Parameter(Mandatory=$true)][string]$Email)
$ErrorActionPreference = 'Stop'
function Read-HiddenText([string]$Prompt) {
    $secure = Read-Host -Prompt $Prompt -AsSecureString
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}
$first = Read-HiddenText 'Enter a new password (at least 12 characters)'
$second = Read-HiddenText 'Re-enter the new password'
$env:ADMIN_RECOVERY_PASSWORD = $first
$env:ADMIN_RECOVERY_PASSWORD_CONFIRM = $second
if (-not $env:DATA_DIR) { $env:DATA_DIR = $PSScriptRoot }
try { node (Join-Path $PSScriptRoot 'recover-admin-password.cjs') $Email }
finally {
    Remove-Item Env:ADMIN_RECOVERY_PASSWORD -ErrorAction SilentlyContinue
    Remove-Item Env:ADMIN_RECOVERY_PASSWORD_CONFIRM -ErrorAction SilentlyContinue
    $first = $null; $second = $null
}
