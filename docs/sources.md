# 原版来源与能力索引

来自 SourceSupported 与 NetResourceSource。此表只表示 Java 版声明的能力，Electron 实测结果在下表之后。

| ID | 来源 | 原版能力 |
|---|---|---|
| 0 | NC 小意 | NET_MUSIC_SEARCH、NET_RANK、NET_PLAYLIST_SEARCH、NET_ALBUM_SEARCH、NET_ARTIST_SEARCH、NET_RADIO_SEARCH、NET_MV_SEARCH、NET_USER_SEARCH、RECOMMEND_PLAYLIST、HIGH_QUALITY_PLAYLIST、HOT_MUSIC、NEW_MUSIC、NEW_ALBUM、ARTIST_LIST、NEW_RADIO、HOT_RADIO、RECOMMEND_PROGRAM、RECOMMEND_MV |
| 1 | KG 小枸 | NET_MUSIC_SEARCH、NET_RANK、NET_PLAYLIST_SEARCH、NET_ALBUM_SEARCH、NET_ARTIST_SEARCH、NET_MV_SEARCH、RECOMMEND_PLAYLIST、HIGH_QUALITY_PLAYLIST、HOT_MUSIC、NEW_MUSIC、NEW_ALBUM、ARTIST_LIST、RECOMMEND_MV |
| 2 | QQ 小丘 | NET_MUSIC_SEARCH、NET_RANK、NET_PLAYLIST_SEARCH、NET_ALBUM_SEARCH、NET_ARTIST_SEARCH、NET_MV_SEARCH、NET_USER_SEARCH、RECOMMEND_PLAYLIST、HIGH_QUALITY_PLAYLIST、HOT_MUSIC、NEW_MUSIC、NEW_ALBUM、ARTIST_LIST、NEW_RADIO、RECOMMEND_MV |
| 3 | KW 小窝 | NET_MUSIC_SEARCH、NET_RANK、NET_PLAYLIST_SEARCH、NET_ALBUM_SEARCH、NET_ARTIST_SEARCH、NET_MV_SEARCH、RECOMMEND_PLAYLIST、HIGH_QUALITY_PLAYLIST、HOT_MUSIC、NEW_MUSIC、ARTIST_LIST、RECOMMEND_MV |
| 4 | MG 小蜜 | NET_MUSIC_SEARCH、NET_RANK、NET_PLAYLIST_SEARCH、NET_ALBUM_SEARCH、NET_ARTIST_SEARCH、RECOMMEND_PLAYLIST、HIGH_QUALITY_PLAYLIST、HOT_MUSIC、NEW_MUSIC、NEW_ALBUM、ARTIST_LIST、NEW_RADIO、HOT_RADIO |
| 5 | XM 小希 | NET_MUSIC_SEARCH、NET_RADIO_SEARCH、NET_USER_SEARCH、HOT_RADIO |
| 6 | QI 小倩 | NET_MUSIC_SEARCH、NET_RANK、NET_ALBUM_SEARCH、NET_ARTIST_SEARCH、RECOMMEND_PLAYLIST、HIGH_QUALITY_PLAYLIST、NEW_MUSIC、NEW_ALBUM、ARTIST_LIST、RECOMMEND_MV |
| 7 | ME 小猫 | NET_MUSIC_SEARCH、NET_RANK、NET_ARTIST_SEARCH、NET_RADIO_SEARCH、NET_USER_SEARCH、RECOMMEND_PLAYLIST、HIGH_QUALITY_PLAYLIST、ARTIST_LIST、NEW_RADIO、HOT_RADIO、RECOMMEND_PROGRAM |
| 8 | HK 小看 | NET_MV_SEARCH、NET_USER_SEARCH、RECOMMEND_MV |
| 9 | DB 小豆 | NET_ALBUM_SEARCH、NET_ARTIST_SEARCH、NET_RADIO_SEARCH、NET_USER_SEARCH、NEW_ALBUM、HOT_RADIO |
| 10 | DT 小糖 | NET_ALBUM_SEARCH、NET_USER_SEARCH、NEW_ALBUM |
| 11 | BI 小哔 | NET_MV_SEARCH、NET_USER_SEARCH、RECOMMEND_PLAYLIST、RECOMMEND_MV |
| 12 | HF 小磁 | NET_MUSIC_SEARCH、HOT_MUSIC、NEW_MUSIC |
| 13 | GG 小咕 | NET_MUSIC_SEARCH、HOT_MUSIC、NEW_MUSIC |
| 14 | FS 小五 | NET_MUSIC_SEARCH、NET_PLAYLIST_SEARCH、NET_USER_SEARCH、RECOMMEND_PLAYLIST、HIGH_QUALITY_PLAYLIST、HOT_MUSIC、NEW_MUSIC、RECOMMEND_MV |
| 15 | YY 小悦 | NET_MV_SEARCH |
| 16 | FA 发姐 | HOT_MUSIC、RECOMMEND_MV |
| 17 | LZ 李志 | NEW_ALBUM、RECOMMEND_MV |
| 18 | QS 小汽 | NET_MUSIC_SEARCH、NET_RANK、NET_PLAYLIST_SEARCH、NET_ALBUM_SEARCH、NET_ARTIST_SEARCH、RECOMMEND_PLAYLIST |
| 19 | ALL 全部 | NET_MUSIC_SEARCH、NET_RANK、NET_PLAYLIST_SEARCH、NET_ALBUM_SEARCH、NET_ARTIST_SEARCH、NET_RADIO_SEARCH、NET_MV_SEARCH、NET_USER_SEARCH、RECOMMEND_PLAYLIST、HIGH_QUALITY_PLAYLIST、HOT_MUSIC、NEW_MUSIC、NEW_ALBUM、ARTIST_LIST、NEW_RADIO、HOT_RADIO、RECOMMEND_PROGRAM、RECOMMEND_MV |

