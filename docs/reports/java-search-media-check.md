# Java 搜索和媒体地址复核

> 2026-12-17 更新。原始表格保留当时的样本结果。喜马拉雅新增公开订阅收听，猫耳原站保护情况及未加密分段测试见[专项复测](../parity/java-next-spoken.md)。

> 本页记录首段测试和早期问题。后续对照和修复结果见[歌曲与 MV 实播、完整下载及回放](media-playback-check.md)。

2026-12-16 以 LightMusic-Java `5f2ce0fe` 为基准，使用 JDK 25 无界面运行原版类。Electron 直接调用项目的搜索、播放和下载实现。测试使用公开样本，不读取本机个人账号。Java 只参与对照测试，安装和运行 Electron 无需 JDK。

## 剩余 16 个搜索入口

用“周杰伦”请求同一来源、分类和批次。对比后端返回顺序，歌单按原始 ID 比较，保留 Electron 进入歌单所需的作者 ID。下表记录多轮观测，建议和目录匹配均不算正式搜索结果。

- **5sing 歌曲**
  - Java 10、10 · Electron 10、10
  - 核验结论 两批 20 个 ID 同序，保留原唱、翻唱和伴奏类型及歌手 ID
- **5sing 歌单**
  - Java 15、15 · Electron 15、15
  - 核验结论 两批 30 个 ID 同序，保留作者、歌曲数、标题和封面
- **5sing 用户**
  - Java 2、0 · Electron 2、0
  - 核验结论 2 个 ID 同序，核对昵称、头像、性别、关注、粉丝和作品计数的字段映射
- **哔哩哔哩用户**
  - Java 每批 20 或 JSON 解析异常
  - Electron 每批 20 或 HTTP 412
  - 核验结论 第一、二批分别有 20 个 ID 同序的记录，另有首页排序不同的样本。无法保证每次请求都成功或稳定同序
- **汽水音乐歌手**
  - Java 0
  - Electron 0，另有 2–3 条建议
  - 核验结论 已标为建议
- **汽水音乐专辑**
  - Java 0 · Electron 0，另有 1 条建议
  - 核验结论 未当作正式命中
- **汽水音乐歌单**
  - Java 0
  - Electron 0，另有 5–6 条建议
  - 核验结论 已标为建议
- **喜马拉雅节目**
  - Java 0 · Electron 访问受限
  - 核验结论 未取得节目列表
- **喜马拉雅用户**
  - Java 0 · Electron 访问受限
  - 核验结论 未取得用户列表
- **喜马拉雅电台**
  - Java 0 · Electron 访问受限
  - 核验结论 搜索失败，热门目录是独立入口
- **好看视频 MV**
  - Java 0 · Electron 访问受限
  - 核验结论 MV 推荐可播放，搜索未成功
- **好看视频用户**
  - Java 0 · Electron 访问受限
  - 核验结论 未取得用户列表
- **豆瓣专辑**
  - Java JSONException · Electron HTTP 403
  - 核验结论 原版未解析出专辑
- **豆瓣用户**
  - Java IllegalStateException
  - Electron HTTP 403 · 核验结论 原版没有有效响应
- **豆瓣电台**
  - Java JSONException · Electron HTTP 403
  - 核验结论 额外调用 Java 图书与游戏分支，也未取得有效列表
- **音悦台 MV**
  - Java UnknownHostException
  - Electron ENOTFOUND · 核验结论 搜索域名无法解析

5sing 使用原版的 `home/json`，分别发送 `type=0/1/2`，用户设置 `filter=1`，按原始页码请求。平台短时间连续收到请求时曾返回 `cur=0, list=null, totalPages=1`，两版都受影响。应用仅对这种异常响应短暂等待后重试一次，仍异常会保留错误，避免误判为末页。真正的空结果、已取消的请求和授权错误不重试。在[分批复核](data/search-reference-paced.json)中，两批对照相隔 65 秒，共 52 个 ID 和位置一致，用户第二页双方均已结束。间隔只用于联网测试。

哔哩哔哩使用 `web-interface/search/type` 与 `search_type=bili_user`，根据导航接口的公开密钥计算 WBI 签名，读取 `mid`、`uname`、`upic`、性别、粉丝及作品数，并按服务端页数停止续载。保留站点返回顺序，未复制 Java 的固定 Cookie。[第一次对照](history/120/search-reference-120-first.json)中可查首页同序的记录。

## 15 个歌曲来源与 11 个 MV 来源

按 Java 启用的取链类及其调用顺序核对，未启用已注释或废弃的服务。Java 列只表示第一个样本返回的地址协议或异常，不代表能播放。Electron 在每组中检查最多 3 个未标记为限制播放的样本，汽水最多 6 个，歌曲按普通音质、视频按 720p 发起请求。以拿到可识别的媒体首段为通过，最多取前 8192 字节用于判断。播放和下载分别申请地址，未保存完整文件，也未做全曲或全片验收。

