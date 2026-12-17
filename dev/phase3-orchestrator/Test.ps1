$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
    $null=[IO.Directory]::CreateDirectory((Join-Path $PSScriptRoot 'build'))
    & node --disable-warning=ExperimentalWarning --test test\*.test.mts
    if($LASTEXITCODE){throw 'Echec recette orchestrateur'}
} finally {Pop-Location}
