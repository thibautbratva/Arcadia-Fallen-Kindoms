$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$node=(Get-Command node.exe).Source
& $node --experimental-strip-types --disable-warning=ExperimentalWarning --test .\listener-contract.test.mjs
if($LASTEXITCODE -ne 0){throw 'listener review checks failed'}