# musicdl 歌曲取链与换源验证

2026-12-16，Windows Electron 开发构建。参照 [CharlesPikachu/musicdl 的歌曲接口](https://github.com/CharlesPikachu/musicdl/tree/e204b2e2c3592d577b8e8443a407a2819dc07882/musicdl/modules/sources) 和 [TuneHub 的 Meting 请求](https://github.com/CharlesPikachu/musicdl/blob/e204b2e2c3592d577b8e8443a407a2819dc07882/musicdl/modules/common/tunehub.py)，在本项目内用 TypeScript 独立实现 HTTP 请求、响应校验和故障恢复。没有打包上游源码、Python 解释器、账号或密钥列表。上游项目的[许可](https://github.com/CharlesPikachu/musicdl/blob/e204b2e2c3592d577b8e8443a407a2819dc07882/LICENSE)和[使用说明](https://github.com/CharlesPikachu/musicdl/tree/e204b2e2c3592d577b8e8443a407a2819dc07882)可在原仓库查看。

本轮完整结果见[逐接口下载、播放与自动换源复测](../reports/musicdl-download-check.md)。下面保留最初接入时的首段测试，方便回溯。

## 如何触发

- 酷狗直接走平台接口，已停用要求 API Key 的匿名外部解析。网易云优先尝试本轮实测响应较快的服务。普通播放、手动及自动换源共用 `stream`。遇到无地址的成功响应、地址过期或网络故障后，对当前候选的公开 ID 或哈希试取其他地址。当前候选不可用时仍由原有换源逻辑决定是否继续寻找其他录音。
- 「设置 → 音源 → 换源与重试 → 使用第三方解析服务」沿用原有开关。关闭后停用 Java 和新增的外部解析，仍可使用平台自己的 API。关掉自动换源只禁止应用自动切换到其他录音。网易云、QQ 音乐和酷我的歌曲 ID 和音质参数可能发往外部服务，不传搜索词、本地路径、登录信息或播放进度。
- 原站明确拒绝、限流、只提供试听或曲目受限时，新增接口不会继续尝试该录音。搜索结果、歌单和旧曲库中的权限标记不参与判断。酷狗备用接口使用下载模式，5sing 复核作品页的「免费下载」，通用备用接口需在当前响应中确认可下载。MV 仍独立处理。
- 普通请求每轮最多尝试 3 个备用接口，播放与下载分别记住重试位置。换源候选只在本轮有效，剩余时间足够时会继续尝试该候选的其余接口。备用取链通常限时 3.2 秒，QQ 音乐最长 8 秒，仍受上层超时限制。Java 和 musicdl 分别请求各自的服务。某个服务连接失败、单次请求超时或返回服务器错误时，暂停请求该主机 60 秒。域名找不到时暂停 10 分钟，限流时至少等待 60 秒并遵守更长的 Retry-After。等待期间继续尝试可用入口，到期自动再试，重启会清除等待记录。取消、短时换源探测耗尽总预算、权限拒绝和单首无结果不会停用整个服务。播放探测和拖动进度可复用已验证的链接，缓存与音质、第三方开关绑定。
- 「播放失败时自动换源」默认开启。「下载失败或音质不足时自动换源」默认关闭。音质不足时对已切换播放版本的复核条件见[下载指南](playback.md#能播放但无法保存时)。开启后，下载地址失效、空地址、传输中断、超时或数据不完整时，会匹配其他来源并从头下载。换源会保留原队列项和下载任务标识。

## 首次接入记录

对每条新增请求分别测试。下表的实播时间来自静音 Electron 播放器。首段验证为取到 HTTP 206 的 8,192 字节音频并检查音频特征。首段验证不代表完整下载。表中资料不含签名地址。

| 来源 | 新增请求或调整 | 样本 | 实测 |
| --- | --- | --- | --- |
| 网易云 | `musicapi.haitangw.net/music/wy.php` | 城南花已开（钢琴版） | MP3，播放 2.00 秒 |
| 网易云 | `metings.qjqq.cn/Song_V1` 表单 | 同上 | MP3 首段通过 |
| 网易云 | `api.bileizhen.top/api/netease` | 同上 | MP3 首段通过 |
| 网易云 | `api.qijieya.cn/meting/` | 同上 | MP3 首段通过 |
| 网易云 | `metingapi.nanorocky.top/` | 同上 | MP3 首段通过 |
| 网易云 | `api.byfuns.top/1/` 文本链接 | 同上 | MP3 首段通过，曾超时 |
| QQ 音乐 | `api.xunhuisi.store/API/QQMusic/Song.php` | 城南花已开 | M4A，播放 2.26 秒 |
| 酷我 | `musicapi.haitangw.net/music/kw.php` | Baptism | M4A，播放 2.13 秒 |
| 酷我 | `music.nxinxz.com/kw.php` | Baptism | 320 kbps MP3 首段通过，另一个档位返回过短文件，已加入拦截测试 |
| 酷狗 | `trackercdn.kugou.com/i/v2/`，录音哈希与备用地址 | 城南花已开 (钢琴版) | MP3，播放 2.05 秒 |
| 5sing | `mobileapi.5sing.kugou.com/song/getSongUrl`，按作品类型、编号与音质选主备地址 | 轻音乐 | MP3，播放 2.02 秒 |
| 千千音乐 | 已有 `music.91q.com/v1/song/tracklink` 增加签名参数 `rate` | 星河小夜曲 | 128、320、3000 三档均返回地址，128 档播放 2.21 秒 |

5sing 移动端的取链请求沿用固定 HTTP 主机，只发送公开作品编号和类型，禁用凭据与重定向。音频地址必须升级到 HTTPS 并通过域名检查。

## 换源验证与复现

`npm run build` 后执行 `node tests/live/musicdl-live.mjs`。脚本使用独立临时资料并关闭跳过、预载和网络重试，模拟原有取链接口返回 503。新增解析接口、媒体响应和解码均使用真实网络。千千音乐直接验证现有地址的音质参数。每项检查播放会话、当前曲目、播放时钟持续推进至少 2 秒和非零音频峰值。

- `node tests/live/musicdl-live.mjs switch` 验证手动换源。先播放网易云《城南花已开》，通过真实候选列表选择同歌手同曲目的 QQ 音乐版本。原队列项保持不变，换源后播放时钟到达 5.22 秒，音频峰值 422。
- `node tests/live/musicdl-live.mjs auto` 验证自动换源。模拟网易云及其他候选不可用，只保留酷我真实搜索与备用接口。自动匹配《城南花已开》，播放 2.25 秒，音频峰值 563。
- `npx vitest run tests/unit/musicdl.test.ts` 离线覆盖 ID 匹配、不同响应格式、备用请求轮换、域名、权限、试听、短文件、取消、下载隔离、开关及缓存。

此次仅纳入有可用样本、与当前换源曲目标识兼容的接口。测试中 QQ 的 HK0 和 Yutang 返回空地址，咪咕 H5 返回请求失败，其他部分服务遇到证书错误、鉴权要求或域名不可用，均未纳入。不同账号、地区、作品和时段的可用性可能不同。
