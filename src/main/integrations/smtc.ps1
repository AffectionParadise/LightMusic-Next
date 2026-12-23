# Windows PowerShell 5.1 projects these WinRT types through the .NET Framework.
# A fixed JSON protocol carries display data, never commands or file paths.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$playerType = [Windows.Media.Playback.MediaPlayer,Windows.Media.Playback,ContentType=WindowsRuntime]
$playing = [Windows.Media.MediaPlaybackStatus,Windows.Media,ContentType=WindowsRuntime]::Playing
$paused = [Windows.Media.MediaPlaybackStatus,Windows.Media,ContentType=WindowsRuntime]::Paused
$music = [Windows.Media.MediaPlaybackType,Windows.Media,ContentType=WindowsRuntime]::Music
$timelineType = [Windows.Media.SystemMediaTransportControlsTimelineProperties,Windows.Media,ContentType=WindowsRuntime]
$referenceType = [Windows.Storage.Streams.RandomAccessStreamReference,Windows.Storage.Streams,ContentType=WindowsRuntime]

# Register-ObjectEvent cannot subscribe to WinRT events. Keep callbacks on
# the native event thread and never invoke a PowerShell runspace from them.
Add-Type -TypeDefinition @'
using System;
using System.Threading;
public static class PlayerButtons {
    [System.Runtime.InteropServices.DllImport("shell32.dll", CharSet=System.Runtime.InteropServices.CharSet.Unicode)]
    public static extern int SetCurrentProcessExplicitAppUserModelID(string name);
    public static long Session;
    public static void Button(object sender, object args) {
        Console.WriteLine(Interlocked.Read(ref Session) + " " + args.GetType().GetProperty("Button").GetValue(args));
    }
    public static void Position(object sender, object args) {
        var time = (TimeSpan)args.GetType().GetProperty("RequestedPlaybackPosition").GetValue(args);
        Console.WriteLine(Interlocked.Read(ref Session) + " Seek " + time.Ticks);
    }
}
'@
# Give the session the app identity that Music Island excludes from external players.
if ([PlayerButtons]::SetCurrentProcessExplicitAppUserModelID('org.lightmusic.desktop.electron') -ne 0) { throw 'Identity unavailable' }
$player = New-Object $playerType
$player.IsMuted = $true
$player.CommandManager.IsEnabled = $false
$controls = $player.SystemMediaTransportControls
$display = $controls.DisplayUpdater
$display.Type = $music
$controls.IsPlayEnabled = $true
$controls.IsPauseEnabled = $true
$controls.IsNextEnabled = $true
$controls.IsPreviousEnabled = $true
function Subscribe($eventName, $methodName) {
    $info = $controls.GetType().GetEvent($eventName)
    $handler = [Delegate]::CreateDelegate($info.EventHandlerType, [PlayerButtons].GetMethod($methodName))
    $token = $info.GetAddMethod().Invoke($controls, @($handler))
    @{ Info = $info; Token = $token; Callback = $handler }
}
$button = Subscribe 'ButtonPressed' 'Button'
$position = Subscribe 'PlaybackPositionChangeRequested' 'Position'
$cover = $null
try {
    [Console]::WriteLine('ready')
    while ($null -ne ($line = [Console]::ReadLine())) {
        $msg = $line | ConvertFrom-Json
        if ($msg.kind -eq 'track') {
            [PlayerButtons]::Session = [long]$msg.session
            $display.ClearAll()
            if ($cover) { $cover.Dispose(); $cover = $null }
            $controls.IsEnabled = [bool]$msg.enabled
            if ($msg.enabled) {
                $display.Type = $music
                $display.MusicProperties.Title = [string]$msg.title
                $display.MusicProperties.Artist = [string]$msg.artist
                $display.MusicProperties.AlbumTitle = [string]$msg.album
            }
            $display.Update()
        } elseif ($msg.session -ne [PlayerButtons]::Session) {
            [Console]::WriteLine('ok')
            continue
        } elseif ($msg.kind -eq 'cover' -and $controls.IsEnabled) {
            try {
                $bytes = [Convert]::FromBase64String($msg.data)
                $cover = [Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime]::new()
                $convert = [IO.WindowsRuntimeStreamExtensions].GetMethod('AsStream', [type[]]@([Windows.Storage.Streams.IRandomAccessStream]))
                $writer = $convert.Invoke($null, @($cover))
                $writer.Write($bytes, 0, $bytes.Length)
                $writer.Flush()
                $cover.Seek(0)
                $display.Thumbnail = $referenceType::CreateFromStream($cover)
                $display.Update()
            } catch { [Console]::WriteLine('artwork-failed') }
        } elseif ($msg.kind -eq 'clock' -and $controls.IsEnabled) {
            $controls.PlaybackStatus = if ($msg.playing) { $playing } else { $paused }
            # A zeroed clock clears the previous track's seek bar when
            # metadata is hidden or the new track has no known duration.
            $clock = New-Object $timelineType
            $clock.EndTime = [TimeSpan]::FromSeconds($msg.duration)
            $clock.MaxSeekTime = $clock.EndTime
            $clock.Position = [TimeSpan]::FromSeconds($msg.time)
            $controls.UpdateTimelineProperties($clock)
        }
        [Console]::WriteLine('ok')
    }
} finally {
    $controls.IsEnabled = $false
    $button.Info.GetRemoveMethod().Invoke($controls, @($button.Token))
    $position.Info.GetRemoveMethod().Invoke($controls, @($position.Token))
    if ($cover) { $cover.Dispose() }
    $player.Dispose()
}
