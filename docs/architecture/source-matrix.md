# 19 个来源的功能入口

[文档中心](../README.md) · [来源适配器](source-modules.md) · [历史结果](sources.md)

下表按[稳定来源编号](../../src/shared/sources.ts)排列，依据默认构建的 `manifest.ts` 和解析入口。**支持某个入口只表示可以发起该操作。** 登录状态、服务器返回、所选版本和网络会影响结果。可裁剪构建会隐藏未安装的模块。

「歌曲」指按歌名检索，「节目」指节目搜索，「搜词」指按歌词正文搜索。「取词」是给已知曲目请求歌词。MV 栏包含从推荐或关联编号进入的播放能力。— 表示没有声明该项专用能力。

| 代码与来源 | 歌曲 | 节目 | 搜词 | 取词 | MV | 浏览起点举例 |
| --- | --- | --- | --- | --- | --- | --- |
| [NC 网易云](../../src/services/sources/nc/manifest.ts) | ✓ | ✓ | ✓ | ✓ | ✓ | 榜单、歌单、歌手、电台、用户、相关视频 |
| [KG 酷狗](../../src/services/sources/kg/manifest.ts) | ✓ | — | ✓ | ✓ | ✓ | 飙升、新歌、新碟、分类歌单 |
| [QQ QQ 音乐](../../src/services/sources/qq/manifest.ts) | ✓ | — | ✓ | ✓ | ✓ | 歌单、专辑、歌手、新电台、相关视频 |
| [KW 酷我](../../src/services/sources/kw/manifest.ts) | ✓ | — | — | ✓ | ✓ | 榜单、歌单、歌手、MV |
| [MG 咪咕](../../src/services/sources/mg/manifest.ts) | ✓ | — | ✓ | ✓ | — | 新歌、新碟、歌手、电台 |
| [XM 喜马拉雅](../../src/services/sources/xm/manifest.ts) | — | ✓ | — | — | — | 电台、主播和节目 |
| [QI 千千音乐](../../src/services/sources/qi/manifest.ts) | ✓ | — | — | ✓ | ✓ | 新碟、歌手、榜单、推荐 MV |
| [ME 猫耳](../../src/services/sources/me/manifest.ts) | — | ✓ | — | — | — | 广播剧、节目、声优和社团 |
| [HK 好看视频](../../src/services/sources/hk/manifest.ts) | — | — | — | — | ✓ | 视频搜索、推荐、用户 |
| [DB 豆瓣](../../src/services/sources/db/manifest.ts) | — | — | — | — | — | 专辑、歌手、电台与用户资料 |
| [DT 堆糖](../../src/services/sources/dt/manifest.ts) | — | — | — | — | — | 图册、图册 ID 与用户 |
| [BI 哔哩哔哩](../../src/services/sources/bi/manifest.ts) | — | — | — | ✓ | ✓ | [音乐榜、音频歌单、公开收藏夹、分集、UP 主与合集](../reports/bilibili-api-audit.md#接入与复测) |
| [HF HiFiTi](../../src/services/sources/hf/manifest.ts) | ✓ | — | — | ✓ | — | 帖子、新歌、热歌 |
| [GG 咕咕音乐](../../src/services/sources/gg/manifest.ts) | ✓ | — | — | ✓ | — | 帖子、新歌、热歌 |
| [FS 5sing](../../src/services/sources/fs/manifest.ts) | ✓ | — | — | — | ✓ | 歌单、用户、新歌、MV |
| [YY 音悦台](../../src/services/sources/yy/manifest.ts) | — | — | — | — | ✓ | MV 搜索 |
| [FA 发姐](../../src/services/sources/fa/manifest.ts) | — | — | — | ✓ | ✓ | 热门歌曲和 MV |
| [LZ 李志](../../src/services/sources/lz/manifest.ts) | — | — | — | ✓ | ✓ | 专辑、专辑编号和 MV |
| [QS 汽水音乐](../../src/services/sources/qs/manifest.ts) | ✓ | — | — | ✓ | — | 榜单、歌单、专辑和歌手 |

## 为什么同一站的入口不同

- 哔哩哔哩、发姐和李志有音频播放路径，可以从歌单、热歌或专辑进入。它们不属于通用歌名搜索组。
- 发姐的热门歌曲使用[官网电台](https://www.chatcyf.com/radio/)的歌曲编号获取歌词。有时间戳的歌词按 LRC 同步显示，只有文本时保留原文。视频文章编号和只有音频链接的旧记录无法用于这个接口。
- 论坛帖可能引用另一站的播放器。例如 HiFiTi 的条目可能通过酷我播放，保存时仍要检查被引用媒体的下载状态。
- 推荐页上的分类来自内置规则、站点动态选项或两者组合。将新选项写进界面并不会自动改变目录请求。修改时一起检查[推荐规则](../../src/shared/recommendations.ts)、[来源声明](../../src/services/sources/)和[标签验证](../reports/recommendation-check.md)。
- 豆瓣和堆糖可以用于查资料或浏览图片。默认构建的 19 个来源与 Java 的 15 个音频、11 个视频取流入口统计口径不同。

## 如何读实测

| 要确认的行为 | 查看什么 |
| --- | --- |
| 按关键词查找作品 | [搜索入口对照](../reports/search-check.md) |
| 分类和动态标签是否改变请求 | [推荐验证](../reports/recommendation-check.md) |
| 能否读取评论或回复 | [评论对照](../parity/comments-parity.md) |
| 选择高音质后实际交付什么 | [音质与换源](../reports/quality-verification.md) |
| 地址能否播放、下载并在本机解码 | [逐项实播和完整下载](../reports/resolver-parity.md)，含单独的网易云《橘子酸》样本 |
| 外部脚本能否初始化或取流 | [LX 脚本记录](../reports/lx-source-audit.md)，结果对应测试时的脚本版本 |
