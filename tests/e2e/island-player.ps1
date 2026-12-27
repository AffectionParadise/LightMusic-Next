# Publish only a synthetic Windows session, without loading an audio source.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$mp = [Windows.Media.Playback.MediaPlayer,Windows.Media.Playback,ContentType=WindowsRuntime]::new()
$mp.IsMuted = $true
$mp.CommandManager.IsEnabled = $false
$controls = $mp.SystemMediaTransportControls
$controls.IsEnabled = $true
# Windows PowerShell cannot subscribe to WinRT events with Register-ObjectEvent.
# Let a typed CLR callback write the actual buttons received, even while stdin blocks.

function New-MediaListener($eventName, $field) {
    $evt = $controls.GetType().GetMethod('add_' + $eventName)
    $handler = $evt.GetParameters()[0].ParameterType
    $params = $handler.GetMethod('Invoke').GetParameters()
    $expr = [System.Linq.Expressions.Expression]
    $senderParam = $expr::Parameter($params[0].ParameterType)
    $eventParam = $expr::Parameter($params[1].ParameterType)
    $value = $expr::Property($eventParam, $field)
    $method = [Console].GetMethod('WriteLine', [type[]]@([object]))
    $body = $expr::Call($method, $expr::Convert($value, [object]))
    $expr::Lambda($handler, $body, [System.Linq.Expressions.ParameterExpression[]]@($senderParam, $eventParam)).Compile()
}
$token = $controls.add_ButtonPressed((New-MediaListener 'ButtonPressed' 'Button'))

$controls.IsPlayEnabled = $true
$controls.IsPauseEnabled = $true
$controls.IsNextEnabled = $true
$controls.IsPreviousEnabled = $true
$up = $controls.DisplayUpdater
$up.Type = [Windows.Media.MediaPlaybackType,Windows.Media,ContentType=WindowsRuntime]::Music
$up.MusicProperties.Title = '晚风来信'
$up.MusicProperties.Artist = '林屿'
# Unique to this test run. The actual artist stays in Artist.
$up.MusicProperties.AlbumArtist = $env:LIGHTMUSIC_TEST_SMTC
$up.MusicProperties.AlbumTitle = '山海之间'
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation' + [char]96 + '1'
} | Select-Object -First 1
function Get-TestCover($name) {
    $image = Get-Item -LiteralPath (Join-Path 'resources/theme/images' $name)
    $file = [Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]::GetFileFromPathAsync($image.FullName)
    $art = $asTask.MakeGenericMethod([Windows.Storage.StorageFile]).Invoke($null, @($file)).Result
    [Windows.Storage.Streams.RandomAccessStreamReference,Windows.Storage.Streams,ContentType=WindowsRuntime]::CreateFromFile($art)
}
function Get-TestBitmap($kind) {
    # Match both observed SMTC layouts, including PotPlayer's short bfSize.
    $pot = $kind -eq 'pot'
    $width = if ($pot) { 2000 } else { 768 }
    $offset = if ($pot) { 54 } else { 150 }
    $buffer = [byte[]]::new($offset + 4 * $width * $width)
    function Set-Field($index, [int]$value) { [BitConverter]::GetBytes($value).CopyTo($buffer, $index) }
    Set-Field 0 0x4d42
    Set-Field 2 ($buffer.Length - 40 * [int]$pot)
    Set-Field 10 $offset
    Set-Field 14 40
    Set-Field 18 $width
    Set-Field 22 $width
    Set-Field 26 0x200001
    if (!$pot) {
        Set-Field 14 124
        Set-Field 22 (-$width)
        Set-Field 30 3
        Set-Field 54 0xff0000
        Set-Field 58 0xff00
        Set-Field 62 0xff
    }
    if ($kind -eq 'truncated') { Set-Field 18 ($width + 1) }
    # A blue block at the start of the pixel array changes corners with row order.
    for ($row = 0; $row -lt 12; $row++) {
        for ($col = 0; $col -lt 12; $col++) { $buffer[$offset + 4 * ($row * $width + $col)] = 255 }
    }
    $stream = [Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime]::new()
    $convert = [IO.WindowsRuntimeStreamExtensions].GetMethod('AsStream', [type[]]@([Windows.Storage.Streams.IRandomAccessStream]))
    $output = $convert.Invoke($null, @($stream))
    $output.Write($buffer, 0, $buffer.Length)
    $output.Flush()
    $output.Position = 0
    [Windows.Storage.Streams.RandomAccessStreamReference]::CreateFromStream($stream)
}
$up.Thumbnail = Get-TestCover 'abstractLandscape.jpg'
$up.Update()
$timeline = [Windows.Media.SystemMediaTransportControlsTimelineProperties,Windows.Media,ContentType=WindowsRuntime]::new()
$timeline.StartTime = [TimeSpan]::Zero
$timeline.EndTime = [TimeSpan]::FromSeconds(60)
$timeline.MinSeekTime = [TimeSpan]::Zero
$timeline.MaxSeekTime = $timeline.EndTime
$timeline.Position = [TimeSpan]::FromSeconds(14)
$controls.UpdateTimelineProperties($timeline)
$controls.PlaybackStatus = [Windows.Media.MediaPlaybackStatus,Windows.Media,ContentType=WindowsRuntime]::Paused
Start-Sleep -Milliseconds 400