- 来源和入口 **网易云歌曲**
  - Java 取链 HTTP · Electron 播放 MP3
  - 下载首段 通过
  - 核心处理 EAPI `song/enhance/player/url/v1`，按档位请求，排除试听
- 来源和入口 **酷狗歌曲**
  - Java 取链 空地址 · Electron 播放 HTTP 429
  - 下载首段 未通过
  - 核心处理 原始哈希、签名和 `trackercdn` 的 `/v5/url`，音频限流不阻断 MV
- 来源和入口 **QQ 音乐歌曲**
  - Java 取链 HTTP · Electron 播放 MP3
  - 下载首段 通过
  - 核心处理 缺失媒体 MID 时获取歌曲详情，按文件名前缀调用 `CgiGetVkey`
- 来源和入口 **酷我歌曲**
  - Java 取链 HTTP · Electron 播放 M4A
  - 下载首段 未通过
  - 核心处理 按档位和权限使用 `convert_url_with_sign`
- 来源和入口 **咪咕新歌**
  - Java 取链 HTTPS · Electron 播放 MP3
  - 下载首段 未通过
  - 核心处理 `resourceinfo.do` 获取内容 ID，按音质调用 PC 试听接口。歌曲搜索样本未取得可用完整地址
- 来源和入口 **千千音乐歌曲**
  - Java 取链 HTTPS · Electron 播放 MP3
  - 下载首段 未通过
  - 核心处理 `song/tracklink`，只接受非试听完整路径
- 来源和入口 **HiFiTi 歌曲**
  - Java 取链 HTTP · Electron 播放 M4A
  - 下载首段 未通过
  - 核心处理 详情页直链或内嵌播放器，本次经酷我
- 来源和入口 **咕咕音乐歌曲**
  - Java 取链 HTTPS · Electron 播放 MP3
  - 下载首段 未通过
  - 核心处理 解析帖子及内嵌播放器，本次经酷我
- 来源和入口 **5sing 歌曲**
  - Java 取链 HTTP · Electron 播放 MP3
  - 下载首段 通过
  - 核心处理 原始类型和歌号、签名、`song/getsongurl`，按 SQ、HQ、LQ 选择
- 来源和入口 **喜马拉雅节目**
  - Java 取链 未获样本 · Electron 播放 节目列表受限
  - 下载首段 未测
  - 核心处理 `revision/play/v1/audio`，`ptype=1`。热门电台可列出，节目详情列表仍受限
- 来源和入口 **猫耳节目**
  - Java 取链 InvalidResourceException
  - Electron 播放 受保护的 HLS · 下载首段 未通过
  - 核心处理 `sound/getsound` 的两个音质字段。当前接受可直接播放的音频文件，未接入猫耳 HLS 播放
- 来源和入口 **哔哩哔哩音频**
  - Java 取链 HTTPS · Electron 播放 M4A
  - 下载首段 未通过
  - 核心处理 `audio/music-service-c/web/url` 及 CDN 备选，样本为榜单节选
- 来源和入口 **发姐歌曲**
  - Java 取链 HTTPS · Electron 播放 MP3
  - 下载首段 通过
  - 核心处理 电台页面、`admin-ajax.php` 与曲目 ID 匹配
- 来源和入口 **李志歌曲**
  - Java 取链 HTTPS · Electron 播放 M4A
  - 下载首段 未通过
  - 核心处理 匿名会话、CSRF、`music/play`，媒体请求补齐原版来源头
- 来源和入口 **汽水音乐歌曲**
  - Java 取链 HTTPS · Electron 播放 M4A
  - 下载首段 未通过
  - 核心处理 曲目详情、清晰度授权及播放列表，核对主备地址
- 来源和入口 **网易云 MV**
  - Java 取链 HTTP · Electron 播放 MP4
  - 下载首段 通过
  - 核心处理 WEAPI 区分 MV、视频与 Mlog 转换
- 来源和入口 **酷狗 MV**
  - Java 取链 HTTP · Electron 播放 MP4
  - 下载首段 通过
  - 核心处理 `mv.php`、`ismp3=1`，同画质主备地址
- 来源和入口 **QQ 音乐 MV**
  - Java 取链 空地址 · Electron 播放 无可用地址
  - 下载首段 未通过
  - 核心处理 `GetMvUrls`，样本各档的 `freeflow_url` 和普通列表均为空
- 来源和入口 **酷我 MV**
  - Java 取链 HTTPS · Electron 播放 MP4
  - 下载首段 通过
  - 核心处理 使用可访问的 `wapi.kuwo.cn` 同路径 `/api/v1/www/music/playUrl`
- 来源和入口 **千千音乐 MV**
  - Java 取链 HTTP · Electron 播放 MPEG-TS
  - 下载首段 未通过
  - 核心处理 `video/info`、按画质选择线路，验证首个 HLS 分片
- 来源和入口 **5sing MV**
  - Java 取链 HTTPS · Electron 播放 MP4
  - 下载首段 通过
  - 核心处理 `mv/listNew` 和 `mv/play`
