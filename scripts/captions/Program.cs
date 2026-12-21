// A short-lived, offline conversion process. Only a local path chosen in the desktop app is accepted.
using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Collections.Generic;
using System.Globalization;
using Nikse.SubtitleEdit.Core.Common;
using Nikse.SubtitleEdit.Core.SubtitleFormats;
using Nikse.SubtitleEdit.Core.BluRaySup;
using Nikse.SubtitleEdit.Core.VobSub;
using Nikse.SubtitleEdit.Core.ContainerFormats.Matroska;
using Nikse.SubtitleEdit.Core.ContainerFormats.Mp4;
using SkiaSharp;

internal static class Captions
{
    const int maxBytes = 32 * 1024 * 1024;
    static int budget = maxBytes;
    static readonly List<object> tracks = new();
    static readonly List<object> cues = new();
    static readonly Regex markup = new(@"\\[Nn]|\{\\[^}]*\}|</?(?:b|i|u|s|font|span|br|ruby|rt|c|v)\b[^>]*>", RegexOptions.IgnoreCase, TimeSpan.FromMilliseconds(200));

    static void Add(double start, double end, string text, string image = null)
    {
        if (!double.IsFinite(start) || start < 0 || start > 604800000 || cues.Count >= 60000) return;
        text = markup.Replace(text ?? "", m => m.Value.StartsWith("\\") ? "\n" : "").Trim();
        if (image == null && (text.Length == 0 || text.Length > 16384)) return;
        budget -= (image?.Length ?? 0) + Encoding.UTF8.GetByteCount(text) + 92;
        if (budget < 0) throw new InvalidDataException("Subtitle limit");
        cues.Add(new { start = start / 1000, end = (double.IsFinite(end) && end > start ? end : start + 3000) / 1000, text, image });
    }

    static void Bitmap(double start, double end, SKBitmap bitmap)
    {
        using (bitmap) {
            if (bitmap == null || bitmap.Width < 1 || bitmap.Height < 1 || bitmap.Width > 4096 || bitmap.Height > 2160) return;
            using var data = bitmap.Encode(SKEncodedImageFormat.Png, 95);
            if (data != null && data.Size > 0 && data.Size < 1500000)
                Add(start, end, "", "data:image/png;base64," + Convert.ToBase64String(data.ToArray()));
        }
    }

    static string AssTime(double ms)
    {
        long n = (long)Math.Round(Math.Max(0, ms) / 10);
        return $"{n / 360000}:{n / 6000 % 60:00}:{n / 100 % 60:00}.{n % 100:00}";
    }

    static void Save(string label, string assSource = null)
    {
        if (assSource != null) {
            budget -= Encoding.UTF8.GetByteCount(assSource);
            if (budget < 0) throw new InvalidDataException("ASS limit");
        }
        if (cues.Count > 0 || assSource != null) tracks.Add(new { label, cues = cues.ToArray(), assSource });
        cues.Clear();
    }

    static void Rows(IEnumerable<Paragraph> paragraphs, string name)
    {
        if (paragraphs == null) return;
        foreach (var row in paragraphs) Add(row.StartTime.TotalMilliseconds, row.EndTime.TotalMilliseconds, row.Text);
        Save(name);
    }

    static void Pictures(IEnumerable<BluRaySupParser.PcsData> images, string name)
    {
        foreach (var image in images)
            Bitmap(image.StartTimeCode.TotalMilliseconds, image.EndTimeCode.TotalMilliseconds, image.GetBitmap());
        Save(name);
    }

