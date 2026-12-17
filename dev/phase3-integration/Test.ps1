$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
    & node --disable-warning=ExperimentalWarning --test test\*.test.mjs
    if($LASTEXITCODE){throw 'Echec assemblage hors réseau'}
    & node --disable-warning=ExperimentalWarning tools\loopback-recipe.mjs --print-fixture
    if($LASTEXITCODE){throw 'Echec inventaire de recette'}
} finally {Pop-Location}
