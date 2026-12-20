# 网易云资料与获取接口接入验证

2026-12-20 · Node.js 26.15.0 · [接入前的排查](netease-api-audit.md) · [逐项联网检查](../../tests/live/netease.mjs) · [离线边界用例](../../tests/unit/netease.test.ts)

匿名实测脚本完成 31 项检查。**短视频样本仅取得互动计数，详情返回 404**。脚本将这两项能力分开报告。检查数包括组合调用、分页和模拟首选接口故障后的真实备用请求，不等于新增接口数。没有登录、读取用户音乐、播放或下载音视频。

## 在轻音中使用

- 从网易云歌单或榜单进入曲目列表。来源声明数量超过所列 ID 时，页面显示未列出的数量。已列出但缺详情的曲目单独计数。点击“从首页重试”重新加载。重复曲目保留位置，末页按实际 ID 停止。
- 在网易云节目搜索粘贴单期链接，或输入 `id:3733885729`。裸数字仍按节目标题搜索。原页、评论和字幕跟随节目编号，取音频使用主歌曲编号。收听人数单列。
- 打开正在播放曲目的“歌曲信息”或“视频信息”，展开“网易云资料”。制作人员、歌曲百科、标称音质和节目介绍按需请求。其他版本由用户明确选择，原曲收藏和下载任务不变。歌手页另有“热门精选”。
- 展开评论的“回复与引用”，再点“更多回复”。楼中楼与主评论分别翻页。若返回的父评论或资源编号不匹配，不合并错误回复。
- 本地曲目在“歌曲信息”点“用网易云匹配这首歌…”。确认后，仅这次发送歌名、歌手、专辑、时长和文件 MD5。只对曲库中有歌手线索、时长及缺失字段的单曲启用，文件上限 512 MiB。不发送路径、音频或本地曲库 ID，不保存摘要。补全写入现有 `localMatch`，不改原文件。在本地曲库设置还原在线补全时，注意该入口会影响其他已补全曲目。批量补全仍只用歌名和歌手搜索。

## 联网结果

样本使用网易云公开目录。以下接口默认列出 `/api/` 之后的部分。受限、限流、证书错误、主动取消与有效空结果不会触发切换搜索接口。部分数据缺失时保留能核实的字段。