- 来源和入口 **好看视频 MV**
  - Java 取链 HTTPS · Electron 播放 MP4
  - 下载首段 未通过 · 核心处理 页面视频数据和画质选择
- 来源和入口 **哔哩哔哩 MV**
  - Java 取链 HTTPS · Electron 播放 MP4
  - 下载首段 通过
  - 核心处理 先核对权限，再取分 P 的 CID 和签名 `player/playurl`，验证备用地址
- 来源和入口 **音悦台 MV**
  - Java 取链 未获样本 · Electron 播放 搜索域名无法解析
  - 下载首段 未测
  - 核心处理 `video-api.yinyuetai.com/video/get` 读取 `fullClip.urls`。视频域名能解析，缺少真实搜索样本
- 来源和入口 **发姐 MV**
  - Java 取链 HTTPS · Electron 播放 MP4
  - 下载首段 通过
  - 核心处理 解析详情页视频地址并尊重禁止下载标志
- 来源和入口 **李志 MV**
  - Java 取链 HTTPS · Electron 播放 MP4
  - 下载首段 未通过
  - 核心处理 首集的免费线路、匿名会话及 `video/play`，限原站明确返回的媒体主机

[逐项实测记录](data/java-media-samples.json)中，24 个入口取得样本并运行了 Java 取链类。Electron 最后一轮有 12 个音频和 9 个 MV 来源取得播放首段，其中 4 个音频和 6 个 MV 也取得下载首段。未通过包含权限不允许、来源未提供可用地址及网络失败。不同曲目可能有不同授权。

## 外部服务与传输

- 「设置 → 换源与重试 → 使用第三方解析服务」在本轮对照时关闭。后续接入的 [musicdl 备用接口](../guides/musicdl.md)与此开关共用设置。后续版本已按要求默认开启，保留用户手动关闭的设置。开启后，网易云依次尝试 Kangqiovo、Jfjt、Znnu，酷狗尝试 Chksz，QQ 音乐尝试 Vkeys，随后保留原站解析。仅发送公开曲目 ID 或哈希值及音质相关参数，不附带本机账号、搜索词或本地路径，不伪造客户端 IP。明确限制播放、仅提供试听或无下载授权的请求不交给这些服务。
- QQ 音乐和酷我目录中的 `payPlay` 仅作为播放提示。只有这项提示的歌曲可以在列表里直接点播。播放时按偏好音质请求，由接口确认可用版本，QQ 音乐在启用上述选项时尝试 Vkeys，再由原站确认，酷我使用原站接口。若两条 QQ 路径均未提供完整音频，播放器会在可用时显示 Vkeys 返回码。试听、占位音频和不匹配的曲目仍会被拒绝。下载限制保持独立。
- 单独联网探测时，Kangqiovo、Chksz 超时，Znnu 域名无法解析，Jfjt 和 Vkeys 有响应但样本未取得通过校验的链接。离线测试覆盖五种返回结构、取链顺序、域名校验和缓存隔离。表中 Electron 首段实测关闭了第三方解析。
- 5sing 的搜索、歌曲和 MV 接口使用 Java 的固定 HTTP 地址。酷狗的 HTTPS 元数据接口返回两个只提供 HTTP 的 MP4 主机 `fsmvpc.kugou.com` 和 `fsmvpc.tx.kugou.com`。这些明文请求不带凭据，不跟随重定向。HTTP 可能暴露关键词、媒体标识或内容，也存在篡改风险。未关闭 TLS 证书校验，未将 HTTPS 地址降为 HTTP。

## 复测

从项目根目录执行。Java 对照需要 JDK 25 和编译完成的 `LightMusic-Java/target/classes`、`target/runtime-lib`，也可以设置 `LIGHTMUSIC_JAVA_ROOT` 指向其他位置。搜索对照文件写入 `.scratch/search-reference.json`，仅记录统计和错误类型。

```powershell
node tests/reference/search-reference.mjs
node tests/live/stream-live.mjs NC:search KG:search QQ:search KW:search MG:new QI:search HF:search GG:search FS:search XM:programSearch ME:programSearch BI:recommended FA:hotSongs LZ:newAlbum QS:search NC:mvTop KG:mvTop QQ:mvTop KW:mv QI:mvTop FS:mvTop HK:mvTop BI:mvTop YY:mv FA:mvTop LZ:mvTop
npm run typecheck
npm run lint
npm test
npm run build
node tests/e2e/source-retry.mjs
node tests/e2e/search-lazy.mjs
node tests/e2e/track-tools.mjs
```

本次类型检查、ESLint、生产构建、492 项自动化测试及 12 项 Electron 交互检查通过。

为 `stream-live.mjs` 增加 `--java` 可同时执行原版取链类。此模式独立于应用设置，原版会调用其自带的第三方解析服务。脚本仅将公开样本编号传给本机 Java 进程，不输出完整播放地址或凭据。
