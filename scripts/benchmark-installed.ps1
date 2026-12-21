# Local only. Use an independently verified digest from the release build.
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidatePattern('^[0-9a-f]{64}$')]
    [string]$ManifestSha256,
    [string]$Engine = (Join-Path $env:LOCALAPPDATA 'Plivoile\engine')
)

$ErrorActionPreference = 'Stop'
$previous = @($env:PLIVOILE_TEST_STAGED_ENGINE, $env:PLIVOILE_TEST_STAGED_ANCHOR, $env:PLIVOILE_BENCH_OUTPUT)
$report = Join-Path ([IO.Path]::GetTempPath()) ([IO.Path]::GetRandomFileName())
Push-Location (Join-Path $PSScriptRoot '..')
try {
    $env:PLIVOILE_TEST_STAGED_ENGINE = (Resolve-Path -LiteralPath $Engine).Path
    $env:PLIVOILE_TEST_STAGED_ANCHOR = $ManifestSha256.ToLowerInvariant()
    $env:PLIVOILE_BENCH_OUTPUT = $report
    cargo test --offline --release --locked --manifest-path src-tauri/Cargo.toml hybrid_host::benchmark::installed_holdout -- --ignored --exact
    if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $report -PathType Leaf)) {
        throw 'Installed worker benchmark failed.'
    }
    & .\node_modules\.bin\vitest.cmd run src/bench/installed.test.ts --silent=false
    if ($LASTEXITCODE -ne 0) { throw 'Holdout comparison failed.' }
    if (Test-Path -LiteralPath 'src/bench/holdoutReadback.test.ts') {
        & .\node_modules\.bin\vitest.cmd run src/bench/holdoutReadback.test.ts --silent=false
        if ($LASTEXITCODE -ne 0) { throw 'Readback evaluation failed.' }
    }
} finally {
    $env:PLIVOILE_TEST_STAGED_ENGINE, $env:PLIVOILE_TEST_STAGED_ANCHOR, $env:PLIVOILE_BENCH_OUTPUT = $previous
    Pop-Location
    if (Test-Path -LiteralPath $report -PathType Leaf) { Remove-Item -LiteralPath $report }
}
