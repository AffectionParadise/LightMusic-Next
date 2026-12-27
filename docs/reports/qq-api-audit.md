# QQ 音乐接口排查与数据修复建议

2026-12-20 · 轻音 0.23.0 工作区 · [L-1124/QQMusicApi 快照 06692aa](https://github.com/L-1124/QQMusicApi/tree/06692aa1e68e0b5c3fadab75b04fab2b42a84314)

[查看接入后的实测结果与未开放项目](#接入后逐项复测)

**优先修复相关内容空白、数字专辑 ID、歌单创建者跳转和歌手页 MV 署名。** 四项都有可复现的输入。批量查询能修复部分旧记录，也能把 MV 关联的数字歌曲 ID 转为可打开的曲目。新增入口中，节目搜索和曲谱目录已有较完整的样本。

本次对照[来源声明](../../src/services/sources/qq/manifest.ts)、共享目录、资料、歌词和媒体服务。参考仓库是社区维护的 Python 客户端。**实测**指 Node.js 26 匿名读取公开资料，使用轻音现有的桌面搜索或按 [qqRequest](../../src/services/catalogue/catalogue.ts) 的方式调用 `musicu.fcg`。文中的业务码指 `req.code`，不代表 HTTP 状态。**离线**指把构造的响应交给现有函数。**待验**仅有源码依据。未运行上游客户端、使用登录态、修改曲库或请求音视频流。数字均为当日样本。

## 相关歌曲与歌单

从歌曲打开相关内容，[related](../../src/services/catalogue/related.ts) 先用 [qqSongDetail](../../src/services/media/songVideos.ts) 将 MID 转为数字 `songid`，再分别请求 `get_simsongs` 和 `get_related_gedan`。两个旧接口都能成功返回空数组。对同一首歌分别请求 [TrackRelationServer](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/song.py#L387-L437) 的两个方法，得到下表。

- 歌曲 ID **97773《晴天》**
  - 现有相似歌曲 0 · GetSimilarSongs 12
  - 现有相关歌单 0 · GetRelatedPlaylist 3
- 歌曲 ID **764256《一眼万年》**
  - 现有相似歌曲 5 · GetSimilarSongs 17
  - 现有相关歌单 0 · GetRelatedPlaylist 3
- 歌曲 ID **101834242《LOVE OPTIONS》**
  - 现有相似歌曲 5 · GetSimilarSongs 20
  - 现有相关歌单 0 · GetRelatedPlaylist 1

- `music.recommend.TrackRelationServer.GetSimilarSongs` 传 `{songid}`，读取 `vecSong[].track`。实测《晴天》直接把外层交给 [qqSong](../../src/services/catalogue/catalogue.ts) 得到 0 首，先取 `track` 得到 12 首。三组样本的 MID 各自唯一，均排除了原曲。
- `GetRelatedPlaylist` 首次传 `{songid, vecPlaylist: []}`，读取 `vecPlaylist[].tid/title/creator/cover/songNum`。沿用旧字段 `dissname/imgurl` 得到 0 张，按新字段得到 3 张。`hasMore=1` 时回传上批的 `tid` 数组，《晴天》下一批 3 张与首批没有重复。
- 建议两栏独立处理。先在旧接口成功但为空时补查对应栏，校验 `retcode`、去重并保留另一栏结果。权限拒绝、请求取消和响应异常各自保留原语义。换一批指推荐刷新，不承诺能遍历所有歌单。

## 批量补全与身份校验

- 输入与现象 **只剩数字歌曲 ID 或缺少媒体 MID**
  - 实测结果 [CgiGetTrackInfo](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/song.py#L248-L293) 按 3 个数字 ID 和另一组 3 个 MID 查询，分别返回 3 项 `tracks`。《晴天》的 `id=97773`、`mid=0039MnYb0qxYhV`、`file.media_mid=003Qui1q2u1Zho` 各有用途
  - 修复位置与条件 用歌曲 MID 打开曲目，数字 ID 关联评论和推荐，媒体 MID 仅给对应录音的文件解析。可补时长、歌手、专辑、MV 和目录音质。保留本地条目 ID、队列顺序、重复项与用户标签
- 输入与现象 **单首详情**
  - 实测结果 [get_song_detail_yqq](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/song.py#L365-L385) 传 `song_id: 97773` 或正确的 `song_mid` 返回同一首，传 `song_mid: "97773"` 返回业务码 404
  - 修复位置与条件 共用详情校验，核对请求所用 ID 和已知的另一标识。当前[歌词](../../src/services/sources/qq/lyrics.ts)、[媒体 MID](../../src/services/media/mediaRequests.ts)、[片段](../../src/services/sources/qq/index.ts)和[关联视频](../../src/services/media/songVideos.ts)分别取详情，可在同一会话内合并相同请求
- 输入与现象 **数字专辑 ID**
  - 实测结果 [专辑输入](../../src/shared/album.ts)接受 `8220`，缺 MID 的 [songFields](../../src/services/catalogue/songFields.ts) 也可写入数字 `releaseId`。实测 [browse 和 albumFields](../../src/services/sources/qq/browse.ts) 都报 `schema 104400`。用 [GetAlbumDetail 与 GetAlbumSongList](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/album.py#L22-L77) 传 `albumId: 8220`，得到《叶惠美》、`albumMid=000MkMni19ClKG`、`totalNum=11`
  - 修复位置与条件 仅对已确认的正安全整数走 `albumId`。核对 `basicInfo.albumID` 和 `albumMid` 后统一两路请求与 [withAlbum](../../src/services/catalogue/collectionInfo.ts) 的身份，保留不匹配拒绝。详情的 `albumMid` 与上游拼写 `albumMId` 本次均成功
- 输入与现象 **歌单创建者无法点击**
  - 实测结果 歌单 `7707261125` 的 `dirinfo.creator.encrypt_uin` 带尾部星号。[用户校验](../../src/shared/user.ts)接受，[collectionInfo](../../src/services/catalogue/collectionInfo.ts) 丢弃 `ownerId`，[标题栏](../../src/renderer/src/features/catalogue/PlaylistHeader.tsx) 因而仅显示文字。离线 `abc*`、`abc**` 可复现
  - 修复位置与条件 仅 QQ 歌单创建者复用 `validUserId`，保留字符原样。三颗星、全零、其他平台和专辑歌手仍按各自规则拒绝非法值。恢复跳转后，主页能否取数需独立判断

**批量查询的最小复现**。向 `music.trackInfo.UniformRuleCtrl.CgiGetTrackInfo` 传下列参数。有效 ID 之间插入 `0` 后只返回两行。将数组改为 `[97773,764256,97773]` 后返回三行，含重复项。不要用返回下标配对。

```json
{
  "ctx": 0,
  "client": 1,
  "ids": [97773, 0, 764256],
  "types": [0, 0, 0],
  "modify_stamp": [0, 0, 0]
}
```

MID 查询将 `ids` 换成 `mids`，按标识类型分批，保留对应歌曲类型。建议按页去重请求，按原顺序回填，只补缺项。若已知 ID 与 MID 冲突、单项缺失或取消，则保留原条目。无 QQ 标识的本地文件仍走[按标题、歌手和版本匹配](../../src/main/library/metadataFill.ts)。

## 歌手、MV 与榜单

- **[歌手 MV](../../src/services/profiles/profiles.ts)**
  - 样本和可用字段 歌手 `0025NhlN2yWrP4` 首批 30 条 `GetSingerMvList` 全部有 `pubdate`，解析后 0 条有歌手名。向 [get_video_info_batch](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/mv.py#L13-L54) 传前 5 个 VID，5 条均返回同 VID 与 `singers`
  - 建议 扩展现有 [qqMvInfo](../../src/services/media/mvDetails.ts) 支持小批量 `vidlist`，按 VID 回填 `singers[].mid/name` 和发布时间。保留合唱者顺序，不能直接把页面所属歌手填入每一条。列表已有 `total` 可交给分页逻辑
- **MV 反查歌曲**
  - 样本和可用字段 现有 `required` 未请求 `related_songs`。加入该字段后，`w0026q7f01a` 返回 7 个数字 ID，批查 7 首均有 MID 和标题，只有 6 首的 `mv.vid` 指回原视频。另一条 `n0016orz0e6` 有 3 个关联 ID
  - 建议 可新增“相关歌曲”，严格区分关联、明确绑定和默认版本。《晴天》的 `GetSongRelatedMv` 仍为空，应保留[官方 MV 回退](../../src/services/media/songVideos.ts)。上游的 [lastmvid](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/song.py#L439-L461) 翻页待验
- [歌手资料](../../src/services/catalogue/artistInfo.ts)与[专辑列表](../../src/services/profiles/profiles.ts)
  - 样本和可用字段 [GetSingerDetail](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/singer.py#L354-L407) 开启 `photos` 后有 38 项，含 `ex_info.area/genre/birthday` 等资料。当前专辑接口有 `total=43`。新 `GetAlbumList` 同样报 43，`types:[0]` 报 18。旧相似歌手接口有 10 项，`GetSimilarSingerList` 有 5 项
  - 建议 按需补照片、地区、风格、列表总数。新接口适合增加录音室、现场、EP 分类。`GetSingerMvTag` 有 8 项，可配合 `GetSingerMvList.tagid`。保留旧相似歌手入口
- [歌手分页参数](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/singer.py#L409-L478)
  - 样本和可用字段 同一歌手，`GetSingerSongList` 传 `num:3` 得 3 首，按上游传 `number:3` 得 30 首。新专辑接口 `number:5` 也返回 30 张，另一次 `num:5, types:[0]` 返回 5 张
  - 建议 现有网关继续用 `num`。切换平台或筛选时单独核验返回条数与第二页起点
- **[榜单](../../src/services/sources/qq/browse.ts)**
  - 样本和可用字段 热歌榜 26 的当前 `musicToplist.ToplistInfoServer.GetDetail` 和[上游版本](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/top.py#L24-L64) 均报 `data.totalNum=300`，首条 ID 均为 764256。现有实现仅读 `songInfoList`
  - 建议 直接读 `data.topId/totalNum/period`，按 `data.song[].songId` 对齐 `rank/rankType/rankValue`。跨期重新取首页，勿把榜单热度当歌曲累计播放量

## 搜索与节目

现有 [QQ 桌面搜索](../../src/services/search/searchApi.ts) 查询“周杰伦”，单曲、歌手、专辑、歌单、MV、用户分别解析出 30、12、30、30、30、54 条。歌词片段检索另得 30 条。[上游搜索类型与分页](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/search.py#L25-L52) 提供了可直接验证的新入口。

- **节目专辑与单集**。用现有 `qqSearch` 搜“故事”，`search_type=15` 读取 `body.album.list`，`18` 读取 `body.song.list`。两类各取两页，每页 30 项，同类两页间 MID 无重复。首张节目专辑 `002qjuVq0iug1k` 经现有专辑入口得到 784 集的总数，首批 30 集均指向该专辑。类型 18 的首批 30 项均可由 `qqSong` 解析，首条详情 MID 与专辑匹配。接入时要给[节目分发](../../src/services/catalogue/discover.ts)单独传递类型，[来源声明](../../src/services/sources/qq/manifest.ts)增加入口后仍需防止落入普通单曲搜索。未验证节目播放。
- **已有字段**。歌手卡片可补 `songNum/albumNum/mvNum`，专辑和歌单可补 `song_count`，用户可补 `fans_num/diss_num`，MV 可核对 `publish_date/singer_list`。[分类浏览](../../src/services/sources/qq/browse.ts)未透传 `meta.nextpage`。歌词样本满 30 条但 `nextpage=-1`，用户样本 `perpage=30` 却有 54 项。优先依据有效翻页标记，避免按条数猜测，也不要将 `estimate_sum` 当精确总数。
- **封面**。歌词搜索“故事的小黄花”的 30 项中 10 项缺专辑图，批查这 10 个 MID 仍无专辑 MID。其中 2 项带 `album.pmid`，当前 `qqCover` 拒绝这两个值。按[上游图片规则](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/models/base.py#L284-L303)拼接 T002 进行 HEAD 检查，两次均为 HTTP 200、JPEG、8312 字节。仍可能是占位图。先验证实际内容，再允许受限字符集的图片标识。歌手头像可作占位，勿写成专辑封面或发行 ID。
- **搜索备选**。`music.smartboxCgi.SmartBoxCgi.GetSmartBoxResult` 实测有 20 条 `items`，可对照现有 [smartbox_new](../../src/services/sources/qq/hints.ts)。匿名网关用“周杰伦”请求 [do_search_v2](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/search.py#L112-L162) 和 [DoSearchForQQMusicMobile](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/search.py#L245-L314) 均报 2001。保留桌面搜索，移动端能力需按其平台条件另验。

## 歌单、用户与推荐

- [CgiGetDiss](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/songlist.py#L32-L82) 在歌单 `7707261125` 上，以轻音的 `onlysong` 或上游的 `onlysonglist` 配合标签、用户和顺序选项请求，首页都返回 30 首，前两首相同。[现有请求](../../src/services/sources/qq/browse.ts)分三页得到 30、30、6 首，`hasmore` 依次为 1、1、0，`dirinfo.songnum` 与 `total_song_num` 都是 66。未复现缺曲。建议读取内层 `code/subcode`、声明的 `dirinfo.id`、`hasmore` 和过滤信息。计数冲突、重复页或受限响应应保留原歌单并提示未取全，不能把 0 当作清空指令。
- [用户资料](../../src/services/catalogue/userInfo.ts)依赖之前的搜索卡片，[公开列表](../../src/services/profiles/qqUser.ts)的创建歌单先请求 200 条再本地切页。用上述公开歌单创建者的加密 UIN 调 [GetHomepageHeader](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/user.py#L51-L71) 报 10000，歌手 MID 请求同方法也报 10000。此环境下无法确认能补主页。[GetPlaylistByUin](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/user.py#L231-L254) 使用数字 UIN，[CgiGetPlaylistFavInfo](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/user.py#L300-L333) 和 [CgiGetAlbumFavInfo](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/user.py#L373-L409) 分别以 `uin`、`euin` 传加密标识。三项待验，不能互换身份或将不可见的收藏标记为空。
- [推荐歌单与雷达](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/recommend.py#L105-L158) 可作为独立发现入口。`music.playlist.PlaylistSquare.GetRecommendFeed` 传 `From=0, Size=5` 得 5 项 `List[].Playlist`，`FromLimit=400`。以 400 续取又得 5 项且 `HasMore=false`。`TrackRelationServer.GetRadarSong` 首页有 10 项 `VecSongs[].Track`。匿名结果不能标成个人推荐。

## 署名、曲谱和歌词

- 现有缺口 **版本与标签**
  - 《晴天》实测 [GetOtherVersionSongs](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/song.py#L463-L480) 传 `songmid` 得 10 项 `versionList`，均非原 MID。[GetSongLabels](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/song.py#L401-L412) 传 `songid` 得 10 项 `labels`
  - 接入条件 做成可选版本和标签。不能自动替换原录音、歌词、收藏或下载目标
- 现有缺口 **制作名单与发行资料**
  - 《晴天》实测 [SongProducer](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/song.py#L482-L499) 传 MID 或 ID 均得 10 组 `Lst[].Title/Producers`，有作词、作曲、编曲、混音等。歌曲详情有 `info.company/genre/lan/pub_time`，`time_public=2003-07-31`，`index_album=3`，`bpm=0`
  - 接入条件 按角色取 `Name/SingerMid`，与表演歌手分开。BPM 为 0 视为未知。采信来源资料前核对录音，保留本地标签和已有测量
- 现有缺口 **曲谱**
  - 《晴天》实测 [HasSheetMusic 与 GetMoreSheetMusic](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/song.py#L501-L570) 传 `songMid`，列表另传 `begin=0,end=100,scoreType=-1,ttype=0`。21 项均匹配 `songMID` 且含 `scoreMID/scoreName/picURLs`
  - 接入条件 现有[开关](../../src/shared/sheets.ts)和[预览服务](../../src/services/catalogue/sheets.ts)仅支持网易云。先接目录，分来源校验曲谱归属、可预览范围和图片主机。未打开谱图
- 现有缺口 **收藏量**
  - 《晴天》实测 [GetSongFansNumberById](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/song.py#L571-L585) 同时查两个数字 ID，`m_numbers` 和 `m_show` 分别为数值和格式化文本
  - 接入条件 独立展示收藏人数，不能填入[播放量](../../src/shared/playCount.ts)或本地听歌历史
- 现有缺口 **逐字与辅助歌词**
  - 《晴天》实测 [GetPlayLyricInfo](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/lyric.py#L20-L65) 的 `songMID`、`songMid`、`songId` 三组普通请求均返回 `songID=97773` 且有时间标记。上游逐字请求返回 `qrc=1, crypt=1`，[当前普通歌词分支](../../src/services/sources/qq/lyrics.ts)的文本检查无法识别
  - 接入条件 保留原有逐字请求和普通歌词回退，先按格式分流。[GetSingingAnnotationsInfo](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/lyric.py#L66-L137) 表示有助唱标注，`IsAIDictExists` 为假。多风格翻译仅确认有响应字段，未验证有效内容

## 评论和播放边界

[现有评论](../../src/services/catalogue/comments.ts)通过 H5 接口读取，歌曲 97773、专辑 8220、MV `w0026q7f01a` 的最新页都得到 25 条。专辑 MID 和数字 ID 结果一致，可研究用已校验的 `basicInfo.albumID` 减少单独的购买页查询。

- [GetCmCount](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/comment.py#L51-L82) 的歌曲、专辑计数分别为 411606、11276，H5 同期为 230665、8019。统计范围存在差异，尚未确认差异成因。不要把不同接口的总数拼进同一个分页器。
- [GetNewCommentList、GetHotCommentList、GetRecCommentList](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/comment.py#L24-L215) 传 `BizType=1`、`BizId="97773"`、`PageSize=5`，按各自参数从第 0 页递增并回传末项 `SeqNo`。最新两页为 5、5 条，热门为 6、5 条，两组各自无重复，末项游标均为空串。推荐页有非空游标，第二页 5 个 `CmId` 却全部重复。建议按 ID 去重，遇到重复页停止。H5 的 MV 类型 5 和[新模型的 4](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/models/comment.py#L11-L26) 不能混用。
- [GetSongTsCmList](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/comment.py#L217-L259) 得 5 条时刻评论，有 `SongTsElems`、`HasMore` 和 `NextPos`。可用于进度条互动，时间单位和对应版本仍待验。评论位置不能推断副歌起止。

**播放与歌词的离线复现**。以下仅验证解析器的行为，没有证据表明线上会发送这些冲突数据。

1. 歌曲 MID 为 `testMid`、数字 ID 为 99，构造详情返回 `otherMid` 和 55。[qqMediaId](../../src/services/media/mediaRequests.ts) 接受了另一首的媒体 MID，[歌词服务](../../src/services/sources/qq/lyrics.ts) 随后请求 55，普通歌词回退也接受了 `songID=55` 的带时标文本。建议统一校验请求 MID、已知数字 ID 与响应身份，冲突时不回填。
2. 对[当前取址分支](../../src/services/sources/qq/playback.ts)模拟 320 kbps 播放，外层成功、同 MID、无其他限制标志。工作区已有的 `104003` 分支会立即拒绝。`104004`、`104013` 在地址为空时均发出第二次请求，带占位地址时均返回地址。[上游结果模型](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/models/song.py#L21-L50) 分别标注为授权取址失败与设备受限。建议拒绝显式非零结果中的地址，将设备限制与正常空地址分开处理。错误码含义需在对应网关进一步确认。
3. 轻音用 `vkey.GetVkeyServer.CgiGetVkey`，上游另有 [UrlGetVkey](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/song.py#L312-L363) 和 [GetMvUrls](https://github.com/L-1124/QQMusicApi/blob/06692aa1e68e0b5c3fadab75b04fab2b42a84314/qqmusic_api/modules/mv.py#L55-L80)。当前 MV 参数名为 `request_typet`，上游为 `request_type`，模块和参数值也不同。只列为待验差异。保留[试听、完整性、下载资格和主机检查](../../src/services/media/mediaPolicy.ts)，目录中的文件大小和付费字段不能证明获得播放或下载授权。

## 回归建议

优先把数字专辑、创建者尾部星号、推荐数据嵌套、批查缺行与乱序、MV 歌手缺失和拒绝码写入固定响应测试。随后按上面的公开样本核验首页、续页、空结果、取消和失败回退。匿名测试不要求固定推荐条数，检查身份、顺序和翻页终止条件。涉及媒体的变更另行核验合法授权下的实际响应和解码。本次仅交付排查报告。

## 接入后逐项复测

2026-12-20，Windows、Node.js 26、匿名公开请求。上文保留接入前的接口对照。下表记录轻音实际解析的结果。推荐、榜单和评论会变化，复测时以身份、顺序、权限和翻页条件为准。

| 入口或问题 | 处理与实测 |
| --- | --- |
| 只有数字 ID 或资料缺失 | [批量补全](../../src/services/catalogue/qqTracks.ts)把 97773 还原为《晴天》的 MID，补出歌手、专辑、媒体 MID 和 MV，时长 269 秒。另查 3 个 MID 均命中。只补缺项，保留本地歌曲键、用户标题和现有文件，不全库改写 |
| 数字专辑 | 分别用 8220 和 `000MkMni19ClKG` 打开《叶惠美》，两次均为 11 首，逐首顺序一致。桌面端显示专辑名和《晴天》 |
| 公开歌单 | 7707261125 的创建者标识保留尾部星号。三页分别取到 30、30、6 首，合计 66 首，最后一页停止。内层错误、过滤、身份与数量冲突走失败分支 |
| 相关推荐 | 《晴天》《一眼万年》《LOVE OPTIONS》分别得到 12、5、5 首和 3、3、1 张歌单。旧接口正常返回空列表才补该栏。《晴天》换批后新增 3 张，与首批无重复 |
| 其他版本与制作资料 | 《晴天》另有 10 个版本，制作名单与发行资料共 18 行，含词曲作者、厂牌、发行日期、流派、语言、标签、收藏人数、社区评论数和助唱标注可用性。未将 0 BPM 当作测量值 |
| 歌词与搜索 | 逐字请求解析出 69 行 QRC 歌词。歌词检索“故事的小黄花”返回 30 首且停止续页。对同名异曲、详情 ID 冲突和普通歌词回退另做离线校验 |
| 搜索结果与提示 | 搜“周杰伦”得到歌手 12、专辑 30、歌单 30、MV 30、用户 54，建议显示 12 条。检查歌手作品数量、专辑及歌单曲数、用户粉丝和歌单数、MV 署名与日期 |
| 节目 | 搜“故事”，单集和节目专辑各取两页，每页 30 项。打开首张专辑，首批 30 集归属一致，总数 784 集 |
| 歌手 | 周杰伦的公开写真 38 张，专辑两页 30 加 13 张。录音室、现场和 EP 各得 18、7、3 张。歌手简介保留生日，不把地区、流派的数字编码直接当文案 |
| MV | 歌手 MV 首批 30 条全部有署名，第二页另有 30 条。取得 8 项分类数据，分类 1 首批 30 条，来源报总数 241。《晴天》可见官方 MV，`w0026q7f01a` 反查 7 首相关曲目，不自动改变原录音绑定 |
| 榜单与发现 | 热歌榜 26 总数 300，前两页首位分别为 1 和 31。排名按歌曲 ID 对齐，切期回到首页。公开歌单推荐分两批共 40 张，雷达首页 10 首，第二页有新增 |
| 评论 | H5 歌曲最新、热门、专辑最新、MV 最新分别为 25、30、25、25 条。社区最新两页为 15、15 条，热门为 16、15 条，样本页间无重复。歌曲 H5 首次请求遇到 HTTP 5xx 时才用社区列表，后续沿用其游标和总数。时刻评论单次 20 或 30 条报 10000，改用 15 条并按 NextPos 再取一次，得到 30 条 |
| 曲谱 | 《晴天》取得 21 条，首个可预览样本 3 页，首图返回 200。隔离资料目录的桌面端成功解码图片。仅接受同一歌曲、指定图片主机和曲谱路径 |
| 授权与媒体 | 匿名请求《晴天》返回 104003，MV 各档未给地址，节目首条也未取得完整媒体。没有进行完整播放或真实下载。离线验证 104003、104004、104013 带地址和空地址都立即停止，正常空地址和试听标志单独处理 |

**仍保留的限制**

- 公开歌单创建者的列表请求受限，收藏歌单与专辑接口均返回 `hide=true`。不把私密收藏显示为空，也不把加密标识当成数字 UIN。
- 缺图样本中有两条共用同一 PMID，返回的 JPEG 逐字节相同，大小 8312 字节。无法确认是对应发行的封面，暂未写入。
- 上述三首歌曲的 `GetSongRelatedMv` 均未给出可翻页列表，保留官方 MV 回退。没有证据支持修改 `lastmvid` 翻页参数，也未在媒体受限后切换其他取址服务。
- 移动端搜索返回 2001、主页接口返回 10000、推荐评论第二页重复，均未切换为默认路径。未验证登录态、特定设备权限或多风格翻译。助唱标注仅显示来源是否有该资料。

**复测命令**

- `npm test -- tests/unit/qq.test.ts` 检查身份冲突、缺行、取消、权限、翻页与预览归属。
- `node tests/live/qq-catalogue.mjs` 对公开样本逐项断言。加 `--media` 后额外请求小范围媒体响应，单列不可用项。收到响应也不能证明完整播放。
- `npm run build` 后运行 `node tests/e2e/qq-catalogue.mjs`。脚本使用独立临时资料目录和静音窗口，检查数字专辑、键盘进入关联页、曲谱解码、节目、榜单、雷达、推荐歌单、写真、MV 分类及英文深色界面下的专辑筛选。
