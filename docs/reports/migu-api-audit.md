# 咪咕音乐接口排查与数据修复建议

> 下文保留接入前的排查结果。新歌完整栏目、最新歌单、歌手传记、MV 及媒体实测见[咪咕音乐接口修复与复测](migu-api-verification.md)。

2026-12-20 · 轻音 0.23.0 工作区 · [jsososo/MiguMusicApi 快照 2b26948](https://github.com/jsososo/MiguMusicApi/tree/2b269488bdf8f7f1c511b02ba9cf7002995410e8)

**优先补齐新歌资料、修正相对封面路径，再接入 MV 搜索和详情。** 新歌速递的 9 首样本均可取回时长、专辑 ID、歌手 ID 和播放量。歌手页缺失的两张歌曲封面只需修正路径即可恢复。MV 已能按 ID 查资料，尚未验证播放或下载。

对照[上游 14 个业务路由](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/docs/README.md)、[本项目来源声明](../../src/services/sources/mg/manifest.ts)和实际调用代码。上游最后提交于 2021-10-05。本文区分上游已有的请求、本项目已经支持的能力，以及由这次对照进一步实测的新用法。样本来自 Node.js 26 匿名请求和 Vite 加载的项目适配器，未运行上游服务、使用登录态或写入用户曲库。数据和访问结果可能变化。

## 曲目补全与封面

### 先复用单曲详情

[上游 SongSaver](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/util/SongSaver.ts) 与本项目的 [miguInfo](../../src/services/catalogue/miguInfo.ts) 都调用 `https://c.musicapp.migu.cn/MIGUM2.0/v1.0/content/resourceinfo.do`。下表是同一入口的实测参数，所有 ID 均按字符串处理。

- 用途 **按歌曲版权 ID 查详情**
  - 请求参数 `resourceType=2&copyrightId=60054701934`
  - 结果与校验 《七里香》，返回的 `copyrightId` 必须与输入相同
- 用途 **从歌曲 ID 恢复版权 ID**
  - 请求参数 `resourceType=2&resourceId=2768`
  - 结果与校验 同曲，核对 `songId`。另用 `3790007` 找到《晴天》
- 用途 **从内容 ID 恢复版权 ID**
  - 请求参数 `resourceType=2&resourceId=600902000006889322`
  - 结果与校验 同曲，核对 `contentId`。《晴天》的 `600902000006889366` 也成立
- 用途 **批量补全**
  - 请求参数 将上述两首的版权 ID、歌曲 ID、内容 ID 分别用逗号拼接
  - 结果与校验 均返回业务码 `000000` 和空数组。不能当作批量接口
- 用途 **MV 详情**
  - 请求参数 `resourceType=D`，另传 MV 版权 ID 或内容 ID
  - 结果与校验 见下文 MV 部分，与歌曲 ID 分开保存

[新歌速递](../../src/services/sources/mg/browse.ts) 取自首页的 9 张歌曲卡片。卡片含 `copyrightId`、`songId`、标题、歌手和专辑文字。当前转换结果已有封面和专辑名，但时长为零，缺少可跳转的歌手及专辑 ID，也没有播放量。逐首核对详情，9/9 版权 ID 一致，9/9 有 `length`、`albumId`、`artists`、`opNumItem.playNum`、`lrcUrl` 和专辑图，4/9 有 `mrcUrl`。其中一首有 13 位署名，不能只保留首位。

| 版权 ID | 样本 |
| --- | --- |
| `6005754SH8Y` | 到头来<br>**补回时长**　268 秒<br>**专辑 ID**　`1147108605`<br>**署名数**　1 |
| `6005974MJMX` | 爱得太深<br>**补回时长**　203 秒<br>**专辑 ID**　`1146567745`<br>**署名数**　1 |
| `6005974MJ1D` | 莫等以后（电影《辛亥隧道》主题曲）<br>**补回时长**　232 秒<br>**专辑 ID**　`1146556015`<br>**署名数**　2 |

建议在新歌小列表和已选中歌曲上优先补缺。同一版权 ID 合并并发请求，跟随页面取消。先显示卡片，超时或单条失败保留原行。复用 `miguTrack` 和 [songFields](../../src/services/catalogue/songFields.ts) 处理署名、专辑、播放量及副歌，不覆盖原有曲目键、版本和来源。补时长时同步曲目与远程元数据。保留 `disc`、`trackNumber` 供标签写入评估。不要向每页搜索结果逐首发请求，也不要缓存授权字段或媒体地址。

### 封面与歌手头像

- **缺图可本地修正。** 歌手 `112` 第 8 页 50 首中，`6404689Z0CX` 和 `60072005655` 缺图。原行的 `img`、`img1`、`img2`、`img3` 都是 `/data/resource-service/file-down/` 相对路径。[coverUrl](../../src/shared/picture.ts) 当前仅补齐咪咕的 `/data/oss/`。给新前缀拼接固定图片源 `https://d.musicapp.migu.cn` 后，两条都通过 `picture` 校验，并与各自详情的首选封面 URL 相同。实际响应均为 HTTP 200，JPEG 文件头，分别为 228,041 和 99,879 字节，服务器均报 `application/octet-stream`。应只放行确认过的路径，继续校验来源与图片字节。
- **歌手头像可按 ID 兜底。** 详情的 `singerImg` 按歌手 ID 建索引。周杰伦 `112`、徐若瑄 `1000000732`、萧煌奇 `1106903157` 的 `miguImgItems` 均提供 01、02、03 三档，03 档均返回图片。徐若瑄头像标为 JPEG，项目 `rasterMime` 识别为 WebP。按 ID 匹配后再选图，避免合唱歌曲的头像串位。保留现有搜索图和歌手详情图作为首选。

## MV 搜索与详情

上游 [search.ts](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/routes/search.ts) 的旧 MV 搜索已跳转。可利用项目 [miguSearch](../../src/services/search/searchApi.ts) 的歌曲请求，当前已经开启 `mvSong`，但[歌曲解码器](../../src/services/sources/mg/search.ts)只读取歌曲组，[来源声明](../../src/services/sources/mg/manifest.ts)仍为 `video: false`。**这是本轮在当前接口实测的可用入口。**

1. 使用“周杰伦”查第 1、2 页，`mvSongResultData.result` 每页 30 组，两页组 ID 交集为 0，接口报告总数 300。两页 60 组均有 `mvList`。分组提供 `name`、`singers`、`albums` 和 `mvDuration`。首屏每组首个子项均有 `mvPicUrl` 和 `playNum`。
2. 取 `mvList[]` 中 `resourceType=D` 的子项。用 `resourceType=D&copyrightId=<子项版权 ID>` 查详情，返回的 `contentId` 应等于子项 `id`。首例另用 `resourceType=D&resourceId=600906000000423829` 复核成功。《圣诞星》的外层组 ID `1140505426` 出现在 MV 详情的 `songId`，拿它当歌曲查会返回空数组。三个样本的外层组 ID 分别作为 D 类 `resourceId` 也全都返回空数组。应使用子项内容 ID 或版权 ID。首例的 `relatedSongs` 实际也列出 D 类 MV，不能直接当作音频关联。
3. 三条详情的 `migumvDuration` 均与搜索时长一致，`imgs` 各有两档，抽取的三张图片均为 HTTP 200、JPEG 文件头。还可读取 `opNumItem.playNum`、`aspectRatio`。同名录音按 ID 分开，不按标题合并。

| 样本 | MV 版权 ID |
| --- | --- |
| 圣诞星（feat. 杨瑞代） | `600547Y0514`<br>**内容 ID**　`600906000000423829`<br>**时长**　03:08<br>**宽高比**　16:9 |
| 最后的战役（The one 演唱会） | `600547Y0456`<br>**内容 ID**　`600906000000396099`<br>**时长**　04:22<br>**宽高比**　16:9 |
| 最后的战役 | `600547Y0335`<br>**内容 ID**　`600906000000389839`<br>**时长**　04:11<br>**宽高比**　3:2 |

三条响应的 `rateFormats` 都有路径字段，首例的三档均为相对路径。未验证可用的授权视频流、音画解码或下载，不能据此开启完整 MV 播放能力。先接入资料与集合，再独立验收播放、下载和不可用反馈。

## 上游路由逐项核对

按上游路由及其工具函数实际访问的地址验证。旧 HTTP 地址会先升级到 HTTPS。以下标为“跳转”的请求在 HTTPS 端返回 301，目标是 `music.migu.cn/v5/` 或 `m.music.migu.cn/v5`。跟随至首页得到 HTML，不含原有数据结构。业务首页 `/` 未计入接口数。

- 上游路由 [/search](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/routes/search.ts)
  - 上游依赖及实测 `scr_search_tag`，歌手 1、歌曲 2、专辑 4、MV 5、歌单 6、歌词 7 全部跳转
  - 本项目判断 保留当前搜索，补 MV 分组、歌手数量与歌单资料
- 上游路由 [/song/find](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/routes/song.ts)
  - 上游依赖及实测 搜索、排除部分版权 ID、在有时长时按 ±3 秒筛选。搜索及批量依赖跳转
  - 本项目判断 [换源流程](../../src/services/online.ts)已有候选去重、时长补全与版本排序，不退回首条命中
- 上游路由 [/song](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/routes/song.ts)
  - 上游依赖及实测 [批量歌曲](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/util/util.ts)的 `audioPlayer/songs` 跳转，单曲 `resourceinfo.do` 有效
  - 本项目判断 可补曲目、封面和历史 ID。上游批量映射误把专辑 ID 写入名称
- 上游路由 [/song/url](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/routes/song.ts)
  - 上游依赖及实测 读取 SongSaver 中的 128 档，开启无损时优先 FLAC。与文档所称默认 320 档不一致
  - 本项目判断 未发现独立的可用取址服务，保留现有听歌接口
- 上游路由 [/lyric](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/routes/lyric.ts)
  - 上游依赖及实测 `audioPlayer/getLyric` 跳转
  - 本项目判断 项目已优先使用 MRC，再读 LRC
- 上游路由 [/album](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/routes/album.ts)
  - 上游依赖及实测 v3 专辑页跳转，原 HTML 解析失效
  - 本项目判断 当前依次查询普通与数字专辑类型，三个样本均返回曲目
- 上游路由 [/album/songs](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/routes/album.ts)
  - 上游依赖及实测 `cms_album_song_list_tag` 跳转，旧代码仅取 100 条
  - 本项目判断 保留详情的歌曲列表与本地分页
- 上游路由 [/singer/desc](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/routes/singer.ts)
  - 上游依赖及实测 v3 歌手页跳转
  - 本项目判断 [歌手资料](../../src/services/catalogue/artistInfo.ts)有头像与计数，传记仍缺可靠来源
- 上游路由 [/singer/songs](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/routes/singer.ts)
  - 上游依赖及实测 v3 歌曲子页跳转
  - 本项目判断 现有 `singer/song/v1.0` 支持翻页
- 上游路由 [/singer/albums](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/routes/singer.ts)
  - 上游依赖及实测 v3 专辑子页跳转
  - 本项目判断 [歌手专辑](../../src/services/profiles/profiles.ts)已支持，以 `nextPageUrl` 判断续页
- 上游路由 [/playlist](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/routes/playlist.ts)
  - 上游依赖及实测 `query_playlist_by_id_tag`、v3 歌单页、批量歌曲依赖都跳转。注释中的 `playlistcontents_query_tag` 也跳转
  - 本项目判断 保留 [2021 类歌单详情](../../src/services/catalogue/playlistInfo.ts)和 `queryMusicListSongs.do`
- 上游路由 [/recommend/playlist](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/routes/recommend.ts)
  - 上游依赖及实测 `playlist_bycolumnid_tag` 的推荐和最新两列均跳转
  - 本项目判断 已有推荐与热门。旧“最新”列 `15127272` 暂无已验证的等价替代
- 上游路由 [/new/songs](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/routes/new.ts)
  - 上游依赖及实测 `cms_list_tag` 栏目 `23853978` 跳转
  - 本项目判断 首页新歌卡片可用，缺详情和连续分页
- 上游路由 [/new/albums](https://github.com/jsososo/MiguMusicApi/blob/2b269488bdf8f7f1c511b02ba9cf7002995410e8/routes/new.ts)
  - 上游依赖及实测 `cms_list_tag` 栏目 `23854016` 跳转
  - 本项目判断 现有 H5 栏目 `75577835` 有 197 张专辑，按页取用

## 搜索、分页和跳转

- **歌曲。** “周杰伦”前两页经适配器展开分别为 58、56 首，版权 ID 跨页交集为 0。原始 `songResultData.resultList` 按组组织，首屏 58 首中 51 首带 `mvId`。分页应使用请求页号。总数应取对应分组，不能把综合响应的 `resultNum` 当歌曲总数。出现 403 时当前逻辑只在已知公开目录中匹配，不能当作全库搜索。
- **歌手。** 搜索返回 6 个歌手，均有图片，第二页 0 个。搜索行的 `songCount`、`albumCount`、`mvCount` 未写入当前卡片。周杰伦的前两个数字在搜索与详情均为 407、41，但 MV 数分别为 453、2,434。保留各自口径，勿用后者计算可加载页数。歌曲第 1、2 页各 50 首、无交集，第 8、9、10 页为 50、7、0。歌手专辑前两页各 10 张、无交集。
- **专辑。** 搜索两页 30、11 张。可保留原始 `publishDate`、`desc`。直接打开 `7949`、`1003767159`、`600927015009001083`，分别取得 10、10、13 首。后者必须使用字符串，避免长整数精度丢失。新专辑前两页各 30 张，无交集。
- **歌单。** 搜索前两页各 30 张，无交集。首条 `233754996` 有 100 首，响应含 `musicNum`、`userId`、`intro`。卡片已解析播放量，可再补曲数和简介。先保留创建者 ID，待验证用户详情后再开放跳转。推荐歌单 `225068708` 详情标明 194 首，前两页各 30 首、无交集，第 7 页 14 首。未穷举中间页，不能声称 194 首已全部核对。
- **推荐。** 热门歌单前两页各 30 张，无交集。直接向推荐歌单、新歌传入第 2 页，分别与第 1 页重合 12/12、9/9。[分页声明](../../src/shared/catalogue.ts)已将这两个固定栏目设为不可翻页。找到不同的后续数据前不启用懒加载。
- **歌词与评论。** 搜歌词“我”前两页各 30 条，均有匹配文本。《七里香》和《晴天》通过[当前歌词服务](../../src/services/sources/mg/lyrics.ts)返回 MRC。上游没有评论路由。项目按 `songId` 读[歌曲评论](../../src/services/catalogue/comments.ts)，《七里香》最新两页各 30 条、热评 15 条。未请求评论用户资料。

## 取址和复测边界

[当前播放器](../../src/services/sources/mg/playback.ts)按版权 ID 查曲目，再使用返回的 `contentId` 与相同版权 ID 调用 `strategy/pc/listen/v1.0`。新歌 9 条详情的首选码率数组均无上游依赖的 `url` 或 `androidUrl`。表中前三首经项目 PQ 播放流程均取到地址，分别读取前 4,096 字节，均返回 HTTP 206、`audio/mpeg` 和 ID3 头。这仅证明可读取开头，未验证完整下载、完整解码或其他音质。

《七里香》《晴天》的详情均带 `auditionsType=04`，本项目的 PQ、HQ 请求在听歌接口前停止。只据此确认现有行为，没有证据证明允许完整播放。不能以目录可见、存在码率项或歌词可取代替播放授权，更不能据此推断允许下载。未采用旧项目的主机改写、持久化媒体地址或被注释的旧逻辑。

复核时可在项目根目录用以下只读示例检查单个 ID。只输出业务码、资源类型、标识和时长，不记录媒体地址。搜索页和目录分页应分别以当前适配器返回的组、曲目和实体 ID 做交集检查。

```powershell
$base = 'https://c.musicapp.migu.cn/MIGUM2.0/v1.0/content/resourceinfo.do'
foreach ($query in @('resourceType=2&copyrightId=60054701934','resourceType=2&resourceId=2768','resourceType=D&copyrightId=600547Y0514')) {
  $reply = Invoke-RestMethod -Uri ($base + '?' + $query) -MaximumRedirection 0 -TimeoutSec 10
  $reply.code
  $reply.resource | Select-Object resourceType,copyrightId,songId,contentId,songName,length,migumvDuration
  Start-Sleep -Milliseconds 500
}
```
