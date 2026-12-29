param(
    [Parameter(Mandatory = $true)][string]$Version,
    [switch]$DryRun,
    [switch]$Prerelease,
    # Installs the update over a made-up copy first. For CI: it also registers that copy on this computer
    [switch]$TryUpdate,
    [string]$NotesFile
)

$ErrorActionPreference = "Stop"

function Invoke-Step([string]$label, [scriptblock]$body) {
    Write-Host "`n==> $label" -ForegroundColor Cyan
    $ErrorActionPreference = "Continue"
    & $body
    $code = $LASTEXITCODE
    $ErrorActionPreference = "Stop"
    if ($code -ne 0) { throw "$label failed (exit code $code)" }
}

$repo = "admayz/portik"
$tag = "v$Version"
$root = Resolve-Path "$PSScriptRoot/.."
Set-Location $root

if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "Version must look like 1.3.1" }
if (-not $env:TAURI_SIGNING_PRIVATE_KEY) { throw "TAURI_SIGNING_PRIVATE_KEY is not set, so the update can't be signed." }

$versionFiles = @{
    "package.json"                            = (Get-Content package.json -Raw | ConvertFrom-Json).version
    "src-tauri/tauri.conf.json"               = (Get-Content src-tauri/tauri.conf.json -Raw | ConvertFrom-Json).version
    "src-tauri/Cargo.toml"                    = [regex]::Match((Get-Content src-tauri/Cargo.toml -Raw), '(?m)^version = "([^"]*)"').Groups[1].Value
    "installer-app/package.json"              = (Get-Content installer-app/package.json -Raw | ConvertFrom-Json).version
    "installer-app/src-tauri/tauri.conf.json" = (Get-Content installer-app/src-tauri/tauri.conf.json -Raw | ConvertFrom-Json).version
    "installer-app/src-tauri/Cargo.toml"      = [regex]::Match((Get-Content installer-app/src-tauri/Cargo.toml -Raw), '(?m)^version = "([^"]*)"').Groups[1].Value
}
$mismatched = $versionFiles.GetEnumerator() | Where-Object { $_.Value -ne $Version }
if ($mismatched) {
    $mismatched | ForEach-Object { Write-Host "  $($_.Key) is $($_.Value)" -ForegroundColor Yellow }
    throw "Version files don't match $Version. Run 'bun run bump $Version' and commit before releasing."
}

if (-not $DryRun) {
    if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { throw "GitHub CLI not found. Install it with: winget install GitHub.cli, then run: gh auth login" }
    $ErrorActionPreference = "Continue"
    gh auth status *> $null
    $loggedIn = $LASTEXITCODE -eq 0
    $ErrorActionPreference = "Stop"
    if (-not $loggedIn) { throw "Not logged in to GitHub. Run: gh auth login" }
    if (git status --porcelain) { throw "Working tree has uncommitted changes. Commit them first so the tag matches what's built." }
}

$out = Join-Path $root "release"
if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory $out | Out-Null

if ($NotesFile) {
    $notes = [string](Get-Content $NotesFile -Raw)
} else {
    $notesPath = Join-Path $out "notes.md"
    Invoke-Step "Reading the release notes" { node scripts/release-notes.mjs $Version $notesPath }
    $notes = [IO.File]::ReadAllText($notesPath).Trim()
    git fetch --tags --quiet
    $prev = git tag --sort=-version:refname | Where-Object { $_ -like "v*" -and $_ -ne $tag } | Select-Object -First 1
    if ($prev) { $notes += "`n`n**Full Changelog**: https://github.com/$repo/compare/$prev...$tag" }
}
Write-Host "`nRelease notes:`n$notes`n"

Invoke-Step "Installing frontend dependencies" { bun install --frozen-lockfile }
Write-Host "`n==> Getting the download engine" -ForegroundColor Cyan
& "$PSScriptRoot/get-engine.ps1" -Try
$engine = Join-Path $root "engine/mdm"
Invoke-Step "Building Portik (NSIS update installer)" { bun run tauri build --bundles nsis --config src-tauri/tauri.engine.conf.json }

$exe = Join-Path $root "src-tauri/target/release/portik.exe"
$setup = Join-Path $root "src-tauri/target/release/bundle/nsis/portik_${Version}_x64-setup.exe"
foreach ($f in @($exe, $setup, "$setup.sig")) {
    if (-not (Test-Path $f)) { throw "Expected build output not found: $f" }
}

# Installed copies refuse an update signed with any other key than the one in tauri.conf.json, and nothing later would say so
function Get-KeyId([string]$encoded) {
    $text = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($encoded.Trim()))
    $bytes = [Convert]::FromBase64String(($text -split '\r?\n')[1])
    [BitConverter]::ToString($bytes, 2, 8)
}
$pubkey = (Get-Content src-tauri/tauri.conf.json -Raw | ConvertFrom-Json).plugins.updater.pubkey
if ((Get-KeyId (Get-Content "$setup.sig" -Raw)) -ne (Get-KeyId $pubkey)) {
    throw "The update is signed with a key that does not match the pubkey in src-tauri/tauri.conf.json, so no installed copy would accept it."
}

