<#
.SYNOPSIS
  Measures what a running Portik costs: memory, processor time and wake-ups, per process and per thread.

.DESCRIPTION
  Read-only: it looks at the processes that are already running and changes nothing.
  Leave the mouse and keyboard alone while it runs to measure the idle cost, or keep working to measure
  the cost in use. The "busy" line says how much of the run Portik saw input.

.PARAMETER Seconds
  Length of the measurement. Default: 60

.PARAMETER Json
  Also write the result to this file.

.EXAMPLE
  .\scripts\measure-idle.ps1 -Seconds 60
#>
[CmdletBinding()]
param(
  [int]$Seconds = 60,
  [string]$Label = 'idle',
  [string]$Json
)

$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\portik-mem.ps1"

if (-not ('PortikIdle.Native' -as [type])) {
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
namespace PortikIdle {
  public static class Native {
    [DllImport("kernel32.dll")] static extern IntPtr OpenThread(uint access, bool inherit, uint id);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll")] static extern int GetThreadDescription(IntPtr h, out IntPtr text);
    [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr p);
    [DllImport("kernel32.dll")] static extern bool QueryThreadCycleTime(IntPtr h, out ulong cycles);
    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUTINFO info);
    struct LASTINPUTINFO { public uint size; public uint time; }
    const uint QUERY_LIMITED = 0x0800;
    public static string Name(uint id) {
      IntPtr h = OpenThread(QUERY_LIMITED, false, id), text;
      if (h == IntPtr.Zero) return "";
      string name = "";
      if (GetThreadDescription(h, out text) >= 0) { name = Marshal.PtrToStringUni(text); LocalFree(text); }
      CloseHandle(h);
      return name;
    }
    public static ulong Cycles(uint id) {
      IntPtr h = OpenThread(QUERY_LIMITED, false, id);
      if (h == IntPtr.Zero) return 0;
      ulong c; QueryThreadCycleTime(h, out c); CloseHandle(h);
      return c;
    }
    public static uint IdleMs() {
      var i = new LASTINPUTINFO(); i.size = 8; GetLastInputInfo(ref i);
      return unchecked((uint)Environment.TickCount - i.time);
    }
  }
}
'@
}

function Get-Snapshot($pids) {
  $set = @{}; foreach ($p in $pids) { $set[[int]$p] = $true }
  $cpu = @{}
  foreach ($p in $pids) {
    $proc = Get-Process -Id $p -ErrorAction SilentlyContinue
    if ($proc) { $cpu[[int]$p] = $proc.TotalProcessorTime.TotalMilliseconds }
  }
  $threads = @{}
  foreach ($t in (Get-CimInstance Win32_PerfRawData_PerfProc_Thread -Property IDProcess, IDThread, ContextSwitchesPersec)) {
    if (-not $set.ContainsKey([int]$t.IDProcess)) { continue }
    $threads[[int]$t.IDThread] = [pscustomobject]@{
      Pid = [int]$t.IDProcess; Switches = [uint32]$t.ContextSwitchesPersec
      Cycles = [PortikIdle.Native]::Cycles([uint32]$t.IDThread)
    }
  }
  [pscustomobject]@{ At = [Diagnostics.Stopwatch]::GetTimestamp(); Cpu = $cpu; Threads = $threads }
}

$tree = Get-PortikProcessTree
if ($null -eq $tree) { Write-Host 'portik is not running.' -ForegroundColor Yellow; return }
$pids = @($tree.Rows | ForEach-Object Pid)

$before = Get-Snapshot $pids
$busy = 0
for ($i = 0; $i -lt $Seconds; $i++) {
  Start-Sleep -Seconds 1
  if ([PortikIdle.Native]::IdleMs() -lt 1000) { $busy++ }
}
$after = Get-Snapshot $pids
$secs = ($after.At - $before.At) / [Diagnostics.Stopwatch]::Frequency
$tree = Get-PortikProcessTree

