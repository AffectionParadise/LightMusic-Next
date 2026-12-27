# 原版来源与能力索引

[文档中心](../README.md) · [按当前版本查 19 个来源的功能](source-matrix.md) · [修改或移除来源](source-modules.md)

[2026-12-17 与 Java 逐项核对的取流、实播、完整下载和本地回放结果](../reports/resolver-parity.md)覆盖 15 个歌曲或节目入口和 11 个 MV 入口。下文保留 0.15.0 至 0.18.0 的检查结果，其他版本见[早期分站记录](#早期分站记录)。

来自 SourceSupported 与 NetResourceSource。此表只表示 Java 版声明的能力，Electron 实测结果在下表之后。

<!-- java-sources:start -->

- ID **0**
  - 来源 NC 小意
  - 原版能力 NET_MUSIC_SEARCH、NET_RANK、NET_PLAYLIST_SEARCH、NET_ALBUM_SEARCH、NET_ARTIST_SEARCH、NET_RADIO_SEARCH、NET_MV_SEARCH、NET_USER_SEARCH、RECOMMEND_PLAYLIST、HIGH_QUALITY_PLAYLIST、HOT_MUSIC、NEW_MUSIC、NEW_ALBUM、ARTIST_LIST、NEW_RADIO、HOT_RADIO、RECOMMEND_PROGRAM、RECOMMEND_MV
- ID **1**
  - 来源 KG 小枸
  - 原版能力 NET_MUSIC_SEARCH、NET_RANK、NET_PLAYLIST_SEARCH、NET_ALBUM_SEARCH、NET_ARTIST_SEARCH、NET_MV_SEARCH、RECOMMEND_PLAYLIST、HIGH_QUALITY_PLAYLIST、HOT_MUSIC、NEW_MUSIC、NEW_ALBUM、ARTIST_LIST、RECOMMEND_MV
- ID **2**
  - 来源 QQ 小丘
  - 原版能力 NET_MUSIC_SEARCH、NET_RANK、NET_PLAYLIST_SEARCH、NET_ALBUM_SEARCH、NET_ARTIST_SEARCH、NET_MV_SEARCH、NET_USER_SEARCH、RECOMMEND_PLAYLIST、HIGH_QUALITY_PLAYLIST、HOT_MUSIC、NEW_MUSIC、NEW_ALBUM、ARTIST_LIST、NEW_RADIO、RECOMMEND_MV
- ID **3**
  - 来源 KW 小窝
  - 原版能力 NET_MUSIC_SEARCH、NET_RANK、NET_PLAYLIST_SEARCH、NET_ALBUM_SEARCH、NET_ARTIST_SEARCH、NET_MV_SEARCH、RECOMMEND_PLAYLIST、HIGH_QUALITY_PLAYLIST、HOT_MUSIC、NEW_MUSIC、ARTIST_LIST、RECOMMEND_MV
- ID **4**
  - 来源 MG 小蜜
  - 原版能力 NET_MUSIC_SEARCH、NET_RANK、NET_PLAYLIST_SEARCH、NET_ALBUM_SEARCH、NET_ARTIST_SEARCH、RECOMMEND_PLAYLIST、HIGH_QUALITY_PLAYLIST、HOT_MUSIC、NEW_MUSIC、NEW_ALBUM、ARTIST_LIST、NEW_RADIO、HOT_RADIO
- ID **5**
  - 来源 XM 小希
  - 原版能力 NET_MUSIC_SEARCH、NET_RADIO_SEARCH、NET_USER_SEARCH、HOT_RADIO
- ID **6**
  - 来源 QI 小倩
  - 原版能力 NET_MUSIC_SEARCH、NET_RANK、NET_ALBUM_SEARCH、NET_ARTIST_SEARCH、RECOMMEND_PLAYLIST、HIGH_QUALITY_PLAYLIST、NEW_MUSIC、NEW_ALBUM、ARTIST_LIST、RECOMMEND_MV
- ID **7**
  - 来源 ME 小猫
  - 原版能力 NET_MUSIC_SEARCH、NET_RANK、NET_ARTIST_SEARCH、NET_RADIO_SEARCH、NET_USER_SEARCH、RECOMMEND_PLAYLIST、HIGH_QUALITY_PLAYLIST、ARTIST_LIST、NEW_RADIO、HOT_RADIO、RECOMMEND_PROGRAM
- ID **8**
  - 来源 HK 小看
  - 原版能力 NET_MV_SEARCH、NET_USER_SEARCH、RECOMMEND_MV
- ID **9**
  - 来源 DB 小豆
  - 原版能力 NET_ALBUM_SEARCH、NET_ARTIST_SEARCH、NET_RADIO_SEARCH、NET_USER_SEARCH、NEW_ALBUM、HOT_RADIO
- ID **10**
  - 来源 DT 小糖
  - 原版能力 NET_ALBUM_SEARCH、NET_USER_SEARCH、NEW_ALBUM
- ID **11**
  - 来源 BI 小哔
  - 原版能力 NET_MV_SEARCH、NET_USER_SEARCH、RECOMMEND_PLAYLIST、RECOMMEND_MV
- ID **12**
  - 来源 HF 小磁
  - 原版能力 NET_MUSIC_SEARCH、HOT_MUSIC、NEW_MUSIC
- ID **13**
  - 来源 GG 小咕
  - 原版能力 NET_MUSIC_SEARCH、HOT_MUSIC、NEW_MUSIC
- ID **14**
  - 来源 FS 小五
  - 原版能力 NET_MUSIC_SEARCH、NET_PLAYLIST_SEARCH、NET_USER_SEARCH、RECOMMEND_PLAYLIST、HIGH_QUALITY_PLAYLIST、HOT_MUSIC、NEW_MUSIC、RECOMMEND_MV
- ID **15**
  - 来源 YY 小悦
  - 原版能力 NET_MV_SEARCH
- ID **16**
  - 来源 FA 发姐
  - 原版能力 HOT_MUSIC、RECOMMEND_MV
- ID **17**
  - 来源 LZ 李志
  - 原版能力 NEW_ALBUM、RECOMMEND_MV
- ID **18**
  - 来源 QS 小汽
  - 原版能力 NET_MUSIC_SEARCH、NET_RANK、NET_PLAYLIST_SEARCH、NET_ALBUM_SEARCH、NET_ARTIST_SEARCH、RECOMMEND_PLAYLIST
- ID **19**
  - 来源 ALL 全部
  - 原版能力 NET_MUSIC_SEARCH、NET_RANK、NET_PLAYLIST_SEARCH、NET_ALBUM_SEARCH、NET_ARTIST_SEARCH、NET_RADIO_SEARCH、NET_MV_SEARCH、NET_USER_SEARCH、RECOMMEND_PLAYLIST、HIGH_QUALITY_PLAYLIST、HOT_MUSIC、NEW_MUSIC、NEW_ALBUM、ARTIST_LIST、NEW_RADIO、HOT_RADIO、RECOMMEND_PROGRAM、RECOMMEND_MV

<!-- java-sources:end -->

## Electron 0.18.0 分站验收

2026-12-16 · Windows x64 · 匿名访问。默认列为[默认查询](../reports/history/180/provider-check-180.json)的结果数。[检索、推荐与详情](../reports/history/180/catalog-check-180.json)共 205 项，188 项有数据、4 项为空、13 项失败或受限。[关键词、联想与热搜](../reports/history/180/search-check-180.json)另测 77 组，65 组普通结果、3 组建议、9 组失败。不同查询条件的结果独立记录。

[媒体首段抽查](../reports/history/180/stream-check-180.json)共 60 组。播放取得 49 组、下载取得 18 组、歌词取得 36 组。每组至多 3 个候选，汽水至多 6 个，首段请求前 8192 字节。横线表示未抽查。完整保存和本地解码见[验收记录](../reports/verification.md)。

| 来源 | 默认 |
| --- | ---: |
| NC 网易云 | 30 |
| KG 酷狗 | 30 |
| QQ 音乐 | 30 |
| KW 酷我 | 30 |
| MG 咪咕 | 32 |
| XM 喜马拉雅 | restricted |
| QI 千千音乐 | 30 |
| ME 猫耳 | 30 |
| HK 好看视频 | restricted |
| DB 豆瓣 | HTTP 403 |
| DT 堆糖 | 30 |
| BI 哔哩哔哩 | 17 |
| HF HiFiTi | 20 |
| GG 咕咕 | 25 |
| FS 5sing | 10 |
| YY 音悦台 | ENOTFOUND |
| FA 发姐 | 30 |
| LZ 李志站 | 30 |
| QS 汽水音乐 | 30 |

| 来源 | 目录有内容 / 总数 | 抽查 |
| --- | ---: | ---: |
| NC 网易云 | 28/29 | 6 |
| KG 酷狗 | 21/21 | 5 |
| QQ 音乐 | 24/25 | 6 |
| KW 酷我 | 19/19 | 4 |
| MG 咪咕 | 20/20 | 5 |
| XM 喜马拉雅 | 1/5 | 2 |
| QI 千千音乐 | 14/14 | 4 |
| ME 猫耳 | 16/17 | 3 |
| HK 好看视频 | 1/3 | 1 |
| DB 豆瓣 | 3/8 | — |
| DT 堆糖 | 5/5 | — |
| BI 哔哩哔哩 | 7/8 | 6 |
| HF HiFiTi | 2/2 | 4 |
| GG 咕咕 | 2/2 | 4 |
| FS 5sing | 9/9 | 3 |
| YY 音悦台 | 0/1 | 1 |
| FA 发姐 | 2/2 | 2 |
| LZ 李志站 | 4/4 | 2 |
| QS 汽水音乐 | 10/11 | 2 |

| 来源 | 播放首段 | 下载首段 |
| --- | ---: | ---: |
| NC 网易云 | 6 | 6 |
| KG 酷狗 | 4 | 4 |
| QQ 音乐 | 5 | 1 |
| KW 酷我 | 4 | 0 |
| MG 咪咕 | 3 | 0 |
| XM 喜马拉雅 | 0 | 0 |
| QI 千千音乐 | 4 | 0 |
| ME 猫耳 | 0 | 0 |
| HK 好看视频 | 1 | 0 |
| DB 豆瓣 | — | — |
| DT 堆糖 | — | — |
| BI 哔哩哔哩 | 6 | 2 |
| HF HiFiTi | 3 | 0 |
| GG 咕咕 | 4 | 0 |
| FS 5sing | 3 | 3 |
| YY 音悦台 | 0 | 0 |
| FA 发姐 | 2 | 2 |
| LZ 李志站 | 2 | 0 |
| QS 汽水音乐 | 2 | 0 |

| 来源 | 歌词 | 本轮观察 |
| --- | ---: | --- |
| NC 网易云 | 4 | suggest 0。搜索 10 / 30 条绑定 MV。新歌推荐与歌曲搜索均完成视频保存与重放。 |
| KG 酷狗 | 4 | 检索 30 / 30 条绑定 MV。搜索首项视频保存 80567372 字节，重放分辨率 1280×720。 |
| QQ 音乐 | 4 | userId restricted。检索 30 / 30 条绑定 MV。首项与新歌首项均可播放和下载。 |
| KW 酷我 | 4 | 歌曲两页共 60 条按原接口顺序匹配。检索绑定视频重放成功，新歌 6 个视频的播放和下载均受限。 |
| MG 咪咕 | 5 | 本轮热搜返回内容。歌手样本和部分歌曲检索未取得媒体首段。 |
| XM 喜马拉雅 | 0 | programSearch restricted，radio restricted，user restricted，radioId restricted。节目、用户检索与电台详情受限。热门电台首屏有返回。 |
| QI 千千音乐 | 3 | 歌单和专辑有实播。 |
| ME 猫耳 | 0 | artist 0。节目返回受保护分段。未请求任何密钥。 |
| HK 好看视频 | 0 | mv restricted，user restricted。相关推荐可播放，抽样无可完整下载的内容。 |
| DB 豆瓣 | — | radio HTTP 403，radioId restricted，album HTTP 403，artistId restricted，user HTTP 403。歌手检索能返回记录。部分目录受限。 |
| DT 堆糖 | — | 图文与专辑有内容，本轮未抽查音频。 |
| BI 哔哩哔哩 | 2 | userId 0。榜单内嵌音频可播放，公开的完整歌单曲目接口返回 404。 |
| HF HiFiTi | 3 | 论坛样本实际通过酷我解码。本次相似歌曲为空。 |
| GG 咕咕 | 4 | 搜索样本经酷我播放。 |
| FS 5sing | 0 | 聚合“华语”推荐歌单实际来自该站，返回 16 项。 |
| YY 音悦台 | 0 | mv ENOTFOUND。原站域名无法解析。 |
| FA 发姐 | 0 | 热歌和 MV 首段均可读。 |
| LZ 李志站 | 1 | 新碟样本可播放。 |
| QS 汽水音乐 | 2 | artistId 0。搜索建议按建议单列，部分检索详情无可用曲目。 |

### 歌曲与 MV 的绑定

[关联字段实测](../reports/history/180/linked-video-check-180.json)按每个入口首屏统计，歌单、新碟和歌手取第一个结果的曲目。单元格为绑定 MV 的条目数 / 歌曲记录数。重复出现的曲目在其所属入口分别计数。编号只表示网站关联，不代表播放和下载权限。

| 站点 | 搜索 | 热门歌曲 |
| --- | ---: | ---: |
| 网易云 | 10/30 | 15/30 |
| 酷狗 | 30/30 | 59/60 |
| QQ 音乐 | 30/30 | 23/30 |
| 酷我 | 30/30 | 18/30 |

| 站点 | 新歌 | 推荐歌单 |
| --- | ---: | ---: |
| 网易云 | 4/30 | 10/30 |
| 酷狗 | 12/30 | 29/30 |
| QQ 音乐 | 8/30 | 25/30 |
| 酷我 | 6/30 | 13/30 |

| 站点 | 新碟 | 歌手 |
| --- | ---: | ---: |
| 网易云 | 0/1 | 22/30 |
| 酷狗 | 1/1 | 30/30 |
| QQ 音乐 | 0/4 | 30/30 |
| 酷我 | — | 29/30 |

[搜索入口](../reports/history/180/linked-download-180.json)4 / 4 和[新歌入口](../reports/history/180/linked-new-download-180.json)3 / 4 取得可播放、可完整下载并可本地解码的绑定视频。酷我新歌前 3 个视频未通过，随后逐条检查全部 6 个详情，返回编号相符，hasmv 为 1，mvpayinfo 下 play 和 down 都为 1。客户端停止请求受限媒体。

### 音乐馆

[默认页](../reports/history/180/hall-check-180.json)13 个栏目涉及 87 个站点与栏目组合，均返回内容，共计 2968 条记录，其中 199 条带绑定 MV。[分类页](../reports/history/180/hall-tags-check-180.json)另测华语新歌 227、欧美新碟 169、欧美女歌手 230、欧美 MV 229、流行精选歌单 274 和华语推荐歌单 16。此项只测目录，不推断全部曲目都能播放。可用 `node tests/live/hall-live.mjs` 与 `node tests/live/hall-live.mjs --tags` 复查。

### 解码与保存按站统计

在线列为固定 88 组样本。保存列来自独立的 29 个入口，包含 8 个绑定 MV 入口，按入口去重并计入成功复测。横线表示该项未抽查。源站未提供的播放或下载权限均未尝试绕过。

| 站点 | 常规在线解码 | 实际音视频来源 |
| --- | ---: | --- |
| NC | 14/17 | NC |
| KG | 6/7 | KG |
| QQ | 7/10 | QQ |
| KW | 6/6 | KW |
| MG | 6/7 | MG |
| XM | 0/5 | — |
| QI | 6/6 | QI |
| ME | 0/8 | — |
| HK | 2/2 | HK |
| DB | — | — |
| DT | — | — |
| BI | 5/5 | BI |
| HF | 2/2 | KW |
| GG | 1/1 | KW |
| FS | 4/4 | FS |
| YY | — | — |
| FA | 1/1 | FA |
| LZ | 1/1 | LZ |
| QS | 4/6 | QS |

| 站点 | 完整保存后重播 | 成功文件合计字节 |
| --- | ---: | ---: |
| NC | 9/9 | 253360007 |
| KG | 5/5 | 112295130 |
| QQ | 5/5 | 136067482 |
| KW | 2/3 | 27572575 |
| MG | — | — |
| XM | — | — |
| QI | — | — |
| ME | — | — |
| HK | 0/1 | — |
| DB | — | — |
| DT | — | — |
| BI | 1/1 | 46214287 |
| HF | — | — |
| GG | — | — |
| FS | 2/2 | 5141642 |
| YY | — | — |
| FA | 1/2 | 10485723 |
| LZ | — | — |
| QS | 1/1 | 1728185 |

## Electron 0.17.0 分站验收

2026-12-16 · Windows x64 · 匿名访问。默认列为[默认查询](../reports/history/170/provider-check-170.json)的结果数。[检索、推荐和详情](../reports/history/170/catalog-check-170.json)共 205 项，187 项有数据，4 项为空，14 项失败或受限。不同关键词和时间的结果分开记录。

[媒体首段抽查](../reports/history/170/stream-check-170.json)共 60 组。播放取得 48 组、下载取得 17 组、歌词取得 36 组。每组最多选择 3 个候选，汽水最多 6 个。首段检查请求前 8192 字节，横线代表未抽查。完整保存、离线解码与线上播放见[验收报告](../reports/verification.md)。

| 来源 | 默认 |
| --- | ---: |
| NC 网易云 | 30 |
| KG 酷狗 | 30 |
| QQ 音乐 | 30 |
| KW 酷我 | 30 |
| MG 咪咕 | 32 |
| XM 喜马拉雅 | restricted |
| QI 千千音乐 | 30 |
| ME 猫耳 | 30 |
| HK 好看视频 | restricted |
| DB 豆瓣 | HTTP 403 |
| DT 堆糖 | 30 |
| BI 哔哩哔哩 | 17 |
| HF HiFiTi | 20 |
| GG 咕咕 | 25 |
| FS 5sing | 10 |
| YY 音悦台 | ENOTFOUND |
| FA 发姐 | 30 |
| LZ 李志站 | 30 |
| QS 汽水音乐 | 30 |

| 来源 | 目录有内容 / 总数 | 抽查 |
| --- | ---: | ---: |
| NC 网易云 | 28/29 | 6 |
| KG 酷狗 | 21/21 | 5 |
| QQ 音乐 | 24/25 | 6 |
| KW 酷我 | 19/19 | 4 |
| MG 咪咕 | 19/20 | 5 |
| XM 喜马拉雅 | 1/5 | 2 |
| QI 千千音乐 | 14/14 | 4 |
| ME 猫耳 | 16/17 | 3 |
| HK 好看视频 | 1/3 | 1 |
| DB 豆瓣 | 3/8 | — |
| DT 堆糖 | 5/5 | — |
| BI 哔哩哔哩 | 7/8 | 6 |
| HF HiFiTi | 2/2 | 4 |
| GG 咕咕 | 2/2 | 4 |
| FS 5sing | 9/9 | 3 |
| YY 音悦台 | 0/1 | 1 |
| FA 发姐 | 2/2 | 2 |
| LZ 李志站 | 4/4 | 2 |
| QS 汽水音乐 | 10/11 | 2 |

| 来源 | 播放首段 | 下载首段 |
| --- | ---: | ---: |
| NC 网易云 | 5 | 5 |
| KG 酷狗 | 4 | 4 |
| QQ 音乐 | 5 | 1 |
| KW 酷我 | 4 | 0 |
| MG 咪咕 | 3 | 0 |
| XM 喜马拉雅 | 0 | 0 |
| QI 千千音乐 | 4 | 0 |
| ME 猫耳 | 0 | 0 |
| HK 好看视频 | 1 | 0 |
| DB 豆瓣 | — | — |
| DT 堆糖 | — | — |
| BI 哔哩哔哩 | 6 | 2 |
| HF HiFiTi | 4 | 0 |
| GG 咕咕 | 3 | 0 |
| FS 5sing | 3 | 3 |
| YY 音悦台 | 0 | 0 |
| FA 发姐 | 2 | 2 |
| LZ 李志站 | 2 | 0 |
| QS 汽水音乐 | 2 | 0 |

| 来源 | 歌词 | 本轮观察 |
| --- | ---: | --- |
| NC 网易云 | 4 | suggest 0。歌单、专辑、关联视频有实播。热榜电台首次在线超时，后续复测成功。 |
| KG 酷狗 | 4 | 歌手 MV、每日新歌和推荐歌单曲目完成离线解码。 |
| QQ 音乐 | 4 | userId restricted。搜索第 5 条和 MV 第 2 条分别保存为 MP3 和 MP4。 |
| KW 酷我 | 4 | 歌曲两页共 60 条按原接口顺序全部匹配。另一轮歌单搜索为空。伴奏另测下载成功。 |
| MG 咪咕 | 5 | trends TimeoutError。另一次热搜返回 12 条。此处保留首轮超时。 |
| XM 喜马拉雅 | 0 | programSearch restricted，radio restricted，user restricted，radioId restricted。公开检索返回访问限制。节目、电台和用户作品的解码脚本均未取得可用列表。 |
| QI 千千音乐 | 3 | 歌曲、MV、歌单和专辑通过在线解码。 |
| ME 猫耳 | 0 | artist 0。“音乐”分类目录返回 32 项。节目两档音质实测均受保护或不可用。 |
| HK 好看视频 | 0 | mv restricted，user restricted。相关视频能解码，抽样无可下载的完整媒体。 |
| DB 豆瓣 | — | radio HTTP 403，radioId restricted，album HTTP 403，artistId restricted，user HTTP 403。另一关键词检索歌手有 1 条结果。部分目录受限。 |
| DT 堆糖 | — | 图文和专辑目录可读，本次未验证该站音频。 |
| BI 哔哩哔哩 | 2 | userId 0。作者页抽查为空。视频榜单另测下载并本地重开。 |
| HF HiFiTi | 4 | 本次论坛候选实际由酷我解析。 |
| GG 咕咕 | 3 | 本次搜索候选实际由酷我解析。 |
| FS 5sing | 0 | 在线搜索、歌单和 MV 解码成功，搜索样本完成下载。 |
| YY 音悦台 | 0 | mv ENOTFOUND。原服务域名未解析。 |
| FA 发姐 | 0 | 热门歌曲可下载。 |
| LZ 李志站 | 1 | 新碟样本可以播放。 |
| QS 汽水音乐 | 2 | artistId 0。歌手、歌单和专辑的建议结果单列。推荐列表第 27 项下载后重开成功。 |

[搜索专项](../reports/history/170/search-check-170.json)另测了 77 组来源和功能组合。63 组有普通结果，3 组为搜索建议，1 组为空，10 组失败。[节目专项](../reports/history/170/program-check-170.json)验证了切换前后聚合结果及连续两页猫耳分类。实网数据不含账号、音频、媒体地址或密钥。

## Electron 0.16.0 分站验收

2026-12-16，Windows x64，匿名抽查。默认列为[歌曲检索或默认目录](../reports/history/160/provider-check-160.json)的结果数。[搜索、推荐及详情](../reports/history/160/catalog-check-160.json)共 205 个入口，187 个有内容、5 个为空、13 个失败或受限。第一次查询的结果保留在表中，重试记录单列。

[播放与下载首段](../reports/history/160/stream-check-160.json)共 60 组，50 组取得播放首段、19 组取得下载首段、37 组取得歌词。每次最多取 8192 字节，每组最多 3 个候选，汽水最多 6 个。横线表示未抽查。完整下载和本地回放单列在[版本验收](../reports/verification.md)。

| 来源 | 默认 |
| --- | ---: |
| NC 网易云 | 30 |
| KG 酷狗 | 30 |
| QQ 音乐 | 30 |
| KW 酷我 | 30 |
| MG 咪咕 | 32 |
| XM 喜马拉雅 | 受限 |
| QI 千千音乐 | 30 |
| ME 猫耳 | 30 |
| HK 好看视频 | 受限 |
| DB 豆瓣 | HTTP 403 |
| DT 堆糖 | 30 |
| BI 哔哩哔哩 | 17 |
| HF HiFiTi | 20 |
| GG 咕咕 | 25 |
| FS 5sing | 10 |
| YY 音悦台 | ENOTFOUND |
| FA 发姐 | 30 |
| LZ 李志站 | 30 |
| QS 汽水音乐 | 30 |

| 来源 | 目录有内容 / 总数 | 抽查 |
| --- | ---: | ---: |
| NC 网易云 | 28/29 | 6 |
| KG 酷狗 | 21/21 | 5 |
| QQ 音乐 | 24/25 | 6 |
| KW 酷我 | 18/19 | 4 |
| MG 咪咕 | 20/20 | 5 |
| XM 喜马拉雅 | 1/5 | 2 |
| QI 千千音乐 | 14/14 | 4 |
| ME 猫耳 | 16/17 | 3 |
| HK 好看视频 | 1/3 | 1 |
| DB 豆瓣 | 3/8 | — |
| DT 堆糖 | 5/5 | — |
| BI 哔哩哔哩 | 7/8 | 6 |
| HF HiFiTi | 2/2 | 4 |
| GG 咕咕 | 2/2 | 4 |
| FS 5sing | 9/9 | 3 |
| YY 音悦台 | 0/1 | 1 |
| FA 发姐 | 2/2 | 2 |
| LZ 李志站 | 4/4 | 2 |
| QS 汽水音乐 | 10/11 | 2 |

| 来源 | 播放首段 | 下载首段 |
| --- | ---: | ---: |
| NC 网易云 | 6 | 6 |
| KG 酷狗 | 4 | 4 |
| QQ 音乐 | 5 | 1 |
| KW 酷我 | 4 | 0 |
| MG 咪咕 | 3 | 0 |
| XM 喜马拉雅 | 0 | 0 |
| QI 千千音乐 | 4 | 0 |
| ME 猫耳 | 0 | 0 |
| HK 好看视频 | 1 | 0 |
| DB 豆瓣 | — | — |
| DT 堆糖 | — | — |
| BI 哔哩哔哩 | 6 | 2 |
| HF HiFiTi | 4 | 0 |
| GG 咕咕 | 4 | 0 |
| FS 5sing | 3 | 3 |
| YY 音悦台 | 0 | 0 |
| FA 发姐 | 2 | 2 |
| LZ 李志站 | 2 | 0 |
| QS 汽水音乐 | 2 | 1 |

| 来源 | 歌词 | 本轮观察 |
| --- | ---: | --- |
| NC 网易云 | 4 | “夜曲”联想为空，“起风”另测 7 项。歌曲相关视频、相似 MV、歌单收藏者可读。 |
| KG 酷狗 | 4 | 推荐歌单的曲目与歌手 MV 通过保存及本地解码。 |
| QQ 音乐 | 4 | “一眼万年”绑定的 KTV 版可完整保存。用户歌单受限，部分歌手 MV 无可用 MP4。 |
| KW 酷我 | 4 | 首次“夜曲”歌单为空，复查 30 项。另用“轻音乐”完整保存了 M4A。 |
| MG 咪咕 | 5 | 新歌、电台及专辑有可播放样本，部分检索和歌手曲目未通过。 |
| XM 喜马拉雅 | 0 | 热电台可读，节目正序和倒序、主播和搜索要求验证。 |
| QI 千千音乐 | 3 | 新歌、搜索和视频可播放，下载首段未通过。 |
| ME 猫耳 | 0 | “周杰伦”声优为空，“阿杰”返回 2 位。社团页可读，剧集未通过解码。 |
| HK 好看视频 | 0 | 修复相似推荐后 20 条，首条实播 1280×720。视频与用户关键词搜索受限。 |
| DB 豆瓣 | — | 可取部分电影和新碟目录，若干检索返回 403 或受限。 |
| DT 堆糖 | — | 图集和用户元数据，未计作音乐样本。 |
| BI 哔哩哔哩 | 2 | 用户样本无音频，作者视频排序受限。另测推荐视频可保存，部分歌单只提供榜单摘要。 |
| HF HiFiTi | 4 | 实播样本报告的媒体来源是酷我。 |
| GG 咕咕 | 4 | 实播样本报告的媒体来源是酷我。 |
| FS 5sing | 0 | 用户原创和搜索结果通过下载及本地解码。 |
| YY 音悦台 | 0 | 测试时域名无法解析。 |
| FA 发姐 | 0 | 热歌和视频完整下载，竖屏视频 1080×1920。 |
| LZ 李志站 | 1 | 推荐专辑实播通过。 |
| QS 汽水音乐 | 2 | 一次推荐结果返回下载首段，另一次便携版抽样未开放下载。歌手页为空，专辑重测只有 1 个受限候选。 |

[补充检索和页面](../reports/history/160/related-pages-check-160.json)核对网易云、QQ、猫耳、酷我、哔哩哔哩、喜马拉雅。[相似推荐初测](../reports/history/160/related-check-160.json)中好看视频返回非 JSON 内容，补齐视频标题与来源页后[复查](../reports/history/160/related-retry-160.json)返回 20 条。网易云相似歌手和豆瓣相似内容仍有访问限制。实际媒体地址、Cookie 和个人帐号未写入这些报告。

## Electron 0.15.0 分站验收

2026-12-16，Windows x64，匿名。默认列为[歌曲搜索或该站默认目录](../reports/history/150/provider-check-150.json)返回条数。[搜索、推荐与详情](../reports/history/150/catalog-check-150.json)记录了 205 个入口，188 个返回内容、4 个空结果、13 个失败或受限。前后两版的请求时间和返回内容不同。

[媒体首段抽查](../reports/history/150/stream-check-150.json)共 60 组。每组最多尝试前 3 个符合条件的候选，50 组取得播放首段、18 组取得下载首段，36 组取得歌词。汽水最多尝试 6 个。每次读取开头最多 8192 字节，关闭第三方解析。横线表示未测。实播验证及文件保存见[单独记录](../reports/verification.md)。

| 来源 | 默认 |
| --- | ---: |
| NC 网易云 | 30 |
| KG 酷狗 | 30 |
| QQ 音乐 | 30 |
| KW 酷我 | 30 |
| MG 咪咕 | 32 |
| XM 喜马拉雅 | 受限 |
| QI 千千音乐 | 30 |
| ME 猫耳 | 30 |
| HK 好看视频 | 受限 |
| DB 豆瓣 | HTTP 403 |
| DT 堆糖 | 30 |
| BI 哔哩哔哩 | 17 |
| HF HiFiTi | 20 |
| GG 咕咕 | 25 |
| FS 5sing | 10 |
| YY 音悦台 | ENOTFOUND |
| FA 发姐 | 30 |
| LZ 李志站 | 30 |
| QS 汽水 | 30 |

| 来源 | 目录有内容 / 总数 | 抽查 | 播放首段 |
| --- | ---: | ---: | ---: |
| NC 网易云 | 28/29 | 6 | 6 |
| KG 酷狗 | 21/21 | 5 | 4 |
| QQ 音乐 | 24/25 | 6 | 5 |
| KW 酷我 | 19/19 | 4 | 4 |
| MG 咪咕 | 20/20 | 5 | 3 |
| XM 喜马拉雅 | 1/5 | 2 | 0 |
| QI 千千音乐 | 14/14 | 4 | 4 |
| ME 猫耳 | 16/17 | 3 | 0 |
| HK 好看视频 | 1/3 | 1 | 1 |
| DB 豆瓣 | 3/8 | — | — |
| DT 堆糖 | 5/5 | — | — |
| BI 哔哩哔哩 | 7/8 | 6 | 6 |
| HF HiFiTi | 2/2 | 4 | 4 |
| GG 咕咕 | 2/2 | 4 | 4 |
| FS 5sing | 9/9 | 3 | 3 |
| YY 音悦台 | 0/1 | 1 | 0 |
| FA 发姐 | 2/2 | 2 | 2 |
| LZ 李志站 | 4/4 | 2 | 2 |
| QS 汽水 | 10/11 | 2 | 2 |

| 来源 | 下载首段 | 歌词 | 本轮观察 |
| --- | ---: | ---: | --- |
| NC 网易云 | 6 | 4 | 听歌总榜第 6 首解码和下载成功。周榜空。用户的首张歌单有完整样本。 |
| KG 酷狗 | 4 | 4 | 歌手 MV 可下载和回放。检索首段抽查未命中。 |
| QQ 音乐 | 1 | 4 | 用户资料沿用搜索卡，用户歌单与收藏专辑接口受限。检索和 MV 有完整样本。 |
| KW 酷我 | 0 | 4 | 以“轻音乐”另测可下载曲目后完整保存 M4A。 |
| MG 咪咕 | 0 | 5 | 歌手与歌词搜索本轮均返回内容。电台可分页。 |
| XM 喜马拉雅 | 0 | 0 | 电台目录可用。节目、主播、用户作品受限。 |
| QI 千千音乐 | 0 | 3 | 歌手、专辑、歌单及新歌均有结果，首段未验证下载。 |
| ME 猫耳 | 0 | 0 | 用户最新和最多播放各 4 项。节目返回分段清单，未通过解码。 |
| HK 好看视频 | 0 | 0 | 视频推荐可播，关键词和用户搜索受限。 |
| DB 豆瓣 | — | — | 部分电影目录和新碟可用，搜索或资料有 403 等限制。 |
| DT 堆糖 | — | — | 图集来源。修正关注列表短页，24 + 24 + 11 人与总数相符。 |
| BI 哔哩哔哩 | 2 | 2 | 用户检索有 412 和成功两次不同结果。榜单音频作者的热门作品可播。部分歌单仍限 3 首节选。 |
| HF HiFiTi | 0 | 4 | 按原帖指定的酷我播放器取流，实播来源单列为 KW。 |
| GG 咕咕 | 0 | 4 | 相似和热门歌曲均有首段。原帖播放器为 KW。 |
| FS 5sing | 3 | 0 | 公开用户原创前两页各 10 首，第 1 首保存 MP3 并重开。搜索昵称与主页名有差异。 |
| YY 音悦台 | 0 | 0 | 原版域名仍无法解析。 |
| FA 发姐 | 2 | 0 | 热门歌曲和 MV 均取得播放与下载首段。 |
| LZ 李志站 | 0 | 0 | 专辑曲目及 MV 有播放数据，下载未验证成功。 |
| QS 汽水 | 0 | 2 | 歌曲检索和歌单有播放数据，首位歌手作品为空。 |

### 用户主页和作品

[第一次检查](../reports/history/150/user-first-150.json)和[分页修正后的复查](../reports/data/user-check.json)以“周杰伦”检索，5sing 使用“音乐”。按原版对九站执行用户检索。HiFiTi 和咕咕另有编号入口，不计入昵称检索成功数。用户资料、作品、关注和粉丝可以分别失败。

- 网易云检索 30 条。首位用户公开歌单 25 张，关注 13 人，粉丝接口要求登录。总榜前两页各 30 条，周榜为空。点击网易云用户资料页的“所有时间”可查看总榜。
- 5sing 搜索 4 人，首位用户在搜索页与主页上的名称不同，保留原站的两份结果，作品按编号查询。猫耳检索 23 人，首位用户的关注列表前两页为 30 和 25 人。
- 哔哩哔哩首次检索返回 412，复查返回 20 人，资料可用。首位用户无音频，视频返回 -403，关注和粉丝返回 -352。另从榜单节选进入音频作者，热门列表返回 23 条。QQ 音乐检索 12 人，四个公开列表入口本次均受限。
- 堆糖检索 29 人。首位用户的关注接口请求 30 人，只返回 24 人。现按 `next_start` 请求后续页，核对 59 个不同编号。豆瓣、喜马拉雅和好看视频此批次无法打开用户搜索结果。
- [用户实播](../reports/history/150/user-decoder-check-150.json)与[首次下载](../reports/history/150/native-download-150.json)、[单项复测](../reports/history/150/native-retry-150.json)分别保存。首位用户或单件作品不能代表整站。

## 早期分站记录

按版本回查[0.5.0 至 0.14.0 的验收结果](sources-0.5-0.14.md)。旧版结论只适用于当时的接口与样本。

| 版本 | 验收范围 |
| --- | --- |
| <a name="electron-0140-分站验收"></a>[0.14.0](sources-0.5-0.14.md#detail-electron-0140-分站验收) | <a name="电台与节目"></a>[电台与节目](sources-0.5-0.14.md#detail-电台与节目)<br><a name="搜索和原版对照"></a>[搜索和原版对照](sources-0.5-0.14.md#detail-搜索和原版对照) |
| <a name="electron-0130-分站验收"></a>[0.13.0](sources-0.5-0.14.md#detail-electron-0130-分站验收) | <a name="歌手专辑和推荐"></a>[歌手、专辑和推荐](sources-0.5-0.14.md#detail-歌手专辑和推荐)<br><a name="搜索顺序与实播"></a>[搜索顺序与实播](sources-0.5-0.14.md#detail-搜索顺序与实播) |
| <a name="electron-0120-分站验收"></a>[0.12.0](sources-0.5-0.14.md#detail-electron-0120-分站验收) | <a name="同一关键词与-java-的对照"></a>[同一关键词与 Java 的对照](sources-0.5-0.14.md#detail-同一关键词与-java-的对照)<br><a name="歌单专辑与播放"></a>[歌单、专辑与播放](sources-0.5-0.14.md#detail-歌单专辑与播放) |
| <a name="electron-0110-分站验收"></a>[0.11.0](sources-0.5-0.14.md#detail-electron-0110-分站验收) | 逐站能力验证 |
| <a name="electron-0100-分站验收"></a>[0.10.0](sources-0.5-0.14.md#detail-electron-0100-分站验收) | 逐站能力验证 |
| <a name="electron-090-qq-音乐歌曲搜索复测"></a>[0.9.0 · QQ](sources-0.5-0.14.md#detail-electron-090-qq-音乐歌曲搜索复测) | 歌曲搜索复测 |
| <a name="electron-090-分站验收"></a>[0.9.0](sources-0.5-0.14.md#detail-electron-090-分站验收) | <a name="分类分页和音质"></a>[分类、分页和音质](sources-0.5-0.14.md#detail-分类分页和音质)<br><a name="如何复核"></a>[如何复核](sources-0.5-0.14.md#detail-如何复核) |
| <a name="electron-070-播放与下载复测"></a>[0.7.0](sources-0.5-0.14.md#detail-electron-070-播放与下载复测) | 播放与下载复测 |
| <a name="electron-060-播放与下载抽样"></a>[0.6.0](sources-0.5-0.14.md#detail-electron-060-播放与下载抽样) | 播放与下载抽样 |
| <a name="electron-050-歌手与用户页"></a>[0.5.0 · 详情](sources-0.5-0.14.md#detail-electron-050-歌手与用户页) | 歌手与用户页 |
| <a name="分类翻页与评论"></a>[0.5.0 · 分类](sources-0.5-0.14.md#detail-分类翻页与评论) | 分类、翻页与评论 |
| <a name="electron-050-逐来源实测"></a>[0.5.0 · 分站](sources-0.5-0.14.md#detail-electron-050-逐来源实测) | 逐来源实测 |
