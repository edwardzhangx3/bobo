Add-Type -AssemblyName PresentationCore, PresentationFramework, WindowsBase, System.Xaml
Add-Type -AssemblyName System.Windows.Forms

$ErrorActionPreference = "Stop"

if ([System.Threading.Thread]::CurrentThread.GetApartmentState() -ne "STA") {
  Start-Process -FilePath "powershell.exe" -ArgumentList @(
    "-NoProfile",
    "-STA",
    "-ExecutionPolicy",
    "Bypass",
    "-File",
    "`"$PSCommandPath`""
  )
  exit
}

$baseDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$videoPath = Join-Path $baseDir "assets\pet.mp4"

if (-not (Test-Path -LiteralPath $videoPath)) {
  [System.Windows.MessageBox]::Show("Video asset not found: $videoPath", "Desktop Pet")
  exit 1
}

$windowSize = 220
$petSize = 190
$edgeMargin = 32
$locked = $false
$dragging = $false
$dragOffset = New-Object System.Windows.Point
$currentHeadX = 0.0
$currentHeadY = 0.0
$currentHeadAngle = 0.0
$currentBodyLean = 0.0
$idleTicks = 0

$window = New-Object System.Windows.Window
$window.Width = $windowSize
$window.Height = $windowSize
$window.WindowStyle = [System.Windows.WindowStyle]::None
$window.AllowsTransparency = $true
$window.Background = [System.Windows.Media.Brushes]::Transparent
$window.Topmost = $true
$window.ShowInTaskbar = $false
$window.ResizeMode = [System.Windows.ResizeMode]::NoResize

$screen = [System.Windows.SystemParameters]::WorkArea
$window.Left = $screen.Right - $windowSize - $edgeMargin
$window.Top = $screen.Bottom - $windowSize - $edgeMargin

$root = New-Object System.Windows.Controls.Grid
$root.Background = [System.Windows.Media.Brushes]::Transparent
$window.Content = $root

$pet = New-Object System.Windows.Controls.Grid
$pet.Width = $petSize
$pet.Height = $petSize
$pet.HorizontalAlignment = [System.Windows.HorizontalAlignment]::Center
$pet.VerticalAlignment = [System.Windows.VerticalAlignment]::Center
$pet.RenderTransformOrigin = New-Object System.Windows.Point -ArgumentList 0.5, 0.82
$root.Children.Add($pet) | Out-Null

$shadow = New-Object System.Windows.Shapes.Ellipse
$shadow.Width = 110
$shadow.Height = 18
$shadowColor = [System.Windows.Media.Color]::FromArgb(46, 0, 0, 0)
$shadow.Fill = New-Object System.Windows.Media.SolidColorBrush -ArgumentList $shadowColor
$shadow.HorizontalAlignment = [System.Windows.HorizontalAlignment]::Center
$shadow.VerticalAlignment = [System.Windows.VerticalAlignment]::Bottom
$shadow.Margin = New-Object System.Windows.Thickness -ArgumentList 0, 0, 0, 6
$root.Children.Add($shadow) | Out-Null

function New-PetMedia([double]$clipTop, [double]$clipHeight) {
  $media = New-Object System.Windows.Controls.MediaElement
  $media.Source = [System.Uri]::new($videoPath)
  $media.LoadedBehavior = [System.Windows.Controls.MediaState]::Manual
  $media.UnloadedBehavior = [System.Windows.Controls.MediaState]::Manual
  $media.Stretch = [System.Windows.Media.Stretch]::Uniform
  $media.Width = $petSize
  $media.Height = $petSize
  $clipRect = New-Object System.Windows.Rect -ArgumentList 0, $clipTop, $petSize, $clipHeight
  $media.Clip = New-Object System.Windows.Media.RectangleGeometry -ArgumentList $clipRect
  return $media
}

$bodyTop = $petSize * 0.38
$bodyHeight = $petSize * 0.62
$headHeight = $petSize * 0.74

$bodyMedia = New-PetMedia $bodyTop $bodyHeight
$headMedia = New-PetMedia 0 $headHeight
$headMedia.RenderTransformOrigin = New-Object System.Windows.Point -ArgumentList 0.5, 0.58

$pet.Children.Add($bodyMedia) | Out-Null
$pet.Children.Add($headMedia) | Out-Null

$menu = New-Object System.Windows.Controls.ContextMenu
$lockItem = New-Object System.Windows.Controls.MenuItem
$lockItem.Header = "Lock position"
$resetItem = New-Object System.Windows.Controls.MenuItem
$resetItem.Header = "Reset to bottom right"
$exitItem = New-Object System.Windows.Controls.MenuItem
$exitItem.Header = "Quit"
$menu.Items.Add($lockItem) | Out-Null
$menu.Items.Add($resetItem) | Out-Null
$menu.Items.Add((New-Object System.Windows.Controls.Separator)) | Out-Null
$menu.Items.Add($exitItem) | Out-Null
$root.ContextMenu = $menu

function Clamp([double]$value, [double]$min, [double]$max) {
  return [Math]::Min($max, [Math]::Max($min, $value))
}

function Set-PetPose([double]$targetX, [double]$targetY, [double]$targetAngle, [bool]$isDragging) {
  $script:currentHeadX += ($targetX - $script:currentHeadX) * 0.22
  $script:currentHeadY += ($targetY - $script:currentHeadY) * 0.22
  $script:currentHeadAngle += ($targetAngle - $script:currentHeadAngle) * 0.2
  $script:currentBodyLean += (($targetX / 6) - $script:currentBodyLean) * 0.12

  $lean = Clamp $script:currentBodyLean -4 4
  $scaleY = if ($isDragging) { 0.97 } else { 1.0 }

  $bodyGroup = New-Object System.Windows.Media.TransformGroup
  $bodyGroup.Children.Add((New-Object System.Windows.Media.ScaleTransform -ArgumentList 1.0, $scaleY)) | Out-Null
  $bodyGroup.Children.Add((New-Object System.Windows.Media.RotateTransform -ArgumentList $lean)) | Out-Null
  $pet.RenderTransform = $bodyGroup

  $headGroup = New-Object System.Windows.Media.TransformGroup
  $headGroup.Children.Add((New-Object System.Windows.Media.TranslateTransform -ArgumentList $script:currentHeadX, $script:currentHeadY)) | Out-Null
  $headGroup.Children.Add((New-Object System.Windows.Media.RotateTransform -ArgumentList $script:currentHeadAngle)) | Out-Null
  $headMedia.RenderTransform = $headGroup
}

$timer = New-Object System.Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromMilliseconds(80)
$timer.Add_Tick({
  $point = [System.Windows.Forms.Cursor]::Position
  $centerX = $window.Left + ($window.Width / 2)
  $centerY = $window.Top + ($window.Height / 2)
  $dx = $point.X - $centerX
  $dy = $point.Y - $centerY
  $distance = [Math]::Sqrt(($dx * $dx) + ($dy * $dy))

  if ($distance -lt 34) {
    $script:idleTicks += 1
    if ($script:idleTicks -gt 8) {
      Set-PetPose 0 0 0 $script:dragging
    }
    return
  }

  $script:idleTicks = 0
  $targetX = Clamp ($dx / 18) -13 13
  $targetY = Clamp ($dy / 24) -8 9
  $angle = (Clamp ($dx / 14) -16 16) + (Clamp ($dy / 40) -4 4)
  Set-PetPose $targetX $targetY $angle $script:dragging
})

$root.Add_MouseLeftButtonDown({
  if ($script:locked) { return }
  $script:dragging = $true
  $point = [System.Windows.Forms.Cursor]::Position
  $script:dragOffset = New-Object System.Windows.Point -ArgumentList ($point.X - $window.Left), ($point.Y - $window.Top)
  $root.CaptureMouse() | Out-Null
})

$root.Add_MouseMove({
  if (-not $script:dragging -or $script:locked) { return }
  $point = [System.Windows.Forms.Cursor]::Position
  $window.Left = $point.X - $script:dragOffset.X
  $window.Top = $point.Y - $script:dragOffset.Y
})

$root.Add_MouseLeftButtonUp({
  $script:dragging = $false
  $root.ReleaseMouseCapture()
})

$lockItem.Add_Click({
  $script:locked = -not $script:locked
  $lockItem.Header = if ($script:locked) { "Unlock dragging" } else { "Lock position" }
})

$resetItem.Add_Click({
  $window.Left = $screen.Right - $windowSize - $edgeMargin
  $window.Top = $screen.Bottom - $windowSize - $edgeMargin
})

$exitItem.Add_Click({
  $timer.Stop()
  $bodyMedia.Stop()
  $headMedia.Stop()
  $window.Close()
})

$window.Add_Loaded({
  $bodyMedia.Play()
  $headMedia.Play()
  $timer.Start()
})

$bodyMedia.Add_MediaEnded({
  $bodyMedia.Position = [TimeSpan]::Zero
  $headMedia.Position = [TimeSpan]::Zero
  $bodyMedia.Play()
  $headMedia.Play()
})

$headMedia.Add_MediaEnded({
  $headMedia.Position = [TimeSpan]::Zero
  $headMedia.Play()
})

$null = $window.ShowDialog()
