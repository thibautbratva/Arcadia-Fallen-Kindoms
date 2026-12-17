$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$node=(Get-Command node.exe).Source
$base=Join-Path $PSScriptRoot ('build\checks-'+[guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($base) | Out-Null
$env:FK_TEST_SCRATCH=$base
& $node --test .\contract.test.mjs
if($LASTEXITCODE -ne 0){throw 'local contract checks failed'}
'OK '+$base