## Electron 0.9.0 QQ 音乐歌曲搜索复测

2026-12-16 在 Windows x64 上匿名搜索「夜曲」，前两页各返回 30 首，首条为周杰伦《夜曲》，专辑《十一月的萧邦》，时长 03:46。已在桌面端核对翻页、返回首页、歌手和专辑入口及无匹配时的空列表。搜索「晴天 周杰伦」的首条为《晴天》。

歌曲列表保留 QQ 音乐返回的顺序。输入联想只用于搜索建议。正式搜索无结果时显示空列表，返回 2001 时提示稍后重试。本次仅核对歌曲搜索，播放和下载权限仍由来源决定。

## Electron 0.9.0 分站验收

2026-12-16，Windows x64，普通匿名连接。按 [搜索](provider-check.json)、[目录](catalog-check.json)、[歌手及用户](profile-check.json)、[分段取流](stream-check.json)、[分类与图片](category-check.json)和[成品解码](decoder-check.json)核对。[0.8.0 取流](stream-check-080.json)和[0.8.0 解码](decoder-check-080.json)另存。

搜索词为「夜曲」，歌手搜索为「周杰伦」。发姐和李志站入口返回热门歌曲或专辑。豆瓣和堆糖提供资源目录。表中数量是单次返回的条数。推荐和详情合计抽查 194 项，160 项有内容，4 项为空，30 项报错或超时。一次失败不表示来源已永久下线。

