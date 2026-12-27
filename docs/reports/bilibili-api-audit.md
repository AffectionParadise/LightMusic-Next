# 哔哩哔哩接口排查、接入与验证

2026-12-20 · LightMusic 0.23.0 工作区 · [参考仓库快照 cfc5fdd](https://github.com/bilibili-plugins/bilibili-api-collect/tree/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47)

## 接入与复测

### 分轨播放、下载和投稿分页

2026-12-20 第三轮 · Windows · Node.js 26 · 匿名公开样本 · 独立 Electron 资料目录。以下结论更新第二轮的单文件播放范围。[操作路径](../guides/library.md#哔哩哔哩音乐和视频)

| 检查 | 实测结果 |
| --- | --- |
| [DASH 音视频](../../src/services/media/biliDash.ts) | `BV1MU411S7iJ` 的同一 CID 提供 H.264 和 AAC。逐轨核验初始化段与 `sidx`，每轨解析出 37 个媒体分段。轨道标注 852×480、638×360，Electron 实际显示 853×480、639×360 |
| [连续切换](../../src/main/playback/biliStream.ts) | 480p → 360p → 480p。在这组约 5 秒的分段上，切换后约 5 至 6 秒看到新尺寸。会话和媒体对象地址保持不变，时钟向前、帧数增长、音频峰值非零，切换期间 0 次 `waiting` |
| 画质上限 | 同一稿件的 MP4 提供 720p，DASH 最高 480p。设置 720p、1080p、4K 都播放到 1279×720。跨管线切换时从原进度重载。旧版 `av170001` 与第一分 P 均解码到 512×288 |
| [下载合并](../../src/main/downloads/biliMovie.ts) | 上述样本的 `rights.download` 为 1。选择 480p，经 Windows 随包 GStreamer 无转码合并，校验两轨和整片时长，再从本地重新解码。成片 8,257,670 字节、180.117 秒，画面 853×480，有音频峰值。临时资料和成片均随测试清理 |
| [投稿分页](../../src/services/sources/bi/uploads.ts) | `8047632` 总数 382。主接口连续取得 30、30 条，页间无重复。另一次主接口临时受限，公开稿件索引连续返回两页各 30 条，重复查询顺序一致 |
| 收藏量排序 | 不同轮次中 `8047632` 返回 30 条、`645769214` 返回 25 条。后者前两条的详情收藏数为 817、166。后续也出现两位作者同时受限。两个样本不能证明全量排名准确或持续可用 |

**适配边界**

- 参照[播放地址与分轨字段](https://github.com/bilibili-plugins/bilibili-api-collect/blob/master/docs/video/videostream_url.md)。仅处理兼容且明确可用的 AVC 与 AAC，排除受保护、试听和受限内容。主进程验证来源、CID、时长、索引和字节区间，用临时标识向现有 MediaSource 播放器提供分片。下载需要单独许可，合并工具只读取本地文件。分轨下载中断后从头重试。
- [UP 投稿](https://github.com/bilibili-plugins/bilibili-api-collect/blob/master/docs/user/space.md#投稿)按作者、排序和页码隔离，完整有效页在内存中直接复用 30 秒。临时受限时最多回用 10 分钟并标记状态，明确拒绝时清除该作者记录。时间和播放量还可使用[公开稿件索引](https://github.com/bilibili-plugins/bilibili-api-collect/blob/master/docs/video/collection.md#根据关键词查找视频)，一次至多读 90 条，按 30 条切页。收藏排序只用来源的 `stow` 结果。首次请求受限且无有效页时保留受限提示。
- 离线用例覆盖高帧率、4K 选档、错误范围、授权缺失、跨会话分段请求、单轨或短轨文件及缓存失效。未取得真实 1080p、4K 或高帧率授权流，未实测 HEVC、AV1、其他系统的 FFmpeg 合并及整片播完。

复现可运行 `npm test -- tests/unit/bili-dash.test.ts tests/unit/bilibili.test.ts tests/unit/resolver-parity.test.ts`、`node tests/live/bilibili.mjs`。先运行 `npm run build` 再运行 `node tests/e2e/bilibili.mjs`。桌面用例联网下载一份获准的样本，仅在本次临时目录中合并和验证。

### 旧歌单、投稿和画质复测

2026-12-20 第二轮 · Windows · Node.js 26 · 匿名 · [使用指南](../guides/library.md#哔哩哔哩音乐和视频)。本节更新旧歌单、投稿、合集和画质结论，后文保留首轮记录。

**旧歌单**

旧 `song/of-menu` 对两个样本仍返回 HTTP 404。[公开 H5 歌单接口使用示例](https://wiki.biligame.com/tools/Widget%3ABiliau-aplayer)给出了另一条按 AM 编号读取清单的路径。[音频歌单适配](../../src/services/media/biliAudio.ts)在旧接口缺失或首页空白时查询 `audio/music-service-c/h5/menus/{id}`，若该路径也返回 404，再查 `audio/music-service-c/menus/{id}`。明确拒绝访问或身份冲突时停止。响应的 `menusRespones.menuId` 必须与目标相同，逐行核对 `id` 与 `song_id`，按 `songsList` 原顺序在本地分页。只使用目录字段，播放仍单独请求 AU 媒体。

| 公开 AM 编号 | 按左侧顺序取得的曲目数 | 复核 |
| --- | --- | --- |
| 10624、10627、10628 | 16、13、14 | 读到完整快照。10624 的 `songNum` 为 16，`snum` 为 653，使用前者核对快照 |
| 10629、10630、10631、10632、10633、10634 | 17、19、6、6、7、13 | 与公开歌单目录核对计数 |
| 30472、30473、30474 | 16、17、8 | 与公开歌单目录核对计数 |

合计 152 条曲目记录，均含可识别封面和播放量。未按 AU 跨歌单去重。早期样本 `am10624` 和 `am10629` 曾各显示 3 首，现分别取得 16、17 首。重新请求歌单资料也取得相同计数。实播抽查 10624 的第 4 首 `au2444395`，播放超过两秒，检测到音频峰值。没有逐首播放全部 152 条。

**UP 主投稿和合集**

- [投稿适配](../../src/services/sources/bi/uploads.ts)保留 WBI 投稿入口。临时不可用时按发布时间或播放量读取[公开稿件索引](https://github.com/bilibili-plugins/bilibili-api-collect/blob/master/docs/video/collection.md#根据关键词查找视频)。该索引只支持部分排序。对联合投稿，逐条核实 BV、AV、主作者与联合署名，未确认的记录单独过滤。每页最多补查 6 条联合投稿，同时最多查 2 条。
- `8047632` 显示 382 个投稿。一次成功连续取得 30、30 条，页间无重复。播放量排序返回 30 条并核对降序。末次请求中第 2 页和收藏量排序受限。另一作者 `645769214` 的收藏量排序成功取得 25 条。没有用播放量替代收藏量。
- [合集适配](../../src/services/sources/bi/collections.ts)按[合集与系列接口说明](https://github.com/bilibili-plugins/bilibili-api-collect/blob/master/docs/video/collection.md)读取空间目录和首页目录。独立合集列表暂时不可用时，核对作者与合集编号，查找目录内公开的稿件，必要时从同一稿件详情补齐剧集。只取得节选时标明范围。原封面不能通过图片校验时使用同合集内有效稿件封面。
- `645769214` 的目录共 4 项。合集 `3541247` 取得 6 个不同 BV 和可用封面，系列 `2022612` 取得 1 项。访问结果会波动，明确的私密或权限拒绝不触发其他列表查询。

**画质与播放连续性**

[播放请求](../../src/services/sources/bi/playback.ts)和[播放统计](../../src/renderer/src/features/video/Video.tsx)区分设置上限、请求档位、返回档位、片源尺寸和浏览器解码尺寸。只有已被主播放器接受的响应才附带对应信息，换片或切换画质后按会话隔离。档位与编码方式见[播放接口说明](https://github.com/bilibili-plugins/bilibili-api-collect/blob/master/docs/video/videostream_url.md)。

| 样本 | 画质上限 | 请求 QN → 返回 QN |
| --- | --- | --- |
| `BV17x411w7KC` 整稿和首 P | 720p | 64 → 64 |
| `BV1MU411S7iJ` 首次播放 | 720p | 64 → 64 |
| 同一视频切换档位 | 480p | 32 → 16 |
| 同一视频再次切换 | 1080p | 80 → 64 |

| 样本 | 稿件标注尺寸 | 主播放器实际尺寸 |
| --- | --- | --- |
| `BV17x411w7KC` 整稿和首 P | 512 × 288 | 512 × 288 |
| `BV1MU411S7iJ` 首次播放 | 1364 × 768 | 1279 × 720 |
| 同一视频切换档位 | 1364 × 768 | 639 × 360 |
| 同一视频再次切换 | 1364 × 768 | 1279 × 720 |

高清样本的单文件 MP4 仅列出 360p、720p 两档。两次切换均从原位置继续，逐次验证时钟推进、画面帧数、音频峰值及统计面板。另查 DASH 的可用轨道与单文件档位不同，当前播放器未接入分轨合成。没有将接口返回的档位当作实际尺寸。

**复现与边界**

从项目根目录运行以下命令。联网用例不依赖用户账号，出现访问限制时独立计数。末轮 47 项检查通过 45 项，2 项受限，0 项失败。部分分区请求只有近期投稿，已在页面标明。

```sh
npm test -- tests/unit/bilibili.test.ts tests/unit/playlist-info.test.ts tests/unit/user-pages.test.ts tests/unit/online-parity.test.ts
node tests/live/bilibili.mjs
npm run build
node tests/e2e/bilibili.mjs
```

### 首轮接入记录

2026-12-20 在 Windows、Node.js 26 下通过[项目音源](../../src/services/sources/bi/index.ts)匿名验证。下表记录当日样本，结果随上游内容和访问状态变化。[使用入口](../guides/library.md#哔哩哔哩音乐和视频) · [接入前的排查记录](#接入前的排查记录)

| 范围 | 结果与限制 |
| --- | --- |
| 搜索 | 用户、视频统一走 WBI 分类检索。“音乐”前两页分别取得 20、20 个用户和 19、18 个视频。过滤缺失 BV 的记录后仍按来源页数翻页。热门首屏 20 项。热搜与默认词共 11 条，`music` 联想 10 条，均只作为搜索提示 |
| [榜单](../../src/services/sources/bi/rank.ts) | 共 392 期。热榜 459 和原创榜 342 各 20 个 MA 条目，各关联 2 个、1 个核实了创建者的公开收藏夹。热榜有 10 个 MV 入口，19 个独立的相关创作入口，重复的 BV 只显示一次。目录只预取两张置顶封面。MA 编号只供展示和关联 |
| [音频歌单](../../src/services/media/biliAudio.ts) | 热门、推荐和全部歌单分别取得 12、11、9 项。两个旧 AM 的曲目接口仍为 HTTP 404。按同一 menuId 在榜单中查到 `am10624` 和 `am10629` 各 3 首摘录，逐首检查 SID、权限和统计，标记节选。没有可信全量曲目时不据此改写旧歌单。仅在来源明确关联并且编号、标题、创建者相符时采用公开收藏夹 |
| [收藏夹和合集](../../src/services/sources/bi/collections.ts) | `ml1052622027` 按 20、8 两页读完，页间无重复。音频、视频、合集混排与失效项为离线样本，界面将合集列为独立入口。UP 主 `645769214` 取得 4 项合集与系列，系列 `2022612` 取得 1 项。独立合集 `3541247` 请求受限，同一稿件详情公开列出 6 集 |
| UP 主 | `8047632` 的资料卡显示投稿、粉丝统计。按最新、最多播放、最多收藏读取音频均有 2 首，精选 1 项，公开收藏夹 4 项。视频投稿接口改用 WBI 后仍收到 `-352`，保留受限状态。两个音频样本不足以证明所有排序稳定 |
| [音视频详情](../../src/services/sources/bi/details.ts) | `au13598` 显示 3 组署名、6 个标签和关联稿件。`au15664` 取得歌词，解析后正文 1600 字符。缺失歌词时的受信任 LRC 文件路径已用离线样本验证。`BV1MU411S7iJ` 取得背景音乐名，章节和字幕为空。非空章节、字幕语言及登录限制通过离线样本检查。预览按 BV 和 CID 取索引，方向键切换帧，不触发播放定位 |
| 音乐分区 | 合并排行与近期投稿，复测首屏 60 项。另一次仅取到近期投稿 30 项，界面标明缺少排行。`dynamic/region` 返回 `-404` 时仅首页尝试 `newlist`，避免重复页。每周必看保留原通道 |
| [评论](../../src/services/catalogue/biliComments.ts) | `av170001` 按时间取两页根评论，各 19 条。`au13598` 按热度取两页，各 20 条。已知总数与可见根评论分开显示。游标仅在内存短期保存，按资源、排序和页码绑定。每页最多补查两个未完整展开的楼层 |
| [播放与旧记录](../../src/services/sources/bi/playback.ts) | `av170001` 对应 `BV17x411w7KC`，共 10 P。按选定 CID 的 199 秒校验首 P，保留整稿的 2412 秒。数字音频、纯 BV、原有分 P 编号和纯数字 AM 沿用原含义，无需改写本地曲库。业务失败、试听、空文件、编号冲突、付费与下载限制单独判断 |

**验证命令**

```sh
npm test -- tests/unit/bilibili.test.ts tests/unit/java-media.test.ts tests/unit/source-navigation.test.ts tests/unit/online-parity.test.ts tests/unit/resolver-parity.test.ts tests/unit/behavior.test.ts tests/unit/recommendation-matrix.test.ts tests/unit/playlist-info.test.ts tests/unit/user-pages.test.ts tests/unit/entity-play-count.test.ts --maxWorkers=3
node tests/live/bilibili.mjs
npm run build
node tests/e2e/bilibili.mjs
```

- [离线测试](../../tests/unit/bilibili.test.ts)和关联回归共 10 个文件、215 项通过，含其他音源的共用测试。覆盖异常返回、试听、访问限制、身份核验、旧编号、分页和缺失字段。补齐旧记录时核对来源、音视频类型和完整编号，保留能识别的用户改名、已有歌词和封面，不跨分 P 复用。
- [公开接口检查](../../tests/live/bilibili.mjs)共 33 项，31 项通过，2 项受限，0 项失败。受限项单列。歌单摘录通过表示匹配与标识正确，不代表恢复了全单。
- [桌面回归](../../tests/e2e/bilibili.mjs)使用独立临时资料目录、静音和关闭自动换源的主播放器。核对搜索直达、返回、窄窗口、方向键预览、榜单、收藏夹翻页和媒体解码。判断播放时同时检查来源、会话、时钟和音频峰值或视频解码帧。末轮 `au13598` 播放 2.04 秒，检测到非零音频峰值。旧版整稿 `BV17x411w7KC` 与单集 `BV17x411w7KC_p1_279786` 分别播放 2.13、2.18 秒，解码 35、36 帧。视频采用 WBI 播放接口，普通 720p、1080p 分别请求 `64`、`80`。本次选择 720p，匿名实际解码为 512 × 288。只接受完整的单文件响应，未加入分轨合成。
- **范围限制**　公开接口未提供已核实的全站 AU 歌名检索。批量收藏夹补资料与 `navnum` 返回 HTTP 412，旧稿件统计接口 HTTP 404，使用详情已有字段。空结果的 `newlist_rank` 未用作近期投稿。本轮未读取登录态、私人收藏、观看历史或稍后再看，未实测购买、下载、整首播完或全部画质。

## 接入前的排查记录

以下为同日接入前保留的原始诊断与建议。这里的“当前”均指排查时的代码。

本次对照[来源声明](../../src/services/sources/bi/manifest.ts)、搜索、推荐、资料、评论和媒体解析。参考仓库收集的是社区整理的主站接口，部分示例与参数表有冲突。下文“实测”指当日使用 Node.js 26 匿名读取公开元数据，“离线”指把构造的响应交给现有函数，“待验”仅有代码或文档依据。未下载媒体、验证解码或使用登录态。状态码以 `HTTP` 和响应体 `code` 分别记录。

## 第一批修复

### 用户搜索与作品列表

- **用户搜索**
  - 当前结果 [搜索请求](../../src/services/search/searchApi.ts)对用户仍选 `/x/web-interface/search/type`。项目入口搜“音乐”第 1 页返回 HTTP 412。相同关键词和页码经现有请求函数访问 <code>/x/web-interface/wbi/<wbr>search/type</code>，`search_type=bili_user` 返回 `code=0`，20 条均有 `mid`
  - 建议与验收 用户和视频统一用[现行分类搜索](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/search/search_request.md#L582-L632)，保留两套字段映射。用 `mid` 去重，核对第 2 页、关键词无结果和受限响应。一次成功不能证明所有请求都能恢复
- **视频搜索和热门**
  - 当前结果 [浏览映射](../../src/services/sources/bi/browse.ts)只给用户分支传搜索页数。视频搜索独立抽样 20 项中有 18 个带 BV 号，项目另一次请求得到 19 条视频。热门 `/x/web-interface/popular` 返回 20 项、`no_more=false`
  - 建议与验收 视频读取 `page/numPages/numResults/pagesize`，热门读取[`no_more`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/video_ranking/popular.md#L27-L32)。离线传入 `no_more=true` 仍得到 `more=undefined`。过滤后不足 20 条不能当末页，总数只表示来源检索量
- **UP 主音频**
  - 当前结果 [当前实现](../../src/services/media/biliAudio.ts)用 `/audio/music-service/web/song/upper`。同一用户 `8047632`、`order=2`、`pn=1`、`ps=30`，`uid` 返回 2 首，`mid` 成功但为 0 首。[文档参数表和示例](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/user/space.md#L4178-L4264)不一致
  - 建议与验收 保留 `uid`，继续核对每行作者。`order=3` 同样返回 2 首，可加“最多收藏”，排序正确性仍需更多样本。音频为空不能据此判断视频投稿数
- **UP 主视频**
  - 当前结果 [作品列表](../../src/services/profiles/extendedProfile.ts)对 `/x/space/wbi/arc/search` 直接 GET。`mid=8047632` 按发布时间取第 1 页，直接请求 HTTP 412，按[文档](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/user/space.md#L2554-L2581)用现有 WBI 请求方式则 HTTP 200、`code=-352`
  - 建议与验收 统一请求入口可以减少差异，未证明能恢复此列表。保留“访问受限”、资料卡与独立的音频页，不清空作品缓存。不能把受限解释为没有作品

### 试听与多 P 播放

- 位置 **[音频地址解析](../../src/services/sources/bi/playback.ts)**
  - 复现证据 [音频流文档](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/audio/musicstream_url.md#L18-L55)把 `type=-1` 标为试听。离线构造同 SID、`code=0`、`type=-1`、`size=0` 且含一个合法主机的占位地址。现有 `media` 对播放返回地址，对下载拒绝。通用[限制判断](../../src/shared/access.ts)没有此来源专用标志
  - 修复条件 在选择地址前检查业务码、显式试听和 SID 冲突，继续检查付费、地区、下载资格与完整性。覆盖数字和字符串形式的 `-1`。本次仅确认地址解析行为
- 位置 **[视频时长校验](../../src/services/media/mediaPolicy.ts)**
  - 复现证据 实测 `BV17x411w7KC`（`av170001`）共 10 P，整稿 2412 秒，默认 `cid=279786` 只有 199 秒。[稿件详情](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/video/info.md#L43-L76)与[分 P 字段](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/video/info.md#L165-L174)口径不同。离线 `checkLength` 用 2412 秒核验 199 秒会拒绝，用 199 秒核验通过
  - 修复条件 当列表提供整稿时长而播放选择单 P 时，按核对过的 `bvid + cid` 取该 P 的时长。显式选 P 仍需匹配页码。保留整稿时长用于展示，保留完整性阈值。覆盖换序、失效 CID、真正的短片段及旧库父条目
- 位置 **分 P 资料**
  - 复现证据 [分 P 列表](../../src/services/sources/bi/browse.ts)只查 `/x/player/pagelist`，作者传空且无封面。实测同一 BV 的 `/x/web-interface/view` 已含 `owner`、`pic` 和全部 10 项 `pages`
  - 修复条件 优先复用稿件详情，用每 P 的 `part/duration` 和父稿件封面、UP 主。详情缺页时再补 `pagelist`。沿用 [BV、页码和 CID 组合身份](../../src/shared/related.ts)，评论与相关推荐仍归父稿，父稿播放数不累加给每一 P
- 位置 **画质与格式**
  - 复现证据 [当前分支](../../src/services/sources/bi/playback.ts)走旧 `/x/player/playurl`，只收单条 `durl`。720 和 1080 分别请求 `74/116`，按[画质表](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/video/videostream_url.md#L15-L24)属于高帧率档
  - 修复条件 待验 [`/x/player/wbi/playurl`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/video/videostream_url.md#L78-L98)。普通档对照 `64/80`，以实际返回画质和授权为准。区分单文件和分离音视频，不能把 DASH 视频轨单独视作有声 MV。音频[请求档位](../../src/shared/quality.ts)与真实码率也需分开核验

## 歌单缺曲与收藏夹

项目的[歌单链接解析](../../src/shared/playlist.ts)识别 `am`，[歌单资料](../../src/services/catalogue/playlistInfo.ts)与[曲目获取](../../src/services/media/biliAudio.ts)走不同请求。以下路径相对 `www.bilibili.com/audio/music-service-c/web/`。参考快照的[音频歌单章节](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/audio/music_list.md)收录了 `menu/hit` 和 `menu/rank`，在快照的 Markdown 中未找到 `menu/info`、`home/list-rank` 和 `song/of-menu` 的接口说明。

- **`am10624`**
  - 实测结果 `menu/rank` 内嵌 3 项 `audios`，`menu/info` 的 `snum=0`、`collectionId=0`，`song/of-menu` 第 1 页 HTTP 404
  - 可以据此判断什么 榜单可展示摘录。现有逻辑只在首页 404 后查榜单第 1 页，最多补查 3 首。保留摘录标记，不能推断全单只有 3 首
- **`am10629`**
  - 实测结果 `home/list-rank` 报 17 首，`menu/info` 报 0 首、`collectionId=0`，曲目页 HTTP 404。公开网页初始 HTML 中未见可直接读取的曲目列表
  - 可以据此判断什么 记录“曲目暂不可用”，保留已知的列表计数及其来源。不能用空结果覆盖旧歌单，也不能根据不同榜单的同名项替换
- **`ml1052622027`**
  - 实测结果 [`/x/v3/fav/resource/list`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/fav/list.md#L5-L42) 用完整 `media_id`、`platform=web`、`ps=5`、`pn=1`，返回 5 条视频，收藏夹计数 28，`has_more=true`
  - 可以据此判断什么 可独立支持公开收藏夹。按[资源类型](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/fav/list.md#L96-L108)区分视频 2、音频 12、合集 21，保留顺序与失效项。该样本未验证音频混排
- **批量补资料**
  - 实测结果 [`/x/v3/fav/resource/infos`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/fav/info.md#L397-L416) 用 `13598:12,170001:2` 抽查收到 HTTP 412
  - 可以据此判断什么 仅列为候选。按类型和资源 ID 匹配回填，不能依赖返回位置，失败时保留原记录

**旧歌单恢复边界**　`am` 是音频歌单，`ml` 是收藏夹。仅当存在可核对的关联、创建者与权限一致时才能使用收藏夹曲目。[`collections/list` 和 `collections/info`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/audio/music_list.md#L3-L65)有账户范围限制，前者可提供 `menuId/id/sids`，后者针对默认收藏夹。两张 404 样本均未取得可信映射，本轮没有验证出通用的全单恢复方案。

## 可以补齐的资料

下表中 `web/` 仍指音频服务目录，`/x/` 开头的接口位于 `api.bilibili.com`。

- 资料 **音频详情和关联视频**
  - 接口和样本 [`web/song/info`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/audio/info.md#L5-L64) 查 `au13598`，返回歌词引用、UP 主、统计及 `BV1us411S7E6`、`cid=3990196`。再查 `view` 能在分 P 中匹配同一 CID
  - 在轻音里的用法 现有 `song/info` 只在榜单摘录中调用。打开单曲时可补简介、封面、时间、时长和“关联视频”。[现有 MV 绑定](../../src/services/media/mvBinding.ts)未覆盖 BI，应区分关联稿件和正式 MV
- 资料 **署名**
  - 接口和样本 [`web/member/song`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/audio/info.md#L246-L299) 查 `au815861`，返回歌手、作词、作曲、编曲、混音和 UP 主 6 组，本样本未取到有效成员 `mid`
  - 在轻音里的用法 以角色和姓名展示，`uid/uname` 保留给投稿者。没有可靠账号标识的成员只显示文本，不把所有署名都链接到 UP 主
- 资料 **标签与计数**
  - 接口和样本 [`web/tag/song`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/audio/info.md#L148-L188) 查 `au15664` 得到 6 个含 `info` 的对象。[`web/stat/song`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/audio/status_number.md#L5-L35) 查 `au13598` 返回播放、收藏、评论、分享
  - 在轻音里的用法 [通用计数](../../src/shared/playCount.ts)已识别 `statistic.play` 和 `stat.view`。有详情时复用，只在缺失或单独刷新时请求统计。离线传入相同的 `statistic.play=108`，普通列表保留 108，榜单摘录丢失。摘录直接调用 `song`，建议复用[字段提取](../../src/services/catalogue/songFields.ts)，保留摘录标记
- 资料 **音频歌词**
  - 接口和样本 [`web/song/lyric`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/audio/info.md#L382-L406) 查 `au15664` 返回 1602 个字符的歌词文本。[当前歌词入口](../../src/services/sources/bi/lyrics.ts)只收文本
  - 在轻音里的用法 保留当前主路径。`song/info.lyric` 为外部引用，待验来源域名、响应体上限和歌词格式后才能补取。不能把地址当歌词保存
- 资料 **稿件详情**
  - 接口和样本 [`/x/web-interface/view/detail`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/video/info.md#L832-L875) 查 `BV17x411w7KC`，有 `View/Card`、6 项 `Tags`、40 条 `Related` 和 1 条 `Reply.replies`。独立[标签接口](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/video/tags.md)返回 5 项，[相关推荐](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/video/recommend.md)返回 40 条
  - 在轻音里的用法 打开详情时一次补资料，已有[相关推荐](../../src/services/catalogue/related.ts)可继续独立加载。不要假定两套标签完全相同。优先读 `View.stat`，[已标失效的统计接口](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/video/status_number.md#L93-L107) `/x/web-interface/archive/stat` 实测 HTTP 404
- 资料 **背景音乐、章节、字幕**
  - 接口和样本 [`/x/player/v2` 与 `/x/player/wbi/v2`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/video/player.md#L7-L127) 中，本次仅抽查前者。`BV1MU411S7iJ`、`cid=1625992822` 返回 `bgm_info.music_title` 和 MA 号。此例和 `BV17x411w7KC` 首 P 的 `view_points`、`subtitle.subtitles` 均为空
  - 在轻音里的用法 背景音乐用于识曲提示。章节与字幕仍待非空样本，按 CID 隔离缓存，尊重 `need_login_subtitle`。字幕单列，不能自动替换歌曲 LRC
- 资料 **合集和系列**
  - 接口和样本 同一 `BV1MU411S7iJ` 的 `ugc_season.id=3541247`。用 `mid=645769214` 查 [`/x/polymer/web-space/seasons_archives_list`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/video/collection.md#L11-L31)，返回 6 个稿件，与内嵌清单一致
  - 在轻音里的用法 合集按 BV 打开，分 P 按 CID 播放。UP 主主页还可评估 [`seasons_series_list`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/video/collection.md#L914-L928) 和 [`/x/series/archives`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/video/collection.md#L1177-L1191)，分别处理合集和系列的分页
- 资料 **UP 主卡片**
  - 接口和样本 已接[`/x/web-interface/card`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/user/info.md#L520)，样本 `8047632` 返回 `archive_count=382`。另查 [`/x/relation/stat`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/user/status_number.md#L4) 有关注和粉丝数，`/x/space/navnum` 返回 HTTP 412
  - 在轻音里的用法 [资料映射](../../src/services/catalogue/userInfo.ts)应把视频投稿数和音频作品数分别标注。`navnum` 仅作候选。关注与粉丝的数量无需依赖[受限名单](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/user/relation.md#L244-L261)
- 资料 **搜索建议**
  - 接口和样本 [`s.search.bilibili.com/main/suggest`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/search/suggest.md#L5-L56) 用 `term=music` 得到 10 个 `result.tag` 项
  - 在轻音里的用法 可作为输入联想。接受建议后再执行正式检索，不把提示词放进可播放队列。当前 [BI 搜索](../../src/services/sources/bi/search.ts)实际返回视频，参考快照未提供经验证的全站 AU 关键词搜索

## 音乐发现与分区

### 单独接入音乐榜

[音乐榜文档](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/audio/rank.md)记载的 `/x/copyright-music-publicity/toplist/` 与音频区 `menu/rank` 用途不同。先查 `all_period`，按年份展开 `data.list` 并以 `publish_time` 选期。使用大写 `ID` 作为 `list_id` 查询 `detail` 和 `music_list`。字段 `priod` 表示期数。

| 榜单 | 热榜 | 原创榜 |
| --- | --- | --- |
| `list_type` | 1 | 2 |
| 返回期数 | 236 | 156 |
| 本轮 `list_id` | 459 | 342 |
| MA 曲目 | 20 | 20 |
| 有 `mv_bvid` | 10 | 0 |
| 有 `creation_bvid` | 20 | 17 |

- 以 `music_id` 保存榜单条目的身份，展示 <code>music_title/singer/album/<wbr>rank/heat</code>。MA 号不兼容现有数字 AU 号。正式 MV 与相关创作分开显示，`can_listen` 不能单独证明轻音已获完整媒体或下载资格。
- [榜单详情](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/audio/rank.md#L349-L358)里的 `all_fid/listen_fid` 是原始编号。按文档用原始编号的十进制文本拼接 `fav_mid` 末两位，再校验返回的完整编号和创建者。热榜 459 直接传原始编号也返回成功，但创建者不符。使用完整编号后，创建者匹配，计数 29，首屏 20 个视频。不能按榜单 20 首批量覆盖为 29 个视频。

### 修复分区推荐

[音乐分区预设](../../src/shared/recommendationPresets.json)使用 `rid=3`。[当前加载逻辑](../../src/services/catalogue/taggedMusic.ts)把排行与最新投稿[交错合并](../../src/services/catalogue/tagResults.ts)，任一请求成功就能显示内容。因此页面有结果仍可能缺少最新投稿。

- 请求 [`/x/web-interface/ranking/v2`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/video_ranking/ranking.md)
  - 匿名抽样 `type=all&rid=3` 返回 97 项
  - 决策 保留排行及本地分页。按实际列表长度判断结束
- 请求 [`/x/web-interface/dynamic/region`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/video_ranking/dynamic.md#L3-L24)
  - 匿名抽样 `rid=3&pn=1&ps=30` 返回 HTTP 200、`code=-404`
  - 决策 单独标记最新投稿不可用。不要把排行标成最新
- 请求 [`/x/web-interface/newlist`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/video_ranking/dynamic.md#L388-L407)
  - 匿名抽样 `rid=3` 每页 30 条，第 1、2 页页码正确但 BV 集合完全相同，`page.count=0`。翻唱 `rid=31` 第 1 页为空
  - 决策 可评估首屏内容，不能直接接成连续分页。跨页按 BV 去重，整页无新增就停
- 请求 [`/x/web-interface/newlist_rank`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/video_ranking/dynamic.md#L413-L433)
  - 匿名抽样 `cate_id=3` 按播放量查 2026-12-12 至 2026-12-19，成功码但无结果
  - 决策 属于按时间段排序的候选，尚不能替代最新投稿
- 请求 [每周必看](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/video_ranking/popular.md#L221)
  - 匿名抽样 已接 `popular/series/list` 和 `popular/series/one`，期数列表实测 403 项
  - 决策 保留原有入口。这里的 403 是条数，和 HTTP 状态无关

## 评论与账户数据

[评论适配](../../src/services/catalogue/comments.ts)已区分视频 `type=1 + aid` 和音频 `type=14 + auid`。[分 P 记录](../../src/main/library/library.ts)用父 BV 归集评论。保留这套[类型映射](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/comment/readme.md#L14-L38)。

- **空评论页需要区分状态。** `av170001` 的 `view.stat.reply` 与 [`/x/v2/reply/count`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/comment/list.md#L3669) 都报 184116。相同稿件的 [`/x/v2/reply`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/comment/list.md#L5-L62) 按时间取第一页，返回成功码、`page.num=0`、`page.size=0` 和空评论。此时宜显示“暂未取得评论列表”，保留已知统计。`au13598` 按点赞排序，`page.count=505`，本页仅 3 条。总评论数、根评论数和当前可见条数分别处理。
- **待验的增量读取。** [`/x/v2/reply/wbi/main`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/comment/list.md#L857-L881)使用游标，不能直接沿用页码或旧排序值。楼中楼可评估 [`/x/v2/reply/reply`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/comment/list.md#L1561)，按 `oid + root + rpid` 跟内嵌回复去重。暂不据文档中标注存疑的类型开放歌单评论。
- **账户数据需另行评估。** [收藏夹信息](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/fav/info.md)、[稍后再看](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/historytoview/toview.md#L126)和[观看历史](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/historytoview/history.md#L5)涉及用户身份及可见范围。本次未读取私人数据。观看进度不能推算成实际听歌时长，不应直接写入本地播放历史或听歌报告。

## 其他待验入口

- **缺失的视频简介**
  - 文档接口 [`/x/web-interface/archive/desc`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/video/info.md#L4589-L4598)
  - 使用条件 优先使用详情中的 `desc/desc_v2`。只在稿件身份已核实、简介缺失时单独查询
- **视频进度条预览**
  - 文档接口 [`/x/player/videoshot`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/video/snapshot.md#L9-L21)
  - 使用条件 按当前 BV 和 CID 取快照索引。没有快照时保留时间提示，拖动事件不逐帧请求
- **UP 主精选**
  - 文档接口 [`/x/space/top/arc`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/user/space.md#L11) 和 [`/x/space/masterpiece`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/user/space.md#L249)
  - 使用条件 置顶和代表作单列，不据此推算投稿总数或替代完整作品页
- **热搜和默认推荐词**
  - 文档接口 [`/x/web-interface/wbi/search/square` 与 `default`](https://github.com/bilibili-plugins/bilibili-api-collect/blob/cfc5fddcc8a94b74d91970bb5b4eaeb349addc47/docs/search/hot.md#L5-L79)
  - 使用条件 区分平台推荐、输入联想与个人历史。只读文本，不直接打开外部返回的跳转地址

## 复测顺序

1. 先锁定 `au/sid`、`am/menuId`、`ml/media_id`、`MA/music_id`、`BV/aid`、`cid` 和 `mid` 的资源类型。旧条目保留原 ID 与用户编辑值。修复字段只填缺失项，远端返回身份冲突、受限或空白时保留原值。
2. 在[现有离线用例](../../tests/unit/source-navigation.test.ts)旁补充父稿总时长与单 P 时长、试听标志、无效 SID、重复页、空页与受限响应。验证首屏先返回，按需复用详情请求。切换条目时取消补查，避免每条搜索结果都调用详情接口。
3. 对照上表样本逐项复测，记录 HTTP 状态、业务码、资源 ID 是否匹配、可用条数和跨页新增数。公开结果会变化，不把动态计数写成固定断言。播放和下载改动另做[媒体验收](resolver-parity.md)。

本轮已运行以下离线基线，7 个文件共 160 项通过。上文的试听、时长、热门末页、榜单播放量和分 P 资料复现为独立内存样本，未计入这 160 项。

```sh
npm test -- tests/unit/source-navigation.test.ts tests/unit/online-parity.test.ts tests/unit/playlist-info.test.ts tests/unit/user-pages.test.ts tests/unit/resolver-parity.test.ts tests/unit/catalogue.test.ts tests/unit/search-parity.test.ts
```
