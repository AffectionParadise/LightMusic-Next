# 字幕格式与扩展名检索表

返回[全球歌词与字幕格式指南](lyrics-subtitle-formats.md)。在本页搜索扩展名、工具名或格式名，点击名称可查看对应实现。

本表从 [Subtitle Edit 注册表](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SubtitleFormat.cs) 的三个入口提取 **407 个解析器条目**，合并重复注册的同一类，按小写去重后涉及 **101 种扩展名**。版本、软件方言和样本识别规则各占一行。这个数量不能用作全球独立标准数量或轻音支持数量。

应用选择器已纳入这里的 101 个后缀。请用[字幕兼容性实测](../parity/caption-compatibility.md)核对正文、起止时间和测试范围，用[使用说明](../architecture/media-implementation.md)查看位图与媒体内嵌轨的支持条件。

第一列按名称排列。第二列先列主后缀，再列实现明确声明的别名。带 ＊ 的主后缀可在上游设置中修改，表中采用该版本默认值。同名后缀需检查内容和配套文件。最后一组单列未知来源样本，便于排查旧档。

数据版本为 [06c822583f58](https://github.com/SubtitleEdit/subtitleedit/commit/06c822583f58ab61fc92a565b898a72301be4d02)。使用干净的同版本源码，执行 `node scripts/index-subtitle-formats.mjs <本地源码目录>` 可复核。只读取格式声明，不执行上游程序。

## 通用注册表中的具名条目（245）

| 名称及来源 | 扩展名 | 解析器 |
| --- | --- | --- |
| [ABC iView](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AbcIViewer.cs) | `.xml` | `AbcIViewer` |
| [Adobe After Effects ft-MarkerExporter](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AdobeAfterEffectsFTME.cs) | `.xml` | `AdobeAfterEffectsFTME` |
| [Adobe Encore](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AdobeEncore.cs) | `.txt` | `AdobeEncore` |
| [Adobe Encore (line/tabs)](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AdobeEncoreLineTabs.cs) | `.txt` | `AdobeEncoreLineTabs` |
| [Adobe Encore (line#/tabs/n)](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AdobeEncoreLineTabNewLine.cs) | `.txt` | `AdobeEncoreLineTabNewLine` |
| [Adobe Encore (tabs)](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AdobeEncoreTabs.cs) | `.txt` | `AdobeEncoreTabs` |
| [Adobe Encore NTSC](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AdobeEncoreWithLineNumbersNtsc.cs) | `.txt` | `AdobeEncoreWithLineNumbersNtsc` |
| [Adobe Encore w. line#](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AdobeEncoreWithLineNumbers.cs) | `.txt` | `AdobeEncoreWithLineNumbers` |
| [Adobe Premiere Markers](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AdobePremiereMarkersCsv.cs) | `.csv` | `AdobePremiereMarkersCsv` |
| [Advanced Sub Station Alpha](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AdvancedSubStationAlpha.cs) | `.ass` | `AdvancedSubStationAlpha` |
| [AQTitle](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AQTitle.cs) | `.aqt` | `AQTitle` |
| [ATS ISS](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/IssXml.cs) | `.ats` | `IssXml` |
| [Audacity labels](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AudacityLabels.cs) | `.txt` | `AudacityLabels` |
| [Avid Caption](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AvidCaption.cs) | `.txt` | `AvidCaption` |
| [Avid Caption Drop Frame](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AvidCaptionDropFrame.cs) | `.txt` | `AvidCaptionDropFrame` |
| [Avid DVD](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AvidDvd.cs) | `.txt` | `AvidDvd` |
| [Avid Loc Markers](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AvidLocationMarkers.cs) | `.txt` | `AvidLocationMarkers` |
| [AWS Transcribe](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AwsTranscribeJson.cs) | `.json` | `AwsTranscribeJson` |
| [Belle Nuit Subtitler](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/BelleNuitSubtitler.cs) | `.stp` | `BelleNuitSubtitler` |
| [Bilibili json](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Bilibili.cs) | `.bcc` | `Bilibili` |
| [Cappella](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Cappella.cs) | `.detx` | `Cappella` |
| [Caption Assistant](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/CaptionAssistant.cs) | `.cac` | `CaptionAssistant` |
| [Captionate](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Captionate.cs) | `.xml` | `Captionate` |
| [Captionate MS](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/CaptionateMs.cs) | `.xml` | `CaptionateMs` |
| [Caraoke Xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/CaraokeXml.cs) | `.crk` | `CaraokeXml` |
| [CCExtractor Timed Transcript](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/CcExtractorTimedTranscript.cs) | `.ttxt` | `CcExtractorTimedTranscript` |
| [Cheetah Caption ASC](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/CheetahCaptionAsc.cs) | `.asc` | `CheetahCaptionAsc` |
| [Csv](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Csv.cs) | `.csv` | `Csv` |
| [Csv DaVinci](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/CsvDaVinci.cs) | `.csv` | `CsvDaVinci` |
| [Csv Excel](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/CsvExcel.cs) | `.csv` | `CsvExcel` |
| [Csv Nuendo](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/CsvNuendo.cs) | `.csv` | `CsvNuendo` |
| [Csv2](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Csv2.cs) | `.csv` | `Csv2` |
| [Csv3](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Csv3.cs) | `.csv` | `Csv3` |
| [Csv4](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Csv4.cs) | `.csv` | `Csv4` |
| [Csv5](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Csv5.cs) | `.csv` | `Csv5` |
| [D-Cinema interop](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DCinemaInterop.cs) | `.xml` | `DCinemaInterop` |
| [D-Cinema SMPTE 2007](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DCinemaSmpte2007.cs) | `.xml` | `DCinemaSmpte2007` |
| [D-Cinema SMPTE 2010](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DCinemaSmpte2010.cs) | `.xml` | `DCinemaSmpte2010` |
| [D-Cinema SMPTE 2014](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DCinemaSmpte2014.cs) | `.xml` | `DCinemaSmpte2014` |
| [DaVinci Resolve Marker EDL](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DaVinciResolveMarkerEdl.cs) | `.edl` | `DaVinciResolveMarkerEdl` |
| [DFXP Basic](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DfxpBasic.cs) | `.dfxp` | `DfxpBasic` |
| [DigiBeta](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DigiBeta.cs) | `.txt` | `DigiBeta` |
| [Drtic](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Drtic.cs) | `.dtc` | `Drtic` |
| [DV Subtitle](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DvSubtitle.cs) | `.dv` | `DvSubtitle` |
| [DVD Junior SPC](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Spc.cs) | `.spc` | `Spc` |
| [DVD Studio Pro](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DvdStudioPro.cs) | `.STL` | `DvdStudioPro` |
| [DVD Studio Pro with one space](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DvdStudioProSpaceOne.cs) | `.STL` | `DvdStudioProSpaceOne` |
| [DVD Studio Pro with one space/semicolon](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DvdStudioProSpaceOneSemicolon.cs) | `.STL` | `DvdStudioProSpaceOneSemicolon` |
| [DVD Studio Pro with space](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DvdStudioProSpace.cs) | `.STL` | `DvdStudioProSpace` |
| [DVD Subtitle System](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DvdSubtitleSystem.cs) | `.txt` | `DvdSubtitleSystem` |
| [DVDSubtitle](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DvdSubtitle.cs) | `.sub` | `DvdSubtitle` |
| [EBU-TT](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/EbuTt.cs) | `.xml`、`.ttml`、`.dfxp` | `EbuTt` |
| [EBU-TT-D](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/EbuTtD.cs) | `.xml`、`.ttml`、`.dfxp` | `EbuTtD` |
| [Edius 4 Frames](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Edius4Frames.cs) | `.xml` | `Edius4Frames` |
| [Edius 4 Ms](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Edius4Ms.cs) | `.xml` | `Edius4Ms` |
| [Edius Marker List 2 Frames](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/EdiusMarkerList2Frames.cs) | `.csv` | `EdiusMarkerList2Frames` |
| [Edius Marker List 2 Ms](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/EdiusMarkerList2Ms.cs) | `.csv` | `EdiusMarkerList2Ms` |
| [Edius Marker List 3 Frames](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/EdiusMarkerList3Frames.cs) | `.csv` | `EdiusMarkerList3Frames` |
| [Edius Marker List 3 Ms](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/EdiusMarkerList3Ms.cs) | `.csv` | `EdiusMarkerList3Ms` |
| [EDL](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Edl.cs) | `.edl` | `Edl` |
| [EEG 708](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Eeg708.cs) | `.xml` | `Eeg708` |
| [ELR Studio print](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/ElrPrint.cs) | `.txt` | `ElrPrint` |
| [ESUB-XF](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/ESubXf.cs) | `.xml` | `ESubXf` |
| [EZT XML](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/EZTSubtitlesProject.cs) | `.eztxml` | `EZTSubtitlesProject` |
| [F4 Rich Text Format](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/F4Rtf.cs) | `.rtf` | `F4Rtf` |
| [F4 Text](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/F4Text.cs) | `.txt` | `F4Text` |
| [F4 Xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/F4Xml.cs) | `.xml` | `F4Xml` |
| [FAB Subtitler](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FabSubtitler.cs) | `.txt` | `FabSubtitler` |
| [FFmpeg metadata chapters](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FfmpegMetadataChapters.cs) | `.ffmeta`、`.txt`、`.ini` | `FfmpegMetadataChapters` |
| [Film Edit xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FilmEditXml.cs) | `.xml` | `FilmEditXml` |
| [Final Cut Pro Test Xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProTextXml.cs) | `.xml` | `FinalCutProTestXml` |
| [Final Cut Pro Test2 Xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProTest2Xml.cs) | `.xml` | `FinalCutProTest2Xml` |
| [Final Cut Pro X Chapter Marker](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXCM.cs) | `.fcpxml` | `FinalCutProXCM` |
| [Final Cut Pro X Xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXXml.cs) | `.fcpxml` | `FinalCutProXXml` |
| [Final Cut Pro Xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml.cs) | `.xml` | `FinalCutProXml` |
| [Final Cut Pro Xml 1.3](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml13.cs) | `.fcpxml` | `FinalCutProXml13` |
| [Final Cut Pro Xml 1.4](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml14.cs) | `.fcpxml` | `FinalCutProXml14` |
| [Final Cut Pro Xml 1.4 Text](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml14Text.cs) | `.fcpxml` | `FinalCutProXml14Text` |
| [Final Cut Pro Xml 1.5](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml15.cs) | `.fcpxml` | `FinalCutProXml15` |
| [Final Cut Pro Xml 1.6](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml16.cs) | `.fcpxml` | `FinalCutProXml16` |
| [Final Cut Pro Xml 1.7](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml17.cs) | `.fcpxml` | `FinalCutProXml17` |
| [Final Cut Pro Xml 1.8](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml18.cs) | `.fcpxml` | `FinalCutProXml18` |
| [Final Cut Pro Xml 1.9](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml19.cs) | `.fcpxml` | `FinalCutProXml19` |
| [Final Cut Pro Xml 1.10](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml110.cs) | `.fcpxml` | `FinalCutProXml110` |
| [Final Cut Pro Xml 1.11](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml111.cs) | `.fcpxml` | `FinalCutProXml111` |
| [Final Cut Pro Xml 1.12](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml112.cs) | `.fcpxml` | `FinalCutProXml112` |
| [Final Cut Pro Xml 1.13](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml113.cs) | `.fcpxml` | `FinalCutProXml113` |
| [Final Cut Pro Xml 1.14](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml114.cs) | `.fcpxml` | `FinalCutProXml114` |
| [Final Cut Pro Xml Captions](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXmlCaptions.cs) | `.fcpxml` | `FinalCutProXmlCaptions` |
| [Final Cut Pro Xml Name](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXmlName.cs) | `.fcpxml` | `FinalCutProXmlName` |
| [Final Cut Xml Gap](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXmlGap.cs) | `.fcpxml` | `FinalCutProXmlGap` |
| [Flash Xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FlashXml.cs) | `.xml` | `FlashXml` |
| [FLVCoreCuePoints](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FLVCoreCuePoints.cs) | `.xml` | `FLVCoreCuePoints` |
| [Footage](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Footage.cs) | `.txt` | `Footage` |
| [Google Play json](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/GooglePlayJson.cs) | `.json` | `GooglePlayJson` |
| [GPAC TTXT](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/GpacTtxt.cs) | `.ttxt` | `GpacTtxt` |
| [Gremots json](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Gremots.cs) | `.gst` | `Gremots` |
| [Grid 608](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Grid608.cs) | `.g608` | `Grid608` |
| [HoliStar Json](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/HollyStarJson.cs) | `.json` | `HollyStarJson` |
| [Image Logic Autocaption](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/ImageLogicAutocaption.cs) | `.rtf` | `ImageLogicAutocaption` |
| [InqScribe 1.1](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/InqScribe.cs) | `.inqscr` | `InqScribe` |
| [iTunes Timed Text](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/ItunesTimedText.cs) | `.itt` | `ItunesTimedText` |
| [JACOsub](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JacoSub.cs) | `.jss` | `JacoSub` |
| [JSON](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Json.cs) | `.json` | `Json` |
| [JSON Aeneas](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonAeneas.cs) | `.json` | `JsonAeneas` |
| [JSON TED](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonTed.cs) | `.json` | `JsonTed` |
| [JSON Type 2](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType2.cs) | `.json` | `JsonType2` |
| [JSON Type 3](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType3.cs) | `.json` | `JsonType3` |
| [JSON Type 4](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType4.cs) | `.json` | `JsonType4` |
| [JSON Type 5](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType5.cs) | `.json` | `JsonType5` |
| [JSON Type 6](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType6.cs) | `.json` | `JsonType6` |
| [JSON Type 7](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType7.cs) | `.json` | `JsonType7` |
| [JSON Type 8](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType8.cs) | `.json` | `JsonType8` |
| [JSON Type 8b](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType8b.cs) | `.json` | `JsonType8b` |
| [JSON Type 9](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType9.cs) | `.json` | `JsonType9` |
| [JSON Type 10](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType10.cs) | `.json` | `JsonType10` |
| [JSON Type 11](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType11.cs) | `.json` | `JsonType11` |
| [JSON Type 12](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType12.cs) | `.json` | `JsonType12` |
| [JSON Type 13](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType13.cs) | `.json` | `JsonType13` |
| [JSON Type 14](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType14.cs) | `.json` | `JsonType14` |
| [JSON Type 15](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType15.cs) | `.json` | `JsonType15` |
| [JSON Type 16](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType16.cs) | `.json` | `JsonType16` |
| [JSON Type 17](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType17.cs) | `.json` | `JsonType17` |
| [JSON Type 18](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType18.cs) | `.json` | `JsonType18` |
| [JSON Type 19](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType19.cs) | `.json` | `JsonType19` |
| [JSON Type 20](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType20.cs) | `.json` | `JsonType20` |
| [JSON Type 21](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType21.cs) | `.json` | `JsonType21` |
| [JSON Type 22](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType22.cs) | `.json` | `JsonType22` |
| [JSON Type 23](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType23.cs) | `.json` | `JsonType23` |
| [JSON Type 24](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType24.cs) | `.json` | `JsonType24` |
| [Kanopy Html](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/KanopyHtml.cs) | `.html` | `KanopyHtml` |
| [Lambda Cap](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/LambdaCap.cs) | `.cap` | `LambdaCap` |
| [LRC Lyrics](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Lrc.cs) | `.lrc` | `Lrc` |
| [LRC Lyrics ms](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Lrc3DigitsMs.cs) | `.lrc` | `Lrc3DigitsMs` |
| [LRC Lyrics, no end time](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/LrcNoEndTime.cs) | `.lrc` | `LrcNoEndTime` |
| [MacCaption 1.0](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/MacCaption10.cs) | `.mcc` | `MacCaption10` |
| [MacSub](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/MacSub.cs) | `.txt` | `MacSub` |
| [Magic Video Titler](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/MagicVideoTitler.cs) | `.mvt` | `MagicVideoTitler` |
| [Matroska chapters](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/MatroskaChaptersXml.cs) | `.xml` | `MatroskaChaptersXml` |
| [MediaTransData](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/MediaTransData.cs) | `.imtpro` | `MediaTransData` |
| [MicroDVD](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/MicroDvd.cs) | `.sub` | `MicroDvd` |
| [Midway Inscriber CG-X](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/MidwayInscriberCGX.cs) | `.txt` | `MidwayInscriberCGX` |
| [MPlayer2](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/MPlayer2.cs) | `.txt`＊ | `MPlayer2` |
| [MS Office Workbook](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/MsOfficeWorkbook.cs) | `.xml` | `MsOfficeWorkbook` |
| [NCI Timed Roll Up Captions](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/NciTimedRollUpCaptions.cs) | `.flc` | `NciTimedRollUpCaptions` |
| [Netflix IMSC 1.1 Japanese](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/NetflixImsc11Japanese.cs) | `.xml` | `NetflixImsc11Japanese` |
| [Netflix Timed Text](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/NetflixTimedText.cs) | `.dfxp` | `NetflixTimedText` |
| [Ninsight Xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/NinsightXml.cs) | `.xml` | `NinsightXml` |
| [nVivo transcript](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/NVivoTranscript.cs) | `.txt` | `NVivoTranscript` |
| [OGM Chapters](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/OgmChapters.cs) | `.txt` | `OgmChapters` |
| [OpenDVT](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/OpenDvt.cs) | `.xml` | `OpenDvt` |
| [Oresme](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Oresme.cs) | `.txt` | `Oresme` |
| [Oresme Docx document](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/OresmeDocXDocument.cs) | `.xml` | `OresmeDocXDocument` |
| [Otter AI transcription](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/OtterAi.cs) | `.txt` | `OtterAi` |
| [PE2](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Pe2.cs) | `.txt` | `Pe2` |
| [Phoenix Subtitle](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/PhoenixSubtitle.cs) | `.pjs` | `PhoenixSubtitle` |
| [Pinnacle Impression](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/PinnacleImpression.cs) | `.txt` | `PinnacleImpression` |
| [PList Caption xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/PListCaption.cs) | `.caption` | `PListCaption` |
| [PodcastIndexer](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/PodcastIndexer.cs) | `.json` | `PodcastIndexer` |
| [Projection Subtitle List](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/ProjectionSubtitleList.cs) | `.psl` | `ProjectionSubtitleList` |
| [QubeMasterPro Import](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/QubeMasterImport.cs) | `.txt` | `QubeMasterImport` |
| [QuickTime text](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/QuickTimeText.cs) | `.txt` | `QuickTimeText` |
| [RealTime](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/RealTime.cs) | `.rt` | `RealTime` |
| [Rhozet Harmonic](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/RhozetHarmonic.cs) | `.xml` | `RhozetHarmonic` |
| [RTF 1](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Rtf1.cs) | `.rtf` | `Rtf1` |
| [RTF 2](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Rtf2.cs) | `.rtf` | `Rtf2` |
| [RX marker](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/RxMarker.cs) | `.txt` | `RxMarker` |
| [SAMI](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Sami.cs) | `.smi` | `Sami` |
| [SAMI AVDicPlayer](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SamiAvDicPlayer.cs) | `.smi` | `SamiAvDicPlayer` |
| [SAMI modern](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SamiModern.cs) | `.smi` | `SamiModern` |
| [SAMI YouTube](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SamiYouTube.cs) | `.smi` | `SamiYouTube` |
| [Scenarist](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Scenarist.cs) | `.txt` | `Scenarist` |
| [Scenarist Closed Captions](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/ScenaristClosedCaptions.cs) | `.scc` | `ScenaristClosedCaptions` |
| [Scenarist Closed Captions Drop Frame](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/ScenaristClosedCaptionsDropFrame.cs) | `.scc` | `ScenaristClosedCaptionsDropFrame` |
| [Smart Titler](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SmartTitler.cs) | `.tek` | `SmartTitler` |
| [SMIL Timesheet](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SmilTimesheetData.cs) | `.html` | `SmilTimesheetData` |
| [SMPTE-TT 2052](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SmpteTt2052.cs) | `.xml` | `SmpteTt2052` |
| [SoftNi colon sub](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SoftNicolonSub.cs) | `.sub` | `SoftNicolonSub` |
| [SoftNi sub](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SoftNiSub.cs) | `.sub` | `SoftNiSub` |
| [Sonic DVD Producer](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SonicDvdProducer.cs) | `.txt` | `SonicDvdProducer` |
| [Sony DVDArchitect](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SonyDVDArchitect.cs) | `.sub` | `SonyDVDArchitect` |
| [Sony DVDArchitect Explicit duration](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SonyDVDArchitectExplicitDuration.cs) | `.sub` | `SonyDVDArchitectExplicitDuration` |
| [Sony DVDArchitect line/dur/length](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SonyDVDArchitectLineDurationLength.cs) | `.txt` | `SonyDVDArchitectLineDurationLength` |
| [Sony DVDArchitect line/duration](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SonyDVDArchitectLineAndDuration.cs) | `.txt` | `SonyDVDArchitectLineAndDuration` |
| [Sony DVDArchitect Tabs](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SonyDVDArchitectTabs.cs) | `.sub` | `SonyDVDArchitectTabs` |
| [Sony DVDArchitect w. line#](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SonyDVDArchitectWithLineNumbers.cs) | `.sub` | `SonyDVDArchitectWithLineNumbers` |
| [Speechmatics](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Speechmatics.cs) | `.txt` | `Speechmatics` |
| [Spruce Subtitle File](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Spruce.cs) | `.stl` | `Spruce` |
| [Spruce Subtitle With Space](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SpruceWithSpace.cs) | `.stl` | `SpruceWithSpace` |
| [Structured titles](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/StructuredTitles.cs) | `.txt` | `StructuredTitles` |
| [Sub Station Alpha](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SubStationAlpha.cs) | `.ssa` | `SubStationAlpha` |
| [SubRip](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SubRip.cs) | `.srt`、`.wsrt` | `SubRip` |
| [Subtitle Editor Project](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SubtitleEditorProject.cs) | `.xml` | `SubtitleEditorProject` |
| [SubUrbia](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SubUrbia.cs) | `.json` | `SubUrbia` |
| [SubViewer 1.0](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SubViewer10.cs) | `.sub` | `SubViewer10` |
| [SubViewer 2.0](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SubViewer20.cs) | `.sub` | `SubViewer20` |
| [Swift Interchange File V2](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SwiftInterchange2.cs) | `.sif` | `SwiftInterchange2` |
| [Swift text](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SwiftText.cs) | `.txt` | `SwiftText` |
| [Swift text line#](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SwiftTextLineNumber.cs) | `.txt` | `SwiftTextLineNumber` |
| [Swift text line# +dur](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SwiftTextLineNOAndDur.cs) | `.txt` | `SwiftTextLineNOAndDur` |
| [Timed Text 1.0](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimedText10.cs) | `.xml`＊、`.itt`、`.dfxp`、`.ttml` | `TimedText10` |
| [Timed Text draft 2006-04](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimedText200604.cs) | `.xml` | `TimedText200604` |
| [Timed Text draft 2006-04 CDATA](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimedText200604CData.cs) | `.xml` | `TimedText200604CData` |
| [Timed Text draft 2006-04 Ooyala](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimedText200604Ooyala.cs) | `.dfxp` | `TimedText200604Ooyala` |
| [Timed Text draft 2006-10](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimedText.cs) | `.xml`、`.tt` | `TimedText` |
| [Timed Text IMSC 1.1](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimedTextImsc11.cs) | `.xml`＊ | `TimedTextImsc11` |
| [Timed Text IMSC Rosetta](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimedTextImscRosetta.cs) | `.imscr`、`.xml` | `TimedTextImscRosetta` |
| [Timed Text No Namespace](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimedTextNoNs.cs) | `.xml`＊ | `TimedTextNoNs` |
| [TitleExchange Pro](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TitleExchangePro.cs) | `.txt` | `TitleExchangePro` |
| [Titra](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Titra.cs) | `.txt` | `Titra` |
| [Tmpeg Encoder Text](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TmpegEncText.cs) | `.subtitle` | `TmpegEncText` |
| [TMPGEnc AW5](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TmpegEncAW5.cs) | `.xsubtitle` | `TmpegEncAW5` |
| [TMPGEnc VME](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TmpegEncXml.cs) | `.xsubtitle` | `TmpegEncXml` |
| [TMPlayer](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TMPlayer.cs) | `.txt` | `TMPlayer` |
| [Transcriber Xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TranscriberXml.cs) | `.trs` | `TranscriberXml` |
| [Translation Memory xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Tmx14.cs) | `.tmx` | `Tmx14` |
| [Tsv1](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Tsv1.cs) | `.tsv` | `Tsv1` |
| [Tsv2](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Tsv2.cs) | `.tsv` | `Tsv2` |
| [TurboTitler](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TurboTitler.cs) | `.tts` | `TurboTitler` |
| [TwentyThree json](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TwentyThreeJson.cs) | `.json` | `TwentyThreeJson` |
| [TwentyThree json embed](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TwentyThreeJsonEmbed.cs) | `.json` | `TwentyThreeJsonEmbed` |
| [TwentyThree json embed srt](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TwentyThreeJsonEmbedWebSrt.cs) | `.json` | `TwentyThreeJsonEmbedWebSrt` |
| [Ulead subtitle format](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UleadSubtitleFormat.cs) | `.txt` | `UleadSubtitleFormat` |
| [Universal Subtitle Format](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UniversalSubtitleFormat.cs) | `.usf` | `UniversalSubtitleFormat` |
| [UT Subtitle xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UTSubtitleXml.cs) | `.xml` | `UTSubtitleXml` |
| [UTX](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Utx.cs) | `.utx` | `Utx` |
| [UTX (frames)](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UtxFrames.cs) | `.utx` | `UtxFrames` |
| [Video Indexer Transcript](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/VideoIndexerJson.cs) | `.json` | `VideoIndexerJson` |
| [Vocapia Split](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/VocapiaSplit.cs) | `.xml` | `VocapiaSplit` |
| [WebVTT](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/WebVTT.cs) | `.vtt`、`.webvtt` | `WebVTT` |
| [WebVTT File with#](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/WebVTTFileWithLineNumber.cs) | `.vtt` | `WebVTTFileWithLineNumber` |
| [Whisper Raw](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/WhisperRaw.cs) | `.txt` | `WhisperRaw` |
| [Whisper Raw 2](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/WhisperRaw2.cs) | `.txt` | `WhisperRaw2` |
| [Wistia json](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/WistiaJson.cs) | `.json` | `WistiaJson` |
| [XIF](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Xif.cs) | `.xif` | `Xif` |
| [Xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimeXml.cs) | `.xml` | `TimeXml` |
| [Xml 2](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimeXml2.cs) | `.xml` | `TimeXml2` |
| [XMP](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Xmp.cs) | `.xmp` | `Xmp` |
| [YouTube Annotations](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/YouTubeAnnotations.cs) | `.xml` | `YouTubeAnnotations` |
| [YouTube chapters](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/YouTubeChapters.cs) | `.txt` | `YouTubeChapters` |
| [YouTube sbv](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/YouTubeSbv.cs) | `.sbv` | `YouTubeSbv` |
| [YouTube timed text srv3](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/YouTubeTimedText.cs) | `.ytt`、`.srv3`、`.xml` | `YouTubeTimedText` |
| [YouTube Transcript](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/YouTubeTranscript.cs) | `.txt` | `YouTubeTranscript` |
| [YouTube Transcript one line](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/YouTubeTranscriptOneLine.cs) | `.txt` | `YouTubeTranscriptOneLine` |
| [Zero G](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/ZeroG.cs) | `.zeg` | `ZeroG` |

## 二进制格式注册表（28）

| 名称及来源 | 扩展名 | 解析器 |
| --- | --- | --- |
| [Avid STL](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AvidStl.cs) | `.stl` | `AvidStl` |
| [Ayato](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Ayato.cs) | `.aya` | `Ayato` |
| [CANVASs SSTG1](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/CanvassSstg1.cs) | `.sdb` | `CanvassSstg1` |
| [CapMaker Plus](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/CapMakerPlus.cs) | `.cap` | `CapMakerPlus` |
| [Caption Inc](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/CaptionsInc.cs) | `.cin` | `CaptionsInc` |
| [Cavena 890](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Cavena890.cs) | `.890` | `Cavena890` |
| [Cheetah Caption](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/CheetahCaption.cs) | `.cap` | `CheetahCaption` |
| [Cheetah Caption Old](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/CheetahCaptionOld.cs) | `.cap` | `CheetahCaptionOld` |
| [CHK](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Chk.cs) | `.chk` | `Chk` |
| [CMAF Text](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Cmaft.cs) | `.cmft` | `Cmaft` |
| [DVB Teletext](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DvbTeletext.cs) | `.dvbttx` | `DvbTeletext` |
| [EBU STL](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Ebu.cs) | `.stl` | `Ebu` |
| [ELRStudio Closed Caption](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/ELRStudioClosedCaption.cs) | `.elr` | `ELRStudioClosedCaption` |
| [EZTitles binary](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/EZTitlesBinary.cs) | `.ezt` | `EZTitlesBinary` |
| [HBO GO](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/IsmtDfxp.cs) | `.ismt` | `IsmtDfxp` |
| [IAI subtitle](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/IaiSub.cs) | `.sub` | `IaiSub` |
| [NCI Caption](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/NciCaption.cs) | `.cap` | `NciCaption` |
| [PAC (Screen Electronics)](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Pac.cs) | `.pac` | `Pac` |
| [PAC Unicode (UniPac)](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/PacUnicode.cs) | `.fpc` | `PacUnicode` |
| [Play Captions FreeEditor](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/PlayCaptionsFreeEditor.cs) | `.tmm` | `PlayCaptionsFreeEditor` |
| [PNS](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Pns.cs) | `.pns` | `Pns` |
| [spt](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Spt.cs) | `.spt` | `Spt` |
| [sptx](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Sptx.cs) | `.sptx` | `Sptx` |
| [Timeline mvt](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimeLineMvt.cs) | `.mvt` | `TimeLineMvt` |
| [TSB4](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TSB4.cs) | `.sub` | `TSB4` |
| [Ultech 1.30 Caption](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Ultech130.cs) | `.ult`、`.uld` | `Ultech130` |
| [Video CD DAT](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/VideoCdDat.cs) | `.dat` | `VideoCdDat` |
| [Wincaps W32](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/WinCaps32.cs) | `.w32` | `WinCaps32` |

## 其他导入与图像交换条目（21）

| 名称及来源 | 扩展名 | 解析器 |
| --- | --- | --- |
| [BDN Xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/BdnXml.cs) | `.xml` | `BdnXml` |
| [CLQTT JSON](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/ClqttJson.cs) | `.clqtt` | `ClqttJson` |
| [Combined xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/CombinedXml.cs) | `.xml` | `CombinedXml` |
| [dl dd span](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DlDd.cs) | `.htm` | `DlDd` |
| [DOST](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Dost.cs) | `.dost` | `Dost` |
| [Final Cut Pro Image](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProImage.cs) | `.xml` | `FinalCutProImage` |
| [FTE](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Fte.cs) | `.fte` | `Fte` |
| [JSON Archtime project](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonArchtime.cs) | `.atpj` | `JsonArchtime` |
| [Karaoke CDG Creator text](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/KaraokeCdgCreatorText.cs) | `.txt` | `KaraokeCdgCreatorText` |
| [NkhCuePoints](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/NkhCuePoints.cs) | `.xml` | `NkhCuePoints` |
| [Rdf1](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Rdf1.cs) | `.xml` | `Rdf1` |
| [SE image HTML index](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SeImageHtmlIndex.cs) | `.html` | `SeImageHtmlIndex` |
| [SPU Image](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SpuImage.cs) | `.xml` | `SpuImage` |
| [TED Caption 2.0](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Ted20.cs) | `.ted` | `Ted20` |
| [Timed Images XML](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimedImagesXml.cs) | `.xml` | `TimedImagesXml` |
| [Timed Text Image](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimedTextImage.cs) | `.xml` | `TimedTextImage` |
| [Timeline ascii](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimeLineAscii.cs) | `.asc` | `TimeLineAscii` |
| [Timeline footage ascii](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimeLineFootageAscii.cs) | `.asc` | `TimeLineFootageAscii` |
| [Transcriptive Json](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TranscriptiveJson.cs) | `.json` | `TranscriptiveJson` |
| [Vid Icelandic](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/VidIcelandic.cs) | `.vid` | `VidIcelandic` |
| [WSB](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Wsb.cs) | `.WSB` | `Wsb` |

## 未定名或仅有样本编号的解析规则（113）

| 名称及来源 | 扩展名 | 解析器 |
| --- | --- | --- |
| [JSON Type Only load 1](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonTypeOnlyLoad1.cs) | `.json` | `JsonTypeOnlyLoad1` |
| [JSON Type Only load 2](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonTypeOnlyLoad2.cs) | `.json` | `JsonTypeOnlyLoad2` |
| [JSON Type Only load 3](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonTypeOnlyLoad3.cs) | `.json` | `JsonTypeOnlyLoad3` |
| [JSON Type Only load 4](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonTypeOnlyLoad4.cs) | `.json` | `JsonTypeOnlyLoad4` |
| [JSON Type Only load 5](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonTypeOnlyLoad5.cs) | `.json` | `JsonTypeOnlyLoad5` |
| [JSON Type Only load 6](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonTypeOnlyLoad6.cs) | `.json` | `JsonTypeOnlyLoad6` |
| [Unknown 1](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle1.cs) | `.txt` | `UnknownSubtitle1` |
| [Unknown 2](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle2.cs) | `.txt` | `UnknownSubtitle2` |
| [Unknown 3](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle3.cs) | `.txt` | `UnknownSubtitle3` |
| [Unknown 4](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle4.cs) | `.sub` | `UnknownSubtitle4` |
| [Unknown 5](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle5.cs) | `.xml` | `UnknownSubtitle5` |
| [Unknown 6](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle6.cs) | `.titl` | `UnknownSubtitle6` |
| [Unknown 7](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle7.cs) | `.txt` | `UnknownSubtitle7` |
| [Unknown 8](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle8.cs) | `.txt` | `UnknownSubtitle8` |
| [Unknown 9](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle9.cs) | `.html` | `UnknownSubtitle9` |
| [Unknown 10](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle10.cs) | `.txt` | `UnknownSubtitle10` |
| [Unknown 11](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle11.cs) | `.sub` | `UnknownSubtitle11` |
| [Unknown 12](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle12.cs) | `.txt` | `UnknownSubtitle12` |
| [Unknown 13](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle13.cs) | `.xml` | `UnknownSubtitle13` |
| [Unknown 14](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle14.cs) | `.xml` | `UnknownSubtitle14` |
| [Unknown 15](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle15.cs) | `.xml` | `UnknownSubtitle15` |
| [Unknown 16](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle16.cs) | `.cip` | `UnknownSubtitle16` |
| [Unknown 17](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle17.cs) | `.txt` | `UnknownSubtitle17` |
| [Unknown 18](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle18.cs) | `.txt` | `UnknownSubtitle18` |
| [Unknown 19](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle19.cs) | `.xml` | `UnknownSubtitle19` |
| [Unknown 20](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle20.cs) | `.C` | `UnknownSubtitle20` |
| [Unknown 21](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle21.cs) | `.rtf` | `UnknownSubtitle21` |
| [Unknown 22](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle22.cs) | `.txt` | `UnknownSubtitle22` |
| [Unknown 23](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle23.cs) | `.rtf` | `UnknownSubtitle23` |
| [Unknown 24](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle24.cs) | `.rtf` | `UnknownSubtitle24` |
| [Unknown 25](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle25.cs) | `.sub` | `UnknownSubtitle25` |
| [Unknown 26](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle26.cs) | `.txt` | `UnknownSubtitle26` |
| [Unknown 27](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle27.cs) | `.txt` | `UnknownSubtitle27` |
| [Unknown 28](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle28.cs) | `.xml` | `UnknownSubtitle28` |
| [Unknown 29](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle29.cs) | `.txt` | `UnknownSubtitle29` |
| [Unknown 30](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle30.cs) | `.asc` | `UnknownSubtitle30` |
| [Unknown 31](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle31.cs) | `.txt` | `UnknownSubtitle31` |
| [Unknown 32](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle32.cs) | `.txt` | `UnknownSubtitle32` |
| [Unknown 33](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle33.cs) | `.txt` | `UnknownSubtitle33` |
| [Unknown 34](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle34.cs) | `.txt` | `UnknownSubtitle34` |
| [Unknown 35](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle35.cs) | `.txt` | `UnknownSubtitle35` |
| [Unknown 36](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle36.cs) | `.txt` | `UnknownSubtitle36` |
| [Unknown 37](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle37.cs) | `.rtf` | `UnknownSubtitle37` |
| [Unknown 38](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle38.cs) | `.txt` | `UnknownSubtitle38` |
| [Unknown 39](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle39.cs) | `.rtf` | `UnknownSubtitle39` |
| [Unknown 40](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle40.cs) | `.txt` | `UnknownSubtitle40` |
| [Unknown 41](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle41.cs) | `.txt` | `UnknownSubtitle41` |
| [Unknown 42](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle42.cs) | `.txt` | `UnknownSubtitle42` |
| [Unknown 43](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle43.cs) | `.xml` | `UnknownSubtitle43` |
| [Unknown 44](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle44.cs) | `.txt` | `UnknownSubtitle44` |
| [Unknown 45](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle45.cs) | `.rtf` | `UnknownSubtitle45` |
| [Unknown 46](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle46.cs) | `.pst` | `UnknownSubtitle46` |
| [Unknown 47](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle47.cs) | `.txt` | `UnknownSubtitle47` |
| [Unknown 48](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle48.cs) | `.txt` | `UnknownSubtitle48` |
| [Unknown 49](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle49.cs) | `.txt` | `UnknownSubtitle49` |
| [Unknown 50](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle50.cs) | `.txt` | `UnknownSubtitle50` |
| [Unknown 51](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle51.cs) | `.txt` | `UnknownSubtitle51` |
| [Unknown 52](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle52.cs) | `.txt` | `UnknownSubtitle52` |
| [Unknown 53](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle53.cs) | `.txt` | `UnknownSubtitle53` |
| [Unknown 54](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle54.cs) | `.txt` | `UnknownSubtitle54` |
| [Unknown 55](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle55.cs) | `.rtf` | `UnknownSubtitle55` |
| [Unknown 56](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle56.cs) | `.txt` | `UnknownSubtitle56` |
| [Unknown 57](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle57.cs) | `.txt` | `UnknownSubtitle57` |
| [Unknown 58](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle58.cs) | `.rtf` | `UnknownSubtitle58` |
| [Unknown 59](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle59.cs) | `.txt` | `UnknownSubtitle59` |
| [Unknown 60](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle60.cs) | `.txt` | `UnknownSubtitle60` |
| [Unknown 61](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle61.cs) | `.txt` | `UnknownSubtitle61` |
| [Unknown 62](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle62.cs) | `.txt` | `UnknownSubtitle62` |
| [Unknown 63](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle63.cs) | `.txt` | `UnknownSubtitle63` |
| [Unknown 64](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle64.cs) | `.txt` | `UnknownSubtitle64` |
| [Unknown 65](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle65.cs) | `.txt` | `UnknownSubtitle65` |
| [Unknown 66](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle66.cs) | `.txt` | `UnknownSubtitle66` |
| [Unknown 67](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle67.cs) | `.xml` | `UnknownSubtitle67` |
| [Unknown 68](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle68.cs) | `.txt` | `UnknownSubtitle68` |
| [Unknown 69](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle69.cs) | `.txt` | `UnknownSubtitle69` |
| [Unknown 70](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle70.cs) | `.txt` | `UnknownSubtitle70` |
| [Unknown 71](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle71.cs) | `.txt` | `UnknownSubtitle71` |
| [Unknown 72](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle72.cs) | `.txt` | `UnknownSubtitle72` |
| [Unknown 73](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle73.cs) | `.txt` | `UnknownSubtitle73` |
| [Unknown 74](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle74.cs) | `.txt` | `UnknownSubtitle74` |
| [Unknown 75](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle75.cs) | `.txt` | `UnknownSubtitle75` |
| [Unknown 76](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle76.cs) | `.xml` | `UnknownSubtitle76` |
| [Unknown 77](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle77.cs) | `.txt` | `UnknownSubtitle77` |
| [Unknown 78](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle78.cs) | `.xml` | `UnknownSubtitle78` |
| [Unknown 79](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle79.cs) | `.txt` | `UnknownSubtitle79` |
| [Unknown 80](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle80.cs) | `.txt` | `UnknownSubtitle80` |
| [Unknown 81](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle81.cs) | `.txt` | `UnknownSubtitle81` |
| [Unknown 83](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle83.cs) | `.rtf` | `UnknownSubtitle83` |
| [Unknown 84](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle84.cs) | `.txt` | `UnknownSubtitle84` |
| [Unknown 85](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle85.cs) | `.txt` | `UnknownSubtitle85` |
| [Unknown 86](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle86.cs) | `.txt` | `UnknownSubtitle86` |
| [Unknown 87](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle87.cs) | `.txt` | `UnknownSubtitle87` |
| [Unknown 88](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle88.cs) | `.txt` | `UnknownSubtitle88` |
| [Unknown 89](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle89.cs) | `.txt` | `UnknownSubtitle89` |
| [Unknown 90](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle90.cs) | `.ctm` | `UnknownSubtitle90` |
| [Unknown 91](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle91.cs) | `.xml` | `UnknownSubtitle91` |
| [Unknown 92](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle92.cs) | `.xml` | `UnknownSubtitle92` |
| [Unknown 93](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle93.cs) | `.txt` | `UnknownSubtitle93` |
| [Unknown 94](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle94.cs) | `.txt` | `UnknownSubtitle94` |
| [Unknown 95](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle95.cs) | `.txt` | `UnknownSubtitle95` |
| [Unknown 96](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle96.cs) | `.txt` | `UnknownSubtitle96` |
| [Unknown 97](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle97.cs) | `.txt` | `UnknownSubtitle97` |
| [Unknown 98](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle98.cs) | `.rtf` | `UnknownSubtitle98` |
| [Unknown 99](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle99.cs) | `.rtf` | `UnknownSubtitle99` |
| [Unknown 100](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle100.cs) | `.vid` | `UnknownSubtitle100` |
| [Unknown 101](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle101.cs) | `.rtf` | `UnknownSubtitle101` |
| [Unknown 102](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle102.cs) | `.txt` | `UnknownSubtitle102` |
| [Unknown 103](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle103.cs) | `.txt` | `UnknownSubtitle103` |
| [Unknown 104](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle104.cs) | `.txt` | `UnknownSubtitle104` |
| [Unknown 105](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle105.cs) | `.html` | `UnknownSubtitle105` |
| [Unknown 106](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle106.cs) | `.txt` | `UnknownSubtitle106` |
| [Unknown 107](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle107.cs) | `.txt` | `UnknownSubtitle107` |
| [Unknown 108](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UnknownSubtitle108.cs) | `.txt` | `UnknownSubtitle108` |
