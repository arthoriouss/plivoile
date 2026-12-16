# Execute only from a reviewed checkout on the signing workstation.
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$version = (Get-Content -Raw package.json | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Expected x.y.z' }
$dir = Join-Path $PWD 'src-tauri\target\release\bundle\nsis'
$name = "Plivoile_${version}_x64-setup.exe"
$file = Join-Path $dir $name
$keys = Join-Path $HOME '.tauri\plivoile'
$private = Join-Path $keys 'update.key'
$conf = Get-Content -Raw src-tauri/tauri.conf.json | ConvertFrom-Json
if ((Get-Content -Raw "$private.pub").Trim() -cne $conf.plugins.updater.pubkey) { throw 'Wrong key' }
# The release ships the local engine staged by
# scripts/build-engine-installer.ps1 -StageOnly. The binary only starts an
# engine folder whose manifest has the digest compiled into it.
$stage = Join-Path $PWD 'engine-stage'
$manifestFile = Join-Path $stage 'engine-manifest.json'
if (!(Test-Path -LiteralPath $manifestFile)) { throw 'Stage the engine first: scripts/build-engine-installer.ps1 -StageOnly' }
$anchor = (Get-FileHash -LiteralPath $manifestFile -Algorithm SHA256).Hash.ToLowerInvariant()
$variables = 'PLIVOILE_ENGINE_MANIFEST_SHA256', 'PLIVOILE_TEST_STAGED_ENGINE', 'PLIVOILE_TEST_STAGED_ANCHOR'
try {
    $env:PLIVOILE_ENGINE_MANIFEST_SHA256 = $anchor
    $env:PLIVOILE_TEST_STAGED_ENGINE = $stage
    $env:PLIVOILE_TEST_STAGED_ANCHOR = $anchor
    & npm.cmd run check
    if ($LASTEXITCODE) { throw 'Tests failed' }
    & cargo test --release --locked --manifest-path src-tauri/Cargo.toml
    if ($LASTEXITCODE) { throw 'Rust tests failed' }
    & cargo test --release --locked --manifest-path src-tauri/Cargo.toml staged_release_engine -- --nocapture --test-threads 1
    if ($LASTEXITCODE) { throw 'Staged engine rejected' }
    if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file, "$file.sig" -ErrorAction SilentlyContinue }
    & .\node_modules\.bin\tauri.cmd build --bundles nsis --config src-tauri/tauri.engine.json
    if ($LASTEXITCODE -or !(Test-Path -LiteralPath $file)) { throw 'Build failed' }
} finally {
    foreach ($variable in $variables) { Remove-Item "Env:\$variable" -ErrorAction SilentlyContinue }
}
$secure = Get-Content -Raw (Join-Path $keys 'password.dpapi')
$secret = ConvertTo-SecureString -String $secure.Trim()
try {
    $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = [Net.NetworkCredential]::new('', $secret).Password
    & .\node_modules\.bin\tauri.cmd signer sign --private-key-path $private --app-version $version $file
    if ($LASTEXITCODE) { throw 'Signing failed' }
} finally {
    Remove-Item Env:\TAURI_SIGNING_PRIVATE_KEY_PASSWORD -ErrorAction SilentlyContinue
    $secret.Dispose()
}
& cargo run --release --locked --manifest-path src-tauri/Cargo.toml --example verify -- $file
if ($LASTEXITCODE) { throw 'Verification failed' }
$manifest = @{
    version = $version
    pub_date = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
    platforms = @{
        'windows-x86_64' = @{
            signature = (Get-Content -LiteralPath "$file.sig" -Raw).Trim()
            url = "https://github.com/arthoriouss/plivoile/releases/download/v$version/$name"
        }
    }
} | ConvertTo-Json -Depth 6
# The update channel must point at the installer just signed.
if ($manifest -notmatch [regex]::Escape("/v$version/$name")) { throw 'Wrong installer URL in latest.json' }
[IO.File]::WriteAllText((Join-Path $dir 'latest.json'), $manifest, [Text.UTF8Encoding]::new($false))
Get-FileHash -LiteralPath $file -Algorithm SHA256
Write-Output ('Installer with engine manifest {0}: {1:N0} MB' -f $anchor, ((Get-Item -LiteralPath $file).Length / 1MB))
Write-Output "Ready for review in $dir. Nothing published."
