# Silent install, start, screenshot, close, restart, uninstall.
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force shots | Out-Null
$setup = (Get-ChildItem out\*.exe | Select-Object -First 1).FullName
$p = Start-Process $setup -ArgumentList '/S' -PassThru -Wait
if ($p.ExitCode -ne 0) { throw "installer exit code $($p.ExitCode)" }
$dir = Join-Path $env:LOCALAPPDATA 'Prashnottar'
$exe = (Get-ChildItem $dir -Filter *.exe | Where-Object { $_.Name -notmatch 'uninstall' } | Select-Object -First 1).FullName
if (-not $exe) { throw 'installed exe not found' }
function Shot($name) {
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $bmp.Save("$PWD\shots\$name.png"); $g.Dispose()
  $seen = @{}; for ($x = 0; $x -lt $bmp.Width; $x += 9) { for ($y = 0; $y -lt $bmp.Height; $y += 9) { $seen[$bmp.GetPixel($x, $y).ToArgb()] = 1 } }
  $bmp.Dispose(); return $seen.Count
}
foreach ($round in 1, 2) {
  $app = Start-Process $exe -PassThru
  Start-Sleep 20
  $app.Refresh()
  if ($app.HasExited) { throw "app exited with code $($app.ExitCode)" }
  if ($app.MainWindowTitle -ne 'Prashnottar') { throw "window title is '$($app.MainWindowTitle)'" }
  if (-not $app.Responding) { throw 'window is not responding' }
  $n = Shot "run$round"
  Write-Host "round $round running, colours on screen: $n"
  $wv = Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Where-Object { $_.CommandLine -match 'in\.prashnottar\.app|Prashnottar' }
  if (-not $wv) { throw 'no webview process: the page did not load' }
  $app.CloseMainWindow() | Out-Null
  if (-not $app.WaitForExit(10000)) { throw 'app did not close' }
}
$un = Join-Path $dir 'uninstall.exe'
Start-Process $un -ArgumentList '/S' -Wait
Start-Sleep 6
if (Test-Path $exe) { throw 'uninstall left the app behind' }
Write-Host PASS
