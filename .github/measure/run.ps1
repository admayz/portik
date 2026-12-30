param([string]$Exe)
$ErrorActionPreference = 'Continue'
$exePath = (Resolve-Path $Exe).Path
$scripts = (Resolve-Path "$PSScriptRoot\..\..\scripts").Path
$out = "$PWD\measure-out"; New-Item -ItemType Directory -Force $out | Out-Null
. "$scripts\portik-mem.ps1"
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class Mouse {
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e);
}
'@
function Shot($name) {
  try {
    $b = [Windows.Forms.SystemInformation]::VirtualScreen
    $bmp = New-Object Drawing.Bitmap $b.Width, $b.Height
    [Drawing.Graphics]::FromImage($bmp).CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size)
    $bmp.Save("$out\$name.png")
  } catch { Write-Host "shot ${name}: $_" }
}
function Measure-Now($label, $seconds) { & "$scripts\measure-idle.ps1" -Seconds $seconds -Label $label -Json "$out\$label.json" }
function Move-Mouse($seconds) {
  Start-Job -ArgumentList $seconds {
    param($s)
    Add-Type 'using System; using System.Runtime.InteropServices; public static class M { [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e); }'
    $end = (Get-Date).AddSeconds($s); $i = 0
    while ((Get-Date) -lt $end) { $d = if (($i++ % 40) -lt 20) { 4 } else { -4 }; [M]::mouse_event(1, $d, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 16 }
  }
}
$log = "$env:APPDATA\com.admayz.portik"
"RAM and WebView2:"; (Get-CimInstance Win32_VideoController).Name
Get-ItemProperty 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}' -ErrorAction SilentlyContinue | Select-Object pv
[Windows.Forms.Cursor]::Position = New-Object Drawing.Point 500, 350

"--- first launch"
Start-Process $exePath; Start-Sleep 25; Shot 'first-run'
[void](Stop-Portik); Start-Sleep 5
"--- second launch"
$t = Get-Date
Start-Process $exePath
foreach ($s in 5, 10, 20) { Start-Sleep -Seconds ([math]::Max(0, $s - ((Get-Date) - $t).TotalSeconds)); $m = Get-PortikProcessTree; "after $s s: {0:N0} MB memory, {1:N0} MB commit, $($m.Count) processes" -f ($m.PrivateWS/1MB), ($m.PrivateBytes/1MB) }
Start-Sleep 20; Shot 'idle'
Measure-Now 'idle' 60
$j = Move-Mouse 55; Start-Sleep 5
Measure-Now 'mouse-moving' 40
$j | Wait-Job | Remove-Job -Force
Start-Process $exePath; Start-Sleep 12; Shot 'settings-open'
Measure-Now 'settings-open' 20
Add-Type -AssemblyName Microsoft.VisualBasic
[Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep 3; [Windows.Forms.SendKeys]::SendWait('%{F4}'); Start-Sleep 10; Shot 'settings-closed'
Measure-Now 'settings-closed' 20
Copy-Item "$log\*.log", "$log\logs\*.log", "$log\settings.json" $out -ErrorAction SilentlyContinue
Get-ChildItem -Recurse $log, "$env:LOCALAPPDATA\com.admayz.portik" -Filter 'portik*.log' -ErrorAction SilentlyContinue | ForEach-Object { Copy-Item $_.FullName $out; "== $($_.FullName)"; Get-Content $_.FullName | Select-Object -First 80 }
[void](Stop-Portik)
exit 0