    static void Container(string file)
    {
        using var mkv = new MatroskaFile(file);
        if (!mkv.IsValid) return;
        foreach (var track in mkv.GetTracks(true).Where(t => t.IsSubtitle).Take(12)) {
            var label = $"{track.Language} {track.Name} {track.CodecId}".Trim();
            if (track.CodecId == "S_HDMV/PGS") {
                Pictures(BluRaySupParser.ParseBluRaySupFromMatroska(track, mkv), label);
                continue;
            }
            if (!track.CodecId.StartsWith("S_TEXT/") && !track.CodecId.Contains("WEBVTT")) continue;
            var styled = track.CodecId.EndsWith("ASS") || track.CodecId.EndsWith("SSA");
            var header = styled ? track.GetCodecPrivate() : null;
            StringBuilder script = null;
            if (!string.IsNullOrWhiteSpace(header) && header.Length < 2000000 && header.Contains("[Script Info]", StringComparison.OrdinalIgnoreCase)) {
                script = new StringBuilder(header.TrimEnd('\0', '\n', '\r')).AppendLine();
                if (!header.Contains("[Events]", StringComparison.OrdinalIgnoreCase)) script.AppendLine("[Events]");
            }
            int count = 0;
            foreach (var row in mkv.GetSubtitle(track.TrackNumber, null)) {
                if (++count > 60000) break;
                var text = row.GetText(track);
                if (styled) {
                    var fields = text.Split(new[] { ',' }, 9);
                    if (script != null && fields.Length == 9 && row.Start >= 0 && row.End > row.Start && row.End <= 604800000) {
                        // Matroska stores ReadOrder,Layer followed by Style..Text;
                        // timestamps belong to the block. Restore hard line breaks.
                        var tail = string.Join(",", fields, 2, 7).ReplaceLineEndings(@"\N");
                        script.AppendLine($"Dialogue: {fields[1]},{AssTime(row.Start)},{AssTime(row.End)},{tail}");
                        if (script.Length > 4000000) script = null;
                    }
                    text = fields.Last();
                }
                Add(row.Start, row.End, text);
            }
            Save(label, script?.ToString());
        }
    }

    // The paired Caption Inc records written by libse 5.4 are misread by its
    // generic reader as fragments of timecodes. Only handle this exact layout.
    static bool PairedCaptions(string file, double rate)
    {
        var raw = Encoding.GetEncoding(1252).GetString(File.ReadAllBytes(file));
        if (!raw.StartsWith("Captions", StringComparison.Ordinal)) return false;
        const string clock = @"[0-9]{2}:[0-5][0-9]:[0-5][0-9]:[0-9]{2}";
        var records = new Regex(
            @"\xFE([0-9]{3})(" + clock + @")\r?\n\x14 \x14\.\x14T\x17[!""]([^\r\n\xFE]+?)\x14t\x14/\r?\n\xFE0020(" + clock + ")",
            RegexOptions.CultureInvariant, TimeSpan.FromMilliseconds(200));
        double Millis(string t) => 1000 * (int.Parse(t[..2]) * 3600 + int.Parse(t[3..5]) * 60
            + int.Parse(t[6..8]) + int.Parse(t[9..]) / rate);
        var rows = new List<(double start, double end, string text)>();
        foreach (Match match in records.Matches(raw)) {
            var value = match.Groups[3].Value;
            if (value.Length + 10 != int.Parse(match.Groups[1].Value) || rows.Count >= 60000) return false;
            var text = value.Replace("\x14t\x14t", "\n");
            if (text.Contains('\x14')) return false;
            rows.Add((Millis(match.Groups[2].Value), Millis(match.Groups[4].Value), text));
        }
        if (rows.Count == 0 || rows.Count * 2 != raw.Count(c => c == '\xFE')) return false;
        foreach (var row in rows) Add(row.start, row.end, row.text);
        Save("Caption Inc");
        return true;
    }

    // Ultech 1.30's short text packets (under eight characters) can be
    // skipped even between two longer captions. Read complete paired records
    // only, leaving other layouts to the registered decoder.
    static bool PairedUltech(string file, double rate)
    {
        var data = File.ReadAllBytes(file);
        if (data.Length < 512 || !data.AsSpan().StartsWith("ULTECH\01.30\0"u8)) return false;
        int count = data[16] + data[17] * 256;
        if (count == 0 || count > 60000) return false;
        double Millis(int i) => 1000 * (data[i + 3] * 3600 + data[i + 4] * 60 + data[i + 5] + data[i + 6] / rate);
        var rows = new List<(double start, double end, string text)>();
        int pos = 512;
        for (int i = 0; i < count; i++) {
            if (pos + 19 > data.Length || data[pos] != 0xf1 || data[pos + 2] != 0) return false;
            var stop = pos + data[pos + 1] + 3;
            if (stop <= pos + 18 || stop + 10 > data.Length ||
                !data.AsSpan(pos + 7).StartsWith("\u0014 \u0014.\u0014"u8) ||
                !data.AsSpan(pos + 13).StartsWith("\u0017!"u8) ||
                !data.AsSpan(stop - 3).StartsWith("\u0014/\0"u8) ||
                data[stop] != 0xf1 || data[stop + 1] != 7 || data[stop + 2] != 0 ||
                !data.AsSpan(stop + 7).StartsWith("\u0014,\0"u8)) return false;
            var text = Encoding.GetEncoding(1252).GetString(data, pos + 15, stop - pos - 18)
                .Replace("\u0014T\u0017!", "\n");
            if (text.Contains('\x14')) return false;
            rows.Add((Millis(pos), Millis(stop), text));
            pos = stop + 10;
        }
        if (pos + 14 != data.Length || data[pos] != 0xf1 || data[pos + 1] != 11) return false;
        foreach (var row in rows) Add(row.start, row.end, row.text);
        Save("Ultech 1.30 Caption");
        return true;
    }

