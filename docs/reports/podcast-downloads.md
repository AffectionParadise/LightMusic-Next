# 公开播客下载与续播实测

2026 年 12 月 19 日，Windows 上用轻音开发构建、独立资料目录和静音窗口测试。结果限于当天的节目和本机网络。每个源都重新请求了订阅列表，单集数是当次能显示的数量。实际播放以本地音频时钟前进、暂停后稳定、恢复后继续前进为准，未做主观听音。

## 联网抽样

| 公开订阅 | 单集数 | 实测范围 |
| --- | ---: | --- |
| [声动早咖啡](https://www.ximalaya.com/album/51076156.xml) | 300 | 中断、取消、重试、重复下载和重启续播 |
| [忽左忽右](https://www.ximalaya.com/album/12817863.xml) | 300 | 下载、重复下载和重启续播 |
| [捕蛇者说](https://pythonhunter.org/feed/audio.xml) | 67 | 下载、重复下载和重启续播 |
| [津津乐道](https://feeds.daopub.com/all.xml) | 300 | 下载、重复下载和重启续播 |
| [牛油果烤面包](https://avocadotoast.typlog.io/episodes/feed.xml) | 154 | 中断、取消、重试、重复下载和重启续播 |
| [Merriam-Webster](https://www.merriam-webster.com/wotd/feed/rss2) | 10 | 中断、取消、重试、重复下载和重启续播 |
| [Changelog News](https://changelog.com/news/feed) | 185 | 下载、播放、暂停和继续 |
| [NPR News Now](https://feeds.npr.org/500005/podcast.xml) | 4 | 本次仅订阅和刷新 |
| [Anime World Order · Atom](https://www.animeworldorder.com/feed/atom/) | 10 | 中断、取消、重试、重复下载和重启续播 |
| [Mike Dell’s World · Atom](https://www.mikedell.com/feed/atom/) | 2 | 刷新成功，音频主机连接超时 |
| [LibriVox 社区播客 · Atom](https://librivox.org/feed/atom/) | 12 | 刷新成功，音频主机连接超时 |
| [LibriVox《爱丽丝梦游仙境》](https://librivox.org/rss/200) | 12 | 刷新成功，音频主机连接超时 |

《声动早咖啡》原始订阅约 10.8 MB。修复后读到前 300 个完整条目就结束请求。第一次断流重试后的播放检查有一次进度停在 0 秒，随后两轮未复现，尚未定位原因。最后一轮在收到 15,472 字节后中断响应，再次下载写入 48,240 字节后主动取消，两次都没有临时文件或曲库条目。第三次完整下载 7,579,720 字节。退出和重启时均为 23.299 秒，继续播放后到达 23.880 秒。

Anime World Order 第 256 期使用 Atom 订阅。中断和取消两次请求后，完整下载了 43,806,730 字节，媒体时长约 89 分 43 秒。同时重复请求及完成后重复点击没有发起第二次完整传输。退出和重启时均为 23.302 秒，继续播放后到达 23.822 秒。

LibriVox 社区播客的第 162、153 期和有声书的第 1、10 章使用 Internet Archive 提供的音频地址。独立请求的域名解析在几十毫秒内完成，但约 21 秒后 TCP 连接超时，没有进入 TLS 握手。使用默认网络设置独立请求社区播客的两个附件也出现连接超时。此次无法验证这些单集的下载和播放。单凭这些结果不能确定超时发生在哪一段网络。

## 同日复测代理和停在零秒的问题

原来的播客请求使用 Node HTTPS 客户端，应用代理只配置了 Undici。修复后，在独立资料中设置仅供测试的本机 HTTP 代理，观察 CONNECT 目标、HTTPS 主机名和响应状态。代理和直连使用同一网络出口，未使用外部代理服务。

| 节目 | 代理路径实测 |
| --- | --- |
| 《声动早咖啡》 | 订阅和刷新成功。音频请求经 302 转到另一台服务器，两次请求均通过代理。模拟断流、主动取消后再次下载了 7,579,720 字节，播放、拖动和重启续播通过。 |
| LibriVox 社区播客第 162 期 | 订阅刷新后显示 12 集。代理连接 `archive.org` 时约 21 秒后超时，直连也超时。 |
| Mike Dell’s World | 订阅刷新后显示 2 集。代理连接 `media.blubrry.com` 时约 21 秒后超时，直连也超时。 |

真实重启时有一次播放时钟仅从 23.380 秒前进到 23.421 秒，媒体已就绪且没有暂停，音频上下文却停在暂停状态。进一步测试时，在真实单集开始播放后暂停音频上下文，模拟一次恢复请求不返回。原实现等待 10 秒后进度仍约为 0.02 秒。恢复逻辑现为每次暂停或恢复操作设置等待上限，再检查当前会话、输出设备和播放状态。相同故障下，新版自动恢复，媒体时间和播放条都继续前进。尚不能据此确定最早那次停顿的设备侧原因。

修复后同一集连续起播 20 次，每次都确认应用播放时间超过 1 秒、界面进度条已前进。再正常退出并重启 12 次，交替在 0 秒和约 23 秒恢复，穿插快速暂停、继续和拖动，全部通过。独立的代理复测中，退出和重启时均为 23.418 秒，恢复播放后到达 23.935 秒。另有一轮在音频传输时超时，重试后完整下载。没有使用用户资料、外部代理出口或真实音频设备拔插测试。

## 复现与边界

先执行 `npm run build`。再依次运行以下检查。联网脚本会使用实际流量，节目顺序和大小可能变化。

- `node tests/e2e/podcast-live.mjs --feeds-only coffee python npr awo mike alice librivox` 检查订阅和刷新。
- `node tests/e2e/podcast-live.mjs --recovery coffee word` 在真实音频响应开始后关闭本次响应流，并在下次写入后发出取消命令。系统网络保持连接。再检查同时发起和完成后重复发起下载的请求数、磁盘文件和本地音乐条目。正常退出后使用原测试资料重启，要求暂停位置误差小于 0.5 秒，恢复播放后时钟继续前进。
- `node tests/e2e/podcast-live.mjs librivox` 请求真实音频。若连接失败，脚本核对重试状态和文件清理，并报告下载失败。
- `node tests/e2e/podcast-live.mjs --stall coffee` 模拟一次音频恢复请求不返回。可用环境变量 `LIGHTMUSIC_PODCAST_STARTS` 和 `LIGHTMUSIC_PODCAST_RESTARTS` 指定起播和重启次数。多次重启时交替从零秒和已保存的位置播放。
- 如已有本机测试代理，可将 `LIGHTMUSIC_PODCAST_TEST_PROXY` 设为该代理的 HTTP 回环地址和端口，再运行联网脚本。脚本只修改测试资料，核对每次请求的代理隧道及 HTTPS 主机名。
- `npm test -- tests/unit/podcast-proxy.test.ts tests/unit/render-recovery.test.ts` 检查代理拒绝、等待期间取消、音频设备无响应和过期会话。
- `npm test -- tests/unit/podcast.test.ts` 使用离线数据检查传输停顿、扫描失败、取消和外部替换文件等情况。
- `node tests/e2e/media-dialogs.mjs` 使用离线响应和真实 Electron 界面检查下载重试、按钮悬停和键盘焦点。深色和浅色主题下「添加第一个订阅」悬停时的文字对比度分别为 10.35∶1 和 4.85∶1。
