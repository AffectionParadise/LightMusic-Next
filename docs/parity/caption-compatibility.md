# 字幕兼容性实测

[使用说明](../architecture/media-implementation.md) · [格式指南](../guides/lyrics-subtitle-formats.md) · [扩展名检索表](../guides/subtitle-format-index.md)

2026-12-17 在 Windows x64 上，通过 [libse 5.4.0](https://www.nuget.org/packages/libse/5.4.0) 的文字写入器生成了 **349 份样本**，覆盖 66 个不同后缀。每份写入五句英文，从第 2 秒开始，每 4 秒一句，持续 2.5 秒。再通过播放器实际使用的 [captionFile](../../src/services/lyrics/captionFile.ts) 读取首轨，按顺序检查句数、正文和起止时间。忽略大小写和连续空白差异。默认 25 fps，Phoenix PJS 选择按帧读取。起点和终点分别允许 55 毫秒误差。

**349 份样本的句数与正文均通过。原配置通过时间检查的有 296 份，另 2 份需要选对帧率，51 份需要已知句长才能还原这组测试时间。** 两轮都检查五个起点和五个终点，使用相同容差。第一轮保留每种格式的原始读数，第二轮走同一个文件导入接口。

| 检查方式 | 样本数 | 如何复现 |
| --- | ---: | --- |
| 原配置 | 296 | 默认 25 fps，Phoenix PJS 按帧 |
| 选择帧率 | 2 | UTX 及方括号帧号方言选择 24 fps，后者启用「方括号按帧」。常规 MPL2 仍用十分之一秒 |
| 起点推终点 | 48 | 「导入固定时长」填 2.5 秒，选择「从起点推算终点」后重新导入 |
| 终点推起点 | 3 | F4 转录的时间戳在正文之后，选择「从终点倒推起点」，固定时长同上 |
| 上述选项仍无法复现 | 0 | 若下一轮有未解决的差异，测试会失败 |

上次回读的 57 份时间偏差中，8 份在原配置下已通过。原先 4 份正文偏差也全部修复。NVivo、连续方括号时标、序号列、独立人物行原先混入了角色名、序号或相邻段落，分开处理后这 4 份也进入时间统计。因此第一轮需要设置的共有 53 份。

固定句长由测试生成器给出。真实来源可能只存一侧时码、截为整秒，或用章节边界代替字幕终点。仅有起点无法唯一确定句尾。固定时长会重算所选一侧的**全部**时间，适合已知等长的材料。普通视频请保留 0，按需逐句校对。不能用固定时长证明变长字幕无损往返。Captionate 和双行尾时码中，如果前面有多次相同显示时长且末句缺少清除标记，则按已有时长推算末句。

本次是同一套库写出和部分读回的互操作检查。它不覆盖任意第三方变体、所有文字、复杂排版及损坏文件。多个写入器可生成相同内容，不能用 349 除以 407 推算覆盖率。

## 按后缀检索

各列互斥。单元格是生成器的类名。同一后缀可以有多种方言。

- 后缀 **`.aqt`**
  - 原配置通过 `AQTitle` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.asc`**
  - 原配置通过 `CheetahCaptionAsc`、`UnknownSubtitle30`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.ass`**
  - 原配置通过 `AdvancedSubStationAlpha`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.ats`**
  - 原配置通过 `IssXml` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.bcc`**
  - 原配置通过 `Bilibili` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.c`**
  - 原配置通过 `UnknownSubtitle20`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.cac`**
  - 原配置通过 `CaptionAssistant`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.cap`**
  - 原配置通过 `LambdaCap` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.caption`**
  - 原配置通过 `PListCaption` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.cip`**
  - 原配置通过 `UnknownSubtitle16`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.crk`**
  - 原配置通过 `CaraokeXml` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.csv`**
  - 原配置通过 `AdobePremiereMarkersCsv`、`Csv2`、`Csv3`、`Csv4`、`Csv5`、`CsvDaVinci`、`CsvExcel`、`CsvNuendo`、`Csv`、`EdiusMarkerList2Frames`、`EdiusMarkerList2Ms`、`EdiusMarkerList3Frames`、`EdiusMarkerList3Ms`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.ctm`**
  - 原配置通过 `UnknownSubtitle90`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.detx`**
  - 原配置通过 `Cappella` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.dfxp`**
  - 原配置通过 `DfxpBasic`、`NetflixTimedText`、`TimedText200604Ooyala`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.dtc`**
  - 原配置通过 `Drtic` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.dv`**
  - 原配置通过 `DvSubtitle` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.edl`**
  - 原配置通过 `DaVinciResolveMarkerEdl`、`Edl`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.eztxml`**
  - 原配置通过 `EZTSubtitlesProject`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.fcpxml`**
  - 原配置通过 `FinalCutProXCM`、`FinalCutProXXml`、`FinalCutProXml110`、`FinalCutProXml111`、`FinalCutProXml112`、`FinalCutProXml113`、`FinalCutProXml114`、`FinalCutProXml13`、`FinalCutProXml14Text`、`FinalCutProXml14`、`FinalCutProXml15`、`FinalCutProXml16`、`FinalCutProXml17`、`FinalCutProXml18`、`FinalCutProXml19`、`FinalCutProXmlCaptions`、`FinalCutProXmlGap`、`FinalCutProXmlName`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.ffmeta`**
  - 原配置通过 — · 帧率设置 —
  - 从起点推算 `FfmpegMetadataChapters`
  - 从终点倒推 —
- 后缀 **`.flc`**
  - 原配置通过 — · 帧率设置 —
  - 从起点推算 `NciTimedRollUpCaptions`
  - 从终点倒推 —
- 后缀 **`.g608`**
  - 原配置通过 `Grid608` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.gst`**
  - 原配置通过 `Gremots` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.html`**
  - 原配置通过 `KanopyHtml`、`SmilTimesheetData`、`UnknownSubtitle105`、`UnknownSubtitle9`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.imscr`**
  - 原配置通过 `TimedTextImscRosetta`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.imtpro`**
  - 原配置通过 `MediaTransData`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.inqscr`**
  - 原配置通过 `InqScribe` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.itt`**
  - 原配置通过 `ItunesTimedText`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.json`**
  - 原配置通过 `AwsTranscribeJson`、`GooglePlayJson`、`HollyStarJson`、`JsonAeneas`、`JsonTed`、`JsonType10`、`JsonType12`、`JsonType13`、`JsonType14`、`JsonType16`、`JsonType17`、`JsonType18`、`JsonType19`、`JsonType20`、`JsonType21`、`JsonType22`、`JsonType23`、`JsonType24`、`JsonType2`、`JsonType3`、`JsonType4`、`JsonType5`、`JsonType7`、`JsonType8`、`JsonType8b`、`JsonType9`、`Json`、`PodcastIndexer`、`SubUrbia`、`TwentyThreeJsonEmbedWebSrt`、`TwentyThreeJsonEmbed`、`TwentyThreeJson`、`VideoIndexerJson`、`WistiaJson`
  - 帧率设置 —
  - 从起点推算 `JsonType11`、`JsonType15`、`JsonType6`
  - 从终点倒推 —
- 后缀 **`.jss`**
  - 原配置通过 `JacoSub` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.lrc`**
  - 原配置通过 `Lrc3DigitsMs`、`Lrc`
  - 帧率设置 — · 从起点推算 `LrcNoEndTime`
  - 从终点倒推 —
- 后缀 **`.mvt`**
  - 原配置通过 `MagicVideoTitler`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.pjs`**
  - 原配置通过 `PhoenixSubtitle`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.psl`**
  - 原配置通过 `ProjectionSubtitleList`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.pst`**
  - 原配置通过 — · 帧率设置 —
  - 从起点推算 `UnknownSubtitle46`
  - 从终点倒推 —
- 后缀 **`.rt`**
  - 原配置通过 `RealTime` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.rtf`**
  - 原配置通过 `ImageLogicAutocaption`、`Rtf1`、`Rtf2`、`UnknownSubtitle101`、`UnknownSubtitle21`、`UnknownSubtitle23`、`UnknownSubtitle24`、`UnknownSubtitle37`、`UnknownSubtitle39`、`UnknownSubtitle45`、`UnknownSubtitle55`、`UnknownSubtitle58`、`UnknownSubtitle83`
  - 帧率设置 —
  - 从起点推算 `UnknownSubtitle98`、`UnknownSubtitle99`
  - 从终点倒推 `F4Rtf`
- 后缀 **`.sbv`**
  - 原配置通过 `YouTubeSbv` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.sif`**
  - 原配置通过 `SwiftInterchange2`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.smi`**
  - 原配置通过 `SamiAvDicPlayer`、`SamiModern`、`SamiYouTube`、`Sami`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.spc`**
  - 原配置通过 `Spc` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.srt`**
  - 原配置通过 `SubRip` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.ssa`**
  - 原配置通过 `SubStationAlpha`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.stl`**
  - 原配置通过 `DvdStudioProSpaceOneSemicolon`、`DvdStudioProSpaceOne`、`DvdStudioProSpace`、`DvdStudioPro`、`SpruceWithSpace`、`Spruce`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.stp`**
  - 原配置通过 `BelleNuitSubtitler`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.sub`**
  - 原配置通过 `DvdSubtitle`、`MicroDvd`、`SoftNiSub`、`SoftNicolonSub`、<code>SonyDVDArchitect<wbr>ExplicitDuration</code>、`SonyDVDArchitectTabs`、`SonyDVDArchitectWithLineNumbers`、`SonyDVDArchitect`、`SubViewer20`、`UnknownSubtitle25`、`UnknownSubtitle4`
  - 帧率设置 —
  - 从起点推算 `SubViewer10`、`UnknownSubtitle11`
  - 从终点倒推 —
- 后缀 **`.subtitle`**
  - 原配置通过 `TmpegEncText` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.tek`**
  - 原配置通过 `SmartTitler` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.titl`**
  - 原配置通过 `UnknownSubtitle6`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.tmx`**
  - 原配置通过 `Tmx14` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.trs`**
  - 原配置通过 `TranscriberXml`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.tsv`**
  - 原配置通过 `Tsv1`、`Tsv2` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.tts`**
  - 原配置通过 `TurboTitler` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.ttxt`**
  - 原配置通过 `CcExtractorTimedTranscript`、`GpacTtxt`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.txt`**
  - 原配置通过 `AdobeEncoreLineTabNewLine`、`AdobeEncoreLineTabs`、`AdobeEncoreTabs`、<code>AdobeEncoreWith<wbr>LineNumbersNtsc</code>、`AdobeEncoreWithLineNumbers`、`AdobeEncore`、`AudacityLabels`、`AvidCaptionDropFrame`、`AvidCaption`、`AvidDvd`、`DigiBeta`、`DvdSubtitleSystem`、`ElrPrint`、`FabSubtitler`、`Footage`、`MPlayer2`、`MacSub`、`MidwayInscriberCGX`、`Pe2`、`PinnacleImpression`、`QubeMasterImport`、`QuickTimeText`、`RxMarker`、`Scenarist`、`SonicDvdProducer`、`SonyDVDArchitectLineAndDuration`、<code>SonyDVDArchitectLine<wbr>DurationLength</code>、`Speechmatics`、`StructuredTitles`、`SwiftTextLineNOAndDur`、`SwiftTextLineNumber`、`SwiftText`、`TitleExchangePro`、`Titra`、`UleadSubtitleFormat`、`UnknownSubtitle107`、`UnknownSubtitle10`、`UnknownSubtitle12`、`UnknownSubtitle17`、`UnknownSubtitle18`、`UnknownSubtitle22`、`UnknownSubtitle26`、`UnknownSubtitle29`、`UnknownSubtitle2`、`UnknownSubtitle31`、`UnknownSubtitle32`、`UnknownSubtitle35`、`UnknownSubtitle36`、`UnknownSubtitle38`、`UnknownSubtitle3`、`UnknownSubtitle41`、`UnknownSubtitle42`、`UnknownSubtitle44`、`UnknownSubtitle48`、`UnknownSubtitle49`、`UnknownSubtitle50`、`UnknownSubtitle51`、`UnknownSubtitle52`、`UnknownSubtitle54`、`UnknownSubtitle56`、`UnknownSubtitle57`、`UnknownSubtitle62`、`UnknownSubtitle63`、`UnknownSubtitle64`、`UnknownSubtitle66`、`UnknownSubtitle68`、`UnknownSubtitle69`、`UnknownSubtitle73`、`UnknownSubtitle75`、`UnknownSubtitle77`、`UnknownSubtitle79`、`UnknownSubtitle7`、`UnknownSubtitle80`、`UnknownSubtitle81`、`UnknownSubtitle84`、`UnknownSubtitle87`、`UnknownSubtitle93`、`UnknownSubtitle95`、`UnknownSubtitle96`、`WhisperRaw2`、`WhisperRaw`
  - 帧率设置 `UnknownSubtitle70`
  - 从起点推算 `AvidLocationMarkers`、`NVivoTranscript`、`OgmChapters`、`Oresme`、`OtterAi`、`TMPlayer`、`UnknownSubtitle102`、`UnknownSubtitle103`、`UnknownSubtitle104`、`UnknownSubtitle106`、`UnknownSubtitle1`、`UnknownSubtitle27`、`UnknownSubtitle33`、`UnknownSubtitle34`、`UnknownSubtitle40`、`UnknownSubtitle47`、`UnknownSubtitle53`、`UnknownSubtitle59`、`UnknownSubtitle60`、`UnknownSubtitle61`、`UnknownSubtitle65`、`UnknownSubtitle72`、`UnknownSubtitle74`、`UnknownSubtitle85`、`UnknownSubtitle86`、`UnknownSubtitle88`、`UnknownSubtitle89`、`UnknownSubtitle8`、`UnknownSubtitle94`、`UnknownSubtitle97`、`YouTubeChapters`、`YouTubeTranscriptOneLine`、`YouTubeTranscript`
  - 从终点倒推 `F4Text`
- 后缀 **`.usf`**
  - 原配置通过 `UniversalSubtitleFormat`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.utx`**
  - 原配置通过 `Utx` · 帧率设置 `UtxFrames`
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.vid`**
  - 原配置通过 `UnknownSubtitle100`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.vtt`**
  - 原配置通过 `WebVTTFileWithLineNumber`、`WebVTT`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.xif`**
  - 原配置通过 `Xif` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.xml`**
  - 原配置通过 `AbcIViewer`、`AdobeAfterEffectsFTME`、`BdnXml`、`CaptionateMs`、`Captionate`、`DCinemaInterop`、`DCinemaSmpte2007`、`DCinemaSmpte2010`、`DCinemaSmpte2014`、`ESubXf`、`EbuTtD`、`EbuTt`、`Edius4Frames`、`Edius4Ms`、`Eeg708`、`FLVCoreCuePoints`、`FilmEditXml`、`FinalCutProTest2Xml`、`FinalCutProTestXml`、`FinalCutProXml`、`FlashXml`、`MsOfficeWorkbook`、`NetflixImsc11Japanese`、`NinsightXml`、`NkhCuePoints`、`OresmeDocXDocument`、`RhozetHarmonic`、`SmpteTt2052`、`SubtitleEditorProject`、`TimeXml2`、`TimeXml`、`TimedText10`、`TimedText200604CData`、`TimedText200604`、`TimedTextImsc11`、`TimedTextNoNs`、`TimedText`、`UTSubtitleXml`、`UnknownSubtitle13`、`UnknownSubtitle14`、`UnknownSubtitle15`、`UnknownSubtitle19`、`UnknownSubtitle28`、`UnknownSubtitle5`、`UnknownSubtitle76`、`UnknownSubtitle78`、`UnknownSubtitle91`、`UnknownSubtitle92`、`VocapiaSplit`、`YouTubeAnnotations`
  - 帧率设置 —
  - 从起点推算 `MatroskaChaptersXml`、`OpenDvt`、`UnknownSubtitle43`、`UnknownSubtitle67`
  - 从终点倒推 `F4Xml`
- 后缀 **`.xmp`**
  - 原配置通过 `Xmp` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —
- 后缀 **`.xsubtitle`**
  - 原配置通过 `TmpegEncAW5`、`TmpegEncXml`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.ytt`**
  - 原配置通过 `YouTubeTimedText`
  - 帧率设置 — · 从起点推算 —
  - 从终点倒推 —
- 后缀 **`.zeg`**
  - 原配置通过 `ZeroG` · 帧率设置 —
  - 从起点推算 — · 从终点倒推 —

## 未生成可比较纯文本样本的写入器

`ClqttJson`、`CombinedXml`、`DlDd`、`Dost`、`DvbTeletext`、`Ebu`、`FinalCutProImage`、`Fte`、`JsonArchtime`、`JsonTypeOnlyLoad1`、`JsonTypeOnlyLoad2`、`JsonTypeOnlyLoad3`、`JsonTypeOnlyLoad4`、`JsonTypeOnlyLoad5`、`JsonTypeOnlyLoad6`、`KaraokeCdgCreatorText`、`MacCaption10`、`Rdf1`、`ScenaristClosedCaptions`、`ScenaristClosedCaptionsDropFrame`、`SeImageHtmlIndex`、`SpuImage`、`Ted20`、`TimedImagesXml`、`TimedTextImage`、`TimeLineAscii`、`TimeLineFootageAscii`、`TranscriptiveJson`、`UnknownSubtitle71`、`VidIcelandic`、`Wsb`

这 31 项单列，未计入上表。另用[独立结构样本](../../tests/unit/subtitle-projects.test.ts)检查 CLQTT、ArcTime、剪映工程、转录 JSON 与带帧号的多行字幕等输入。它们没有冒充原写入器的往返数据。[内嵌 ASS 用例](../../tests/unit/embedded-ass.test.ts)在本机生成带时长、层级、移动指令和中文换行的 Matroska 数据并送入原生引擎。纯二进制、图形与容器轨亦需独立验证。例如 [媒体测试](../../tests/unit/media-tools.test.ts) 构造 PGS 位图并检查解码图像和时间码，[播放器测试](../../tests/e2e/features.mjs) 可通过环境变量 `LIGHTMUSIC_TEST_MKV` 指向包含两条 S_TEXT 轨的 MKV。

## 额外的制播样本

这五种编码格式没有可搜索的原始句子，因此另建两句不等长样本，分别通过视频字幕入口和本地歌曲歌词入口读取。首句为 3.00 至 6.30 秒，次句为 7.60 至 9.10 秒。视频轨检查正文和每个时间点，容差仍为 55 毫秒。歌词检查两条正文。结果不计入前面的 349 份。

| 封装 | 生成帧率 |
| --- | ---: |
| EBU STL 二进制 | 25 |
| DVB Teletext | 25 |
| MacCaption MCC | 30000/1001 |
| Scenarist SCC | 30000/1001 |
| Scenarist SCC 丢帧时间码 | 30000/1001 |

| 封装 | 视频时间和正文 | 歌词正文 |
| --- | --- | --- |
| EBU STL 二进制 | 通过 | 通过 |
| DVB Teletext | 通过 | 通过 |
| MacCaption MCC | 通过 | 通过 |
| Scenarist SCC | 通过 | 通过 |
| Scenarist SCC 丢帧时间码 | 通过 | 通过 |

丢帧 SCC 原先可能被通用转录稿读取器误识别为六行十六进制控制码。现在 SCC、MCC、DVB Teletext 和具有二进制头的 EBU STL 先走专用解码。仅测试了文件中的离线字幕，未测试实时广播输入。

## 复查方法

在项目根目录安装依赖和 .NET 10 SDK 后运行 `npm run test:caption-corpus`。[样本生成器](../../scripts/caption-fixtures/Program.cs) 和 [回读测试](../../tests/unit/caption-corpus.test.ts) 只在本机处理合成内容，原配置结果写入 `.scratch/runs/format-corpus/report.json`，另行设置的分组写入同一目录下的 `assisted.json`。测试会检查缺行、文本、扩展名、原配置最低覆盖和第二轮未通过项。
