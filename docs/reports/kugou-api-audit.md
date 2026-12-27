# 酷狗接口排查与数据修复建议

后续接入范围、使用入口和复测结果见[酷狗资料修复与联网验证](kugou-api-verification.md)。下文保留接入前的现场记录。

2026-12-20 · 轻音 0.23.0 工作区 · [MakcRe/KuGouMusicApi 快照 0837216](https://github.com/MakcRe/KuGouMusicApi/tree/0837216da2e6ebeddd181455bf208becea77ecfa)

**建议先补榜单和歌词搜索的专辑名，修复旧歌单读取，再完善合唱署名与评论回复。** 扩展取址前先检查异常状态和试听标志。当前证据不足以把新版取址接口当作稳定回退。

本次对照[酷狗适配器](../../src/services/sources/kg/)、共享目录和媒体策略，含工作区已有的移动端搜索回退和文件校验改动。上游是社区维护的 Node.js 封装。下文短路径指其[模块路由](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/server.js#L104-L132)，长路径指实际请求。**实测**用 Node.js 26 匿名读取公开元数据，网关请求复用轻音的 [kgCatalogue](../../src/services/catalogue/kgCatalogue.ts)，部分参数与上游客户端不同。**离线**表示使用构造的响应调用现有函数。**待验**只表示有源码依据。未运行上游服务，未读取个人曲库、登录、下载媒体或修改产品代码。

## 最值得先做的修复

- **TOP500 与新歌**
  - 实测缺口 [目录映射](../../src/services/sources/kg/browse.ts)中，榜单 `8888` 和默认新歌首页各 30 首，两页都有专辑 ID，均缺专辑名
  - 可用的修复方式 [`/krm/audio`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/krm_audio.js) 每页批量查一次，两页各补回 30 个专辑名。每条的发行条目 ID、专辑 ID 和主哈希均匹配，时长差均小于 1 秒
- **歌词搜歌**
  - 实测缺口 用“原谅我这一生不羁放纵爱自由”搜出 30 首，30 首有歌词命中，均无专辑名和 `qualityType`。其中 29 首有专辑 ID，29 首有 HQ 哈希
  - 可用的修复方式 同一批量接口有 29 首通过上述核对且有专辑名。余下 1 首保留空值。音质可直接从已有 `HQ/SQ/Res` 的 `Hash/FileSize` 归一到[音质判断](../../src/services/catalogue/catalogueQuality.ts)，无需额外请求
- **高解析音质**
  - 实测缺口 TOP500 中 18 首有非零 `hash_high` 和正数 `filesize_high`，轻音已将这 18 首标为最高目录档，但 `hrHash` 整页为空
  - 可用的修复方式 现有映射只读 `res_hash/resHash`。增加 `hash_high` 并校验格式，18 个值与批量详情一致。`hash_super` 单独处理，不混入此档。目录档位不能证明有播放或下载权限
- **榜单尾页**
  - 实测缺口 `v3/rank/song` 报 `total=500`，每页 30 首，第 17 页返回 20 首。[discover](../../src/services/catalogue/discover.ts) 的 `total` 和 `more` 都未赋值
  - 可用的修复方式 现有 `pull` 已读到总数，可对 `rankId/rising/new` 复用 [playlistPage](../../src/services/catalogue/catalogue.ts)。验收时第 17 页应停止翻页，缺少总数时按原始行数判断
- **合唱署名**
  - 实测缺口 郁可唯 `6539` 热门前 30 首中，轻音有 27 首带歌手 ID。《知否知否》《纸船》《情人咒》只有组合显示名
  - 可用的修复方式 [`/artist/audios/new`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/artist_audios_new.js) 的 `songs[].authors[].base` 提供有序署名，30 首与旧页逐项同 ID。仅补查这 3 首时 `/krm/audio` 也全部匹配原哈希并返回双人署名

### 按已有标识选择接口

- 手里已有的数据 **发行条目 `album_audio_id` 或 `MixSongID`**
  - 上游与实际路径 [`/krm/audio`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/docs/README.md#L2350-L2364) → `POST /kmr/v2/audio`。注意路由拼写顺序不同
  - 能补什么 `data` 为 `{entity_id}` 数组，`fields=base,album_info,authors.base,audio_info`，另可选 `tags,tagmap,extra`。读 `base.album_audio_id`、`album_info.album_name/cover`、`authors[].base`、`audio_info.hash/timelength`。批量结果经轻音封装后在 `list`，按 ID 回填，检查每项 `__status`
- 手里已有的数据 **只有音频哈希**
  - 上游与实际路径 [`/audio`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/audio.js) → `POST /v1/audio/audio`
  - 能补什么 通过现有 HTTPS 网关查 3 个哈希，均返回原哈希、`audio_id`、文件标题、毫秒时长和分档信息，未返回专辑或发行条目 ID。可补录音资料，无法据此确定发行版本
- 手里已有的数据 **只有专辑 ID**
  - 上游与实际路径 [`/album`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/album.js) → `POST /v1/album`
  - 能补什么 通过 HTTPS 网关一次查 `973001,983378`，返回《乐与怒》《海阔天空》、发行公司、语言、封面和日期。可合并 [playlistAlbums](../../src/services/sources/kg/browse.ts) 目前按专辑逐个发出的请求，沿用缓存及取消机制

**身份校验**　BEYOND《海阔天空》的 `ID=MixSongID=32155307`，`audio_id=3261014`，`album_id=973001`。现有榜单、歌单和[分类推荐](../../src/services/catalogue/taggedKugou.ts)在字段缺失时可能用 `audio_id` 或哈希作 `remote.id`。仅凭它是数字无法确定能查发行详情。应在读取原始行时保留 ID 来源，避免把回退 ID 传给发行详情或评论。只接受安全整数范围内可无损转换的数字 ID。

**回填规则**　每页汇总缺字段的条目，按 ID 去重查一次，再按原顺序分发。保留重复出现的曲目。已有专辑、哈希或时长冲突时停止自动合并，不能用同名结果覆盖用户字段。`audio_info.timelength` 和下文聚合专辑的 `audio_info.duration` 实测为毫秒，轻音存秒。复用[可取消的资料补查](../../src/services/catalogue/songFields.ts)，补查失败仍显示原页。[搜索补查](../../src/services/online.ts)仅在 `withCovers` 开启时调用 `enrich`，榜单、歌单和歌词搜歌另走 `browse`。

## 旧歌单如何恢复

[歌单资料](../../src/services/catalogue/playlistInfo.ts)和[曲目页](../../src/services/sources/kg/browse.ts)分别读取歌单。曲目页对非数字全局 ID 先查 `v5/special/info_v2`，若无法转数字，再尝试旧 `v2/get_other_list_file`。对照[上游给出的两个公开样本](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/docs/README.md#L1978-L2027)，两张歌单的现有曲目入口均报 `restricted`。第一张的资料请求为 `status=0, errcode=1001`，项目报 `schema`。

**全局 ID · [`/playlist/detail`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/playlist_detail.js) 批量结果 · [`/playlist/track/all`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/playlist_track_all.js) 结果 · 当前数字 ID 入口**

- **`collection_3_1863870844_4_0`**
  - `/playlist/detail` 批量结果 `specialid=6353754`，`list_ver=217`，47 个位置，公开
  - `/playlist/track/all` 结果 偏移 0 和 30 返回 30、17 行，其中 26、15 行带曲名、哈希和 `mixsongid`。其余 6 行只有 `fileid` 和 `shield=1`
  - 当前数字 ID 入口 `v3/special/info` 回显同一全局 ID，报 41 首，曲目页为 30 + 11
- **`collection_3_2093906551_8_0`**
  - `/playlist/detail` 批量结果 `specialid=6601530`，`list_ver=184`，98 个位置，公开
  - `/playlist/track/all` 结果 仅查首页，30 行都有曲名、哈希、署名和专辑名
  - 当前数字 ID 入口 资料接口回显同一全局 ID，报 98 首，未核对全单

1. **先验证归属。** 全局 ID 优先按类型查 `POST /v3/get_list_info`，按 `global_collection_id` 匹配并检查公开、发布与删除状态。若需转数字，核对 `global_specialid` 回显。离线模拟映射接口只返回 `specialid`，当前代码会继续读该数字歌单，只有全局 ID 明确冲突时才拒绝。明确拒绝访问时应停止，不能把所有错误当成空单。
2. **同一歌单全程用同一套分页。** `GET /pubsongs/v2/get_other_list_file_nofilt` 按 `begin_idx=(page-1)×pagesize` 读 `songs`，首屏带 `list_info`，第二页样本缺少全局 ID 和版本回显。按原始行数推进，保留受限位置提示。第一张只能确认 41 首可识别，不能声称恢复 47 首。41 行的 `name` 均含“歌手 - 曲名”，仅在前缀与署名一致时剥离。17 行缺专辑名且没有有效专辑 ID，补查也未取得专辑名。
3. **不要跨接口拼接文件。** 第一张的两种结果各 41 首，39 首发行条目 ID 相同，只有 18 首连主哈希也相同。其余 21 对的 `audio_id` 一致、时长差小于 1 秒，批量详情的主哈希均与全局歌单一致。差异原因仍未知。保留原记录，不跨哈希套用音质、校验值或下载断点。
4. **补分享链接识别。** [上游分享模块](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/playlist_share_official.js)使用 `activity.kugou.com/share/v-a00a45b0/index.html` 和 `global_specialid`。[当前解析](../../src/shared/playlist.ts)离线可识别裸全局 ID，不能识别这个长链接。建议只解析限定主机和路径上的参数，忽略占位 `specialid`，不请求粘贴地址。[`/playlist/track/all/new`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/playlist_track_all_new.js) 面向账户自建或收藏的 `listid`，不适合修复公开歌单。

## 专辑、搜索与歌手页

- 用途 **专辑详情和曲目合并**
  - 已核对的接口和结果 [`/album/audios`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/album_audios.js) → `GET /openapi/v1/union/album/audios`。`973001` 返回 `album_info` 和 `song_data.song_list`。12 首 ID、顺序和主哈希与旧页一致，每页 5 首时实测 5 + 5 + 2
  - 接入时要注意 现有 [withAlbum](../../src/services/catalogue/collectionInfo.ts) 已补齐首屏专辑名，但 12 首均缺歌手 ID。新接口 12 首带署名、11 首带 MV、8 首带高解析哈希，还可补滚石唱片、粤语、`album_tags[].desc` 和 `extend.disc/sort`。显式传 `pagesize=30`，上游默认 50。若合并为一个请求，避免重复触发 `albumFields`
- 用途 **单曲搜索**
  - 已核对的接口和结果 [`/search?type=song`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/search.js) → `/v2/search/song`。搜“海阔天空”前两页各 30 首，均可由现有 `decode` 解析，两页 ID 无交集。首页 30 首带歌手 ID，18 首带高解析哈希
  - 接入时要注意 [现有入口](../../src/services/sources/kg/search.ts)的 Web 主请求本次也返回 30 首。单独测移动端 `v3/search/song` 有 30 首，缺歌手 ID 和 `res_hash`。主请求首页正常返回空结果或发生短暂故障时，可评估优先用新版补查。保留限流、取消、权限拒绝与分页边界，本轮未复现线上空页
- 用途 **搜索卡片**
  - 已核对的接口和结果 已接 `/v1/search/` 下的 `album`、`author`、`special`。搜“海阔天空”各返回 30 行，首行分别带 `songcount`、`AudioCount`、`song_count`。歌单还有 `gid` 和 `specialid`
  - 接入时要注意 当前只向 [tiles](../../src/services/catalogue/catalogue.ts) 映射主标识、名称、副标题和图。可利用第五项 `trackCount`，并保留歌单的全局 ID 和数字 ID。专辑 `sorttype=1,searchsong=1` 有结果，排序准确性待验
- 用途 **歌手详情**
  - 已核对的接口和结果 [`/artist/info`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/artist_info.js) → `/mobiles/api/v3/singer/info`。`6539` 携带 `with_listener_index=1,with_long_intro=1` 返回月、年听众和长简介。`/artist/audios/new` 实际为 <code>/openapi/kmr/v2/<wbr>audio_group/author</code>，`sort=1` 取热门，`2` 取最新
  - 接入时要注意 [现有资料](../../src/services/catalogue/artistInfo.ts)主用 `/kmr/v3/author`，有粉丝及作品数。听众与粉丝分开，富文本清理后再展示。`authors[].base` 需要先展开，现有 `kugouAuthors` 只读扁平对象
- 用途 **MV 搜索和分类**
  - 已核对的接口和结果 [`/search?type=mv`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/search.js) → `/v1/search/mv`。搜“海阔天空”返回 30 行，都有 `MixSongID`、`MvHash` 和 `Pic`，其中 3 行指向 `32155307`，7 行标官方，4 行标 UGC。当前 MV 搜索映射的 30 行均无歌手 ID
  - 接入时要注意 借助 `Singers[].id` 补署名，用 `MixSongID` 筛关联候选。多个视频不能直接绑定首项。已有[歌手视频](../../src/services/profiles/profiles.ts)可传 [`tag_idx`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/artist_videos.js)，`6539` 的官方分类 `18` 报 128 条，取到 5 条。现场、饭制和歌手发布分类待验

## 歌词、评论和其他可用数据

- **歌词候选**　[现有实现](../../src/services/sources/kg/lyrics.ts)取 `lyrics.kugou.com/search` 的第一个候选，再尝试 KRC、LRC。`32155307` 实测返回 18 个候选。离线输入首项缺必要字段、第二项完整，函数只发出搜索请求就结束。建议先过滤无效项，再按曲名、歌手、版本和毫秒时长排序，限制重试次数。上游 [`/search/lyric`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/search_lyric.js) 对应 `lyrics.kugou.com/v1/search`，带发行 ID、哈希和时长时实测 HTTP 200、正文 0 字节，无法证明优于原路径。歌词候选和按歌词搜歌是不同接口。
- **评论回复**　[现有热门与最新](../../src/services/catalogue/comments.ts)查 `32155307` 各返回 30 条。热门页 30 条 `reply_num` 都大于零，其中 2 条含 `replys`，轻音解析出 0 条内嵌回复。先传入第四项 `replys`，补读子项 `user_name` 和 `like.likenum`。[`/comment/floor`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/docs/README.md#L3417-L3437) 使用评论的 `special_child_id` 作为 `childrenid`，顶层 `id` 作 `tid`。热门首条按此查询返回 5 条，误用 `special_id` 得到 `status=1,err_code=60102`。
- **评论主列表**　[`/comment/music/main`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/comment_music_main.js) → `/commentmain/v1/cmtlist`。同一首歌带评论池 `code`、`mixsongid` 和 `extdata` 取 5 条，附 20 个热词及 2 个分类，省略 `code` 的样本失败。主列表和楼层的 `list` 在响应根部，现有 `kgCatalogue` 默认只返回 `data`，实测两次都变成空对象。需为这两条路径读取根对象及 `err_code`，不能把错误当成没有评论。
- **榜单和期数**　[`/rank/list`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/rank_list.js) 返回 65 个不同 ID，覆盖旧目录的全部 56 个。新增 9 个榜中只有 3 个能沿用现有曲目页，详见下表。[`/rank/info`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/rank_info.js) 查 `8888` 返回当期 `rank_cid=232414` 和 3 条摘录，[`/rank/vol`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/rank_vol.js) 返回 6 组年份及 `vols[].volid`。往期曲目 [`/rank/audio`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/rank_audio.js) 未验证成功，保留当前曲目页。
- **歌单分类**　[`/playlist/tags`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/playlist_tags.js) → `/pubsongs/v1/get_tags_by_type` 返回 6 组 `tag_id/tag_name/son`。当前[分类入口](../../src/services/catalogue/playlistTags.ts)使用 `v3/tag/list` 的 `children`。应按对应分类服务验证标签 ID，再交给推荐页。
- **音乐指数**　[`/song/exponent`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/song_exponent.js) 查 `32155307` 有日期、排名、指数、累计听众及增量。可单列，不能把 `listener_num`、`heat`、收藏数或指数写入[播放次数](../../src/shared/playCount.ts)。历史趋势和指数榜待验。
- **曲谱**　[`/sheet/song`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/sheet_song.js) 查 `68435136`、吉他、`level=0` 返回 1 条曲谱目录，含 `opern_id`、作者、调性和开放状态。轻音[目前仅开放网易云曲谱](../../src/shared/sheets.ts)。[详情](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/sheet_detail.js)、预览许可和格式仍需核验，不能套用现有图片域名或把文件字段当公开预览。
- **听书**　[`/longaudio/album/list`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/longaudio_album_list.js) 查 `tag_id=906,free=1,page_size=5` 返回 5 本、`is_end=0`，有章节数和简介。[听书搜索](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/longaudio_search.js)与[专辑资料](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/longaudio_album_detail.js)待验。[章节列表](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/longaudio_album_audios.js)抽查 `56655759` 未通过，暂不能认定可连续播放。

### 新目录多出的 9 个榜单

对 [`/ocean/v6/rank/list`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/rank_list.js) 的 `plat=2,withsong=1,parentid=0` 结果与轻音 `rank` 页按 `rankid` 取差集。逐个将新 ID 传给现有 `rankId` 入口，读取 `v3/rank/song` 第 1 页。

| 实测结果 | 新增榜单和 ID | 建议 |
| --- | --- | --- |
| 每榜 30 个不同曲目 ID，均有曲名、歌手、正时长及 32 位哈希 | 华语流行音乐原创榜 `124354`、Vemus原创榜 `115076`、中国原创音乐榜 `108338` | 可先接入这 3 个榜，再验证后续分页。目录有曲目不代表一定能播放 |
| 旧曲目入口返回 0 首 | 巅峰潮流榜 `195303`、腾讯音乐榜_由你榜&浪潮榜 `33911`、数字专辑畅销榜 `67149`、畅销实体榜 `141931`、AI音乐榜 `82754`、铃声榜 `44687` | 保留待验状态。部分条目有跳转页或 3 首摘录，不应把摘录当全榜，也不能把专辑榜当歌曲榜 |

## 播放和下载的边界

[当前取址](../../src/services/sources/kg/playback.ts)已经使用 [`/song/url`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/song_url.js) 对应的 `/v5/url`，另有 `getSongInfo.php` 回退。[kgTracker](../../src/services/media/mediaRequests.ts) 把 `album_id` 和 `album_audio_id` 固定为 0。可对比同一公开录音传入已核验的两个 ID 前后的响应，检查返回档位、时长和授权。尚无证据表明改参数能解决空地址。

**离线复现**　给 `media` 构造 240 秒的目录曲目，普通档、同主哈希、`status=1`、`priv_status=1`、`timeLength=240` 和单元素的合法主机占位地址数组，每次只改以下一项。只观察解析器是否返回地址，未请求音频。

| 单项变化 | 播放 / 下载解析结果 |
| --- | --- |
| `is_trial=1` 或 `timeLength=30` | 两者均拒绝<br>**建议**　保留显式限制和时长检查 |
| `can_download=0` | 播放返回地址，下载拒绝<br>**建议**　保留分流 |
| `status=0`，仍有地址数组 | 两者均返回地址<br>**建议**　数组和字符串分支统一校验成功状态 |
| `trialInfo` 或 `freeTrialInfo` 为非空试听对象 | 两者均返回地址<br>**建议**　在选地址前检查试听对象。[录音确认](../../src/services/online.ts)只控制是否记录录音身份，不会阻止返回地址 |
| 普通档返回陌生哈希 | 两者均返回地址<br>**建议**　核验请求档与响应版本。高档转码可能使用独立哈希，不能将所有档位强制等同于主哈希 |

[`/privilege/lite`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/privilege_lite.js) 的 `relate_goods` 可用于核对各档提示，封装中有本地推断和输入回显，不能据此认定允许下载或已匹配录音。[新版及授权取址](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/docs/README.md#L1655-L1684) 涉及登录、设备验证、试听或加密媒体，未验证。MV 可另评估 [`/video/privilege`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/video_privilege.js)、[`/video/detail`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/video_detail.js) 和 [`/video/url`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/video_url.js)，须分清视频 ID、MV 哈希和实际清晰度文件哈希。继续遵守[媒体策略](../../src/services/media/mediaPolicy.ts)，收到可验证的完整媒体后才能报告成功。

## 仍待验证的接口

- [关联版本](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/audio_related.js)、[相似歌单](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/playlist_similar.js)可扩展[当前只支持相似歌手的关联入口](../../src/shared/related.ts)。翻唱、伴奏、现场等版本独立展示，不用来补原录音哈希。[歌手图片](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/images_audio.js)和[专辑动态封面](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/album_dycover.js)按用途分开，不覆盖静态专辑图。
- [`/kmr/audio/mv`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/kmr_audio_mv.js)、[`/album/detail`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/album_detail.js)、[`/artist/albums`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/artist_albums.js)、[`/artist/author`](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/module/artist_author.js)及上文的 `/rank/audio`、听书章节，经项目请求函数得到 `restricted`。该函数会将 `status=0` 且业务码 `20006` 映射为此错误。[上游错误码说明](https://github.com/MakcRe/KuGouMusicApi/blob/0837216da2e6ebeddd181455bf208becea77ecfa/docs/ERRORCODES.md#L210-L220)也涉及请求验证，不能据此认定资源下架或仅限会员。
- 已有[热搜、联想](../../src/services/sources/kg/hints.ts)、[高潮时间](../../src/services/sources/kg/index.ts)、[主题、风格、电台和 IP 推荐](../../src/services/catalogue/taggedKugou.ts)、[MV 详情](../../src/services/media/mvDetails.ts)等能力。账户写操作、云盘、设备注册、上传识曲和个性化历史未纳入匿名资料修复。

本轮执行 `npm test -- tests/unit/search-fields.test.ts tests/unit/playlist-info.test.ts tests/unit/linked-video.test.ts tests/unit/comment-pages.test.ts tests/unit/lyric-search.test.ts`，5 个文件共 84 个现有测试通过。这些测试未覆盖所有候选接口。上述联网样本会随时间、地区和目录更新而变化。后续接入时应增加乱序批量结果、屏蔽行跨页、ID 冲突、超时取消和异常取址响应的固定样本。
