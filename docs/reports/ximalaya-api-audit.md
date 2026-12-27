# 喜马拉雅官网接口排查与数据修复建议

2026-12-20 · Windows · Node.js 26.15.0 · 未登录 · [只读复测脚本](../../tests/live/ximalaya-audit.mjs)

> 本文保留接入前的排查基线。现已完成的入口、播放器翻页、直播实测和现有限制见[喜马拉雅接入与播放验证](ximalaya-integration.md)。

**先修主播署名和专辑播放量，再补分集目录，最后单独接入直播电台。** 前两项已经能从现有请求读到数据。目录可以利用官网播放器提供的当前页及相邻节目。直播需要独立的电台身份、节目单和播放会话。

本次核对了[官网](https://www.ximalaya.com/)的实际页面请求、匿名 GET 返回和项目当前适配器。下文记录排查结果与接入建议，客户端功能尚未更改。网页服务会变动，接入前应复测。账户、受限播放和分发授权以[官方开放平台](https://open.ximalaya.com/)与发布方为准。

## 优先修复

- 优先级 **P0**
  - 复现和证据 两个专辑的 `albumPageMainInfo` 都有 `anchorUid` 和 `anchorName`。[专辑资料](../../src/services/catalogue/radioInfo.ts)读取 `nickname`，实测两次 `item.by` 均为空
  - 建议改动及验收 优先使用非空 `anchorName`，兼容旧字段 `nickname`，保留 `ownerId`。在详情页显示可跳转的主播
- 优先级 **P0**
  - 复现和证据 冷启动直接查单期 886263989、808625256 有标题、时长和播放量，主播名及署名 ID 都缺失。打开各自 RSS 后再查，两期署名都恢复
  - 建议改动及验收 [单期解析](../../src/services/sources/xm/podcast.ts)先读响应已有署名。缺失时按 `trackInfo.anchorUid` 合并并缓存 `user/basic?uid=…`，严格核对返回 UID，也可复用同主播的已加载专辑。资料失败时保留单期，避免一页访问 30 次
- 优先级 **P0**
  - 复现和证据 搜索「音乐」的专辑页中，公开索引 30 条均有正数 `play`，项目返回的 30 张电台卡片没有播放量。分类 v2 的 30 条均有 `albumPlayCount`
  - 建议改动及验收 在 XM 专辑映射内将 `play`、`albumPlayCount` 归入播放量。沿用 [tiles](../../src/services/catalogue/catalogue.ts) 和[播放量解析](../../src/shared/playCount.ts)，避免把其他来源的 `play` 动作标志当次数。节目用 `count_play` 或 `playCount`
- 优先级 **P0**
  - 复现和证据 封面同时存在完整 URL、双斜杠和相对路径。分类 v2 的 30 个 `albumCoverPath` 都是相对路径。网页主播搜索返回 `logoPic`，样本 15 条都有，均无 `smallPic`
  - 建议改动及验收 统一处理 XM 图片。仅将合规相对路径拼至 `https://imagev2.xmcdn.com/`，双斜杠路径保留原域名，再交给[图片校验](../../src/shared/picture.ts)。检查 `cover_path`、`trackCoverPath`、`albumCoverPath`、`coverPath`、`logoPic` 和 `smallPic`
- 优先级 **P1**
  - 复现和证据 [主播作品](https://www.ximalaya.com/zhubo/4584385)的正序、倒序在官网和项目表现一致。官网请求 `orderType=1/2`，响应 `orderBy` 也改变，但网页切换后前两条没变。再分别查询主播 4584385、16550049，两种顺序的前 30 条 ID 均逐位相同
  - 建议改动及验收 标注来源顺序未变化。验证首尾 ID、跨页重叠和时间方向后再宣称全量升降序。只反转一页会破坏全局顺序
- 优先级 **P1**
  - 复现和证据 专辑 96978008 的 `totalCommentCount` 为 12 条，项目热评列表返回 10 条。单期 886263989 的评论总数为 65，指定每页 10 条时 `totalPage=5`，第 6 页仍返回 3 条
  - 建议改动及验收 区分评分人数、评论总数、可见楼层及回复。按实际返回页、评论 ID 和新增条数判断翻页。验证末页、重复页和空页，避免由总数推断可读楼层

## 专辑与单期目录

以下未注明域名的相对路径以 `https://www.ximalaya.com/revision/` 为根。参数中的编号均来自官网公开页面。首次接入应校验 HTTP、业务码、数据结构、所属专辑及单期 ID，遇到登录、权限或风控提示时按受限处理。

- 路径和主要参数 **`album/v1/simple?albumId=…`**
  - 能读到什么 `albumPageMainInfo` 的标题、主播、封面、简介、分类、播放量、订阅数、更新日期及完结状态
  - 项目现状与用途 已接。补主播和分类，富文本只转安全文本
- 路径和主要参数 **`www.ximalaya.com/tdk-web/seo/search/albumInfo?albumId=…`**
  - 能读到什么 `trackCount`、`lastUptrackId`、`trackTitle`
  - 项目现状与用途 已读总数。可用最新一集作为定位点，先核对单期所属专辑，最新上传的节目可能在目录尾部
- 路径和主要参数 **`track/simple?trackId=…`**
  - 能读到什么 `trackInfo.position` 的页码、页大小和排序，另有 `positionInAlbum`、`duration`、`anchorUid`、评论数和 `albumInfo.trackCount`
  - 项目现状与用途 已接。可从单期定位当前卷或页，补缺失的总集数、主播、封面
- 路径和主要参数 **`play/v1/show?id=单期ID&sort=0或1&size=30&ptype=1`**
  - 能读到什么 `data.tracksAudioPlay` 的单期 ID、标题、封面、主播 ID、时长、序号，及 `pageNum`、`hasMore`
  - 项目现状与用途 **遗漏。** 按当前节目读所在页。优先采用详情给出的排序。不能把页内序号作为唯一键，不能据此承诺整本可翻页
- 路径和主要参数 `www.ximalaya.com/m-revision/page/track/queryRelativeTracksById?trackId=…&preOffset=1&nextOffset=8&countKeys=play&order=2`
  - 能读到什么 `data[]` 中的 `trackInfo` 与 `statCountInfo.playCount`
  - 项目现状与用途 **遗漏。** 适合补单期上下文和播放量。三组各 9 条均属目标专辑且有播放数。仅合并顶层 ID、节目 ID、统计 ID 对齐的记录
- 路径和主要参数 **`album/v1/getTracksList?sort=0&albumId=…&pageNum=1&pageSize=30`**
  - 能读到什么 原分页入口
  - 项目现状与用途 已接。实测 96978008、291718 直接请求返回业务码 407，浏览器另见 401。业务失败不可当成合法空页
- 路径和主要参数 **`www.ximalaya.com/album/{albumId}.xml`**
  - 能读到什么 发布方公开订阅中的节目和附件
  - 项目现状与用途 已接。保留频道、GUID、单期身份、权限、附件和时长核验。只在明确发布的范围内处理媒体，目录条目不自动获得下载资格

### 交叉验证

| 官网样本 | 详情总数与公开订阅 |
| --- | --- |
| [济公传](https://www.ximalaya.com/album/96978008) · [886263989](https://www.ximalaya.com/sound/886263989) | 66 期，RSS 66 期。单期 777 秒<br>**播放器实际返回**　`sort=0` 第 1 页 30 条。改用最新单期 886278436，返回第 3 页 6 条，序号 61–66 |
| [中国神话故事](https://www.ximalaya.com/album/84674973) · [808625256](https://www.ximalaya.com/sound/808625256) | 53 期，RSS 53 期。单期 437 秒<br>**播放器实际返回**　详情指定 `sort=1`，第 1 页 30 条，序号 30–1 |
| [夜色钢琴曲](https://www.ximalaya.com/album/291718) · [1035341215](https://www.ximalaya.com/sound/1035341215) | 532 期，RSS HTTP 204。按专辑标题搜索并核对专辑和主播后，项目仅列出 5 条<br>**播放器实际返回**　详情指定 `sort=1` 返回第 1 页 30 条。同一个 ID 用 `sort=0` 返回第 18 页 22 条，序号 511–532。两种排序的内容可能重叠 |

建议把“全辑总数”“当前页”“公开订阅数”“搜索匹配数”分开保存。按单期 ID 去重，记录来源及排序。播放器页缺少上一页或下一页时，只展示已验证的可见范围。保留 [现有搜索补缺](../../src/services/sources/xm/search.ts) 的严格成员校验和局部结果标识。

### 播放和下载边界

- 旧 `play/v1/audio?ptype=1&id=…` 对 886263989、808625256 均返回 HTTP 404。官网点击播放时还调用 `play/v1/show` 及 `www.ximalaya.com/mobile-playpage/track/v3/baseInfo/{时间戳}`。后者在网页会话中返回顶层 `trackInfo`，含 `nickname`、`duration`、`headSkip`、`tailSkip`、`autoSkipSetting`、`playtimes` 等。两期各有 5 档记录，都没有可直接请求的 HTTP(S) 地址。独立匿名 GET 的三条样本返回业务码 1001。
- 这些字段适合作为后续官方接入的对照。跳过片头片尾前还需核验时间单位、非零样本和适用条件。未对受保护内容作处理。需要授权的播放能力应通过开放平台申请。沿用[现有播放判断](../../src/services/sources/xm/playback.ts)及[公开播客验证](../parity/java-next-spoken.md)。

## 搜索、推荐和主播

- 官网入口 **[搜索](https://www.ximalaya.com/search/音乐)**
  - 接口与参数 `search/main`、`search.ximalaya.com/front/v1?kw=音乐&core=track&rows=30&page=1`
  - 抽样及建议 项目已接。前者实测 HTTP 200 但有 `riskLevel`。后者可单独返回按类目检索的公开结果，声音前两页 60 个不同 ID。保留 `response.start` 和 `numFound` 校验
- 官网入口 **同一关键词的网页搜索**
  - 接口与参数 `search/seo?kw=音乐&core=track&page=1&rows=15&condition=relation&spellchecker=true&device=iPhone`
  - 抽样及建议 遗漏。分别试过 `track`、`album`、`user`，各 15 条。声音两页多轮抽样合计 27–30 个不同 ID。出现过第 2 页有结果但 `totalPage=1`。按 `data[core].docs` 读取，核对 `currentPage`、`pageSize`，按 ID 去重。同一搜索会话固定数据源，避免两种排序混页
- 官网入口 **搜索框**
  - 接口与参数 `search/hotWord?size=5`
  - 抽样及建议 官网聚焦搜索时请求，返回 `data.hots` 的 5 个字符串。适合作为 XM 热搜。另有 `www.ximalaya.com/seo-service/search/random/words/v2?size=20` 返回随机词，不能当热搜排名
- 官网入口 **[首页](https://www.ximalaya.com/)**
  - 接口与参数 `explore/v2/getRecommend?useCache=true&clientType=1`、`explore/guessYouLike`
  - 抽样及建议 前者抽到 5 张分区卡片，含 `albumList`、`soar`。后者匿名返回 52 条 `recommendInfoList`。可作公开推荐，避免标成用户个人偏好
- 官网入口 **最近更新**
  - 接口与参数 `www.ximalaya.com/web-glue-server/latest/album?size=7`、`www.ximalaya.com/web-glue-server/search/track?categoryId=&pageNo=1&pageSize=30`
  - 抽样及建议 最新专辑 7 条。[最新声音](https://www.ximalaya.com/sound)两页合计 52–60 个不同 ID。取 `trackTitle`、`nickName`、`uid`、`albumId`、`duration`。[音乐筛选](https://www.ximalaya.com/sound/a2)指定 `categoryId=2` 两次都返回空，不能用全部类目冒充音乐结果
- 官网入口 **[分类](https://www.ximalaya.com/category/a2/)**
  - 接口与参数 `category/v2/allCategory`、`category/v2/metadata/info?categoryId=2`、`category/v2/albums?categoryId=2&sort=1&pageNum=1&pageSize=30`
  - 抽样及建议 v2 返回 18 个分类，音乐有 3 个筛选值，前两页专辑 60 个不同 ID。旧 `category/allCategoryInfo` 仍有 28 个分类，保留旧的子分类和拼音入口。新旧分类按 ID 与名称核对，勿用数组下标
- 官网入口 **频道及专题**
  - 接口与参数 `metadata/v2/recommend/line`、`subject/latestList?pageNum=1&pageSize=10`
  - 抽样及建议 前者得到 8 组及子频道，可校对项目静态频道，已有 `metadata/v2/channel/albums` 仍可用。后者得到 10 个专题，含封面和条目数，详情打开路径待核实
- 官网入口 **[榜单](https://www.ximalaya.com/rank/)**
  - 接口与参数 `rank/v3/cluster`、`rank/v3/element?typeId=17&clusterId=74`
  - 抽样及建议 [现有实现](../../src/services/catalogue/radioGroups.ts)仅取 `rankType=2` 的专辑。实测 `rankType=3` 有 6 个主播榜，样例返回 100 名主播，读取 `rankList[0].anchors`，按 `id` 进入主播页。专辑榜 12/593 仍得到 97 条
- 官网入口 **榜单新版**
  - 接口与参数 `rank/v4/rankTabs`、`rank/v4/element?rankingId=100006`
  - 抽样及建议 观察到官网调用。但匿名直连标签为空、元素业务码 400，网页另见 `riskLevel`。暂不替换 v3
- 官网入口 **[主播首页](https://www.ximalaya.com/zhubo/4584385)**
  - 接口与参数 `user?uid=4584385`、`rank/user/recommend/album?clusterTypeId=12&count=10&uid=4584385`
  - 抽样及建议 前者一次返回专辑、声音、订阅、关注、粉丝五个摘要，实测 10 张专辑和 10 期节目。后者返回 10 条推荐专辑。摘要只用来首屏展示，保留 `user/basic` 及独立分页
- 官网入口 **主播分页**
  - 接口与参数 `user/track`、`user/pub`、`user/sub`、`user/fans`、`user/following`
  - 抽样及建议 已接。声音时长样本 `length=464` 与 `durationAsString=07:44` 一致。粉丝请求 30 条首屏只回 27 条，第 2 页仍有 29 条。结合页码、上限、总数和新 ID 决定继续
- 官网入口 **相关推荐及标签**
  - 接口与参数 `seo/hotWordAlbums?id=…&queryType=1或2`、`category/queryProductCategory?ptype=2&id=886263989&categoryId=12`
  - 抽样及建议 在专辑和单期各抽到 20 个相关专辑。`queryType=1` 用专辑 ID，`2` 用单期 ID。第二个接口可补分类、子类与元数据。另测 `recommend/album/kw`，关键词数组有时为空
- 官网入口 **评论**
  - 接口与参数 `comment/albumStatistics/{albumId}`、`comment/queryComments?trackId=…&page=…&pageSize=…`、`mobile.ximalaya.com/album-comment-mobile/web/album/comment/list/query/{时间戳}`
  - 抽样及建议 前者可补统计。后两项项目已接，网页专辑评论传 `albumId`、`order`、`pageId`、`pageSize`，样本固定路径尾段 `1` 也能返回。楼层按 `commentId` 或 `id` 去重

图片单独抽查了两个分类专辑、一个 `logoPic` 和一个 `trackCoverPath`。按相对路径规则生成的 4 个请求均返回 HTTP 206，文件头分别识别到 1 张 PNG、3 张 JPEG。未验证全部封面尺寸。

## 直播电台

[广播首页](https://www.ximalaya.com/radio/)的 FM 与客户端当前的「电台」专辑共享数字编号空间。建议为直播增加单独的实体类型和链接解析。下表以 `https://mobile.ximalaya.com/radio-first-page-app/` 为根。

**GET 路径 · 用途与注意事项**

- **`homePage`** 首页模块及地区入口，抽到 4 个模块
- **`search?locationId=0&locationTypeId=0&categoryId=0&pageNum=1&pageSize=48`** 两页 96 个不同电台。音乐台 `categoryId=14` 首屏 30 条。取当前节目、时间、分类与收听量
- **`v1/radio?radioId=1011`** 站点详情含 `programId`、`programScheduleId`、`playUrl`。电台列表的时间是字符串，详情样本的 `start` 和 `end` 为数字，不能当点播时长
- **`v1/getProgramSchedules?device=ios&radioId=1011`** 成功码为字符串 `0000`，数据在 `result`，含昨日、今日、明日安排。按排期 ID 区分同名节目。回听地址字段没有进行可用性验证

**实测直播音频。** 两台的 `ts64` 清单给出 HTTP 地址。仅对固定的官方直播域名验证 HTTPS，同一地址升级后均返回可读 HLS。另取分片前 2048 字节得到 HTTP 206 且 TS 同步字节成立。最后各取一个完整公开分片交给项目自带的 GStreamer，解码成 16 kHz 单声道有符号 16 位 PCM。

| 样本 | 当日节目数 | 最后一轮解码 | 峰值 |
| --- | ---: | ---: | ---: |
| [清晨音乐台 · 1011](https://www.ximalaya.com/radio/1011) | 10 | 7.012 秒 | 27488 |
| [怀集音乐之声 · 966](https://www.ximalaya.com/radio/966) | 12 | 7.012 秒 | 30907 |

这是短分片解码结果。尚未验证客户端长时直播、断线重连、回听或下载。接入时优先处理直播进度、失联重新解析、当前节目刷新及切台取消。避免将无限流加入普通下载、跨曲淡化和完整音频分析流程。

## 复测与范围

[联网脚本](../../tests/live/ximalaya-audit.mjs)使用 Node.js 26，在项目根目录执行。第一条检查公开目录、RSS 状态、身份关联、搜索翻页、榜单及节目单。第二条增加 Windows 本地静音解码，每台仅读取一个分片，临时注册表用后释放。

```sh
node tests/live/ximalaya-audit.mjs
node tests/live/ximalaya-audit.mjs --fm
```

本轮带 `--fm` 的 21 组检查完成，0 组需复核。RSS 的 HTTP 204 会明确报告无订阅，主播两种排序相同会输出 `sameOrder`，这些都属于可观察结果。脚本不要求实时榜单、播放量和分片时长保持不变。网站交互、官网播放器字段、图片文件头与项目当前适配器的冷暖状态对照属于另行抽查，不计入 21 组。

后续验收应先在空白曲库直接打开单期，再从专辑进入同一节目，对照署名、封面、播放量、时长与跳转。再验证无订阅专辑的局部目录提示、搜索翻页去重以及直播和点播同号时的收藏与队列身份。网页结构、项目解析代码和第三方接口均可能变化，复测记录应附日期与样本 ID。