[Console]::WriteLine('Ready')
try {
    while ($null -ne ($step = [Console]::ReadLine())) {
        if ($step -eq 'enable-seek') {
            $seekHandler = New-MediaListener 'PlaybackPositionChangeRequested' 'RequestedPlaybackPosition'
            $seekToken = $controls.add_PlaybackPositionChangeRequested($seekHandler)
            $controls.UpdateTimelineProperties($timeline)
        } elseif ($step -eq 'second') {
            # Some players update the title first and replace the previous artwork later.
            $up.MusicProperties.Title = '云上车站'
            $up.Update()
        } elseif ($step -eq 'timeline') {
            $timeline.Position = [TimeSpan]::FromSeconds(4)
            $controls.UpdateTimelineProperties($timeline)
        } elseif ($step -eq 'art') {
            $up.Thumbnail = Get-TestCover 'autumn.jpg'
            $up.Update()
        } elseif ($step -in 'pot', 'wmp', 'truncated') {
            if ($step -eq 'truncated') { $up.MusicProperties.Title = '不完整的封面' }
            $up.Thumbnail = Get-TestBitmap $step
            $up.Update()
            if ($step -eq 'truncated') {
                $timeline.Position = [TimeSpan]::FromSeconds(2)
                $controls.UpdateTimelineProperties($timeline)
            }
        } elseif ($step -eq 'first') {
            $up.MusicProperties.Title = '晚风来信'
            $up.Thumbnail = Get-TestCover 'abstractLandscape.jpg'
            $up.Update()
            $timeline.Position = [TimeSpan]::FromSeconds(14)
            $controls.UpdateTimelineProperties($timeline)
        } elseif ($step -eq 'advance') {
            $timeline.Position = [TimeSpan]::FromSeconds(19)
            $controls.UpdateTimelineProperties($timeline)
        } elseif ($step -eq 'switch') {
            $up.MusicProperties.Title = '新曲目'
            $up.Thumbnail = $null
            $up.Update()
            $timeline.Position = [TimeSpan]::FromSeconds(1)
            $controls.UpdateTimelineProperties($timeline)
        } elseif ($step -eq 'playing') {
            $controls.PlaybackStatus = [Windows.Media.MediaPlaybackStatus]::Playing
        } elseif ($step -eq 'paused') {
            $timeline.Position = [TimeSpan]::FromSeconds(23)
            $controls.UpdateTimelineProperties($timeline)
            $controls.PlaybackStatus = [Windows.Media.MediaPlaybackStatus]::Paused
        } else { break }
    }
} finally {
    $controls.remove_ButtonPressed($token)
    if ($seekToken) { $controls.remove_PlaybackPositionChangeRequested($seekToken) }
    $controls.IsEnabled = $false
    $mp.Dispose()
}
