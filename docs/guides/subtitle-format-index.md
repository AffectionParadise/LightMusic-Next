# 字幕格式与扩展名检索表

返回[全球歌词与字幕格式指南](lyrics-subtitle-formats.md)。本页可搜索全部扩展名。通用格式按名称列在下方，二进制格式、图像交换和未定名规则见[补充检索表](subtitle-format-index-special.md)。

本表从 [Subtitle Edit 注册表](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SubtitleFormat.cs) 的三个入口提取 **407 个解析器条目**，合并重复注册的同一类，按小写去重后涉及 **101 种扩展名**。版本、软件方言和样本识别规则各占一行。这个数量不能用作全球独立标准数量或轻音支持数量。

应用选择器已纳入这里列出的后缀。请用[字幕兼容性实测](../parity/caption-compatibility.md)核对正文、起止时间和测试范围，用[使用说明](../architecture/media-implementation.md)查看位图与媒体内嵌轨的支持条件。

每项依次列出主后缀及别名、格式名称和解析器类名。按名称排列，带 ＊ 的主后缀可在上游设置中修改，此处采用该版本默认值。同名后缀需检查内容和配套文件。最后一组单列未知来源样本，便于排查旧档。

数据版本为 [06c822583f58](https://github.com/SubtitleEdit/subtitleedit/commit/06c822583f58ab61fc92a565b898a72301be4d02)。使用干净的同版本源码，执行 `node scripts/index-subtitle-formats.mjs <本地源码目录>` 可复核。只读取格式声明，不执行上游程序。

## 通用注册表中的具名条目（245）

- `.xml` [ABC iView](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AbcIViewer.cs) `AbcIViewer`
- `.xml` [Adobe After Effects ft-MarkerExporter](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AdobeAfterEffectsFTME.cs) `AdobeAfterEffectsFTME`
- `.txt` [Adobe Encore](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AdobeEncore.cs) `AdobeEncore`
- `.txt` [Adobe Encore (line/tabs)](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AdobeEncoreLineTabs.cs) `AdobeEncoreLineTabs`
- `.txt` [Adobe Encore (line#/tabs/n)](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AdobeEncoreLineTabNewLine.cs) `AdobeEncoreLineTabNewLine`
- `.txt` [Adobe Encore (tabs)](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AdobeEncoreTabs.cs) `AdobeEncoreTabs`
- `.txt` [Adobe Encore NTSC](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AdobeEncoreWithLineNumbersNtsc.cs) `AdobeEncoreWithLineNumbersNtsc`
- `.txt` [Adobe Encore w. line#](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AdobeEncoreWithLineNumbers.cs) `AdobeEncoreWithLineNumbers`
- `.csv` [Adobe Premiere Markers](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AdobePremiereMarkersCsv.cs) `AdobePremiereMarkersCsv`
- `.ass` [Advanced Sub Station Alpha](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AdvancedSubStationAlpha.cs) `AdvancedSubStationAlpha`
- `.aqt` [AQTitle](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AQTitle.cs) `AQTitle`
- `.ats` [ATS ISS](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/IssXml.cs) `IssXml`
- `.txt` [Audacity labels](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AudacityLabels.cs) `AudacityLabels`
- `.txt` [Avid Caption](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AvidCaption.cs) `AvidCaption`
- `.txt` [Avid Caption Drop Frame](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AvidCaptionDropFrame.cs) `AvidCaptionDropFrame`
- `.txt` [Avid DVD](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AvidDvd.cs) `AvidDvd`
- `.txt` [Avid Loc Markers](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AvidLocationMarkers.cs) `AvidLocationMarkers`
- `.json` [AWS Transcribe](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/AwsTranscribeJson.cs) `AwsTranscribeJson`
- `.stp` [Belle Nuit Subtitler](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/BelleNuitSubtitler.cs) `BelleNuitSubtitler`
- `.bcc` [Bilibili json](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Bilibili.cs) `Bilibili`
- `.detx` [Cappella](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Cappella.cs) `Cappella`
- `.cac` [Caption Assistant](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/CaptionAssistant.cs) `CaptionAssistant`
- `.xml` [Captionate](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Captionate.cs) `Captionate`
- `.xml` [Captionate MS](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/CaptionateMs.cs) `CaptionateMs`
- `.crk` [Caraoke Xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/CaraokeXml.cs) `CaraokeXml`
- `.ttxt` [CCExtractor Timed Transcript](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/CcExtractorTimedTranscript.cs) `CcExtractorTimedTranscript`
- `.asc` [Cheetah Caption ASC](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/CheetahCaptionAsc.cs) `CheetahCaptionAsc`
- `.csv` [Csv](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Csv.cs) `Csv`
- `.csv` [Csv DaVinci](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/CsvDaVinci.cs) `CsvDaVinci`
- `.csv` [Csv Excel](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/CsvExcel.cs) `CsvExcel`
- `.csv` [Csv Nuendo](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/CsvNuendo.cs) `CsvNuendo`
- `.csv` [Csv2](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Csv2.cs) `Csv2`
- `.csv` [Csv3](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Csv3.cs) `Csv3`
- `.csv` [Csv4](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Csv4.cs) `Csv4`
- `.csv` [Csv5](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Csv5.cs) `Csv5`
- `.xml` [D-Cinema interop](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DCinemaInterop.cs) `DCinemaInterop`
- `.xml` [D-Cinema SMPTE 2007](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DCinemaSmpte2007.cs) `DCinemaSmpte2007`
- `.xml` [D-Cinema SMPTE 2010](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DCinemaSmpte2010.cs) `DCinemaSmpte2010`
- `.xml` [D-Cinema SMPTE 2014](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DCinemaSmpte2014.cs) `DCinemaSmpte2014`
- `.edl` [DaVinci Resolve Marker EDL](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DaVinciResolveMarkerEdl.cs) `DaVinciResolveMarkerEdl`
- `.dfxp` [DFXP Basic](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DfxpBasic.cs) `DfxpBasic`
- `.txt` [DigiBeta](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DigiBeta.cs) `DigiBeta`
- `.dtc` [Drtic](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Drtic.cs) `Drtic`
- `.dv` [DV Subtitle](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DvSubtitle.cs) `DvSubtitle`
- `.spc` [DVD Junior SPC](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Spc.cs) `Spc`
- `.STL` [DVD Studio Pro](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DvdStudioPro.cs) `DvdStudioPro`
- `.STL` [DVD Studio Pro with one space](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DvdStudioProSpaceOne.cs) `DvdStudioProSpaceOne`
- `.STL` [DVD Studio Pro with one space/semicolon](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DvdStudioProSpaceOneSemicolon.cs) `DvdStudioProSpaceOneSemicolon`
- `.STL` [DVD Studio Pro with space](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DvdStudioProSpace.cs) `DvdStudioProSpace`
- `.txt` [DVD Subtitle System](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DvdSubtitleSystem.cs) `DvdSubtitleSystem`
- `.sub` [DVDSubtitle](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/DvdSubtitle.cs) `DvdSubtitle`
- `.xml`、`.ttml`、`.dfxp` [EBU-TT](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/EbuTt.cs) `EbuTt`
- `.xml`、`.ttml`、`.dfxp` [EBU-TT-D](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/EbuTtD.cs) `EbuTtD`
- `.xml` [Edius 4 Frames](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Edius4Frames.cs) `Edius4Frames`
- `.xml` [Edius 4 Ms](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Edius4Ms.cs) `Edius4Ms`
- `.csv` [Edius Marker List 2 Frames](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/EdiusMarkerList2Frames.cs) `EdiusMarkerList2Frames`
- `.csv` [Edius Marker List 2 Ms](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/EdiusMarkerList2Ms.cs) `EdiusMarkerList2Ms`
- `.csv` [Edius Marker List 3 Frames](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/EdiusMarkerList3Frames.cs) `EdiusMarkerList3Frames`
- `.csv` [Edius Marker List 3 Ms](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/EdiusMarkerList3Ms.cs) `EdiusMarkerList3Ms`
- `.edl` [EDL](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Edl.cs) `Edl`
- `.xml` [EEG 708](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Eeg708.cs) `Eeg708`
- `.txt` [ELR Studio print](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/ElrPrint.cs) `ElrPrint`
- `.xml` [ESUB-XF](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/ESubXf.cs) `ESubXf`
- `.eztxml` [EZT XML](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/EZTSubtitlesProject.cs) `EZTSubtitlesProject`
- `.rtf` [F4 Rich Text Format](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/F4Rtf.cs) `F4Rtf`
- `.txt` [F4 Text](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/F4Text.cs) `F4Text`
- `.xml` [F4 Xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/F4Xml.cs) `F4Xml`
- `.txt` [FAB Subtitler](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FabSubtitler.cs) `FabSubtitler`
- `.ffmeta`、`.txt`、`.ini` [FFmpeg metadata chapters](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FfmpegMetadataChapters.cs) `FfmpegMetadataChapters`
- `.xml` [Film Edit xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FilmEditXml.cs) `FilmEditXml`
- `.xml` [Final Cut Pro Test Xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProTextXml.cs) `FinalCutProTestXml`
- `.xml` [Final Cut Pro Test2 Xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProTest2Xml.cs) `FinalCutProTest2Xml`
- `.fcpxml` [Final Cut Pro X Chapter Marker](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXCM.cs) `FinalCutProXCM`
- `.fcpxml` [Final Cut Pro X Xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXXml.cs) `FinalCutProXXml`
- `.xml` [Final Cut Pro Xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml.cs) `FinalCutProXml`
- `.fcpxml` [Final Cut Pro Xml 1.3](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml13.cs) `FinalCutProXml13`
- `.fcpxml` [Final Cut Pro Xml 1.4](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml14.cs) `FinalCutProXml14`
- `.fcpxml` [Final Cut Pro Xml 1.4 Text](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml14Text.cs) `FinalCutProXml14Text`
- `.fcpxml` [Final Cut Pro Xml 1.5](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml15.cs) `FinalCutProXml15`
- `.fcpxml` [Final Cut Pro Xml 1.6](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml16.cs) `FinalCutProXml16`
- `.fcpxml` [Final Cut Pro Xml 1.7](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml17.cs) `FinalCutProXml17`
- `.fcpxml` [Final Cut Pro Xml 1.8](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml18.cs) `FinalCutProXml18`
- `.fcpxml` [Final Cut Pro Xml 1.9](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml19.cs) `FinalCutProXml19`
- `.fcpxml` [Final Cut Pro Xml 1.10](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml110.cs) `FinalCutProXml110`
- `.fcpxml` [Final Cut Pro Xml 1.11](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml111.cs) `FinalCutProXml111`
- `.fcpxml` [Final Cut Pro Xml 1.12](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml112.cs) `FinalCutProXml112`
- `.fcpxml` [Final Cut Pro Xml 1.13](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml113.cs) `FinalCutProXml113`
- `.fcpxml` [Final Cut Pro Xml 1.14](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXml114.cs) `FinalCutProXml114`
- `.fcpxml` [Final Cut Pro Xml Captions](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXmlCaptions.cs) `FinalCutProXmlCaptions`
- `.fcpxml` [Final Cut Pro Xml Name](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXmlName.cs) `FinalCutProXmlName`
- `.fcpxml` [Final Cut Xml Gap](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FinalCutProXmlGap.cs) `FinalCutProXmlGap`
- `.xml` [Flash Xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FlashXml.cs) `FlashXml`
- `.xml` [FLVCoreCuePoints](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/FLVCoreCuePoints.cs) `FLVCoreCuePoints`
- `.txt` [Footage](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Footage.cs) `Footage`
- `.json` [Google Play json](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/GooglePlayJson.cs) `GooglePlayJson`
- `.ttxt` [GPAC TTXT](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/GpacTtxt.cs) `GpacTtxt`
- `.gst` [Gremots json](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Gremots.cs) `Gremots`
- `.g608` [Grid 608](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Grid608.cs) `Grid608`
- `.json` [HoliStar Json](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/HollyStarJson.cs) `HollyStarJson`
- `.rtf` [Image Logic Autocaption](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/ImageLogicAutocaption.cs) `ImageLogicAutocaption`
- `.inqscr` [InqScribe 1.1](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/InqScribe.cs) `InqScribe`
- `.itt` [iTunes Timed Text](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/ItunesTimedText.cs) `ItunesTimedText`
- `.jss` [JACOsub](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JacoSub.cs) `JacoSub`
- `.json` [JSON](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Json.cs) `Json`
- `.json` [JSON Aeneas](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonAeneas.cs) `JsonAeneas`
- `.json` [JSON TED](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonTed.cs) `JsonTed`
- `.json` [JSON Type 2](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType2.cs) `JsonType2`
- `.json` [JSON Type 3](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType3.cs) `JsonType3`
- `.json` [JSON Type 4](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType4.cs) `JsonType4`
- `.json` [JSON Type 5](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType5.cs) `JsonType5`
- `.json` [JSON Type 6](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType6.cs) `JsonType6`
- `.json` [JSON Type 7](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType7.cs) `JsonType7`
- `.json` [JSON Type 8](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType8.cs) `JsonType8`
- `.json` [JSON Type 8b](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType8b.cs) `JsonType8b`
- `.json` [JSON Type 9](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType9.cs) `JsonType9`
- `.json` [JSON Type 10](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType10.cs) `JsonType10`
- `.json` [JSON Type 11](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType11.cs) `JsonType11`
- `.json` [JSON Type 12](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType12.cs) `JsonType12`
- `.json` [JSON Type 13](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType13.cs) `JsonType13`
- `.json` [JSON Type 14](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType14.cs) `JsonType14`
- `.json` [JSON Type 15](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType15.cs) `JsonType15`
- `.json` [JSON Type 16](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType16.cs) `JsonType16`
- `.json` [JSON Type 17](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType17.cs) `JsonType17`
- `.json` [JSON Type 18](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType18.cs) `JsonType18`
- `.json` [JSON Type 19](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType19.cs) `JsonType19`
- `.json` [JSON Type 20](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType20.cs) `JsonType20`
- `.json` [JSON Type 21](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType21.cs) `JsonType21`
- `.json` [JSON Type 22](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType22.cs) `JsonType22`
- `.json` [JSON Type 23](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType23.cs) `JsonType23`
- `.json` [JSON Type 24](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/JsonType24.cs) `JsonType24`
- `.html` [Kanopy Html](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/KanopyHtml.cs) `KanopyHtml`
- `.cap` [Lambda Cap](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/LambdaCap.cs) `LambdaCap`
- `.lrc` [LRC Lyrics](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Lrc.cs) `Lrc`
- `.lrc` [LRC Lyrics ms](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Lrc3DigitsMs.cs) `Lrc3DigitsMs`
- `.lrc` [LRC Lyrics, no end time](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/LrcNoEndTime.cs) `LrcNoEndTime`
- `.mcc` [MacCaption 1.0](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/MacCaption10.cs) `MacCaption10`
- `.txt` [MacSub](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/MacSub.cs) `MacSub`
- `.mvt` [Magic Video Titler](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/MagicVideoTitler.cs) `MagicVideoTitler`
- `.xml` [Matroska chapters](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/MatroskaChaptersXml.cs) `MatroskaChaptersXml`
- `.imtpro` [MediaTransData](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/MediaTransData.cs) `MediaTransData`
- `.sub` [MicroDVD](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/MicroDvd.cs) `MicroDvd`
- `.txt` [Midway Inscriber CG-X](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/MidwayInscriberCGX.cs) `MidwayInscriberCGX`
- `.txt`＊ [MPlayer2](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/MPlayer2.cs) `MPlayer2`
- `.xml` [MS Office Workbook](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/MsOfficeWorkbook.cs) `MsOfficeWorkbook`
- `.flc` [NCI Timed Roll Up Captions](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/NciTimedRollUpCaptions.cs) `NciTimedRollUpCaptions`
- `.xml` [Netflix IMSC 1.1 Japanese](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/NetflixImsc11Japanese.cs) `NetflixImsc11Japanese`
- `.dfxp` [Netflix Timed Text](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/NetflixTimedText.cs) `NetflixTimedText`
- `.xml` [Ninsight Xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/NinsightXml.cs) `NinsightXml`
- `.txt` [nVivo transcript](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/NVivoTranscript.cs) `NVivoTranscript`
- `.txt` [OGM Chapters](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/OgmChapters.cs) `OgmChapters`
- `.xml` [OpenDVT](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/OpenDvt.cs) `OpenDvt`
- `.txt` [Oresme](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Oresme.cs) `Oresme`
- `.xml` [Oresme Docx document](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/OresmeDocXDocument.cs) `OresmeDocXDocument`
- `.txt` [Otter AI transcription](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/OtterAi.cs) `OtterAi`
- `.txt` [PE2](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/PE2.cs) `Pe2`
- `.pjs` [Phoenix Subtitle](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/PhoenixSubtitle.cs) `PhoenixSubtitle`
- `.txt` [Pinnacle Impression](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/PinnacleImpression.cs) `PinnacleImpression`
- `.caption` [PList Caption xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/PListCaption.cs) `PListCaption`
- `.json` [PodcastIndexer](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/PodcastIndexer.cs) `PodcastIndexer`
- `.psl` [Projection Subtitle List](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/ProjectionSubtitleList.cs) `ProjectionSubtitleList`
- `.txt` [QubeMasterPro Import](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/QubeMasterImport.cs) `QubeMasterImport`
- `.txt` [QuickTime text](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/QuickTimeText.cs) `QuickTimeText`
- `.rt` [RealTime](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/RealTime.cs) `RealTime`
- `.xml` [Rhozet Harmonic](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/RhozetHarmonic.cs) `RhozetHarmonic`
- `.rtf` [RTF 1](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Rtf1.cs) `Rtf1`
- `.rtf` [RTF 2](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Rtf2.cs) `Rtf2`
- `.txt` [RX marker](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/RxMarker.cs) `RxMarker`
- `.smi` [SAMI](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Sami.cs) `Sami`
- `.smi` [SAMI AVDicPlayer](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SamiAvDicPlayer.cs) `SamiAvDicPlayer`
- `.smi` [SAMI modern](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SamiModern.cs) `SamiModern`
- `.smi` [SAMI YouTube](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SamiYouTube.cs) `SamiYouTube`
- `.txt` [Scenarist](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Scenarist.cs) `Scenarist`
- `.scc` [Scenarist Closed Captions](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/ScenaristClosedCaptions.cs) `ScenaristClosedCaptions`
- `.scc` [Scenarist Closed Captions Drop Frame](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/ScenaristClosedCaptionsDropFrame.cs) `ScenaristClosedCaptionsDropFrame`
- `.tek` [Smart Titler](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SmartTitler.cs) `SmartTitler`
- `.html` [SMIL Timesheet](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SmilTimesheetData.cs) `SmilTimesheetData`
- `.xml` [SMPTE-TT 2052](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SmpteTt2052.cs) `SmpteTt2052`
- `.sub` [SoftNi colon sub](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SoftNiColonSub.cs) `SoftNicolonSub`
- `.sub` [SoftNi sub](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SoftNiSub.cs) `SoftNiSub`
- `.txt` [Sonic DVD Producer](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SonicDvdProducer.cs) `SonicDvdProducer`
- `.sub` [Sony DVDArchitect](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SonyDVDArchitect.cs) `SonyDVDArchitect`
- `.sub` [Sony DVDArchitect Explicit duration](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SonyDVDArchitectExplicitDuration.cs) `SonyDVDArchitectExplicitDuration`
- `.txt` [Sony DVDArchitect line/dur/length](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SonyDVDArchitectLineDurationLength.cs) `SonyDVDArchitectLineDurationLength`
- `.txt` [Sony DVDArchitect line/duration](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SonyDVDArchitectLineAndDuration.cs) `SonyDVDArchitectLineAndDuration`
- `.sub` [Sony DVDArchitect Tabs](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SonyDVDArchitectTabs.cs) `SonyDVDArchitectTabs`
- `.sub` [Sony DVDArchitect w. line#](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SonyDVDArchitectWithLineNumbers.cs) `SonyDVDArchitectWithLineNumbers`
- `.txt` [Speechmatics](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Speechmatics.cs) `Speechmatics`
- `.stl` [Spruce Subtitle File](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Spruce.cs) `Spruce`
- `.stl` [Spruce Subtitle With Space](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SpruceWithSpace.cs) `SpruceWithSpace`
- `.txt` [Structured titles](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/StructuredTitles.cs) `StructuredTitles`
- `.ssa` [Sub Station Alpha](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SubStationAlpha.cs) `SubStationAlpha`
- `.srt`、`.wsrt` [SubRip](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SubRip.cs) `SubRip`
- `.xml` [Subtitle Editor Project](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SubtitleEditorProject.cs) `SubtitleEditorProject`
- `.json` [SubUrbia](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SubUrbia.cs) `SubUrbia`
- `.sub` [SubViewer 1.0](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SubViewer10.cs) `SubViewer10`
- `.sub` [SubViewer 2.0](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SubViewer20.cs) `SubViewer20`
- `.sif` [Swift Interchange File V2](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SwiftInterchange2.cs) `SwiftInterchange2`
- `.txt` [Swift text](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SwiftText.cs) `SwiftText`
- `.txt` [Swift text line#](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SwiftTextLineNumber.cs) `SwiftTextLineNumber`
- `.txt` [Swift text line# +dur](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/SwiftTextLineNoAndDur.cs) `SwiftTextLineNOAndDur`
- `.xml`＊、`.itt`、`.dfxp`、`.ttml` [Timed Text 1.0](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimedText10.cs) `TimedText10`
- `.xml` [Timed Text draft 2006-04](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimedText200604.cs) `TimedText200604`
- `.xml` [Timed Text draft 2006-04 CDATA](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimedText200604CData.cs) `TimedText200604CData`
- `.dfxp` [Timed Text draft 2006-04 Ooyala](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimedText200604Ooyala.cs) `TimedText200604Ooyala`
- `.xml`、`.tt` [Timed Text draft 2006-10](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimedText.cs) `TimedText`
- `.xml`＊ [Timed Text IMSC 1.1](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimedTextImsc11.cs) `TimedTextImsc11`
- `.imscr`、`.xml` [Timed Text IMSC Rosetta](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimedTextImscRosetta.cs) `TimedTextImscRosetta`
- `.xml`＊ [Timed Text No Namespace](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimedTextNoNs.cs) `TimedTextNoNs`
- `.txt` [TitleExchange Pro](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TitleExchangePro.cs) `TitleExchangePro`
- `.txt` [Titra](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Titra.cs) `Titra`
- `.subtitle` [Tmpeg Encoder Text](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TmpegEncText.cs) `TmpegEncText`
- `.xsubtitle` [TMPGEnc AW5](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TmpegEncAW5.cs) `TmpegEncAW5`
- `.xsubtitle` [TMPGEnc VME](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TmpegEncXml.cs) `TmpegEncXml`
- `.txt` [TMPlayer](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TMPlayer.cs) `TMPlayer`
- `.trs` [Transcriber Xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TranscriberXml.cs) `TranscriberXml`
- `.tmx` [Translation Memory xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Tmx14.cs) `Tmx14`
- `.tsv` [Tsv1](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Tsv1.cs) `Tsv1`
- `.tsv` [Tsv2](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Tsv2.cs) `Tsv2`
- `.tts` [TurboTitler](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TurboTitler.cs) `TurboTitler`
- `.json` [TwentyThree json](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TwentyThreeJson.cs) `TwentyThreeJson`
- `.json` [TwentyThree json embed](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TwentyThreeJsonEmbed.cs) `TwentyThreeJsonEmbed`
- `.json` [TwentyThree json embed srt](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TwentyThreeJsonEmbedWebSrt.cs) `TwentyThreeJsonEmbedWebSrt`
- `.txt` [Ulead subtitle format](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UleadSubtitleFormat.cs) `UleadSubtitleFormat`
- `.usf` [Universal Subtitle Format](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UniversalSubtitleFormat.cs) `UniversalSubtitleFormat`
- `.xml` [UT Subtitle xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UTSubtitleXml.cs) `UTSubtitleXml`
- `.utx` [UTX](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Utx.cs) `Utx`
- `.utx` [UTX (frames)](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/UtxFrames.cs) `UtxFrames`
- `.json` [Video Indexer Transcript](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/VideoIndexerJson.cs) `VideoIndexerJson`
- `.xml` [Vocapia Split](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/VocapiaSplit.cs) `VocapiaSplit`
- `.vtt`、`.webvtt` [WebVTT](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/WebVTT.cs) `WebVTT`
- `.vtt` [WebVTT File with#](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/WebVTTFileWithLineNumber.cs) `WebVTTFileWithLineNumber`
- `.txt` [Whisper Raw](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/WhisperRaw.cs) `WhisperRaw`
- `.txt` [Whisper Raw 2](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/WhisperRaw2.cs) `WhisperRaw2`
- `.json` [Wistia json](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/WistiaJson.cs) `WistiaJson`
- `.xif` [XIF](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Xif.cs) `Xif`
- `.xml` [Xml](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimeXml.cs) `TimeXml`
- `.xml` [Xml 2](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/TimeXml2.cs) `TimeXml2`
- `.xmp` [XMP](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/Xmp.cs) `Xmp`
- `.xml` [YouTube Annotations](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/YouTubeAnnotations.cs) `YouTubeAnnotations`
- `.txt` [YouTube chapters](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/YouTubeChapters.cs) `YouTubeChapters`
- `.sbv` [YouTube sbv](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/YouTubeSbv.cs) `YouTubeSbv`
- `.ytt`、`.srv3`、`.xml` [YouTube timed text srv3](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/YouTubeTimedText.cs) `YouTubeTimedText`
- `.txt` [YouTube Transcript](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/YouTubeTranscript.cs) `YouTubeTranscript`
- `.txt` [YouTube Transcript one line](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/YouTubeTranscriptOneLine.cs) `YouTubeTranscriptOneLine`
- `.zeg` [Zero G](https://github.com/SubtitleEdit/subtitleedit/blob/06c822583f58ab61fc92a565b898a72301be4d02/src/libse/SubtitleFormats/ZeroG.cs) `ZeroG`

## 二进制格式注册表（28）

[查看二进制格式注册表](subtitle-format-index-special.md#detail-二进制格式注册表28)。

后缀包括 .890、.aya、.cap、.chk、.cin、.cmft、.dat、.dvbttx、.elr、.ezt、.fpc、.ismt、.mvt、.pac、.pns、.sdb、.spt、.sptx、.stl、.sub、.tmm、.uld、.ult、.w32。

## 其他导入与图像交换条目（21）

[查看其他导入与图像交换条目](subtitle-format-index-special.md#detail-其他导入与图像交换条目21)。

后缀包括 .asc、.atpj、.clqtt、.dost、.fte、.htm、.html、.json、.ted、.txt、.vid、.wsb、.xml。

## 未定名或仅有样本编号的解析规则（113）

[查看未定名或仅有样本编号的解析规则](subtitle-format-index-special.md#detail-未定名或仅有样本编号的解析规则113)。

后缀包括 .asc、.c、.cip、.ctm、.html、.json、.pst、.rtf、.sub、.titl、.txt、.vid、.xml。