if ($TryUpdate) {
    # The same command line the updater uses, over an "installed" copy with a space in its path.
    # The second time another program holds portik.exe for a moment, as a virus scanner can. Like one, it
    # doesn't let itself be closed: Windows would otherwise end it, and the update would have nothing to wait for
    $dir = Join-Path $env:LOCALAPPDATA "Programs\Portik Trial"
    $installed = Join-Path $dir "portik.exe"
    $installedEngine = Join-Path $dir "mdm\misterdownloadmanager.exe"
    $engineData = Join-Path $env:APPDATA "com.admayz.portik\mdm"
    foreach ($locked in $false, $true) {
        Write-Host "`n==> Trying the update installer$(if ($locked) { ' while portik.exe is locked' })" -ForegroundColor Cyan
        New-Item -ItemType Directory $dir -Force | Out-Null
        Set-Content $installed "old version"
        Set-Content (Join-Path $dir ".install-scope") "user" -NoNewline
        $holder = $null
        $running = $null
        if ($locked) {
            # The engine outlives Portik, so an update can meet it at work
            $running = Start-Process $installedEngine -ArgumentList "--headless", "--data", "`"$engineData`"" -PassThru
            Start-Sleep 5
            if ($running.HasExited) { throw "The installed engine did not stay open." }
            $holder = Start-Job -ArgumentList $installed {
                param($path)
                $ErrorActionPreference = "Stop"
                Add-Type -Namespace Portik -Name Native -MemberDefinition @"
[DllImport("kernel32.dll")] public static extern IntPtr GetCurrentProcess();
[DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetConsoleCtrlHandler(IntPtr handler, bool add);
[DllImport("advapi32.dll", SetLastError = true)] public static extern bool SetKernelObjectSecurity(IntPtr handle, int info, byte[] descriptor);
"@
                # Everything stays allowed except ending the process (0x1)
                $rights = [Security.AccessControl.RawSecurityDescriptor]::new("D:(D;;0x1;;;WD)(A;;0x1fffff;;;WD)")
                $bytes = [byte[]]::new($rights.BinaryLength)
                $rights.GetBinaryForm($bytes, 0)
                if (-not [Portik.Native]::SetKernelObjectSecurity([Portik.Native]::GetCurrentProcess(), 4, $bytes)) { throw "Could not protect the holder." }
                $null = [Portik.Native]::SetConsoleCtrlHandler([IntPtr]::Zero, $true)
                $file = [IO.File]::Open($path, "Open", "Read", "Read")
                "locked"
                Start-Sleep 6
                $file.Close()
            }
            while (-not (Receive-Job $holder -Keep)) {
                if ($holder.State -in "Failed", "Completed") {
                    Receive-Job $holder -ErrorAction Continue
                    throw "Could not lock portik.exe for the trial."
                }
                Start-Sleep -Milliseconds 100
            }
        }
        $clock = [Diagnostics.Stopwatch]::StartNew()
        $run = Start-Process $setup -ArgumentList "/S /UPDATE /CURRENTUSER /D=$dir" -PassThru
        $null = $run.Handle # without this the exit code stays empty
        if (-not $run.WaitForExit(300000)) { throw "The update installer did not finish in 5 minutes." }
        Write-Host "The update installer took $([Math]::Round($clock.Elapsed.TotalSeconds, 1)) seconds."
        if ($holder) {
            $null = Wait-Job $holder -Timeout 15
            $ended = $holder.State
            Write-Host "The program that held portik.exe: $ended"
            Remove-Job $holder -Force
            if ($ended -ne "Completed") { throw "Windows closed the program that held portik.exe, so this did not show that the update waits." }
        }
        Get-ChildItem $dir -Force | Format-Table Name, Length | Out-Host
        # Not by hash: Tauri marks the bundled copy as "installed by NSIS", in place
        $new = Get-Item $installed
        if ($run.ExitCode -ne 0 -or $new.Length -ne (Get-Item $exe).Length -or -not "$($new.VersionInfo.ProductVersion)".StartsWith($Version)) {
            throw "The update did not replace portik.exe (exit code $($run.ExitCode))."
        }
        if ($running -and -not $running.HasExited) { throw "The update left the old engine running." }
        foreach ($file in Get-ChildItem $engine -Recurse -File) {
            $copy = Join-Path $dir "mdm$($file.FullName.Substring((Resolve-Path $engine).Path.Length))"
            if (-not (Test-Path $copy) -or (Get-FileHash $copy).Hash -ne (Get-FileHash $file.FullName).Hash) { throw "The update did not bring $copy." }
        }
        if ((Get-Content (Join-Path $dir ".install-scope")) -ne "user") { throw "The update changed the install scope." }
        foreach ($left in "uninstall.keep", "portik.exe.old", "mdm\misterdownloadmanager.exe.old") {
            if (Test-Path (Join-Path $dir $left)) { throw "The update left $left behind." }
        }
    }
}

Write-Host "`n==> Packaging portable build" -ForegroundColor Cyan
$portable = "portik-$Version-portable-windows-x64.zip"
Compress-Archive -Path $exe, $engine -DestinationPath (Join-Path $out $portable)

Write-Host "`n==> Packaging installer payload" -ForegroundColor Cyan
$payload = Join-Path $root "installer-app/src-tauri/payload.zip"
Compress-Archive -Path $exe, $engine -DestinationPath $payload -Force

Push-Location installer-app
try {
    Invoke-Step "Installing installer-app dependencies" { npm ci }
    Invoke-Step "Building custom installer" { npm run tauri build -- --no-bundle }
} finally {
    Pop-Location
}
$installerName = "Portik-Setup-$Version.exe"
Copy-Item (Join-Path $root "installer-app/src-tauri/target/release/portik-installer.exe") (Join-Path $out $installerName)

$setupName = "portik_${Version}_x64-updater.exe"
Copy-Item $setup (Join-Path $out $setupName)
$platform = [ordered]@{
    signature = (Get-Content "$setup.sig" -Raw).Trim()
    url       = "https://github.com/$repo/releases/download/$tag/$setupName"
}
$manifest = [ordered]@{
    version   = $Version
    notes     = $notes
    pub_date  = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
    platforms = [ordered]@{
        "windows-x86_64"      = $platform
        "windows-x86_64-nsis" = $platform
    }
}
[IO.File]::WriteAllText((Join-Path $out "latest.json"), ($manifest | ConvertTo-Json -Depth 5), (New-Object Text.UTF8Encoding $false))
[IO.File]::WriteAllText((Join-Path $out "notes.md"), $notes, (New-Object Text.UTF8Encoding $false))

$sums = @($setupName, $portable, $installerName) | ForEach-Object {
    "{0}  {1}" -f (Get-FileHash (Join-Path $out $_) -Algorithm SHA256).Hash.ToLower(), $_
}
[IO.File]::WriteAllText((Join-Path $out "SHA256SUMS.txt"), (($sums -join "`n") + "`n"), (New-Object Text.UTF8Encoding $false))

$assets = @("latest.json", $setupName, $portable, $installerName, "SHA256SUMS.txt") | ForEach-Object { Join-Path $out $_ }
Write-Host "`nBuilt:" -ForegroundColor Green
$assets | ForEach-Object { Write-Host ("  {0}  ({1:N1} MB)" -f (Split-Path $_ -Leaf), ((Get-Item $_).Length / 1MB)) }

if ($DryRun) {
    Write-Host "`nDry run: nothing was pushed or published. Files are in $out" -ForegroundColor Yellow
    return
}

git fetch origin --quiet
git merge-base --is-ancestor HEAD origin/main
if ($LASTEXITCODE -ne 0) { throw "This commit is not on main yet. Merge it with a pull request first." }

$ErrorActionPreference = "Continue"
$draft = gh release view $tag --repo $repo --json isDraft --jq .isDraft 2>$null
$exists = $LASTEXITCODE -eq 0
$ErrorActionPreference = "Stop"
if ($exists -and $draft -eq "true") {
    # Left by a run that stopped halfway, maybe from an older commit: start it again
    Invoke-Step "Removing the unfinished draft of $tag" { gh release delete $tag --repo $repo --yes }
    $exists = $false
}
if ($exists) {
    Invoke-Step "Release $tag already exists, replacing its assets" { gh release upload $tag --repo $repo --clobber @assets }
} else {
    $sha = (git rev-parse HEAD).Trim()
    Invoke-Step "Creating draft release $tag" {
        gh release create $tag --repo $repo --target $sha --title "Portik $tag" --notes-file (Join-Path $out "notes.md") --draft @assets
    }
    if ($Prerelease) {
        Invoke-Step "Publishing $tag as a pre-release" { gh release edit $tag --repo $repo --draft=false --prerelease }
    } else {
        Invoke-Step "Publishing $tag" { gh release edit $tag --repo $repo --draft=false --latest }
    }
}

Invoke-Step "Clearing the pre-release label on older builds" {
    gh release list --repo $repo --limit 100 --json tagName,isPrerelease --jq '.[] | select(.isPrerelease) | .tagName' |
        Where-Object { $_ -ne $tag } |
        ForEach-Object { gh release edit $_ --repo $repo --prerelease=false --latest=false }
}

Write-Host "`nReleased https://github.com/$repo/releases/tag/$tag" -ForegroundColor Green
