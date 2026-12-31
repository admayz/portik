Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class W {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern long GetWindowLongPtrW(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern IntPtr GetShellWindow();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassNameW(IntPtr h, System.Text.StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out uint v, int size);
}
'@
$script:failed = $false
function Check($name, $ok, $info = "") { if ($ok) { "PASS $name $info" } else { "FAIL $name $info"; $script:failed = $true } }
function OnTop($h) { ([W]::GetWindowLongPtrW($h, -20) -band 8) -ne 0 }
function Press { foreach ($k in 0x12, 0x10, 0x50) { [W]::keybd_event($k, 0, 0, [UIntPtr]::Zero) }; foreach ($k in 0x50, 0x10, 0x12) { [W]::keybd_event($k, 0, 2, [UIntPtr]::Zero) }; Start-Sleep -Milliseconds 600; if ($args[0]) { Shot $args[0] }; Start-Sleep 2 }
function Click($x, $y) { [W]::SetCursorPos($x, $y) | Out-Null; [W]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); [W]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep 2 }
function WinClass($h) { $b = New-Object Text.StringBuilder 100; [W]::GetClassNameW($h, $b, 100) | Out-Null; "$b" }
function Front($h) { [W]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [W]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero); [W]::ShowWindow($h, 9) | Out-Null; [W]::SetForegroundWindow($h) | Out-Null; Start-Sleep 1; [W]::GetForegroundWindow() -eq $h }
function Shot($name) {
  $s = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $b = New-Object Drawing.Bitmap $s.Width, $s.Height
  [Drawing.Graphics]::FromImage($b).CopyFromScreen(0, 0, 0, 0, $b.Size)
  $small = New-Object Drawing.Bitmap $b, ([int]($s.Width * 0.6)), ([int]($s.Height * 0.6))
  $m = New-Object IO.MemoryStream; $small.Save($m, [Drawing.Imaging.ImageFormat]::Jpeg); "@@PIC $name $([Convert]::ToBase64String($m.ToArray()))"
}
$exe = (Get-ChildItem src-tauri/target/debug/portik.exe).FullName
foreach ($r in 'HKLM:', 'HKCU:') { $policy = "$r\Software\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments"; New-Item -Force $policy | Out-Null; Set-ItemProperty $policy 'portik.exe' '--remote-debugging-port=9222' }
New-Item -ItemType Directory C:\try | Out-Null; Push-Location C:\try; npm init -y | Out-Null; npm i --silent playwright-core@1.56; Pop-Location
$env:NODE_PATH = "C:\try\node_modules"
$portik = Start-Process $exe -PassThru; Start-Sleep 20; node .github/try/seen.cjs; "tour marked: $LASTEXITCODE"
Stop-Process $portik -Force; Start-Sleep 3; $portik = Start-Process $exe -PassThru; Start-Sleep 20
Check "portik runs" (-not $portik.HasExited)
Click 670 481; [W]::SetCursorPos(100, 700) | Out-Null; Start-Sleep 4; Shot "rest"
$form = @'
Add-Type -AssemblyName System.Windows.Forms
$f = New-Object Windows.Forms.Form; $f.Text = "deneme"; $f.Width = 800; $f.Height = 500; $f.StartPosition = "CenterScreen"
[Windows.Forms.Application]::Run($f)
'@
Set-Content $env:TEMP\form.ps1 $form
$other = Start-Process powershell "-NoProfile -WindowStyle Hidden -File $env:TEMP\form.ps1" -PassThru
for ($i = 0; $i -lt 30 -and $other.MainWindowHandle -eq [IntPtr]::Zero; $i++) { Start-Sleep 1; $other.Refresh() }
Start-Sleep 3; $other.Refresh(); $h = $other.MainWindowHandle
Check "window in front" (Front $h) "$h"
Check "not on top at first" (-not (OnTop $h))
Press "notch-kept"; Check "shortcut puts it on top" (OnTop $h); Shot "kept"
$note = Start-Process notepad -PassThru; Start-Sleep 4; $note.Refresh(); if ($note.MainWindowHandle) { Front $note.MainWindowHandle | Out-Null }; Shot "another-program-in-front"
Front $h | Out-Null; Press "notch-let-go"; Check "shortcut again lets it go" (-not (OnTop $h)); Shot "let-go"

(New-Object -ComObject Shell.Application).MinimizeAll(); Start-Sleep 3; [W]::SetForegroundWindow([W]::GetShellWindow()) | Out-Null; Start-Sleep 1; $d = [W]::GetForegroundWindow(); "front is $(WinClass $d)"; $was = OnTop $d; Press "notch-desktop"; Check "desktop is left alone" ((OnTop $d) -eq $was)
Front $h | Out-Null; Press; Check "kept again" (OnTop $h)


Get-Content "$env:APPDATA\com.admayz.portik\*.log" -ErrorAction SilentlyContinue | Select-String hotkey
if ($script:failed) { exit 1 }
exit 0
