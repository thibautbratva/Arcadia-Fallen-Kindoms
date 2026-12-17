[CmdletBinding()]
param([switch]$VerifyRecipes)
$root = Split-Path -Parent $PSScriptRoot
$node = Get-Command node.exe -ErrorAction SilentlyContinue
$freeGiB = $null
if ($node) {
    $freeBytes = & $node.Source -p 'require("node:os").freemem()' 2>$null
    if ($LASTEXITCODE -eq 0 -and $freeBytes -match '^\d+$') {
        $freeGiB = [Math]::Round([double]$freeBytes / 1GB, 2)
    }
}
$tracked = @(25565, 30000, 30001, 30002, 30100) + @(35861..35899)
$ports = @()
$netstat = & "$env:SystemRoot\System32\netstat.exe" -ano -p tcp 2>$null
$seen = $LASTEXITCODE -eq 0
if ($seen) {
    $ports = @(foreach ($line in $netstat) {
        if ($line -match '^\s*TCP\s+(?<host>\[[^\]]+\]|[^:\s]+):(?<port>\d+)\s+(?:0\.0\.0\.0|\[::\]):0\s+\S+\s+(?<pid>\d+)\s*$') {
            $number = [int]$Matches['port']
            if ($number -in $tracked) {
                [pscustomobject]@{ LocalAddress = $Matches['host'].Trim('[',']'); LocalPort = $number; OwningProcess = [int]$Matches['pid'] }
            }
        }
    })
}
$recipeDir = Join-Path $root 'dev\phase3-lobby-proxy'
$reports = @(foreach ($kind in @(@('1.7.10','e2e17'), @('1.8.9','e2e'), @('26.3','e2e26'))) {
    $family = Join-Path $recipeDir $kind[1]
    $runs = Get-ChildItem -LiteralPath (Join-Path $family 'work') -Directory -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match '^fk-test-[a-zA-Z0-9]{6}$' -and (Test-Path -LiteralPath (Join-Path $_.FullName 'proof.json') -PathType Leaf) } |
        Sort-Object -Descending LastWriteTimeUtc
    foreach ($run in $runs) {
        $valid = $null
        if ($VerifyRecipes -and $node) {
            $null = & $node.Source (Join-Path $family 'verify.cjs') $run.Name 2>$null
            $valid = $LASTEXITCODE -eq 0
        }
        [pscustomobject]@{ Version = $kind[0]; Run = $run.Name; Verified = $valid }
        if ($valid -ne $false) { break }
    }
})
[pscustomobject]@{
    RootExists = Test-Path -LiteralPath $root -PathType Container
    FreeGiB = $freeGiB
    Services = @(Get-Service 'ArcadiaFK*','Arcadia-FK*' -ErrorAction SilentlyContinue | Select-Object Name,Status)
    LoopbackInspectionSucceeded = $seen
    LoopbackListeners = @($ports | Where-Object { $_.LocalAddress -in @('127.0.0.1','::1') })
    OtherBindingsOnTrackedPorts = @($ports | Where-Object { $_.LocalAddress -notin @('127.0.0.1','::1') })
    Receipts = $reports
    VerifiedRecipeReceipts = @($reports | Where-Object { $_.Verified -eq $true })
    Note = 'A listener alone does not establish slot ownership, external reachability or readiness. Receipts are historical local trials.'
} | ConvertTo-Json -Depth 5
