# 播放历史

[文档中心](../README.md) · [English](#playback-history)

在侧栏打开 **播放历史**。想找一首歌时看最近播放，核对每次收听时看时间轴，接着上次的位置播放时选继续收听。

七日摘要中的时长与曲数取自[听歌报告](annual.md)，明细数来自保留的逐次记录。旧报告、视频和未计入报告的播放会让两者覆盖不同的记录。换电脑前请先[备份资料](backup.md)。

![播放历史的分时收听概览、日期分组和单曲详情，使用合成曲目和演示数据](../screenshots/history.png)

截图使用合成曲目和播放记录，仅用于界面演示。

## 找回一首歌

- **最近播放** 每首曲目只出现一次。可按最近播放、次数、累计实听时长或进度排序。次数与时长以保留的明细为准。
- **时间轴** 默认按播放开始日分组。切到「按收听片段」，相邻播放间隔超过半小时才分组，跨过午夜也能连在一起。分组在筛选前确定。点击分组标题折叠。日期分组跨越多个月时，在吸顶栏选择「跳至月份」，可定位该月第一组匹配的播放，保留筛选和选择。标题右侧的报告按钮可查看这一组的统计，更多菜单可将整组存成歌单。开启「合并连播」后，同一首歌的连续重播会折叠，点次数展开。选中行只操作这一条，分组菜单操作组内符合筛选的全部记录。
- **继续收听** 显示有可用播放位置且尚未结束的曲目、节目和视频。点击封面续播，右键可从头播放、标记听完、重置进度或隐藏。进度取自媒体时钟，拖动进度条不会增加报告时长。
- 点击信息按钮查看曲目、来源、音质、播放位置、次数、近 30 天分布与每次收听。完播按实际播放覆盖达到九成或手动标记计算。手动标记不会增加报告时长。
- 管理菜单可以查看最近一次连续收听、往年今日和久未重听。连续收听以中断超过半小时为界，久未重听指至少有两次记录且最近一次距今已满 30 天。

用 **Ctrl / ⌘ + F** 搜索曲名、歌手、专辑、文件名、平台和来源歌单，支持拼音与首字母。记录较多时先显示首批内容和读取进度。再次搜索时，旧结果会短暂变淡。等搜索完成后再选择或播放，避免对上一次的结果执行操作。

## 筛选和批量操作

- 打开 **筛选**，可组合日期、星期、时段、平台、播放来源、收藏和可用性。点击「已收藏」「未听完」「可播放」「多次收听」「未计入报告」可快速切换条件。点选条件标签可单独取消。
- **曲目长度** 是音频本身的时长。**实听时长** 是这一次真正听到的时间，从报告打开时只计算相应范围内的时长。**听完度** 按覆盖过的媒体区间计算，反复听同一段不会提高覆盖比例。时间轴按每次播放筛选，最近播放按每首曲目的最新记录筛选。
- 勾选日期或收听片段左侧的复选框可选择整组，包括折叠的重播。横线表示只选中了部分记录。点「全选」或按 **Ctrl / ⌘ + A** 选择当前筛选结果。后续新增的播放不会被自动选中。更换筛选条件或切换视图会清除选择。
- 选中后，概览会显示曲目数、记录数与实听时长。可在批量操作栏反选、加入队列、保存歌单或移除。窄窗口使用已选数量旁的菜单。遇到单次操作数量上限时，先收窄日期或选择部分记录。

点击「定位当前曲目」会展开所在分组并将焦点移到当前列表中最近一次匹配的记录。勾选多行或按住 Shift 选择连续范围。用 **管理历史 → 反选当前列表** 切换筛选范围内所有记录的选择状态。方向键移动焦点，空格切换选择，Enter 播放。选中后点数量旁的菜单可加入队列、收藏、稍后再听、保存歌单或导出。保存歌单可保留重复、按时间排列、按当前顺序去重或按出现次数去重。文件移动后，使用 **管理历史 → 检查并关联本地文件**，核对找到的路径再确认。

## 记录、隐私和删除

在 **设置 → 本地曲库 → 播放历史与隐私** 管理新播放。停用记录或把最近播放上限设为 0 会保留已有数据。恢复后从下一次播放开始。单独关闭「计入听歌报告」会保留新明细，之后重新开启不会追补时长。

点击搜索框旁的眼睛，进入本次启动有效的隐私播放。播放栏显示隐私标识，点击可退出。设置中的「始终隐私播放」重启后仍有效。隐私播放不增加历史、听歌报告或续听位置。播放队列、收藏、主动添加的书签、搜索记录与下载各自管理。

| 操作 | 保留与移除 |
| --- | --- |
| 从最近播放移除、仅清空最近播放 | 保留时间轴和报告 |
| 删除时间轴明细 | 删除该次记录，仅扣除该次实际计入的时长 |
| 删除曲目全部历史与统计 | 确认后移除该曲所有时段的记录，包含旧版报告累计 |
| 缩短明细保留时间 | 按本地自然日清理过期明细，保留报告和无日期旧记录 |
| 清空播放历史与报告 | 确认后永久移除所有年份的历史和统计，保留媒体文件、书签和独立保存的长音频位置 |

最近列表移除、删除明细和曲目历史删除后，10 秒内可单击「撤销」或按 Ctrl / ⌘ + Z。只保留最近一次撤销机会。清空全部、自动到期和重启后无法使用这一操作。重要数据请先做[完整备份](backup.md)。

## 报告与旧版数据

- **从日期开始**　点击七日概览中的某一天，可查看当天计入报告的明细。只选日期后点「查看报告」打开该时段的完整报告，默认范围是近七日。
- **从时段开始**　选定日期或输入关键词后，概览显示四个时段的计入时长。点击「06–12」只看当前结果在每天 6 点至 12 点前计入的部分。跨过中午的播放只计算上午那一段。点「查看明细」核对每条贡献，连续返回可回到原来的时段按钮。
- **从歌曲或一组记录开始**　点收听详情中的「查看单曲报告」，可回顾这首曲目保留下来的所有播放。搜索或筛选后点「结果报告」，或勾选记录后点「所选报告」。最近播放只包含每首曲目最近一次播放，要看多次重播请切换到时间轴。没有计入时长的记录无法生成报告。
- **核对报告范围**　限定范围的报告顶部会显示来源与记录数。日期、排行、上期比较和首次记录都在这组播放中计算。海报标注「所选播放」。更改日期时，若只有部分记录计入，顶部显示当前范围内的条数与原选择总数。点「切换到完整报告」可查看同一日期范围的全部统计，点「恢复所选范围」可再次限定原来的播放。
- **从报告回到播放**　点击「查看明细」、时段、上期、分段对比、日历格或排行旁的按钮。用方向键在日历中移动，按 Enter 打开。按左上角的返回按钮可回到原报告的图表位置，再返回可恢复历史的筛选、多选或单曲详情。

跨午夜或跨时段的播放在每个报告中只显示落入相应范围的实听时长。明细中仍保留原始开始时间。记录跨多天时，列表按范围内第一个计入日分组，每条播放只出现一次。早期汇总和过期明细可能产生差额，页面会提示仅有汇总的时长。

早期版本只保存最近播放编号，保留其顺序并标注「早期记录」。旧版分时统计继续用于听歌报告，不会推断每次播放时间、次数或进度。导入旧版资料时，完整导入替换最近列表，保留已有时间轴和报告。只合并歌单与收藏时保持原历史。

**管理历史 → 导出记录** 输出当前视图筛选结果，有选中项时只导出所选。CSV 与 JSON 包含曲目、署名、专辑、平台、来源、音质、开始时间（UTC）、曲长、位置、实听毫秒、计入报告毫秒与结束状态。缺失的时间留空。导出排除本机文件路径、媒体地址、内部编号、封面和旧版分时汇总。导出文件包含个人收听习惯，分享前请检查。

## Playback history

Open **History** and choose **Recent**, **Timeline** or **Continue**. Use Filters to narrow the date or source. Click a cover to play, or open Play details for individual sessions. Select rows to create a playlist or export CSV or JSON. Exports include listening times and display metadata. They omit media URLs, paths, internal IDs, artwork and older report totals.

Large histories show the first page while loading the rest. Batch actions become available when the result is complete. Combine day of week, time slot, listening duration, coverage and report credit in **Filters**. Use a group checkbox to select all matching plays in a day or session, including collapsed repeats. Select all acts on the current results. New plays stay unselected. Changing filters or views clears the selection.

Use **Locate current track** to focus its latest matching play. **Manage history → Invert selection** acts on the current results. Choose **By session** in Timeline to group plays separated by at most 30 minutes, even across midnight. Select a day in the seven-day chart for credited plays. **Track report** covers that track’s retained plays. **Results report** and **Selection report** use only credited time for the matching or selected rows. Recent represents one play per track. Use Timeline for repeats. Choose **Show full report** to remove the selection limit and **Restore selection** to apply it again without changing the date range.

In a Timeline grouped by date, **Jump to month** moves to a month that has matching plays. Filtering and selection stay in place. Choose a date range or search, then pick a six-hour bar in the overview to open a report for that part of each day. A play that crosses the boundary contributes only the time inside it. Use **View plays** to check the details.

Open a date, time slot, comparison or ranking in the report to inspect individual plays. Arrow keys move within the calendar and Enter opens the selection. A play crossing midnight contributes only the time inside the chosen range. Use Back to return to the chart, then to your previous selection or track details.

Use **Settings → Local library → Playback history and privacy** to pause recording, exclude future listening from reports or set retention. A recent limit of zero keeps existing records. The eye button starts private playback for this session. The persistent setting also applies after restart. Private playback pauses recording and progress updates. The queue, favorites and manual bookmarks remain separate.

Removing a track from Recent keeps the timeline and totals. Removing a play subtracts only its recorded contribution. Forgetting a track also deletes older totals. Undo the last removal within ten seconds. Clearing all history and reports is permanent. Older undated entries appear under Earlier records. Use View plays in a report to return to the corresponding date range, track or artist. Expired details and older totals may have no matching play.