    static void Decode(string file, string ext, double rate)
    {
        switch (ext) {
            case ".sup":
                Pictures(BluRaySupParser.ParseBluRaySup(file, new StringBuilder()), "PGS");
                return;
            case ".idx":
            case ".sub" when File.Exists(Path.ChangeExtension(file, ".idx")):
                var vob = new VobSubParser(rate == 25);
                vob.OpenSubIdx(Path.ChangeExtension(file, ".sub"), Path.ChangeExtension(file, ".idx"));
                foreach (var pack in vob.MergeVobSubPacks())
                    Bitmap(pack.StartTime.TotalMilliseconds, pack.EndTime.TotalMilliseconds, pack.GetBitmap());
                Save("VobSub");
                return;
            case ".mkv": case ".mka": case ".webm":
                Container(file);
                return;
            case ".mp4": case ".m4v": case ".mov": case ".3gp":
                var mp4 = new MP4Parser(file);
                foreach (var track in mp4.GetSubtitleTracks().Take(12))
                    Rows(track.Mdia?.Minf?.Stbl?.GetParagraphs(), "MP4 #" + (tracks.Count + 1));
                foreach (var pair in mp4.ClosedCaptionTracks) Rows(pair.Value, "CC " + pair.Key);
                return;
        }
        if (new FileInfo(file).Length > 16000000) return;
        if (ext == ".cin" && PairedCaptions(file, rate)) return;
        if ((ext == ".ult" || ext == ".uld") && PairedUltech(file, rate)) return;
        var sub = new Subtitle();
        var detected = sub.LoadSubtitle(file, out var encoding, null, true, rate);
        if (detected != null) Rows(sub.Paragraphs, detected.Name);
        if (tracks.Count != 0) return;

        // Extra importers do not all participate in the standard text detector.
        var lines = File.ReadLines(file, encoding ?? Encoding.UTF8).Take(100001).ToList();
        if (lines.Count > 100000) return;
        foreach (var parser in SubtitleFormat.GetBinaryFormats(true).Concat(SubtitleFormat.GetTextOtherFormats())) {
            if (!string.Equals(parser.Extension, ext, StringComparison.OrdinalIgnoreCase) &&
                !parser.AlternateExtensions.Contains(ext, StringComparer.OrdinalIgnoreCase)) continue;
            try {
                parser.BatchMode = true;
                if (!parser.IsMine(lines, file)) continue;
                var other = new Subtitle();
                parser.LoadSubtitle(other, lines, file);
                Rows(other.Paragraphs, parser.Name);
            } catch (Exception) { cues.Clear(); }
            if (tracks.Count != 0) return;
        }
    }

    static int Main(string[] args)
    {
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        CultureInfo.CurrentCulture = CultureInfo.InvariantCulture;
        if (args.Length != 2 || !File.Exists(args[0]) || !double.TryParse(args[1], out var fps)
            || !double.IsFinite(fps) || fps < 1 || fps > 240) return 2;
        try {
            Configuration.Settings.General.CurrentFrameRate = fps;
            Configuration.Settings.General.DefaultFrameRate = fps;
            Decode(args[0], Path.GetExtension(args[0]).ToLowerInvariant(), fps);
            if (tracks.Count == 0) return 3;
            JsonSerializer.Serialize(Console.OpenStandardOutput(), tracks);
            return 0;
        } catch (Exception e) { Console.Error.WriteLine(e.GetType().Name); return 4; }
    }
}
