# 千千音乐接口排查与数据修复建议

2026-12-20 · 轻音 0.23.0 工作区 · [千千音乐官网](https://music.taihe.com/) · [可重复运行的只读检查](../../tests/live/qi-audit.mjs)

**优先修复官网链接、推荐歌单和分类分页。** 初测还发现有效的纯文本歌词被丢弃，工作区并行改动后用相同样本复测已能取回。另确认六条轻音尚未调用的官网接口，分别用于旧编号转换、随机电台、精选视频和轮播推荐。本次只做排查，未改动音源、界面、曲库或媒体权限。

| 优先级 | 用户能看到的问题 | 证据与处理入口 |
| --- | --- | --- |
| 高 | 粘贴官网歌手、专辑、歌单链接无结果，打开 MV 跳到错误页面 | 官网域名 3 项识别均失败。MV 同域改用 `/mv/` 可核对作品。[链接与旧编号](#链接与旧编号) |
| 高 | 部分歌曲明明有歌词却显示无歌词 | 赵雷搜索首批 30 首均有 TXT 地址。两份有效正文初测被丢弃，复测均可读。[歌词与批量补全](#歌词与批量补全) |
| 高 | 首页少了主题歌单，分类页缺总数和末页状态 | 同批 32 行歌单，按编号去重有 30 或 31 张，轻音仅取 8 张。华语分类末页 19 张，来源总数 109。[推荐与分页](#推荐与分页) |
| 高 | 详情错配后可能把别的歌单或榜单曲目放进当前页 | 离线用请求编号 42、回包编号 43 复现。应对返回的父级编号做一致性检查。[详情与错误处理](#详情与错误处理) |
| 中 | 旧资源、随机电台、精选视频、榜单预览和 MV 对应歌曲缺入口 | [六条未接入接口](#六条未接入接口) · [歌手与榜单](#歌手与榜单) · [视频和媒体限制](#视频和媒体限制) |

## 范围和证据

对照官网页面、页面加载的公开脚本和轻音 [QI 来源声明](../../src/services/sources/qi/manifest.ts)、[目录实现](../../src/services/sources/qi/browse.ts)、[搜索](../../src/services/sources/qi/search.ts)、[歌手扩展页](../../src/services/profiles/extendedProfile.ts)。下文均为匿名读取，路径相对于 `/v1/`，参数省略公共请求字段。目录实测主要通过现有 [qiDirectory](../../src/services/catalogue/qiDirectory.ts) 访问 `music.91q.com`，成功样本业务码为 `22000`。另用 `music.taihe.com` 做同请求对照。日期、总数、推荐顺序和可见性只代表本次样本。

| 官网入口 | 当时加载的脚本 | 能核对的调用 |
| --- | --- | --- |
| [首页](https://music.taihe.com/)和[随机电台](https://music.taihe.com/radio/random) | [首页](https://static1-qianqian.91q.com/client/ca181cb.js) · [电台](https://static1-qianqian.91q.com/client/fade92a.js) | `index`、`banner/list`、`tracklist/category`、`tracklist/list`、`artist/list`、`video/recommend`、`radio/random` |
| [搜索](https://music.taihe.com/search?word=赵雷)和[单曲](https://music.taihe.com/song/T10064322160) | [路由与联想](https://static1-qianqian.91q.com/client/916a45f.js) · [搜索页](https://static1-qianqian.91q.com/client/5b984a7.js) · [单曲页](https://static1-qianqian.91q.com/client/e15aaa9.js) · [播放器](https://static1-qianqian.91q.com/client/bdad668.js) | `search/sug`、`search`、旧歌曲转换、`song/info` 逗号分隔批量请求、`song/tracklink` |
| [歌单](https://music.taihe.com/songlist)与[歌单详情](https://music.taihe.com/songlist/309519) | [列表](https://static1-qianqian.91q.com/client/5a89438.js) · [详情](https://static1-qianqian.91q.com/client/d5fd851.js) | `subCateId` 分类、`tracklist/info` |
| [歌手](https://music.taihe.com/artist)与[赵雷](https://music.taihe.com/artist/A10135332) | [歌手库](https://static1-qianqian.91q.com/client/835e7e4.js) · [歌手页](https://static1-qianqian.91q.com/client/206ee64.js) | 旧歌手转换、`artist/list`、`artist/info`、`artist/song`、`artist/album` |
| [专辑](https://music.taihe.com/album)与[《署前街少年》](https://music.taihe.com/album/P10004145875) | [专辑库](https://static1-qianqian.91q.com/client/4135a42.js) · [专辑页](https://static1-qianqian.91q.com/client/686dfbf.js) | 旧专辑转换、`album/list`、`album/info` |
| [视频](https://music.taihe.com/mv)与[《我的时光机》](https://music.91q.com/mv/V10000010699) | [列表](https://static1-qianqian.91q.com/client/e88dd9d.js) · [详情](https://static1-qianqian.91q.com/client/2ab95f0.js) | `video/list`、`video/info`、`/mv/:id` 页面路由 |

脚本文件名随官网部署变化。若链接失效，可从对应页面重新核对脚本。只读目录能力还包括项目已用的 `bd/category`、`bd/list`。未检查登录、收藏写入、购买或账户接口。

## 六条未接入接口

| 接口与请求样本 | 实测响应 | 接入价值及限制 |
| --- | --- | --- |
| `artist/artistid2asid?artistid=2517` | `data[].artistid → asid`，得到 `A10047720`，详情为薛之谦 | 旧歌手链接可恢复。`artist/info` 的 `trackTotal=2`，`artist/song` 也返回 2 首 |
| `album/albumid2psid?albumid=268275533` | `data[].albumid → psid`，得到 `P10002161940`，详情报 `23010` | 已验证转换，尚未验证此样本能取回专辑。`783596` 无有效映射 |
| `song/songid2tsid?songid=268275324,266069` | 两行按 `songid` 区分。首项 `tsid=T10045899897`，详情报 `23010`，次项无有效 `tsid` | 支持一批里部分命中。保留未匹配项，不把下一首错填到空位 |
| `radio/random`，无业务参数 | `data.result` 100 行、98 个独立 `TSID`，`total=100`、`haveMore=0`，前 30 行均能回查 `song/info` | 可建随机电台或发现入口。连续两次返回的编号全部重合，按编号去重，避免循环翻页或承诺每次刷新都会换歌 |
| `video/recommend?pageSize=8` | `data.result` 8 条与首页视频一致，和 `video/list` 前 30 条只重合 4 条，第二页仍是同 8 条 | 精选视频单独展示，保留视频库原有分页。只映射公开元数据，剔除 `path`、`allRate[].path` |
| `banner/list` | 8 条，`jumpType=2` 有 7 个专辑编号，`5` 有 1 个歌曲编号。`T10065727589` 回查为《闹剧天地》 | 首页 `index` 也给出轮播，已有数据时无需多发一次请求。官网代码还处理类型 6 的 MV，本批没有样本。只认已验证类型和编号，不直接打开远端下发的跳转地址 |

## 链接与旧编号

- 将 [赵雷](https://music.taihe.com/artist/A10135332)、[《署前街少年》](https://music.taihe.com/album/P10004145875)、[歌单 309519](https://music.taihe.com/songlist/309519) 分别传入 [artistInput](../../src/shared/artist.ts)、[albumInput](../../src/shared/album.ts)、[playlistInput](../../src/shared/playlist.ts)，均无结果。只把主机换为 `music.91q.com`，三项均返回 `QI` 和正确编号。两域名的页面还核对了 [单曲](https://music.taihe.com/song/T10064322160)，标题和资源编号一致。建议对两个主机做精确匹配，保留路径和输入校验。补齐当前返回空值的 `playlistLink('QI', '309519')`，按 `/songlist/309519` 回链。
- [当前 MV 外链生成](../../src/services/sources/qi/index.ts)使用 `music.91q.com/video/V10000010699`，实测 HTTP 404。保持主机、改用 [`/mv/V10000010699`](https://music.91q.com/mv/V10000010699) 后能核对编号和标题。`music.taihe.com/mv/V10000010699` 在本次匿名请求中返回 HTTP 403，不能据此断言所有页面都可互换主机。
- [旧歌手链接样本](https://www.cnblogs.com/nuochengze/p/13322625.html)和[旧歌曲、专辑链接样本](https://github.com/MoePlayer/APlayer-Typecho)只用于确定历史编号。直接把三枚旧数字传入各自的详情接口均得到 `23001`。按资源类型调用上表转换接口，核对回显的旧编号，再把 `asid` 传给 `artistCode`、`psid` 传给 `albumAssetCode`、`tsid` 传给 `TSID`。详情编号匹配后才可更新资源。数字歌单 ID 原样保留，不套用歌曲转换。
- 建议分别提示未找到旧编号、已转换但详情不可用、请求失败。不要把 `23010` 一概解释为下架或会员限制。此次只有歌手样本完成了旧编号到可用详情的全程验证。

## 歌词与批量补全

### 纯文本歌词的前后对照

[取词逻辑](../../src/services/sources/qi/lyrics.ts)会先按 `TSID` 匹配 `song/info`，再检查歌词主机和正文。初测时最后一步强制要求有分秒时间戳，导致有效纯文本也被丢弃。实测搜索“赵雷”第一页 30 首的歌词地址全部以 `.txt` 结尾。歌单 `309519` 前 30 首有 22 个 LRC 和 8 个 TXT 地址。以下 4 份做了实际读取，均为 HTTP 200。

| 样本 | 文件及正文统计 | 轻音初测 → 复测 | 现有解析器单独处理 |
| --- | --- | --- | --- |
| [《成都》](https://music.taihe.com/song/T10064322141) | TXT，1,228 字节，30 个非空行，无时间戳 | 空 → TXT | TXT，质量 1 |
| [《阿卜杜拉》](https://music.taihe.com/song/T10064322160) | TXT，1,452 字节，44 个非空行，无时间戳 | 空 → TXT | TXT，质量 1 |
| `T10065719601` | LRC，1,238 字节，36 个时间标记 | LRC → LRC | LRC，质量 2 |
| `T10038987124` | LRC，883 字节，34 个时间标记 | LRC → LRC | LRC，质量 2 |

初测对应 `d2dc3be` 中的千千取词判断。排查期间工作区出现独立的取词改动，去掉强制时间戳条件，改用已有解析器自动识别。以上复测由同一脚本在该工作区完成，这项运行时改动不属于本报告的提交。后续应继续用 [sourceLyrics](../../src/services/lyrics/sourceLyrics.ts) 按内容识别，并用 [lyricQuality](../../src/services/lyrics/localLyrics.ts) 评分。保留有效同步歌词优先级，缺同步时允许显示纯文本，禁用需要时间轴的操作。不要编造时间戳。保留同曲校验、超时、取消、字节上限、HTTPS 和精确主机限制。拒绝重定向到未知主机、HTML、JSON 错误、二进制、空白或占位内容。纯文本不能覆盖本地已有的有效同步歌词。

首页 9 首新歌的原始歌词地址使用 `static01.dmhmusic.com`。回查 `song/info` 后 9 首均得到现有可信主机 `static-qianqian.taihe.com` 的地址。可沿用详情取词路径，无须扩大主机范围。这里只核对地址，未读取这 9 份正文。

### 一批歌曲只查一次详情

官网播放器用 `song/info?TSID=T…1,T…2`。现有轻音主要在单首取词时调用，可复用来补封面、歌手编号、专辑、时长、歌词入口及音质资料。

| 输入 | 观察 | 建议 |
| --- | --- | --- |
| 赵雷首批 30 个 `TSID` | 返回 30 个匹配项，均带 `isrc`、`lyric`、`rateFileInfo`，共 10 张专辑 | 一页内按需查缺项。30 是实测规模，未测服务端上限 |
| `album/info?albumAssetCode=P10004145875` | `trackList` 10 首，歌曲标识在 `assetId`。增加一个重复输入后详情返回 11 行、10 个独立编号 | 请求可去重，按编号补回原位置，保留专辑顺序、重复项及本地编辑 |
| `T10064322141,T10045899897,T10064322160` | 只返回第一和第三首，缺失项没有占位 | 建立 `TSID` 索引并校验来源。禁止用响应下标配对，失败时继续显示已有资料 |

`album/info` 还返回 `upc`、`type`、`releaseDate`、`lang`、`genre`、`introduce`。轻音已处理专辑简介、日期、语言、流派和完整曲序，保留本地分页。`song/info` 的 `isrc`、`afReplayGain` 等字段可作为可选资料，先核实单位和用途，避免直接影响音量。不要用名称或 ISRC 覆盖不同来源、不同发行版本的身份。

## 推荐与分页

| 现有调用 | 公开样本 | 轻音缺项或可保留的行为 |
| --- | --- | --- |
| `index?type=song&pageSize=12` | 一次返回新歌 9、专辑 8、歌手 12、视频 8、4 组歌单各 8，另有轮播和导航。主题组随请求变化 | [browse](../../src/services/sources/qi/browse.ts) 按标题是否包含“歌单”过滤，只留下 8 张。按 `type === 'tracklist'` 选取，按 `id` 保序去重，保留主题名。初测 30 张，复测 31 张，32 行都有 `trackCount` |
| `index` 第二页 | 仍为相同 9 首新歌，尽管样本带有 `haveMore=1` | 维持推荐模块单页。更多新歌可走新歌榜，更多专辑走专辑库 |
| `tracklist/category`、`tracklist/list` | 5 组 70 个标签。默认列表共 1,125 张，前 30 张均有曲数 | [标签来源](../../src/services/catalogue/tagFeeds.ts)已接。补到卡片的 `trackCount`，不要误作播放量 |
| `tracklist/list?subCateId=2368&pageNo=4&pageSize=30` | 华语共 109 张，末页 19 张，`haveMore=0` | `discover('hot', '华语', 4, …, 'QI')` 返回 19 张，缺 `total` 和 `more`。[分类分支](../../src/services/catalogue/taggedOther.ts)直接返回卡片，需同普通目录一样透传总数和末页状态 |
| `tracklist/info?id=309519` | 两页分别 30、3 首，无交集。`trackCount=33`，标签含校园、校园民谣 | [歌单头部](../../src/services/catalogue/playlistInfo.ts)已有曲数和标签。继续按页取 `trackList`。可评估 `cateList`、`addDate`，不要把添加日期当作歌曲发行日 |
| `album/list` | 首批 30 张均有 `trackCount` | 新专辑卡片补曲数。[tiles](../../src/services/catalogue/catalogue.ts) 已支持第 5 项详情，沿用 `resultCount` 保留真实的 0 和未知值之间的差别 |

## 歌手与榜单

- `artist/list` 未筛选时总数 57,146，独立的 `recommend` 12 人与首页推荐一致，只有 6 人也在 `result` 首批 30 人中。可单列推荐，避免混入分页总数。当前卡片取 `country`，本批该值为空。`favoriteCount` 不能当粉丝数。
- 官网参数确实拼作 `artistFristLetter`。配合 `artistGender=男`、`artistRegion=内地` 和字母 Z 返回 99 人，前两页各 30 人无交集。分类入口同样会丢弃分页信息，宜与歌单分类一起修。
- `artist/info?artistCode=A10135332` 给出 62 首、13 张专辑、4 个视频，[歌手详情](../../src/services/catalogue/artistInfo.ts) 已读这些计数。`artist/song` 三页 30、30、2，共 62 个独立编号。`artist/album` 的 13 张专辑合计 61 首，都在歌曲列表中，仍少 1 首。`search?type=3&word=赵雷` 返回 14 张，含上述 13 张。歌手作品应各自按所属接口分页。
- `bd/category` 7 张榜均带 `trackList` 前 3 首。现有卡片取 `desc`，本批为空。可用前三首作预览，不当榜单总数。`bd/list?bdid=257852` 热歌榜两页 30、22 共 52 首。`257851` 新歌榜共 100 首，前两页各 30 首无重合。可从分类中核对标题和编号后复用热歌入口，避免永久写死编号。

## 视频和媒体限制

`video/list` 返回总数 1,552。首批 30 条均有 `playnum`、`originalReleaseDate`、`trackAssetCode`，其中 3 条关联多首歌曲。播放量已有通用处理。可补发行日期和关联歌曲入口。

`video/info?assetCode=V10000010699` 返回数组，需按 `assetCode` 匹配。《我的时光机》时长 223,054 毫秒，换算为 223.054 秒，有 5 档分辨率。`trackAssetCode` 有两个候选，`T10065456802` 和 `T10065457902`。`song/info` 均返回同名 223 秒歌曲，但所属专辑分别是 `P10004357451` 和 `P10004327400`。保留候选及专辑差异，由用户选择版本。不能直接拿 V 编号查歌词，或仅凭同名、时长近似认定唯一录音和同步关系。

| 匿名 `song/tracklink` 抽样 | 返回信息 | 结论边界 |
| --- | --- | --- |
| `T10064322141`《成都》 | `isVip=1`，有试听字段，无完整地址，歌词仍为 TXT，未见 `canDownload` | 可独立展示歌词。保持试听限制，不用试听片段充当完整资源 |
| `T10065419896`《晚风失约》，`rate=128` | `isVip=0`、`isPaid=0`，64 秒，有完整地址字段，未见歌词和 `canDownload` | [播放适配器](../../src/services/sources/qi/playback.ts) 可解析此样本的地址。仅核对元数据，未验证音频字节、完整播放或下载资格 |

搜索和浏览的音频映射可在来源明确提供时保留 `isVip`、`isPaid` 等提示，缺失保持未知。`rateFileInfo` 和 `allRate` 只描述目录档位。[音质映射](../../src/services/catalogue/catalogueQuality.ts) 已识别 3000 无损档，不能据此标为 Hi-Res。继续由 [媒体策略](../../src/services/media/mediaPolicy.ts) 按用途校验编号、试听、权限和时长。禁止从可见目录、可读歌词、存在媒体地址或缺少下载字段推断允许下载。勿缓存或记录签名媒体地址。

## 详情与错误处理

1. **防止取错列表。** 离线给 `playlistId` 和 `rankId` 传入 `term='42'`，分别返回 `data.id='43'` 和 `data.bdid='43'`，列表含一条有效曲目。两个分支都接受了这条曲目。专辑分支遇到不同的 `albumAssetCode` 会报 `schema id`。建议歌单和榜单在服务端提供父编号时做相同检查。`artist/song` 实测只有 `total` 和 `result`，不能强制要求缺失的父编号，也不能按第一位歌手删掉合作曲。
2. **区分请求错误和业务状态。** 静态检查发现 `qiDirectory` 遇到非成功业务码会先抛 `schema <errno>`，导致 [搜索解码](../../src/services/sources/qi/search.ts) 的 `22001 → restricted` 分支无法通过真实请求触发。该判断来自代码和模拟输入。本次未以登录态验证 `22001` 的具体语义。建议统一处理已明确的状态，未知业务码保留为可诊断的失败。
3. **目录域名可做有限容错。** 保持路径与业务参数不变，只更换目录主机，`music.taihe.com/v1/` 上的 `search`（赵雷、类型 1）、`song/info`（`T10064322160`）、`tracklist/info`（`309519`、每页 1 首）、`artist/info`（`A10135332`）均为 HTTP 200 和业务码 `22000`，与现用域名的结果身份一致。仅有这四项证据。若后续采用，限定已验证的只读路径和明确主机，在超时或服务端 5xx 时至多重试一次并共享总时限。取消、证书异常、限流、权限限制、身份不符或业务错误立即停止。不要扩展到歌词和媒体主机。

## 搜索边界

官网搜索页使用 `search` 类型 1、2、3 查询歌曲、歌手、专辑，页面大小分别为 20、18、15。轻音每页 30 的调用同样有效。`search/sug` 传空 `type` 和 `word=赵雷` 返回 1 条字符串，现有[联想实现](../../src/services/sources/qi/hints.ts)可用。下表区分额外试验和官网明确提供的功能。

| 额外试验 | 本次观察 | 处理建议 |
| --- | --- | --- |
| `search?type=0&word=赵雷` | 同时返回 `typeTrack` 20、`typeArtist` 1、`typeAlbum` 3 和 `displayorder`，未给各类总数 | 可选作综合预览。类型 1、2、3 分查得到歌曲首批 30、歌手 1、专辑 14，继续用于完整列表 |
| `search?type=4&word=民谣`，另给 `tracklist/list` 加 `word=赵雷` | 前者 `23001`，后者首批 30 个编号与未传关键词一致，标题命中 0 | 未证实站内歌单搜索。不能把默认列表包装成关键词搜索 |
| `video/list` 加 `artistCode=A10135332` | 前 30 个编号与未传时相同，赵雷命中 0，尽管歌手头部有 4 个视频 | 未证实歌手视频过滤。当前可用视频库和精选视频，不能填充为该歌手作品 |
| 用《成都》歌词片段查 `search` 类型 1 | 返回 2 条，均未命中该曲 | 未证实按歌词原文检索。`lyric` 是文件地址，取词能力不能证明支持搜词 |

本次页面和样本也未找到可验证的独立 MV 关键词搜索、评论、热搜词或相似歌曲接口。热歌榜和随机电台分别保留其原有语义。以上只说明本次证据不足，未对其他客户端或登录后能力作结论。

## 复测方法

在仓库根目录使用已安装依赖和 Node.js 26。联网脚本通过 Vite 加载真实适配器，匿名只读。无需登录，不写入用户资料，不输出歌词正文、原始回包或媒体地址。

```sh
node tests/live/qi-audit.mjs
npm test -- tests/unit/qi-service.test.ts tests/unit/catalogue.test.ts tests/unit/playlist-info.test.ts tests/unit/artist-pages.test.ts tests/unit/album-pages.test.ts tests/unit/entity-play-count.test.ts tests/unit/lyric-search.test.ts
node scripts/check-docs.mjs
```

- 联网脚本完成 15 组检查，覆盖本机链接识别、推荐模块、轮播、随机电台、精选视频、MV 关联、歌单分类末页、批量详情、三种旧编号和四份歌词。`links` 的布尔值依次对应歌手、专辑、歌单。`app` 表示当前轻音结果。`null` 表示当前没有值。`detail: 23010` 表示映射成功但未取到详情。脚本成功退出表示完成采样，已知缺失仍会如实显示。
- 离线回归 7 个测试文件、141 项通过。上文另列的跨域对照、页面路径、榜单和歌手分页、附加搜索试验、权限元数据及错编号模拟为本次单独抽查，未计入这 15 组脚本结果。
- 未登录，未执行桌面交互、音视频文件读取、播放、下载或付费操作。没有修改运行时实现，也没有把外部返回当作已修复的验收结果。