| 来源 | 搜索 | 推荐与详情示例 | 播放 | 下载 |
|---|---|---|---|---|
| NC 网易云 | 30，有歌词 | 65 榜、30 歌单、30 新歌、30 新碟。榜单首屏 30 首 | 新歌解码。搜索、热歌和 MV 取流通过 | 6 组通过 |
| KG 酷狗 | 30，有歌词 | 榜单 56、推荐歌单 10、新歌 30、MV 23 | 新歌解码。搜索样本未获完整流，MV 证书不匹配 | 新歌、热歌和推荐歌单通过，搜索与 MV 未通过 |
| QQ 音乐 | 30 条正式结果，有歌词 | 榜单 30、新歌 51、MV 50。歌词检索返回 2001 | 新歌解码，搜索、热歌和 MV 样本未取得完整流 | 抽样未获授权 |
| KW 酷我 | 30，有歌词 | 榜单 31、推荐 30、歌手 57。MV 访问受限 | 搜索可取流，新歌第 3 个样本解码 | 抽样未获授权 |
| MG 咪咕 | 全站 403。目录命中 1 条，有歌词 | 9 榜、12 推荐、30 歌手、50 首作品。新碟 30，前两张分别匹配 0 和 2 首 | 新歌解码，热歌和推荐可取流，目录命中项未获完整流 | 抽样未获授权 |
| XM 喜马拉雅 | 访问受限 | 热门电台 30，动态分类和榜单 747 项。详情和用户受限 | 本次未取得样本 | 未验证 |
| QI 千千音乐 | 访问受限 | 新歌、新碟、榜单、MV 等返回 22001 | 音频、MV 清晰度与试听拒绝通过模拟测试 | 仅验证权限判断 |
| ME 猫耳 | 30 | 榜单 11、推荐 5、节目 6、节目搜索 30 | 样本是播放清单，未取得完整直连 | 样本未通过 |
| HK 好看视频 | 视频搜索受限 | 推荐 MV 17 | MP4 分段通过，解码 1280×720 | 抽样未获授权 |
| DB 豆瓣 | 专辑 403 | 电影排行 25、新碟 25、音乐人 1，剧照与海报访问受限 | 资源目录 | 不适用 |
| DT 堆糖 | 专辑 30 | 新专辑 3、用户 30、首册 27 张 | 资源目录 | 不适用 |
| BI 哔哩哔哩 | 直接检索 412，另一次视频检索 20 | 推荐歌单 11、热门 12、全部 9。完整详情 404，按同一歌单 ID 取得节选 3 首。推荐 MV 20 | 成品音频解码，视频解码 1280×720 | 音频无下载许可，视频首段通过 |
| HF HiFiTi | 20，有歌词 | 新歌 46、热门 38 | 帖内声明的酷我播放器解码。搜索、热门均可取流 | 实测未获授权，合成许可样本能写盘 |
| GG 咕咕音乐 | 25，有歌词 | 新歌、热门各 20 | 帖内声明的酷我播放器解码。搜索、热门均可取流 | 同上 |
| FS 5sing | 证书域名不匹配。用新歌首条标题在独立公开目录中匹配成功 | 精选 16、首张 11 首、热歌 50、新歌 20。新歌前两页无重叠 | 取流证书错误，模拟验证 SQ、HQ、LQ | 证书错误 |
| YY 音悦台 | 域名解析失败 | Java 仅声明 MV 搜索 | 模拟验证搜索游标和 MV 清晰度 | 仅验证权限判断 |
| FA 发姐 | 热门入口 30 | 热门 30、MV 88 | 音频、MV 分段通过，视频解码 1080×1920 | 两类均分段通过 |
| LZ 李志 | 专辑入口 30 | 首张 26 首，MV 24 | 两类均返回 403 | 无下载许可 |
| QS 汽水音乐 | 30，有歌词 | 榜单 4、首榜 50 首、推荐 8，首个歌手作品为空 | 搜索和推荐可取流，指定公开歌单解码 | 搜索和推荐样本均未获下载许可 |

### 分类、分页和音质

- `npm run test:categories` 单独测试分类。网易云欧美 MV 30 项，QQ 内地 50 项，好看音乐 30 项。哔哩哔哩音乐分区返回 -352。咕咕日榜、纯音乐和华语新歌各 20 项。HiFiTi 周榜 38 项。千千女歌手返回 22001。
- 喜马拉雅新品榜的有声书有 94 项，首屏 30 项。5sing 翻唱网站推荐 18 首，所有伴奏和翻唱分享各 50 首。堆糖客厅分类 15 个图册，首册连续三页为 31、28、24 张，链接未重复。首次 DNS 解析失败，复测成功。
- 音质档位表示请求偏好。只有返回完整媒体且权限允许时才继续。11 站新增文件流程使用合成响应，8 组音频和 3 组视频均核对实际来源、任务状态、大小和内容。真实站点的下载列只验证分段。

