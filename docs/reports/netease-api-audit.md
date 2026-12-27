# 网易云接口排查与数据修复建议

后续已接入并复测，见[网易云资料与获取接口接入验证](netease-api-verification.md)。以下保留接入前的观察。

2026-12-20 · LightMusic 0.23.0 工作区 · [laoshuikaixue/api-enhanced 4.41.1，固定提交 23d9e9d](https://github.com/laoshuikaixue/api-enhanced/tree/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module)

**先修歌单校验和精品歌单分页，再接节目详情与字幕。** 已知歌曲 ID 时，轻音现有的批量详情接口就能补齐多项资料。新增接口中，节目字幕、分角色署名、歌曲语种与 BPM、楼中楼都拿到了可解析的样本。匿名抽查两首歌，下载专用接口均未返回地址。

本次检查了参考快照的 459 个 `module/*.js` 文件名，按轻音的[网易云入口](../../src/services/sources/nc/manifest.ts)、共享目录、资料、歌词和媒体模块筛选并阅读相关实现。只核对读取、补齐与故障恢复。登录、云盘写入、社交操作、签到等未纳入缺口统计。本文记录建议，未改运行逻辑。

- 表中的链接指向参考项目的路由实现，`/api/` 开头的路径是它请求的网易云接口。路由和上游路径可能不同，一个路由也可能合并多次请求。
- **实测**使用 Node.js 26.15.0 匿名查询。默认用 `music.163.com/api/` 的 GET，标明 WEAPI、EAPI 的样本借用轻音[请求函数](../../src/services/integrations/neteaseApi.ts)，候选路径仅在独立探测进程中调用。未运行第三方服务。`code` 是业务码。只读取元数据和一份节目时间文本，未请求音视频文件。
- **离线**通过 Vite 加载项目函数并传入构造响应。**待验**只有代码或文档依据。匿名抽样不能用来推断其他地区、账号或发行件表现。

## 歌单缺曲与分页

### 先辨认缺的是编号还是详情

[当前列表](../../src/services/sources/nc/browse.ts)按 `trackIds` 排序，每页 30 条，缺少名称或整行缺失时批查详情。榜单也走这个入口。参考项目的 [`/playlist/track/all`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/playlist_track_all.js) 依次调用 [`/playlist/detail`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/playlist_detail.js) 对应的 `/api/v6/playlist/detail` 和 [`/song/detail`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/song_detail.js) 对应的 `/api/v3/song/detail`，中间按 `offset/limit` 切 ID。它能补齐已知 ID 的详情，无法找回来源未列出的 ID。

实测公开歌单 `2936255937`。`trackCount` 均为 300。`tracks` 条数只统计首个响应内的歌曲对象。

| 参数 | `trackIds` 条数 |
| --- | --- |
| `n=1&s=0`，轻音[歌单资料](../../src/services/catalogue/playlistInfo.ts) | 300<br>**`tracks` 条数** 1 |
| `n=1000&s=0`，轻音列表 | 300<br>**`tracks` 条数** 10 |
| `n=100000&s=8`，参考项目默认值 | 300<br>**`tracks` 条数** 10 |

轻音直接打开第 10 页，返回 30 首，`total=300`、`more=false`。此例不需要调大 `n`。可让资料页和曲目页共享一次经校验的 ID 列表，以来源、歌单 ID 和版本隔离，刷新时失效。先比较请求次数和首屏耗时，`n=1` 会增加首页待补的歌曲数。

- **输入** 请求歌单 42，响应 `playlist.id=43`<br>**现有结果** 曲目页接受了另一张歌单，资料页已有[不匹配检查](../../src/services/catalogue/collectionInfo.ts)<br>**建议验收** 先核对响应 ID，再读曲目和补查。错单不得写入缓存或收藏
- **输入** 顺序 `[1,2,1,3]`，内嵌 1，详情只回 9 和 2<br>**现有结果** 正确排除 9，保留重复项，返回 `[1,2,1]`，总数 4<br>**建议验收** 保留原顺序与缺失位置，提示 1 项未取到。未返回原因时不要标成下架
- **输入** 同上，详情返回 `code=502`<br>**现有结果** 整页抛错，内嵌项也无法展示<br>**建议验收** 对暂时故障保留已知项并提示重试。取消立即退出，受限与空单分开，残页不能覆盖完整旧记录
- **输入** `trackCount=4`，只给 `trackIds=[{id:1}]`<br>**现有结果** 曲目页函数返回 `total=1, more=false`<br>**建议验收** 分开记录来源声明数和可枚举数。没有下一批 ID 时停止翻页并标注不完整，不能凭数量补造曲目

### 精品歌单与相关歌单

- 用途 [`/top/playlist/highquality`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/top_playlist_highquality.js)
  - 实测证据 [标签分支](../../src/services/catalogue/taggedMusic.ts)固定 `lasttime=0`，第 2 页直接返回空。实测 `/api/playlist/highquality/list` 传 `cat=全部&limit=30&total=true`，首批 30 张、`total=402, more=true`。用末条 `updateTime=1661918330000` 作 `lasttime` 再获 30 张，交集 0
  - 建议 按分类保存上一批末尾时间，重复游标时停止。默认[热门页](../../src/shared/recommendationPresets.json)混合精品和普通歌单，普通分支仍用 `offset`，单独计算各自的下一页
- 用途 [`/playlist/detail/rcmd/get`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/playlist_detail_rcmd_get.js)
  - 实测证据 歌单 `2936255937` 的[现有网页解析](../../src/services/catalogue/related.ts)得到 5 张。`/api/playlist/detail/rcmd/get` 传 `playlistId`、`scene=playlist_head`、`newStyle=true` 得 6 个不同的 `data.recPlaylist[].playlist`，均有 ID、名称和封面且排除本单
  - 建议 可优先读结构化结果，按 ID 去重。两组推荐可能不同，不能用于补原歌单缺曲
- 用途 [`/playlist/detail/dynamic`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/playlist_detail_dynamic.js)、[`/album/detail/dynamic`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/album_detail_dynamic.js)
  - 实测证据 同单返回 `playCount/bookedCount/commentCount/shareCount`。专辑 `34209` 返回收藏、点赞、评论、分享，未见播放量
  - 建议 按需刷新计数。缺字段保留旧值，区分收藏与播放，动态响应不改曲目顺序

## 歌曲资料与本地匹配

### 复用已经取回的歌曲详情

[搜索补全](../../src/services/sources/nc/search.ts)会为缺封面、模糊封面以及歌词搜索中缺音质的记录批查详情，最多 30 个 ID。实测现有 [`/cloudsearch`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/cloudsearch.js) 搜“晴天”首批 30 首均有封面和音质。另测 [`/search`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/search.js) 的 `/api/search/get`，首批 30 首均缺这两项，交给 `enrich` 后均补齐。轻音实际的瞬时故障备用路径是 [`/api/search/get/web`](../../src/services/search/searchApi.ts)，这次对照没有测该备用路径。

离线给 `decode` 传入 `{id:347230,name:"X",ar:[],al:{}}`，再给 `enrich` 返回同 ID、`dt=326000`、含歌手、专辑、封面、`sq` 和 `mv=376199` 的详情。封面、音质已恢复，时长仍为 0，歌手和专辑为空，`releaseId/mvId` 缺失。

建议让搜索和歌单共用一套补全逻辑，利用已请求的批量详情填空。按请求集合与返回 ID 核对，`dt` 从毫秒换为秒，`ar` 同时补显示名和歌手 ID，`al` 补专辑名、ID 和封面，`mv` 走[现有绑定规则](../../src/services/media/mvBinding.ts)。同步更新曲目与 `remote` 的对应字段。保留已有有效值和手工修改。仅缺 MV 时无需逐首探测，`mv=0` 也可能确实没有 MV。

### 可以按需新增的接口

- 参考路由及实际路径 [`/song/creators`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/song_creators.js) · `/api/song/creators`
  - 样本与可补内容 `songId=347230` 返回 `data.songCreatorsRoleVos` 共 11 组，含作词、作曲、编曲、制作人、录音、混音等，成员在 `creatorMetaVOS`
  - 接入边界 详情页按 `roleName` 分组，保留多人和工作室。有效 `artistId` 才链接，避免把所有人并入演唱者
- 参考路由及实际路径 [`/song/wiki/summary`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/song_wiki_summary.js) · `/api/song/play/about/block/page`
  - 样本与可补内容 同曲返回 4 个区块。`SONG_PLAY_ABOUT_SONG_BASIC` 内有 8 项，按 `creativeType` 读取 `language/bpm` 的 `uiElement.textLinks[0].text` 得到粤语和 76，还能看到曲风和获奖信息
  - 接入边界 按区块代码和类型定位，缺项跳过。BPM 与[乐谱](../../src/services/catalogue/sheets.ts)上的改编速度分开。[`/song/wiki/info`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/song_wiki_info.js) 的另一种页面结构待验
- 参考路由及实际路径 [`/song/music/detail`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/song_music_detail.js) · `/api/song/music/detail/get`
  - 样本与可补内容 同曲 `data.songId` 一致，`sq` 有 44100 Hz，`jm` 有 192000 Hz，另有 `db/je/sk/vi`。各档有 `br/sr/size`。本例 `hr` 缺失
  - 接入边界 详情中可展示来源标称参数。保留[目录五档](../../src/services/catalogue/catalogueQuality.ts)和[实际交付音质](../../src/shared/quality.ts)各自的含义，不能用 `jm` 推定 `hr` 或取流资格
- 参考路由及实际路径 [`/song/copyright/rcmd`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/song_copyright_rcmd.js) · `/api/song/copyright/rcmd`
  - 样本与可补内容 EAPI 查 `songid=27946878`，`originSong.id` 一致，`rcmd.id=4888613`。GET 查 `186016` 只见原曲和类型
  - 接入边界 可提供“其他版本”供用户选择。不同 ID 分开保留，单独核验时长、版本和可用性，不自动替换收藏、歌词或下载任务
- 参考路由及实际路径 [`/search/match`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/search_match.js) · `/api/search/match/new`
  - 样本与可补内容 用[公开示例](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/public/docs/home.md#L4662-L4678)的《富士山下》、陈奕迅、259.21 秒及示例文件的 MD5（作为 `persistId`），命中 `65766`，时长 258902 毫秒。省略摘要时这次返回 0 首
  - 接入边界 [本地补全](../../src/main/library/metadataFill.ts)目前只把标题和歌手组成查询，匹配后填空，保留撤销。该方案涉及额外的文件指纹，默认保持现状。本次没有读取用户文件，单例也不能证明摘要始终必填

**单曲播放量仍缺可靠来源。** [`/song/red/count`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/song_red_count.js) 对 `347230` 返回红心计数，匹配示例里的 `playedNum/dayPlays` 都是 0。详情的 `pop`、歌单播放量、MV 播放量和用户个人听歌记录都不能填成单曲全站播放量。

## 节目详情与时间文本

一集节目涉及三个 ID。实测 [`/dj/program/detail`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/dj_program_detail.js) 对 `/api/dj/program/detail?id=3733885729` 返回节目介绍、封面和时长 852662 毫秒，并能对应到以下用途。

| 标识 | 样本 |
| --- | --- |
| `program.id` | `3733885729`<br>**轻音可以怎样使用**　节目详情、评论、节目原页和时间文本。现有[评论](../../src/shared/comments.ts)已按节目取 ID |
| `mainSong.id` | `3465063439`<br>**轻音可以怎样使用**　保留给音频解析。用它查普通歌曲歌词，`lrc.lyric` 长度为 0 |
| `radio.id` | `795023396`<br>**轻音可以怎样使用**　返回所属电台，继续用[电台详情](../../src/services/catalogue/radioInfo.ts)和 [`/dj/program`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/dj_program.js) 查整台节目 |

**已验证的字幕来源。** [`/voice/lyric`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/voice_lyric.js) 把路由的 `id` 转为 `/api/voice/lyric/get` 的 `programId`。上例详情的 `existLyric=false`，独立请求仍返回 `data.lyricUrl`。将其限定在网易云 `.music.126.net` 子域、改用 HTTPS 并禁止跳转，得到一份 JSON。`duration=852662`，共 122 个 `sents`，首句起点 1120，末句终点 849900，单位为毫秒。内容有 `beg/end/name/speaker` 和 `sylls[].beg/end/name`。这里只验证结构和时间范围，未验证逐字同步精度。

[现有取词](../../src/services/sources/nc/lyrics.ts)只查歌曲接口。离线将一条 `sents` 交给[现有 JSON 解析器](../../src/services/lyrics/localLyrics.ts)得到 `Invalid lyrics`。建议按节目 ID 单独请求，验证域名、协议、响应上限和时间范围。先转句级时间，字级数据异常时保留整句。不能把地址本身写成歌词，也不能把 `existLyric=false` 作为唯一的拦截条件。

另有两个无需新增请求就能检查的问题。

- [节目推荐](../../src/services/sources/nc/browse.ts)的 30 条原始记录均有正数 `listenerCount`，均无 `playCount/listenCount`。项目返回 30 条，0 条带播放量。[通用计数](../../src/shared/playCount.ts)未读取这个字段。可先按“收听人数”单列，未核实统计口径前不并入播放次数。
- 打开来源页时，[网易云适配器](../../src/services/sources/nc/index.ts)给本例生成 `#/song?id=3465063439`。[节目输入与链接](../../src/shared/radio.ts)只支持喜马拉雅和猫耳的单集直达。可补网易云 `program` 链接和明确的 `id:编号` 输入，同步实现 `programLink`、适配器 `program` 和来源页，避免走到猫耳分支。实际网页跳转仍待验。节目搜索“音乐”前两页有 19、20 条且无交集，首批原始也是 19 条，不能仅按不足 20 条停止。

## 搜索与歌词

- 参考接口 [`/search/lyric`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/search_lyric.js) · `/api/search/resource/lyric`
  - 实测结果 WEAPI 查“故事的小黄花”，`limit=30`，`offset=0` 与 `20` 各返回 20 首，歌曲 ID 无交集，两次均为 `totalCount=60, more=false`。每批 `resources[].song` 都能解码，`matchedLyric` 均能被[现有高亮函数](../../src/services/lyrics/lyricSearch.ts)命中
  - 轻音建议 主路 `cloudsearch type=1006` 同词首批 30 首全部命中，保留主路。备用接口按实际返回的原始条数推进，校验总数、空页、重复 ID 和游标停滞。避免套用每页 30 的页码后漏 10 首。只取纯文本，不渲染远端高亮 HTML
- 参考接口 [`/search/song/list/page`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/search_song_list_page.js) · `/api/search/song/list/page`
  - 实测结果 “晴天”以 `scene=normal, limit=30, offset=0` 走 GET 和 WEAPI 都得到 `code=400`。GET 换成文档示例“如果呢”也为 400
  - 轻音建议 暂不替换主路。合法空结果、受限、限流与网络异常分开处理，不能对受限结果继续轮询
- 参考接口 [`/search/hot/detail`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/search_hot_detail.js) · `/api/hotsearchlist/get`
  - 实测结果 返回 `data[]` 20 项，含 `searchWord/score/iconType`。当前 `/api/search/chart/detail` 返回 `data.itemList` 20 项
  - 轻音建议 热搜主路超时或结构变更时可选用，分别适配不同结构。数量相同不代表顺序相同
- 参考接口 [`/lyric/new`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/lyric_new.js) 和 [`/lyric`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/lyric.js)
  - 实测结果 对 `347230`、`186016`、`1901371647` 比较。现行 `/api/song/lyric/v1` 的版本参数 `-1` 与参考项目的 `0` 加 `cp=false,kv=0` 返回的 LRC、YRC、翻译和罗马音长度逐项相同。末首两种参数均有 9869 字符 YRC，旧 `/api/song/lyric` 无 YRC
  - 轻音建议 维持当前逐字优先和同响应内的逐行回退。旧接口仅列为待验证的逐行补救，未找到旧接口独有的成功样本。排除明确纯音乐、未收录、取消和受限情况

## 歌手、榜单、评论和视频

**可补入口 · 样本与集成位置**

- **[`/artist/desc`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/artist_desc.js)、[`/artist/follow/count`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/artist_follow_count.js)** [歌手资料](../../src/services/catalogue/artistInfo.ts)取 `/api/artist/head/info/get`。`id=11127` 另查 `/api/artist/introduction` 有 9 段介绍，`/api/artist/follow/count/get` 有 `data.fansCnt`。可按需展开长简介或显示人数，无需拉粉丝列表
- **[`/artist/top/song`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/artist_top_song.js)、[`/artist/songs`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/artist_songs.js)** 同歌手 `/api/artist/top/song` 有 50 首。现有 `/api/v1/artist/songs` 按热度取前 30 首，加上参考参数 `work_type=1,private_cloud=true` 后首批 ID 与总数 2586 均相同。保留全量分页，热门精选可另列
- **[`/toplist/detail`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/toplist_detail.js)、[`/toplist/detail/v2`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/toplist_detail_v2.js)、[`/top/list`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/top_list.js)** 现用 `/api/toplist` 与 `/api/toplist/detail` 均有 66 项，后者首项含 3 首摘要。`/api/toplist/detail/v2` 返回 7 组，适合分组展示。热歌榜 `3778678` 走 v6 有 200 个 ID，GET `/api/playlist/v4/detail?n=500&s=0` 返回 `code=400`。继续用 v6 取曲目
- **[`/comment/floor`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/comment_floor.js)** [现有评论](../../src/services/catalogue/comments.ts)展示主列表附带的回复。实测歌曲 `347230` 热评首条 `showFloorComment.replyCount=74`，内嵌无 `comments`。传 `threadId=R_SO_4_347230`、该条 `parentCommentId`、`time=-1,limit=20` 到 WEAPI `/api/resource/comment/floor/get`，父评论 ID 一致，返回 20 条、`hasMore=true`。可按需展开，后续按返回 `time` 续查，按评论 ID 去重并与主列表游标隔离
- **[`/mv/detail`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/mv_detail.js)、[`/mv/detail/info`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/mv_detail_info.js)** MV `376199` 的 `/api/v1/mv/detail` 和[现有](../../src/services/media/mvDetails.ts) `/api/mv/detail?type=mp4` 均为 317490 毫秒、240 和 480 两档。v1 多了 `videoGroup`，`brs` 是含 `br/size/point` 的数组，旧版是按清晰度索引的对象。不能将 v1 数组直接交给[旧地址回退](../../src/services/sources/nc/playback.ts)。`/api/comment/commentthread/info` 可独立刷新点赞、转发、评论
- **[`/mlog/music/rcmd`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/mlog_music_rcmd.js)、[`/video/detail`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/video_detail.js)** [关联视频](../../src/services/media/songVideos.ts)已有 Mlog 推荐、ID 转换和空列表时查正式 MV。歌曲 `347230` 本次只返回正式 MV `376199`。若推荐请求直接抛错，当前不会进入空列表分支。可对暂时故障单独保留已绑定 MV。短视频 `/api/cloudvideo/v1/video/detail` 仍待验，需先区分短视频、Mlog 与正式 MV

## 播放和下载的验证边界

[当前音频解析](../../src/services/sources/nc/playback.ts)的原生播放与下载都请求 [`/song/url/v1`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/song_url_v1.js) 对应的 <samp>/api/song/enhance/player/url/v1</samp>，再按用途检查。参考项目还列出 [`/song/download/url/v1`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/song_download_url_v1.js) 对应的 <samp>/api/song/enhance/download/url/v1</samp>。下表只比较轻音 EAPI 对 `level=standard` 的响应，未测试参考项目的 XEAPI 播放传输、登录态、第三方解析或媒体解码。

| 歌曲 ID | 播放接口 |
| --- | --- |
| `347230` | 顶层 `code=200`，同 ID 条目 `code=-110`，无地址<br>**下载专用接口**　HTTP 200，`code=301` |
| `186016` | 顶层 `code=200`，同 ID 条目 `code=404`，无地址<br>**下载专用接口**　HTTP 200，`code=301` |

这两首都未验证到匿名可用的下载地址。[`/check/music`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/check_music.js) 主要判断两层业务码，无法证明媒体完整可播。继续保留[试听、限制和用途检查](../../src/services/media/mediaPolicy.ts)及[媒体响应校验](../../src/services/online.ts)。详情中的 `privileges` 可按 ID 帮助诊断，不能据其宣称能播放或下载。受限时停止，不将版本推荐直接作为原录音继续尝试。

另外，简要百科 [`/ugc/song/get`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/ugc_song_get.js)、[`/ugc/album/get`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/ugc_album_get.js)、[`/ugc/artist/get`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/ugc_artist_get.js)、[`/ugc/mv/get`](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/module/ugc_mv_get.js) 的 GET 样本分别为 `347230`、`34209`、`11127`、`376199`，均返回 `code=301`。匿名补资料优先用上文已验证的详情与分角色署名。

## 复核方法

从仓库根目录在 Node.js 26 下执行。初查工作区的 7 个文件、149 项测试通过，其中包含未随报告提交的封面测试。下面只列可从提交快照复跑的目录、歌曲字段、歌单、歌词、评论与关联视频测试。候选接口的联网抽样和离线复现单独进行。

```sh
npm test -- tests/unit/catalogue.test.ts tests/unit/search-fields.test.ts tests/unit/playlist-info.test.ts tests/unit/comment-pages.test.ts tests/unit/lyric-search.test.ts tests/unit/linked-video.test.ts tests/unit/artist-pages.test.ts tests/unit/album-pages.test.ts tests/unit/entity-play-count.test.ts
node scripts/check-docs.mjs
```

离线复现可沿用[歌词搜索测试](../../tests/unit/lyric-search.test.ts)的请求替身，分别向 `browse({source:'NC',kind:'playlistId',term:'42',page:1,signal})` 和 `decode → enrich` 提供上面的最小输入。联网复测时分别记录原始条数、解析条数、ID 交集、业务码和分页信息。歌单推荐、评论热度、搜索排序及访问条件会变化，样本计数不应写成长期断言。
