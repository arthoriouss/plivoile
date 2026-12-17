# Build an unsigned TEST installer that bundles the local engine, or with
# -StageOnly prepare engine-stage for scripts/prepare-release.ps1.
# Execute only from a reviewed checkout. Downloads pinned, hash-checked
# dependencies and the GLiNER weights, then builds locally. Publishes nothing.
param(
    [string]$Python = '3.12',
    [switch]$StageOnly
)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$root = $PWD.Path
$stage = Join-Path $root 'engine-stage'
if (Test-Path -LiteralPath $stage) { throw "Remove $stage first: staging never overwrites." }
if (-not (Get-Command uv -ErrorAction SilentlyContinue)) { throw 'Install uv first.' }
$work = Join-Path ([IO.Path]::GetTempPath()) ("plivoile-engine-" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $work | Out-Null
function Invoke-Step([string]$Label, [scriptblock]$Action) {
    Write-Output "== $Label"
    & $Action
    if ($LASTEXITCODE) { throw "$Label failed" }
}
$saved = @{}
foreach ($name in 'PYTHONPATH', 'PYTHONUTF8', 'PYTHONDONTWRITEBYTECODE', 'HF_HUB_DISABLE_TELEMETRY', 'UV_PROJECT_ENVIRONMENT', 'VIRTUAL_ENV') {
    $saved[$name] = [Environment]::GetEnvironmentVariable($name)
}
try {
    $env:PYTHONPATH = 'src'
    $env:PYTHONUTF8 = '1'
    $env:PYTHONDONTWRITEBYTECODE = '1'
    $env:HF_HUB_DISABLE_TELEMETRY = '1'
    $venv = Join-Path $work 'venv'
    $env:VIRTUAL_ENV = $venv
    $resolved = Join-Path $work 'requirements-staging-resolved.txt'
    # The build environment exports the graph (PyTorch, gliner); the shipped
    # runtime is staged from a second environment without them.
    $runtimeVenv = Join-Path $work 'runtime-venv'
    $runtimeResolved = Join-Path $work 'requirements-runtime-resolved.txt'
    Push-Location engine
    try {
        Invoke-Step 'Virtual environment' { uv venv --python $Python $venv }
        Invoke-Step 'Resolve dependencies' { uv pip compile --generate-hashes --only-binary :all: --index https://download.pytorch.org/whl/cpu experiments/requirements-onnx.in -o $resolved }
        Invoke-Step 'Install dependencies' { uv pip sync --require-hashes --only-binary :all: --index https://download.pytorch.org/whl/cpu $resolved }
        $py = Join-Path $venv 'Scripts\python.exe'
        Invoke-Step 'Download GLiNER' { & $py experiments/prepare_gliner.py --directory (Join-Path $work 'gliner-source') }
        $env:HF_HUB_OFFLINE = '1'
        $env:TRANSFORMERS_OFFLINE = '1'
        Invoke-Step 'Export ONNX' { & $py -m plivoile_engine.onnx_fp32_validation --source (Join-Path $work 'gliner-source') --target (Join-Path $work 'gliner-onnx') --mode export }
        Invoke-Step 'Convert to FP16' { & $py -m plivoile_engine.onnx_variants --mode convert --variant fp16 --fp32 (Join-Path $work 'gliner-onnx') --target (Join-Path $work 'gliner-fp16') }
        Invoke-Step 'Check native GLiNER parity' { & $py experiments/gliner_native_parity.py --graph (Join-Path $work 'gliner-fp16') }
        Invoke-Step 'Runtime environment' { uv venv --python $Python $runtimeVenv }
        Invoke-Step 'Resolve runtime dependencies' { uv pip compile --python (Join-Path $runtimeVenv 'Scripts\python.exe') --generate-hashes --only-binary :all: experiments/requirements-runtime.in -o $runtimeResolved }
        Invoke-Step 'Install runtime dependencies' { uv pip sync --python (Join-Path $runtimeVenv 'Scripts\python.exe') --require-hashes --only-binary :all: $runtimeResolved }
        Invoke-Step 'Stage engine' { & (Join-Path $runtimeVenv 'Scripts\python.exe') experiments/stage_windows_engine.py --destination $stage --source-model (Join-Path $work 'gliner-source') --graph (Join-Path $work 'gliner-fp16') }
    } finally {
        Pop-Location
        Remove-Item Env:\HF_HUB_OFFLINE, Env:\TRANSFORMERS_OFFLINE -ErrorAction SilentlyContinue
    }
    $anchor = (Get-FileHash -LiteralPath (Join-Path $stage 'engine-manifest.json') -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($StageOnly) {
        Write-Output "Engine staged in $stage (manifest $anchor). Nothing built or published."
        return
    }
    $env:PLIVOILE_ENGINE_MANIFEST_SHA256 = $anchor
    $env:PLIVOILE_TEST_STAGED_ENGINE = $stage
    $env:PLIVOILE_TEST_STAGED_ANCHOR = $anchor
    foreach ($name in 'PYTHONPATH', 'VIRTUAL_ENV') { Remove-Item "Env:\$name" -ErrorAction SilentlyContinue }
    Invoke-Step 'Build frontend' { npm.cmd run build }
    Invoke-Step 'Release engine path' { cargo test --release --locked --manifest-path src-tauri/Cargo.toml staged_release_engine -- --nocapture --test-threads 1 }
    Invoke-Step 'Build installer' { npx.cmd tauri build --bundles nsis --config src-tauri/tauri.engine.json }
    $setup = Get-ChildItem src-tauri/target/release/bundle/nsis/*-setup.exe | Sort-Object LastWriteTime | Select-Object -Last 1
    Write-Output ('Installer: {0} ({1:N0} MB)' -f $setup.FullName, ($setup.Length / 1MB))
    Get-FileHash -LiteralPath $setup.FullName -Algorithm SHA256
    Write-Output 'Unsigned test build. Nothing published.'
} finally {
    foreach ($name in 'PLIVOILE_ENGINE_MANIFEST_SHA256', 'PLIVOILE_TEST_STAGED_ENGINE', 'PLIVOILE_TEST_STAGED_ANCHOR') {
        Remove-Item "Env:\$name" -ErrorAction SilentlyContinue
    }
    foreach ($name in $saved.Keys) { [Environment]::SetEnvironmentVariable($name, $saved[$name]) }
    Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
}
