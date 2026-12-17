$ErrorActionPreference = 'Stop'
$report = & (Join-Path $PSScriptRoot 'etat.ps1') -VerifyRecipes | ConvertFrom-Json
if (-not $report.RootExists) { throw 'FK root not found' }
if (-not $report.FreeGiB -or $report.FreeGiB -le 0) { throw 'Expected a positive RAM reading on Machine 141' }
if (-not $report.LoopbackInspectionSucceeded) { throw 'Expected a successful local TCP inspection on Machine 141' }
if ($null -eq $report.OtherBindingsOnTrackedPorts) { throw 'Expected an explicit list of non-loopback binds on tracked ports' }
if (@($report.OtherBindingsOnTrackedPorts | Where-Object { $_.LocalAddress -eq '127.0.0.1' -or $_.LocalAddress -eq '::1' }).Count -gt 0) { throw 'Loopback binding in non-loopback list' }
if (@($report.VerifiedRecipeReceipts).Count -lt 3) { throw 'Expected historical receipts from all three releases' }
if ($report.Note -notmatch 'readiness') { throw 'Report must not imply readiness from a socket alone' }
Write-Output 'Arcadia FK administration status checks passed'