### 如何复核

- `node tests/providers.mjs` 与 `node tests/catalog-live.mjs` 重新检查目录。直接搜索和目录取样时间、入口可能不同，建议或目录结果有独立标记。目录检索只匹配公开页面中的真实标识，未命中仍保留原错误。
- `node tests/stream-live.mjs` 对 54 组场景分别检验播放和下载，各取开头最多 8192 字节作为记录。30 组有播放数据，12 组有下载数据，30 组取得歌词。两列可以来自不同候选。样本只证明当时可取流，不能据此推断完整文件或其他歌曲的权限。
- `node tests/public-streams.mjs BI KW HF GG MG NC KG QQ QS` 关闭自动换源，静音启动。每站至多取前 6 条候选。哔哩哔哩使用首张推荐歌单的榜单节选。汽水样本通过环境变量 `LM_TEST_PLAYLIST=7103425966566803470` 指定。设置 `PACKAGED_EXE` 可改用已打包程序。通过条件为同一会话、原条目来源不变、无换源、时钟超过 2 秒、峰值大于 0。两家论坛通过贴内公开播放器取流，实际提供方单独记录。
- `npm run test:source-retry` 在隔离窗口用固定应答验证单站重试、顺序、翻页和地区筛选。`tests/source-parity.test.ts` 验证论坛解析、下载许可、来源记录、写盘、分类、游标、音视频档位和拒绝受限资源。

## Electron 0.7.0 播放与下载复测

2026-12-15 23:23 的[逐项报告](stream-check-070.json)覆盖 23 个站点与栏目组合。播放请求有 11 组收到可识别的首段，下载请求有 6 组，8 组获取到歌词。每组首段请求最多 8192 字节。播放和下载分开选择样本，不能据此推断整首下载成功率。

| 入口 | 本轮结果 |
|---|---|
| NC 新歌与 MV、KG 新歌、BI 热门视频、FA 热门歌曲与视频 | 播放及下载请求都有可识别首段 |
| QQ 新歌、KW 新歌与搜索、HK 推荐视频、MG 新歌 | 播放读到首段，未取得可下载的样本 |
| MG 新歌 | 使用原版公开频道及语言参数后，列表返回 9 首。关闭自动换源后，Electron 实际播放 MPEG，时钟 2.12 秒、频谱峰值 1172 |
| QS 推荐 | 随机首张歌单返回 16 首，未选出可测条目。另测固定公开歌单 7103425966566803470，46 首中 6 首可测，原站实播到 2.28 秒，频谱峰值 188 |
| KG、QQ 搜索与 QQ 视频 | 本次样本缺少可用媒体。QQ 抽测视频的 6 档 MP4 地址均为空 |
| KG 视频、FS 新歌 | 证书域名与请求主机不匹配，保持 TLS 校验 |
| XM、ME、GG、HF、LZ | 喜马拉雅搜索返回访问限制。猫耳抽查 4 个播放列表均声明加密。咕咕音乐与 HiFiTi 缺少可用直连。李志站音乐、视频返回 403 |

另测网易云 186016，取得 10 条曲谱元数据。前 5 条未返回公开预览图。播放器没有生成替代谱面。以上记录与上一版的随机样本分别保留。

## Electron 0.6.0 播放与下载抽样

2026-12-15 的[媒体首段报告](stream-check-060.json)共 23 组。按来源和栏目计数，播放请求有 12 组读到可识别的首段，下载请求有 6 组。每组最多抽 3 首，汽水最多 6 首，跳过已知会员专享条目。推荐内容会变动。不同栏目可来自同一个站点。