$processes = foreach ($row in $tree.Rows) {
  $id = [int]$row.Pid
  if (-not $before.Cpu.ContainsKey($id) -or -not $after.Cpu.ContainsKey($id)) { continue }
  $sw = 0
  foreach ($t in $after.Threads.GetEnumerator()) {
    if ($t.Value.Pid -eq $id -and $before.Threads.ContainsKey($t.Key)) { $sw += [int64]$t.Value.Switches - [int64]$before.Threads[$t.Key].Switches }
  }
  [pscustomobject]@{
    Role = $row.Role
    CpuPct = [math]::Round(($after.Cpu[$id] - $before.Cpu[$id]) / ($secs * 10), 3)   # % of one core
    WakePerSec = [math]::Round($sw / $secs, 1)
    MemoryMB = [math]::Round($row.PrivateWS / 1MB, 1)
    CommitMB = [math]::Round($row.PrivateBytes / 1MB, 1)
    Threads = $row.Threads
  }
}

$hostPid = [int](@($tree.Rows | Where-Object Role -eq 'host')[0].Pid)
$hostThreads = foreach ($t in $after.Threads.GetEnumerator()) {
  if ($t.Value.Pid -ne $hostPid -or -not $before.Threads.ContainsKey($t.Key)) { continue }
  $old = $before.Threads[$t.Key]
  [pscustomobject]@{
    Name = [PortikIdle.Native]::Name([uint32]$t.Key)
    MCyclesPerSec = [math]::Round(([double]$t.Value.Cycles - [double]$old.Cycles) / 1e6 / $secs, 3)
    WakePerSec = [math]::Round(([int64]$t.Value.Switches - [int64]$old.Switches) / $secs, 1)
  }
}
$hostThreads = @($hostThreads | Group-Object Name | ForEach-Object {
  [pscustomobject]@{
    Name = if ($_.Name) { $_.Name } else { '(unnamed)' }
    Count = $_.Count
    MCyclesPerSec = [math]::Round(($_.Group | Measure-Object MCyclesPerSec -Sum).Sum, 3)
    WakePerSec = [math]::Round(($_.Group | Measure-Object WakePerSec -Sum).Sum, 1)
  }
} | Sort-Object MCyclesPerSec -Descending)

$cores = [Environment]::ProcessorCount
$cpuSum = ($processes | Measure-Object CpuPct -Sum).Sum
$result = [pscustomobject]@{
  Label = $Label; Seconds = [math]::Round($secs, 1); BusySeconds = $busy; Cores = $cores
  RamGB = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB, 1)
  Cpu = (Get-CimInstance Win32_Processor | Select-Object -First 1).Name
  CpuPctOfOneCore = [math]::Round($cpuSum, 2); CpuPctOfMachine = [math]::Round($cpuSum / $cores, 3)
  WakePerSec = [math]::Round(($processes | Measure-Object WakePerSec -Sum).Sum, 1)
  MemoryMB = [math]::Round($tree.PrivateWS / 1MB, 1); CommitMB = [math]::Round($tree.PrivateBytes / 1MB, 1)
  WorkingSetMB = [math]::Round($tree.WorkingSet / 1MB, 1)
  Processes = $processes; HostThreads = $hostThreads
}

Write-Host ''
Write-Host "=== $Label === $($result.Seconds) s, busy $busy s, $cores cores, $($result.RamGB) GB, $($result.Cpu)" -ForegroundColor Cyan
Write-Host "cpu $($result.CpuPctOfOneCore)% of one core ($($result.CpuPctOfMachine)% of the machine), $($result.WakePerSec) wakes/s, memory $($result.MemoryMB) MB, commit $($result.CommitMB) MB"
$processes | Sort-Object CpuPct -Descending | Format-Table -AutoSize | Out-String -Width 140 | Write-Host
$hostThreads | Select-Object -First 25 | Format-Table -AutoSize | Out-String -Width 140 | Write-Host
if ($Json) { $result | ConvertTo-Json -Depth 5 | Set-Content -Encoding utf8 $Json }
