$ErrorActionPreference = 'Stop'

$raw = (Get-Clipboard -Raw).Trim()
$match = [regex]::Match($raw, 'postgres(?:ql)?://[^\s"''`]+')
if (-not $match.Success) {
    throw 'Copy the Neon PostgreSQL connection string to the clipboard, then run this script again.'
}

$connection = $match.Value.TrimEnd([char[]]@("'", '"', ';', ')', ',', '`'))
$uri = [uri]$connection
if ($uri.Scheme -notin @('postgres', 'postgresql') -or
    $uri.Host -notlike '*.neon.tech' -or
    $uri.AbsolutePath -ne '/neondb' -or
    -not $uri.UserInfo -or
    $uri.Query -notmatch 'sslmode=require') {
    throw 'The clipboard must contain a complete Neon connection string for the neondb database.'
}

$connection = [regex]::Replace($connection, '([?&])sslmode=require(?:&|$)', '$1sslmode=verify-full&')
$connection = $connection.TrimEnd('&')
$lines = [string[]]::new(2)
$lines[0] = 'FILM_DB_BACKEND=neon'
$lines[1] = 'FILM_DATABASE_URL=' + $connection
$target = Join-Path $PSScriptRoot '.env.local'
[System.IO.File]::WriteAllLines($target, $lines, [System.Text.UTF8Encoding]::new($false))

Write-Output ('Neon connection saved for host {0}. The secret was not displayed.' -f $uri.Host)