| 入口 | 结果 |
|---|---|
| NC 新歌与 MV、KG 新歌、BI 热门视频、FA 热门歌曲与视频 | 播放及下载均有媒体首段 |
| QQ 新歌与搜索、KW 新歌与搜索、HK 推荐视频、QS 推荐歌单 | 播放收到首段，样本无可用下载 |
| QS | 公开推荐歌单在关闭自动换源后直接解码 M4A，`node tests/public-streams.mjs QS` 检查播放会话与频谱 |
| LZ | 新碟、专辑详情、视频列表可浏览。标准音质媒体服务器和视频首集接口返回 403，未验证成功播放或下载 |
| ME | 推荐节目样本返回 HLS 或受保护音轨，缺少可用直连文件 |
| BI 歌单、MG 新碟 | 三个哔哩哔哩歌单详情返回 404，两张咪咕专辑返回成功码但曲目空数组 |
| 其他入口 | 具体状态见首段报告，TLS 错误、接口失效、权限限制和无样本仍需逐站复查 |

本轮线上测试未保存整首媒体。完整文件下载、歌词、重播、批量管理通过受控合成 FLAC 测试。以下 0.5.0 的目录、搜索和用户页记录保留原测试日期和范围。

## Electron 0.5.0 歌手与用户页

2026-12-15 复测 13 组入口，10 组取得可访问的实体。对这 10 个样本请求了 27 个子页，其中 18 个非空，3 个为空，6 个受限或缺少预期字段。下表统计首个实体的第一页。见[原始记录](profile-check.json)和 `npm run test:profiles`。

| 入口 | 歌曲或公开作品 | 其他栏目 |
| --- | --- | --- |
| NC 歌手 | 30 | 专辑 30，MV 30 |
| KG 歌手 | 30 | 专辑 30，MV 受限 |
| QQ 歌手 | 30 | 专辑 30，MV 30 |
| KW 歌手 | 26 | 专辑 30，MV 1。按歌手 ID 或共同演唱者 ID 过滤 |
| QS 推荐歌单中的歌手 | 作品 10 | 专辑 19 |
| QS 搜索建议中的歌手 | 缺少曲目字段 | 缺少专辑字段 |
| NC 用户 | 公开歌单 1 | 电台 0 |
| ME 用户 | 作品 30 | 创建和收藏歌单各 0，电台 1，订阅 4 |
| QQ 用户 | 公开歌单受限 | 收藏歌单与专辑均受限 |
| DT 用户 | 专辑 1 | 在来源网站查看图片 |

MG 歌手列表返回 299999，DB 用户查询返回 HTTP 403，XM 用户查询受限。复查 MG 新碟详情时发现返回成功但资源数组为空，已按空结果处理。网易云公开歌词接口的 3 个抽样均只有普通歌词，逐字转换和下载由合成样例验证。

## 分类、翻页与评论

[标签测试](tags-check.json)对每站按“流行”或首个可用标签打开歌单。网易云、酷狗、QQ 音乐、酷我、猫耳各返回 70、3、73、85、13 个不同标签。每站第一页和第二页都取得 30 个歌单，按来源内 ID 比较有 29 至 30 个新增条目。首个歌单的歌曲数依次为 10、30、30、30、97。仅验证选定标签，酷狗的公开目录只提供年龄分类。

[评论翻页](threads-check.json)单独抽测 8 组资源。网易云歌曲、电台与榜单的两种排序，以及酷我歌曲的最新评论都有第二页新增内容。节目样本为空，酷狗证书名称不匹配。哔哩哔哩样本的热评带回复，第二页为空。回复取自来源已经返回的字段，未加载站点未下发的全部楼层。

## Electron 0.5.0 逐来源实测

2026-12-15 在 Windows x64 上匿名查询。入口一列为「夜曲」结果数、目录数或错误。分类列统计音乐馆中有内容的样本数与总样本数，覆盖推荐、关键词、榜单和详情。播放和下载按各自请求实际收到首段的组数统计，分母包含未取得列表的组。每组最多检查前三条，读取首段后取消，最多记录 8192 字节。横线表示未抽测。各列样本独立，不能从分类有结果推断可播放或可下载。

