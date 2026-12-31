Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class W {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern long GetWindowLongPtrW(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out uint v, int size);
}
'@
$script:failed = $false
function Check($name, $ok, $info = "") { if ($ok) { "PASS $name $info" } else { "FAIL $name $info"; $script:failed = $true } }
function OnTop($h) { ([W]::GetWindowLongPtrW($h, -20) -band 8) -ne 0 }
function Press { foreach ($k in 0x12, 0x10, 0x50) { [W]::keybd_event($k, 0, 0, [UIntPtr]::Zero) }; foreach ($k in 0x50, 0x10, 0x12) { [W]::keybd_event($k, 0, 2, [UIntPtr]::Zero) }; Start-Sleep 2 }
function Front($h) { [W]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [W]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero); [W]::ShowWindow($h, 9) | Out-Null; [W]::SetForegroundWindow($h) | Out-Null; Start-Sleep 1; [W]::GetForegroundWindow() -eq $h }
function Shot($name) {
  $s = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $b = New-Object Drawing.Bitmap $s.Width, $s.Height
  [Drawing.Graphics]::FromImage($b).CopyFromScreen(0, 0, 0, 0, $b.Size)
  $small = New-Object Drawing.Bitmap $b, ([int]($s.Width * 0.6)), ([int]($s.Height * 0.6))
  $m = New-Object IO.MemoryStream; $small.Save($m, [Drawing.Imaging.ImageFormat]::Jpeg); "@@PIC $name $([Convert]::ToBase64String($m.ToArray()))"
}
$exe = (Get-ChildItem src-tauri/target/debug/portik.exe).FullName
$portik = Start-Process $exe -PassThru; Start-Sleep 25
Check "portik runs" (-not $portik.HasExited)
$form = @'
Add-Type -AssemblyName System.Windows.Forms
$f = New-Object Windows.Forms.Form; $f.Text = "deneme"; $f.Width = 800; $f.Height = 500; $f.StartPosition = "CenterScreen"
[Windows.Forms.Application]::Run($f)
'@
Set-Content $env:TEMP\form.ps1 $form
$other = Start-Process powershell "-NoProfile -WindowStyle Hidden -File $env:TEMP\form.ps1" -PassThru
for ($i = 0; $i -lt 30 -and -not $other.MainWindowHandle; $i++) { Start-Sleep 1; $other.Refresh() }
Start-Sleep 3; $other.Refresh(); $h = $other.MainWindowHandle
Check "window in front" (Front $h) "$h"
Check "not on top at first" (-not (OnTop $h))
Press; Check "shortcut puts it on top" (OnTop $h); Shot "kept"
$c = [uint32]0; $r = [W]::DwmGetWindowAttribute($h, 34, [ref]$c, 4); "border read: result $r colour $c"
$note = Start-Process notepad -PassThru; Start-Sleep 4; $note.Refresh(); if ($note.MainWindowHandle) { Front $note.MainWindowHandle | Out-Null }; Shot "another-program-in-front"
Front $h | Out-Null; Press; Check "shortcut again lets it go" (-not (OnTop $h)); Shot "let-go"

(New-Object -ComObject Shell.Application).MinimizeAll(); Start-Sleep 3; $d = [W]::GetForegroundWindow(); $was = OnTop $d; Press; Check "desktop is left alone" ((OnTop $d) -eq $was); Shot "desktop"
Front $h | Out-Null; Press; Check "kept again" (OnTop $h)


Get-Content "$env:APPDATA\com.admayz.portik\*.log" -ErrorAction SilentlyContinue | Select-String hotkey
if ($script:failed) { exit 1 }
