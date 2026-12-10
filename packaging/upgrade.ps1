param([int]$AppProcess, [string]$Downloaded, [string]$Target)
$ErrorActionPreference = 'Stop'
Wait-Process -Id $AppProcess -ErrorAction SilentlyContinue
# Stage on the destination volume so replacement is atomic.
$staged = Join-Path (Split-Path $Target) ([guid]::NewGuid().ToString() + '.tmp')
try {
    Copy-Item -LiteralPath $Downloaded -Destination $staged
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        try {
            [IO.File]::Replace($staged, $Target, ($staged + ".bak"))
            Remove-Item -LiteralPath ($staged + ".bak")
            Remove-Item -LiteralPath $Downloaded
            return
        } catch [IO.IOException] {
            if ($attempt -eq 59) { throw }
            Start-Sleep -Milliseconds 500
        }
    }
} finally {
    if (Test-Path -LiteralPath $staged) { Remove-Item -LiteralPath $staged }
}
