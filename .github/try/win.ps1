param($what, $a, $b)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type 'using System; using System.Text; using System.Runtime.InteropServices; public static class W {
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] public static extern void mouse_event(uint f,int x,int y,uint d,UIntPtr e);
 [DllImport("user32.dll")] public static extern IntPtr FindWindow(string c,string t);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
 [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h); }'
[void][W]::SetProcessDPIAware()
switch ($what) {
  'shot' {
    $s = [Windows.Forms.SystemInformation]::VirtualScreen
    $x = New-Object Drawing.Bitmap $s.Width, $s.Height
    [Drawing.Graphics]::FromImage($x).CopyFromScreen($s.Location, [Drawing.Point]::Empty, $s.Size)
    $y = New-Object Drawing.Bitmap $x, 1280, ([int](1280 * $s.Height / $s.Width))
    $c = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
    $q = New-Object Drawing.Imaging.EncoderParameters 1
    $q.Param[0] = New-Object Drawing.Imaging.EncoderParameter ([Drawing.Imaging.Encoder]::Quality), 55L
    $y.Save($a, $c, $q)
  }
  'move' { [Windows.Forms.Cursor]::Position = New-Object Drawing.Point 700, 600; Start-Sleep -m 200; [Windows.Forms.Cursor]::Position = New-Object Drawing.Point ([int]$a), ([int]$b); [W]::mouse_event(1, 1, 0, 0, [UIntPtr]::Zero) }
  'front' { # a: process name
    $h = (Get-Process $a | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1).MainWindowHandle
    [void][W]::ShowWindow($h, 9); [void][W]::SetWindowPos($h, [IntPtr]::Zero, 300, 300, 900, 600, 0x40)
    [Windows.Forms.Cursor]::Position = New-Object Drawing.Point 750, 600; Start-Sleep -m 300; [W]::mouse_event(2,0,0,0,[UIntPtr]::Zero); [W]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
    Start-Sleep -m 300; $o = [uint32]0; [void][W]::GetWindowThreadProcessId([W]::GetForegroundWindow(), [ref]$o); (Get-Process -Id $o).Name
  }
  'click' { [Windows.Forms.Cursor]::Position = New-Object Drawing.Point ([int]$a), ([int]$b); Start-Sleep -m 400; [W]::mouse_event(2,0,0,0,[UIntPtr]::Zero); [W]::mouse_event(4,0,0,0,[UIntPtr]::Zero) }
  'rclick' { [Windows.Forms.Cursor]::Position = New-Object Drawing.Point ([int]$a), ([int]$b); Start-Sleep -m 400; [W]::mouse_event(8,0,0,0,[UIntPtr]::Zero); [W]::mouse_event(16,0,0,0,[UIntPtr]::Zero) }
  'press' { # a: x,y  b: left|right,hold in ms
    $x, $y = $a -split ','; $k, $hold = $b -split ','; $d, $u = if ($k -eq 'none') { 1, 1 } elseif ($k -eq 'right') { 8, 16 } else { 2, 4 }
    [Windows.Forms.Cursor]::Position = New-Object Drawing.Point ([int]$x - 30), ([int]$y - 4); Start-Sleep -m 300
    [W]::mouse_event(1, 30, 4, 0, [UIntPtr]::Zero); Start-Sleep -m 600; "at $([Windows.Forms.Cursor]::Position)"
    [Windows.Forms.Cursor]::Position = New-Object Drawing.Point ([int]$x), ([int]$y); Start-Sleep -m 200
    [W]::mouse_event($d,0,0,0,[UIntPtr]::Zero); Start-Sleep -m ([int]$hold); [W]::mouse_event($u,0,0,0,[UIntPtr]::Zero)
  }
  'keys' { [Windows.Forms.SendKeys]::SendWait($a) }
  'prop' {
    Add-Type 'using System; using System.Text; using System.Runtime.InteropServices; public static class P { [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr GetProp(IntPtr h,string s); [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h,StringBuilder s,int n); [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr p,IntPtr a,string c,string t); [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p); }'
    $h = [IntPtr]::Zero
    while (($h = [P]::FindWindowEx([IntPtr]::Zero, $h, 'Shell_TrayWnd', [NullString]::Value)) -ne [IntPtr]::Zero) {
      $o = 0; [void][P]::GetWindowThreadProcessId($h, [ref]$o); $q = [P]::GetProp($h, 'TaskbandHWND'); $c = New-Object Text.StringBuilder 64; [void][P]::GetClassName($q, $c, 64)
      "$((Get-Process -Id $o).Name): TaskbandHWND=$c kept=$([P]::GetProp($h, 'Portik.Tasks'))"
    }
  }
  'clip' { "text=$([Windows.Forms.Clipboard]::GetText())"; [Windows.Forms.Clipboard]::GetDataObject().GetFormats() -join ',' }
  'drag' { # a: from x,y  b: to x,y
    $x, $y = $a -split ','; $u, $v = $b -split ','
    [Windows.Forms.Cursor]::Position = New-Object Drawing.Point ([int]$x), ([int]$y); Start-Sleep -m 300; [W]::mouse_event(2,0,0,0,[UIntPtr]::Zero); Start-Sleep -m 200
    foreach ($i in 1..8) { [Windows.Forms.Cursor]::Position = New-Object Drawing.Point ([int]([int]$x + ([int]$u - [int]$x) * $i / 8)), ([int]([int]$y + ([int]$v - [int]$y) * $i / 8)); Start-Sleep -m 40 }
    Start-Sleep -m 200; [W]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
  }
  'cursor' { "$([Windows.Forms.Cursor]::Position)" }
  'clear' { Get-Process WindowsTerminal, conhost -EA SilentlyContinue | Where-Object MainWindowHandle -ne 0 | ForEach-Object { [void][W]::ShowWindow($_.MainWindowHandle, 6) } }
  'full' {
    $f = New-Object Windows.Forms.Form; $f.FormBorderStyle = 'None'; $f.BackColor = 'DarkGreen'; $f.Text = 'Ornek oyun'; $f.StartPosition = 'Manual'
    $f.Bounds = [Windows.Forms.Screen]::PrimaryScreen.Bounds
    $t = New-Object Windows.Forms.Timer; $t.Interval = [int]$a; $t.add_Tick({ $f.Close() }); $t.Start()
    $f.add_Shown({ $f.Activate(); [W]::mouse_event(2,0,0,0,[UIntPtr]::Zero); [W]::mouse_event(4,0,0,0,[UIntPtr]::Zero) }); [void]$f.ShowDialog()
  }
  'taskbar' { $h = [W]::FindWindow('Shell_TrayWnd', [NullString]::Value); if ($h -eq 0) { 'no window' } else { [W]::IsWindowVisible($h) } }#[W]::FindWindow('Shell_TrayWnd', [NullString]::Value)) }
  'dialog' {
    # Types a path into the open file window (class #32770) and presses Enter.
    foreach ($n in 1..40) { if ([W]::FindWindow('#32770', [NullString]::Value) -ne [IntPtr]::Zero) { break }; Start-Sleep -m 250 }
    Start-Sleep 2; $h = [W]::FindWindow('#32770', [NullString]::Value); $front = [W]::GetForegroundWindow() -eq $h
    "dialog: $h in front: $front"; if ($b) { & $PSCommandPath shot $b }
    if (-not $front) { [void][W]::SetForegroundWindow($h); Start-Sleep 1; "now in front: $([W]::GetForegroundWindow() -eq $h)" }
    [Windows.Forms.SendKeys]::SendWait('^a'); [Windows.Forms.SendKeys]::SendWait($a); Start-Sleep 1; [Windows.Forms.SendKeys]::SendWait('{ENTER}')
  }
}