| 来源 | 入口 | 分类 | 播放首段 | 下载首段 | 结果及限制 |
| --- | --- | --- | --- | --- | --- |
| NC | 30 | 28/28 | 2/2 | 2/2 | 歌曲、歌词及 MV 可用。相似歌曲、歌单和视频有结果，相似歌手受限。 |
| KG | 30 | 20/20 | 1/3 | 1/3 | 歌词、榜单、歌单、专辑和歌手有数据。新歌有可播样本，「夜曲」前三条未取得完整媒体。MV 和评论证书不匹配。 |
| QQ | 4 建议 | 21/24 | 1/3 | 0/3 | 常规搜索受限时回退到 4 条歌曲建议。精选歌单 30 个，电台 89 个。歌单、用户关键词和歌词检索在本轮返回 2001，单曲歌词可取，MV 未取得地址。 |
| KW | 30 | 17/19 | 2/2 | 0/2 | 有歌词、57 个歌手和歌单详情。MV 搜索为空，新 MV 受限。本轮未取得下载许可。 |
| MG | HTTP 403 | 12/17 | 0/1 | 0/1 | 歌曲等关键词返回 403。9 个榜单、12 个新晋电台、62 个热门电台和部分节目可查。新歌有歌词和评论，抽测专辑详情为空。 |
| XM | restricted | 1/4 | 0/1 | 0/1 | 热门电台 30 项，评论有结果。关键词与节目详情受限。 |
| QI | restricted | 0/9 | — | — | 列表接口返回 22001，歌曲查询受限。 |
| ME | 30 | 15/16 | 0/1 | 0/1 | 有节目、广播剧、歌单、歌手及用户详情，歌手关键词为空。样本为加密 HLS，未解码。 |
| HK | restricted | 1/3 | 1/1 | 0/1 | 关键字查询受限。热门视频 17 个，可播放，相关视频未返回有效 JSON。 |
| DB | HTTP 403 | 3/6 | — | — | 电影排行和新碟各 25 条，部分关键词返回 403。相似专辑可查，内容在原站打开。 |
| DT | 30 | 4/4 | — | — | 图片专辑及用户信息。使用来源网页查看图片。 |
| BI | HTTP 412 | 5/7 | 1/1 | 1/1 | 此前搜索返回过视频，本轮关键词、用户及 MV 搜索均返回 412。热门视频可播，相关视频有结果，歌单详情返回 404。 |
| HF | 20 | 2/2 | 0/1 | 0/1 | 返回站内条目与榜单。媒体样本没有可用链接。 |
| GG | 25 | 2/2 | 0/1 | 0/1 | 返回帖子与热门、新发列表。媒体样本没有可用链接。 |
| FS | TypeError | 5/8 | 0/1 | 0/1 | 推荐、精选、热门、新歌及歌单详情有数据。关键词、视频和媒体请求出现证书域名不匹配。 |
| YY | TypeError | 0/1 | — | — | MV 域名未解析，记录为 ENOTFOUND。 |
| FA | 30 目录 | 2/2 | 2/2 | 2/2 | 使用曲目目录，另有 88 个视频。歌曲与视频均收到了媒体首段。 |
| LZ | 30 目录 | 4/4 | — | — | 使用专辑目录。首张专辑 26 首，视频目录 24 条，需到原站访问。 |
| QS | 30 | 10/11 | — | — | 备用公开搜索返回 30 条。原版内置的 4 个榜单名称计入目录，榜单详情实际返回 50 首。精选与推荐各 8 组，首个精选歌单读到 34 首。歌单、专辑和歌手可由建议进入，首个建议歌手的曲目缺少预期字段。播放在原站进行。 |

[入口结果](provider-check.json)、[分类和详情](catalog-check.json)、[播放及下载](stream-check.json)、[评论](comments-check.json)、[相关推荐](related-check.json) 分别记录采样时间。不同测试可能遇到不同响应。FA、LZ 提供目录入口，DB、DT 等包含非音乐条目。QQ 的歌曲建议保留来源标识，不能直接下载。热评与最新评论独立检查，部分站点只提供首屏内容。

ALL 歌曲搜索仅聚合 NC、KG、QQ、KW、MG、QI、HF、GG、FS、QS。节目搜索单独聚合 NC、XM 和 ME。音乐馆按类别选择支持来源，分批并发，按来源交错排列。点击任意条目进入详情、请求评论或相关推荐时使用该条目的原始来源。