| 检查 | 样本与结果 |
| --- | --- |
| 歌单、批量详情 | `v6/playlist/detail` 和 `v3/song/detail` 查 2936255937，首尾各 30 首，合计 300 个可枚举 ID。ID 核对、乱序、重复、漏项及 502 保留内嵌记录另有离线测试 |
| 精品与推荐 | `playlist/highquality/list` 依末条更新时间续取，全部分类连续两批各 30 张，交集为 0。`playlist/detail/rcmd/get` 返回 6 张不同歌单，排除了原单 |
| 动态资料 | `playlist/detail/dynamic` 返回播放、收藏、评论、分享。`album/detail/dynamic` 查 34209，返回收藏、点赞、评论、分享，无专辑播放量推断 |
| 歌手 | 11127 的 `artist/head/info/get`、`artist/introduction`、`artist/follow/count/get` 返回资料、分段介绍和关注人数。简介按现有规则保留至 4,000 字符。`artist/top/song` 分两页 30 和 20 首，独立于 `v1/artist/songs` |
| 榜单 | `toplist/detail` 取得 66 个榜单，按 `toplist/detail/v2` 的分组编号关联摘要。跨来源列表保留单次 `toplist` 请求，样本 66 项 |
| 节目与字幕 | `dj/program/detail` 和 `voice/lyric/get` 查 3733885729，音频 3465063439，电台 795023396，时长 852.662 秒，解析 122 句。另验节目介绍和收听人数。字幕仅访问指定网易云 CDN 子域，强制 HTTPS、禁止重定向、上限 2 MiB。时间无效的字回退为整句，未比对逐字听感 |
| 节目目录 | `program/recommend/v1` 30 条都有收听人数。`search/voice/get` 搜“音乐”前两页 19、20 条，无重叠 |
| 歌词搜索 | “故事的小黄花”经 `cloudsearch/pc` 取 30 首，全部命中。备用 `search/resource/lyric` 按来源的 20 条对齐读取，再截取轻音的 30 条窗口，前两页各 30 首，无重复 |
| 歌曲搜索 | “晴天”经 `cloudsearch/pc`、`search/get/web`、`search/get` 三条路径各取 30 首。补全后每路有 29 首同时具备歌手、专辑、时长、封面、音质。3455095614 的详情仍为专辑 ID 0 且无名称，保留缺失 |
| 热搜与歌词 | `search/chart/detail`、`hotsearchlist/get` 各 20 条。1901371647 以 `song/lyric/v1` 取得 YRC，模拟首选请求失败后以 `song/lyric` 取得 LRC |
| 楼中楼 | 347230 的 `v2/resource/comments` 和 `resource/comment/floor/get` 连续两批各 20 条，无重复。首批检查父评论，续页不再返回父评论对象时，逐条检查 `parentCommentId` |
| 歌曲制作与百科 | 347230 的 `song/creators` 返回 11 组署名。`song/play/about/block/page` 取得粤语、BPM 76、标签和奖项。`link/page/parent/relation/construct/info` 取得 130 字符介绍，按标题及可用的专辑编号校验 |
| 歌曲参数与红心 | `song/music/detail/get` 取得 9 组标称参数。`song/red/count` 为红心数，不当作单曲播放量。目录参数不赋予播放或下载资格 |
| 其他版本 | `song/copyright/rcmd` 查询 27946878，原曲 ID 相符，候选 4888613。候选独立保留 |
| 单曲匹配 | `search/match/new` 使用参考仓库公开的《富士山下》样本，命中 65766，258.902 秒，通过项目匹配评分。取消、摘要范围、原标签不变与还原另用临时合成文件离线验证 |
| MV | 376199 的 `v1/mv/detail` 取得 317490 毫秒及 3 个标签。`comment/commentthread/info` 取得点赞、分享、评论。旧版详情故障时可用新版补资料，不使用新版清晰度数组作为地址 |
| 关联视频 | 347230 的 `mlog/rcmd/feed/list` 正常调用与模拟网络故障均保留一条正式 MV，经歌曲详情的绑定关系核实 |
| 短视频 | [参考仓库文档](https://github.com/laoshuikaixue/api-enhanced/blob/23d9e9d7ee5dfeccfc3b15916ccd9da1f76d3ea4/public/docs/home.md)示例 89ADDE33C0AAE8EC14B99F6750DB954D 的 `cloudvideo/v1/video/detail` 返回 404，互动计数可取。未验证到可用短视频详情样本，保留独立的部分结果和重试入口 |

仍按原报告排除业务码 400 的歌曲列表搜索、旧榜单 v4，以及返回 301 的 UGC 简要百科和下载专用接口。没有替换原生取流、试听判断、下载资格或登录流程。来源不提供的歌曲编号、专辑名、单曲播放量不能推算。

## 复核

在仓库根目录使用已安装的依赖。联网脚本不输出歌词、评论、签名地址、个人文件或凭据。目录内容和访问条件随时间变化，样本数仅代表本次结果。

```sh
node tests/live/netease.mjs
npm test -- tests/unit/netease.test.ts tests/unit/nc-fallback.test.ts tests/unit/local-library.test.ts
npm run test:source-modules
npm run test:icons
node tests/e2e/netease-info.mjs
node tests/e2e/comments-ui.mjs
```

桌面检查使用独立临时资料目录和构造响应，验证中英文窄窗口、键盘展开、按需请求、版本信息、楼中楼续页和缺曲提示。联网脚本验证服务层真实返回。未覆盖登录账号、真实设备音视频解码或安装包。
