# Puts the download engine, Mister Download Manager (GPL-3.0), into engine/mdm: the folder that is shipped as `mdm`
# beside portik.exe. The program is its author's own release, named here by version and SHA-256.
#
# A newer engine: change $version, take the zip's line from that release's SHA256SUMS.txt into $sha256, then try
# downloads, a video and a torrent with it, because Portik drives it over its command line and its RPC.
param(
    # Also starts it the way Portik does and asks its version
    [switch]$Try
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$version = "0.6.1"
$sha256 = "c9e0355962ec1cce19c3f9cb16e202f67f5c6806c0ef8baa6ab377a2d7c677d1"
$name = "MisterDownloadManager-$version-x64"
$source = "https://github.com/anefzaoui/misterdownloadmanager"

$folder = Join-Path (Split-Path -Parent $PSScriptRoot) "engine"
$out = Join-Path $folder "mdm"
$zip = Join-Path $folder "$name.zip"
New-Item -ItemType Directory $folder -Force | Out-Null

$right = { (Test-Path $zip) -and (Get-FileHash $zip -Algorithm SHA256).Hash -eq $sha256 }
if (-not (& $right)) {
    foreach ($attempt in 1..3) {
        try {
            Invoke-WebRequest "$source/releases/download/v$version/$name.zip" -OutFile $zip -UseBasicParsing
            break
        } catch {
            if ($attempt -eq 3) { throw }
            Start-Sleep -Seconds (5 * $attempt)
        }
    }
    if (-not (& $right)) {
        $got = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
        Remove-Item $zip
        throw "$name.zip is not the file this script names: expected $sha256, got $got"
    }
}

$unpacked = Join-Path $folder "unpacked"
foreach ($old in $unpacked, $out) { if (Test-Path $old) { Remove-Item $old -Recurse -Force } }
Expand-Archive $zip $unpacked
$from = Join-Path $unpacked $name

# Only what Portik uses: the engine also is its own command line, and ffmpeg (which joins a video and its sound) stays
# zipped, because the engine checks and unpacks it itself
New-Item -ItemType Directory (Join-Path $out "ffmpeg") -Force | Out-Null
foreach ($file in "misterdownloadmanager.exe", "LICENSE.txt", "ATTRIBUTION.txt", "ffmpeg/ffmpeg.zip") {
    Copy-Item (Join-Path $from $file) (Join-Path $out $file)
}
# The GPL asks that whoever gets the program is told where its source is
[IO.File]::WriteAllText((Join-Path $out "SOURCE.txt"), @"
Portik's download engine is Mister Download Manager $version by Ahmed Nefzaoui and contributors,
unchanged, under the GNU General Public License v3 (LICENSE.txt). Third-party parts: ATTRIBUTION.txt.

Its complete source code:
$source/tree/v$version
$source/archive/refs/tags/v$version.zip

ffmpeg/ffmpeg.zip is its own build of FFmpeg. The licences are inside, and the source is at:
https://github.com/anefzaoui/mdm-ffmpeg/releases
"@.Replace("`r`n", "`n").Replace("`n", "`r`n"))
Remove-Item $unpacked -Recurse -Force

$exe = Join-Path $out "misterdownloadmanager.exe"
Get-ChildItem $out -Recurse -File | ForEach-Object { Write-Host ("  {0}  ({1:N1} MB)" -f $_.Name, ($_.Length / 1MB)) }

if ($Try) {
    $data = Join-Path ([IO.Path]::GetTempPath()) "portik-engine-try"
    $port = 16899
    $env:MDM_DATA_DIR = $data
    $env:MDM_REMOTE = "off"
    $env:MDM_ARIA2 = "on"
    $env:MDM_ARIA2_PORT = $port
    $env:MDM_ARIA2_SECRET = "0123456789abcdef0123456789abcdef" # as long as Portik's: it refuses short ones
    $engine = Start-Process $exe -ArgumentList "--headless", "--data", "`"$data`"", "--downloads", "`"$data`"" -PassThru
    try {
        $body = '{"jsonrpc":"2.0","id":1,"method":"aria2.getVersion","params":["token:0123456789abcdef0123456789abcdef"]}'
        $answer = $null
        foreach ($i in 1..60) {
            try { $answer = Invoke-RestMethod "http://127.0.0.1:$port/jsonrpc" -Method Post -Body $body -TimeoutSec 5; break } catch { Start-Sleep -Milliseconds 500 }
        }
        if (-not $answer.result.version) { throw "The engine did not answer." }
        # The pipe makes PowerShell wait for it: it is a windowed program
        $said = & $exe --cli --version | Out-String
        if ($said -notmatch [regex]::Escape($version)) { throw "Its command line said '$said' instead of its version." }
        Start-Process $exe -ArgumentList "/exit" -Wait
        if (-not $engine.WaitForExit(20000)) { throw "The engine did not leave when asked to." }
        Write-Host "The engine starts, answers and leaves."
    } finally {
        if (-not $engine.HasExited) { $engine.Kill() }
        Remove-Item Env:MDM_DATA_DIR, Env:MDM_REMOTE, Env:MDM_ARIA2, Env:MDM_ARIA2_PORT, Env:MDM_ARIA2_SECRET
        Remove-Item $data -Recurse -Force -ErrorAction SilentlyContinue
    }
}
