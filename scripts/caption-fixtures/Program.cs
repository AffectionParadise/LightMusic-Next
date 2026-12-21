// Offline test utility, separate from the packaged reader. Each writer gets a new timeline.
using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Nikse.SubtitleEdit.Core.Common;
using Nikse.SubtitleEdit.Core.SubtitleFormats;

Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
CultureInfo.CurrentCulture = CultureInfo.InvariantCulture;
Configuration.Settings.General.DefaultFrameRate = 25;
Configuration.Settings.General.CurrentFrameRate = 25;
var root = Directory.CreateDirectory(".scratch/runs/format-corpus").FullName;
Directory.SetCurrentDirectory(root);
var written = new List<object>();
var missing = new List<string>();
var formats = SubtitleFormat.AllSubtitleFormats.Concat(SubtitleFormat.GetTextOtherFormats())
    .DistinctBy(x=>x.GetType().Name).OrderBy(x=>x.GetType().Name);
foreach (var format in formats) {
    var name = format.GetType().Name;
    try {
        var ext = format.Extension.ToLowerInvariant();
        if (!Regex.IsMatch(ext, @"^\.[a-z0-9_-]{1,16}$")) {missing.Add(name); continue;}
        var sub = new Subtitle();
        for(int i=0;i<5;i++)
            sub.Paragraphs.Add(new Paragraph("Line " + (i+1) + " Orange", (double)(2000+4000*i), (double)(4500+4000*i)){ Number=i+1 });
        format.BatchMode = true;
        var raw = format.ToText(sub, "LightMusic");
        if (string.IsNullOrEmpty(raw) || !raw.Contains("Orange", StringComparison.OrdinalIgnoreCase) || raw.Length>1000000){
            missing.Add(name);
            continue;
        }
        var file = name + ext;
        File.WriteAllText(file,raw,new UTF8Encoding(false));
        written.Add(new {name,file});
    }catch(Exception){missing.Add(name);}
}
File.WriteAllText("index.json",JsonSerializer.Serialize(new {written,missing}));
Console.WriteLine($"Generated {written.Count} samples, {missing.Count} writers unavailable or not plain text");
// These writers encode text as control words or binary packets. They cannot
// participate in the literal-text filter above. Keep separate fixtures so
// the historical 349-case corpus and its tolerance remain comparable.
Directory.CreateDirectory("broadcast");
Ebu.EbuUiHelper=new FixtureHeader();
foreach (SubtitleFormat format in new SubtitleFormat[]{new Ebu(), new DvbTeletext(), new ScenaristClosedCaptions(),new ScenaristClosedCaptionsDropFrame(),new MacCaption10()}) {
    var sub = new Subtitle();
    sub.Paragraphs.Add(new Paragraph("Sky", 3000d, 6300d){ Number=1 });
    sub.Paragraphs.Add(new Paragraph("Water", 7600d, 9100d){ Number=2 });
    var file = Path.Combine("broadcast", format.GetType().Name+format.Extension.ToLowerInvariant());
    var hz = format is Ebu or DvbTeletext ? 25 : 30000d/1001;
    Configuration.Settings.General.CurrentFrameRate = hz;
    Configuration.Settings.General.DefaultFrameRate = hz;
    format.BatchMode=true;
    if (format is Ebu ebu) ebu.Save(file,sub,true);
    else if (format is DvbTeletext dvb) {
        using var stream=File.Create(file);
        dvb.Save(file,stream,sub,true);
    } else File.WriteAllText(file,format.ToText(sub,"Fixture"),new UTF8Encoding(false));
}

// Exercise binary writers independently of the text writer registry.
Directory.CreateDirectory("binary");
Configuration.Settings.General.CurrentFrameRate = 25;
Configuration.Settings.General.DefaultFrameRate = 25;
var binary = new Subtitle();
binary.Paragraphs.Add(new Paragraph("Sky", 3000d, 6320d){ Number=1 });
binary.Paragraphs.Add(new Paragraph("Water", 7600d, 9120d){ Number=2 });
CaptionsInc.Save("binary/CaptionsInc.cin", binary);
Ultech130.Save("binary/Ultech130.ult", binary);
File.Copy("binary/Ultech130.ult", "binary/Ultech130.uld", true);
new Pac().Save("binary/Pac.pac", binary);
new PacUnicode().Save("binary/PacUnicode.fpc", binary);
new Cavena890().Save("binary/Cavena890.890", binary, true);
using (var stream = File.Create("binary/Ayato.aya"))
    new Ayato().Save("binary/Ayato.aya", stream, binary, true);

sealed class FixtureHeader : Ebu.IEbuUiHelper {
    public void Initialize(Ebu.EbuGeneralSubtitleInformation header, byte justificationCode, string fileName, Subtitle subtitle) {}
    public bool ShowDialogOk()=>true;
    public byte JustificationCode {get;set;}=2;
}
