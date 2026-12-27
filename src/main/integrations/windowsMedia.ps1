# Windows PowerShell 5.1 projects WinRT via the built-in .NET Framework.
# stdin is a fixed request protocol. No player text is ever evaluated as code.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$managerType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
$streamType = [Windows.Storage.Streams.IRandomAccessStreamWithContentType,Windows.Storage.Streams,ContentType=WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation' + [char]96 + '1'
} | Select-Object -First 1
function Wait-MediaResult($operation, [type]$type) {
    $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation))
    if (!$task.Wait(2000)) { throw 'Media request timed out' }
    $task.Result
}
function Read-LargeMediaBitmap($stream) {
    # PotPlayer and Media Player publish uncompressed 32-bit covers, even
    # when the embedded JPEG/PNG is small. Keep the 2 MiB pipe limit. Accept
    # only a bounded, complete BGRX surface, never decode a large arbitrary file.
    $length = $stream.Length
    if ($length -gt 16777216 + 1024) { return }
    $reader = [IO.BinaryReader]::new($stream, [Text.Encoding]::UTF8, $true)
    try {
        $header = $reader.ReadBytes(66)
        if ($header.Length -ne 66 -or [BitConverter]::ToUInt16($header, 0) -ne 0x4d42) { return }
        $size = [BitConverter]::ToUInt32($header, 2)
        $offset = [BitConverter]::ToUInt32($header, 10)
        $dib = [BitConverter]::ToUInt32($header, 14)
        $width = [BitConverter]::ToInt32($header, 18)
        $height = [BitConverter]::ToInt32($header, 22)
        $format = [BitConverter]::ToUInt32($header, 30)
        if ($dib -notin 40,108,124 -or $offset -lt 14 + $dib -or $offset -gt 1024 -or
            [BitConverter]::ToUInt16($header, 26) -ne 1 -or [BitConverter]::ToUInt16($header, 28) -ne 32 -or
            $width -lt 1 -or $width -gt 4096 -or !$height -or $height -lt -4096 -or $height -gt 4096) { return }
        if ($format -ne 0 -and ($format -ne 3 -or $offset -lt 66 -or
            [BitConverter]::ToUInt32($header, 54) -ne 0xff0000 -or
            [BitConverter]::ToUInt32($header, 58) -ne 0xff00 -or
            [BitConverter]::ToUInt32($header, 62) -ne 0xff)) { return }
        $rows = [Math]::Abs($height)
        $stride = 4 * $width
        if ($stride * $rows -gt 16777216 -or $stride * $rows + $offset -ne $length) { return }
        # PotPlayer's bfSize can exclude the 40-byte DIB.
        if ($size -ne $length -and !($dib -eq 40 -and $offset -eq 54 -and $size -eq $length - 40)) { return }
        $stream.Position = $offset
        $pixels = $reader.ReadBytes($stride * $rows)
        if ($pixels.Length -ne $stride * $rows) { return }
    } finally { $reader.Dispose() }

    Add-Type -AssemblyName PresentationCore
    $source = [Windows.Media.Imaging.BitmapSource]::Create(
        $width, $rows, 96, 96, [Windows.Media.PixelFormats]::Bgr32, $null, $pixels, $stride)
    $scale = 512.0 / [Math]::Max($width, $rows)
    $vertical = if ($height -gt 0) { -$scale } else { $scale }
    $transform = [Windows.Media.ScaleTransform]::new($scale, $vertical)
    $small = [Windows.Media.Imaging.TransformedBitmap]::new($source, $transform)
    $encoder = [Windows.Media.Imaging.PngBitmapEncoder]::new()
    $encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($small))
    $out = [IO.MemoryStream]::new()
    try {
        $encoder.Save($out)
        if ($out.Length -le 2097152) { [Convert]::ToBase64String($out.ToArray()) }
    } finally { $out.Dispose() }
}
function Read-MediaThumbnail($reference) {
    if (!$reference) { return }
    $inputStream = Wait-MediaResult ($reference.OpenReadAsync()) $streamType
    # The projected stream is a COM object. Resolve the exact overload for PS 5.1.
    $convert = [IO.WindowsRuntimeStreamExtensions].GetMethod('AsStream', [type[]]@([Windows.Storage.Streams.IRandomAccessStream]))
    $stream = $convert.Invoke($null, @($inputStream))
    try {
        if (!$stream.Length) { return }
        if ($stream.Length -gt 2097152) { return Read-LargeMediaBitmap $stream }
        $bytes = [byte[]]::new($stream.Length)
        $offset = 0
        while ($offset -lt $bytes.Length) {
            $read = $stream.Read($bytes, $offset, $bytes.Length - $offset)
            if (!$read) { return }
            $offset += $read
        }
        [Convert]::ToBase64String($bytes)
    } finally { $stream.Dispose() }
}
function Limit-Field([string]$value) {
    $value.Substring(0, [Math]::Min($value.Length, 384)).Trim()
}
# WinRT can publish artwork separately from a track's text. The callback
# runs on a native thread, so only signal a flag, never enter PowerShell.
function New-ChangeHandler($session, $flag) {
    $handler = $session.GetType().GetMethod('add_MediaPropertiesChanged').GetParameters()[0].ParameterType
    $parameters = $handler.GetMethod('Invoke').GetParameters()
    $expr = [System.Linq.Expressions.Expression]
    $sender = $expr::Parameter($parameters[0].ParameterType)
    $eventArgs = $expr::Parameter($parameters[1].ParameterType)
    $notify = $expr::Call($expr::Constant($flag), $flag.GetType().GetMethod('Set'))
    $expr::Lambda($handler, $notify, [System.Linq.Expressions.ParameterExpression[]]@($sender, $eventArgs)).Compile()
}
$artDirty = [Threading.ManualResetEventSlim]::new()
$watched = $null
$sentCover = $null
$manager = Wait-MediaResult ($managerType::RequestAsync()) $managerType
$revision = 0
$ids = @{}
$last = $null
$lastPin = 0
$isolated = $env:LIGHTMUSIC_TEST_WINDOWS -eq 'hidden'
$fixture = $env:LIGHTMUSIC_TEST_SMTC
while ($null -ne ($line = [Console]::ReadLine())) {
    if ($line -notmatch '^(poll|select|toggle|next|previous|seek) (\d+) (\d+) (\d+)$') { break }
    $action = $Matches[1]
    $pin = [int]$Matches[2]
    # A rapid round trip can skip an intermediate pin. Resend the complete
    # snapshot, including artwork, even if the last observed pin is identical.
    if ($action -eq 'select' -or $pin -ne $lastPin) {
        $last = $null
        $lastPin = $pin
    }
    if ($action -eq 'select') { $action = 'poll' }
    $expected = [int]$Matches[3]
    $ticks = [long]$Matches[4]
    try {
        $current = $manager.GetCurrentSession()
        $players = @()
        $selected = $null
        $best = -1
        $seen = @{}
        foreach ($item in $manager.GetSessions()) {
            $name = $item.SourceAppUserModelId
            # A packaged terminal can lend its app ID to PowerShell. Restrict
            # hidden tests to their own marked session, even across test runs.
            if ($isolated) {
                if (!$fixture) { continue }
                try {
                    $properties = Wait-MediaResult ($item.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
                } catch { continue }
                if ($properties.AlbumArtist -cne $fixture) { continue }
            }
            if (!$name -or $name -match 'org\.lightmusic\.desktop\.electron|(^|[\\/!])(?:lightmusic(?:-next)?|electron)(?:\.exe)?$') { continue }
            $seen[$name] = 1 + [int]$seen[$name]
            $key = $name + ':' + $seen[$name]
            if (!$ids.ContainsKey($key)) { $ids[$key] = 1 + $ids.Count }
            $id = $ids[$key]
            try { $info = $item.GetPlaybackInfo() } catch { continue }
            if (!$info -or $info.PlaybackStatus -eq 'Closed') { continue }
            $players += @{ id = $id; name = (Limit-Field ($name -split '[\\/]')[-1]) }
            $rank = 2 * [int]($info.PlaybackStatus -eq 'Playing') + [int]($item -eq $current)
            if (($pin -and $pin -eq $id) -or (!$pin -and $rank -gt $best)) {
                $selected = $item
                if ($isolated) { $meta = $properties }
                $player = $id
                $best = $rank
                $playback = $info
            }
            if ($players.Count -ge 32) { break }
        }
        $reply = @{ players = $players }
        if ($watched -and ![object]::ReferenceEquals($selected, $watched)) {
            try { $watched.remove_MediaPropertiesChanged($token) } catch {}
            $watched = $null
        }
        if ($selected) {
            if (!$watched -and !$watchFailed) {
                try {
                    if (!$listener) { $listener = New-ChangeHandler $selected $artDirty }
                    $token = $selected.add_MediaPropertiesChanged($listener)
                    $watched = $selected
                } catch { $watchFailed = $true }
            }
            if ($artDirty.IsSet) {
                $artDirty.Reset()
                $coverAttempts = 0
            }
            if (!$isolated) {
                # An idle Media Player can expose transport controls before it
                # has media properties. Keep polling, but invalidate old actions.
                try {
                    $meta = Wait-MediaResult ($selected.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
                } catch { $meta = $null }
                if (!$meta) {
                    $last = $sentCover = $previousCover = $candidate = $null
                    [Console]::WriteLine((ConvertTo-Json -InputObject $reply -Depth 4 -Compress))
                    continue
                }
            }
            try { $timeline = $selected.GetTimelineProperties() } catch { $timeline = $null }
            $title = Limit-Field $meta.Title
            $artist = Limit-Field $meta.Artist
            if (!$artist) { $artist = Limit-Field $meta.AlbumArtist }
            $album = Limit-Field $meta.AlbumTitle
            $identity = ConvertTo-Json -InputObject @($player, $title, $artist, $album, $meta.TrackNumber) -Compress
            if ($identity -cne $last) {
                $revision++
                if (!$last -or $player -ne $coverPlayer) { $previousCover = $null }
                elseif ($sentCover) { $previousCover = $sentCover }
                $oldClock = $clock
                $sentCover = $candidate = $null
                $last = $identity
                $coverAttempts = 0
            }
            $on = $playback.PlaybackStatus -eq 'Playing'
            $c = $playback.Controls
            $toggle = $c.IsPlayPauseToggleEnabled -or ($on -and $c.IsPauseEnabled) -or (!$on -and $c.IsPlayEnabled)
            $start = [long]$timeline.StartTime.Ticks
            $end = [long]$timeline.EndTime.Ticks
            $updated = if ($timeline.LastUpdatedTime) { $timeline.LastUpdatedTime.ToUnixTimeMilliseconds() } else { 0 }
            $clock = "$updated/$start/$end/$($timeline.Position.Ticks)"
            if ($previousCover -and $oldClock -and $updated -gt 0 -and $end -gt $start -and $clock -cne $oldClock) {
                # Even when paused, read the art again once the new timeline arrives.
                $oldClock = $null
                $coverAttempts = 0
            }
            $seek = [bool]$c.IsPlaybackPositionEnabled -and $end -gt $start
            $reply.track = @{
                id = $player; revision = $revision; playing = $on
                title = $title; artist = $artist; album = $album
                duration = ($end - $start) / 1e7; position = ($timeline.Position.Ticks - $start) / 1e7
                updated = $updated
                rate = [double]$playback.PlaybackRate
                toggle = $toggle; next = [bool]$c.IsNextEnabled; previous = [bool]$c.IsPreviousEnabled; seek = $seek
            }
            if ($action -ne 'poll') {
                $reply.accepted = $false
                if ($expected -eq $revision -and $reply.track[$action]) {
                    $operation = switch ($action) {
                        'next' { $selected.TrySkipNextAsync() }
                        'previous' { $selected.TrySkipPreviousAsync() }
                        'seek' {
                            $absolute = $start + $ticks
                            $min = $timeline.MinSeekTime.Ticks
                            $max = $timeline.MaxSeekTime.Ticks
                            if ($absolute -le $end -and ($max -le $min -or ($absolute -ge $min -and $absolute -le $max))) {
                                $selected.TryChangePlaybackPositionAsync($absolute)
                            }
                        }
                        'toggle' {
                            if ($c.IsPlayPauseToggleEnabled) { $selected.TryTogglePlayPauseAsync() }
                            elseif ($on) { $selected.TryPauseAsync() }
                            else { $selected.TryPlayAsync() }
                        }
                    }
                    if ($operation) { $reply.accepted = Wait-MediaResult $operation ([bool]) }
                }
            } elseif (!$meta.Thumbnail) {
                if ($sentCover) { $reply.cover = $null }
                $sentCover = $candidate = $null
                $coverAttempts = 0
            } else {
                if ($watchFailed -and [DateTime]::UtcNow -ge $retryAt) { $coverAttempts = 0 }
                if ($coverAttempts -lt 3) {
                    $coverAttempts++
                    $retryAt = [DateTime]::UtcNow.AddSeconds(5)
                    try {
                        $image = Read-MediaThumbnail $meta.Thumbnail
                        $reused = $previousCover -and [string]::Equals($image, $previousCover)
                        $sameAlbum = $album -and $artist -and $album -ceq $coverAlbum -and $artist -ceq $coverArtist
                        # PotPlayer omits AlbumTitle even for tagged files. A
                        # repeated thumbnail is only a fallback after three reads
                        # of the current track, behind known recording artwork.
                        $albumless = $reused -and !$album -and !$coverAlbum -and $artist -and
                            $artist -ceq $coverArtist -and $selected.SourceAppUserModelId -match 'PotPlayer' -and
                            $updated -gt 0 -and $end -gt $start
                        # The first poll with the new clock can still carry the
                        # outgoing picture. Only confirm shared album art on a
                        # subsequent read, never while the clock is stale.
                        if ($artDirty.IsSet -or ($reused -and ($oldClock -or (!$sameAlbum -and !$albumless)))) {
                            $candidate = $null
                        } elseif (($reused -or (!$album -and !$sentCover) -or
                                  ($sentCover -and ![string]::Equals($image, $sentCover))) -and
                                  ![string]::Equals($image, $candidate)) {
                            # PotPlayer can publish the next image even on the
                            # first read of an intermediate song. Recheck the
                            # title and thumbnail together before displaying it.
                            # An identical album image may still be the old
                            # thumbnail. Leave it on the normal poll cadence.
                            if (!$reused -and !$candidate) { $reply.confirmCover = $true }
                            $candidate = $image
                            $coverAttempts = 1
                        } elseif (!$albumless -or $coverAttempts -ge 3) {
                            if ($albumless) { $reply.fallbackCover = $true }
                            if (![string]::Equals($image, $sentCover)) { $reply.cover = $image }
                            $sentCover = $image
                            $coverPlayer = $player
                            $coverAlbum = $album
                            $coverArtist = $artist
                            $previousCover = $candidate = $null
                            $coverAttempts = 3
                        }
                    } catch { $candidate = $null }
                }
            }
        } else { $last = $sentCover = $previousCover = $candidate = $null }
        [Console]::WriteLine((ConvertTo-Json -InputObject $reply -Depth 4 -Compress))
    } catch {
        [Console]::WriteLine((ConvertTo-Json @{ failed = $true } -Compress))
    }
}
