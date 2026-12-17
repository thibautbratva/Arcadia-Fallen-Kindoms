$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$node=(Get-Command node.exe).Source
$base=Join-Path $PSScriptRoot ('build\sqlite-cross-'+[guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($base) | Out-Null
$env:FK_TEST_SCRATCH=$base
& $node --experimental-strip-types --disable-warning=ExperimentalWarning --test .\sqlite-cross.test.mjs
if($LASTEXITCODE -ne 0){throw 'cross-contract checks failed'}
'OK '+$base