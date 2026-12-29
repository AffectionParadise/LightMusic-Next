# 听歌报告

[文档中心](../README.md) · [English](#listening-report)

打开 **我的音乐 → 听歌报告**。默认显示今年的统计。切换时间范围后，封面、趋势、榜单、沉浸回顾和导出海报会使用同一段记录。

要追溯单次播放，查看[曲库与播放历史](library.md)。迁移到另一台电脑前，先[备份资料](backup.md)。

入口默认显示，可在 **设置 → 外观 → 侧栏与快捷入口** 中关闭「听歌报告」。隐藏入口会保留统计和历史记录。

![演示报告中，听歌总时长旁是海岸黑胶封套，下方是季度对比和曲目足迹](../screenshots/annual.png)

*界面和海报使用[自动化用例](../../tests/e2e/annual.mjs)生成的虚构曲目与模拟统计。应用内只显示当前资料目录中的记录。*

## 选择时间范围

| 维度 | 适合查看 | 趋势图 |
| --- | --- | --- |
| 日 | 哪个时段听得久，每个时段的代表曲目 | 从零点开始的四个六小时时段 |
| 周 | 从周一到周日每天的变化，周可以跨年 | 每日 |
| 月 | 不同日期的时长与连续听歌区间 | 每日 |
| 季度 | 三个自然月里的每周变化 | 按周一分组，首尾只计入所选季度内的日期 |
| 年 | 月度高峰、听歌日历和全年榜单 | 每月 |
| 全部 | 从第一条到最后一条有日期的记录 | 按跨度调整 |
| 自定义 | 任意起止日期，含首尾两天。可快捷选择近 7、30、90 天 | 按跨度调整 |

点击两个箭头之间的日期打开选择器。日、周、月、季度和年都可以直接点选。周报从周一开始，移到任意一天可预览整周。点面板上方的月份或年份可以切换到更大的时间范围。点 **回到当前** 返回今天所在的周期。

![使用模拟记录演示跨年选择，左右两个月高亮 12 月 29 日至 1 月 4 日，底部显示共 7 天](../screenshots/listening-dates.png)

- **选一段时间**　点 **自定义** 打开日历，默认选中近 30 天。依次点选两个日期，先点较晚的一天也可以。要查看一天，连续点同一天两次。也可以选择近 7、30 或 90 天，快捷范围包含今天。
- **输入日期**　自定义区间的起止日期使用 `YYYY-MM-DD`。日、周、月视图可点面板下方的铅笔图标，输入日期或 `YYYY-MM`，按 Enter 跳转。手动输入的结束日期应等于或晚于开始日期。
- **确认与取消**　核对底部显示的天数，点 **应用** 更新自定义报告。按 Esc 或点击面板外部可放弃本次编辑。日期框两侧的箭头可以把整段日期向前或向后移动相同的天数。
- **键盘操作**　在日历中使用方向键移动，Home 和 End 移到当前行的首尾，Page Up 和 Page Down 翻页。在日历上按住 Shift 再翻页可跨年。按 Enter 或空格选中，关闭后焦点回到打开日历的按钮。

如果所选周期没有记录，**制作海报** 按钮会变灰。点 **全部** 可以查看已有记录。

封面下方各段的色条越长，代表 **总时长** 越多。点 **听歌日均**，可以比较周一至周五和周末每个听歌日的平均时长。点 **曲目数**，可以看哪一段听过的不同曲目最多。切换指标时会选中数值最高的一段，也可以手动选中其他分段。回顾和海报的收听高峰始终按总时长计算。

同一首歌可以出现在多个分段，各段曲目数相加可能大于总曲目数。每首歌只有一条首次记录。

- **日、周、月** 分别对比四个时段、周一至周五与周末、上中下旬。下旬包括 21 日至月末。
- **季度、年** 分别按月和季度对比。**全部** 跨年时按年对比，同一年内超过 31 天时按月对比，较短范围分成前后两段。
- **自定义** 按天数分成前后两段，奇数天时中间一天计入前半段。范围只有一天时，使用四个时段。

趋势图下方的 **上期** 按上一完整自然周期比较。自定义范围与紧邻的前一段等长日期比较。当前周期仍在进行时，本期只累计已播放的时长。上期没有记录时不显示差值，全部记录不做上期比较。

![八月模拟记录中的听歌日历，日期色块深浅表示当日收听时长](../screenshots/listening-insights.png)

## 找回常听的歌

**单曲榜 → 听歌天数**　默认按总时长排列。切换后，从本期所有曲目中选出听过天数最多的十首。相同天数先列时长较长的歌。同一天听三遍仍算一天，跨午夜的播放可计入两天。只有一天或每首歌的天数相同时，直接在时长旁显示天数。切换排序不会改变正在播放的队列。点 **播放榜单** 才按当前顺序播放可用的歌曲。

**曲目足迹 → 按上次记录分组**　看一首歌本期第一次出现的日期，和本期开始前最后一次出现的日期。例如 5 月 2 日到 6 月 1 日相隔 30 天，归入「相隔至少 30 天」。每组的曲数与时长包含整组，最多列出三首例曲。点曲名可单独重播，点右侧明细按钮可查这首歌本期的播放。按 Esc 收起并回到分组按钮。

没有更早记录的曲目列为「首次记录」。完整报告选「全部」时没有更早的区间，因此不显示分组。所选报告只区分选择内有没有更早的记录，避免把漏选的日期当成收听间隔。

![模拟记录中按上次播放时间分组，北岸来信相隔三十天后在本期听了四天](../screenshots/listening-footprints-panel.png)

**星期分布 → 按时段**　日期范围至少 14 天且有两天或以上听过歌时可用。每格是该星期几与六小时时段交集内的累计时长。下划线标出最高值，边框标出当前选择。选中格子查看合计、实际有记录的天数和代表曲。点 **查看明细** 查看该格所有保留的播放，或点代表曲旁的明细按钮只看这首。旧汇总仍能计时，明细可能已经到期。

按 Tab 进入图表，方向键跳过空格，Enter 或空格确认，Esc 从其他格回到已选格。窄窗口中星期改为纵排。进入明细后点返回，报告会恢复原来的排序、分组、所选格和焦点。

![星期时段图选中周三夜晚，两天合计十八分钟，代表曲为纸月亮](../screenshots/listening-weekdays-panel.png)

*这两张截图来自[桌面测试](../../tests/e2e/listening-insights.mjs)的五首虚构曲目。两周合计 100 分钟，其中夜晚 46 分钟，有明细可查的夜晚播放共 34 分钟。*

## 比较收听变化

**听歌日均与中位数**　有至少 5 个听歌日时，封面会在日均旁显示中位数。把有记录的日子按时长从短到长排列，取正中间的值。日数为偶数时取中间两天的平均值。某天听了很长的节目时，两个数字能帮助你判断这一天对日均的影响。

**上期与等进度对比**　查看还在进行的周、月、季度或年时，趋势图下方保留完整上期，同时列出两期从第一天起相同数量的完整日期，不含今天。例如 3 月 31 日对比平年 2 月，双方都只取前 28 天。没有完整日时隐藏这项对比，上期没有计入时长时不计算涨跌。点日期旁的明细按钮可查对应区间。

**曲目足迹**　两期各有至少 5 首曲目时，显示两期都听过的曲目占两期去重总曲数的比例。在完整报告中，如果至少 5 首首次记录的歌在本期内又经过了 7 个完整日，还会显示其中有多少首在这 7 天内再次出现。一次跨午夜的播放也可能满足条件。

**单曲榜与歌手榜**　范围跨至少 3 个自然月时，切到 **跨月常听**，按出现过的月份数、听歌天数、时长依次排列。不同年份的同一个月分别计数，首尾月只计算所选日期。超过 5 首时，榜尾显示时长前五和其他曲目的占比，切换排行不改变这项统计。歌手榜中听过至少两首的署名可展开，查看代表曲、重播或查明细。合唱按完整署名计算，按 Esc 收起。

![模拟季度报告中，11 首里有 2 首两期均有记录，6 首中有 2 首在首次记录后七天内再次出现](../screenshots/listening-continuity.png)

## 查看曲库分布

在 **我的音乐 → 听歌报告** 下方点 **曲库分布 → 查看分布**。先看左侧的「已知时长」，再看每组占本期总时长的比例。图中 100 分钟里能查到曲风的有 88 分钟，流行占全部时长的 30%。「其他」合并前五以外的已知组，「未知」单列。只有汇总的记录也会参与计算。

![虚构季度报告中的曲库分布，已知曲风覆盖 88 分钟，未知 12 分钟，流行和访谈各占 30%](../screenshots/listening-library.png)

- **曲风、年代与速度**　每首只取第一个曲风标签，年代按发行年份分组。速度使用现有 BPM，播放倍速不会改变它。这些信息取自当前曲库，修改标签后再次查看，结果可能变化。
- **专辑**　用来源和发行编号区分不同发行。同名专辑可以分列。缺少编号时，可展开 **播放明细统计 → 专辑名** 按当时记录的名称查看，这一项只计算可查时长。
- **收藏**　按今天的「我的收藏」分组。它能回答当时听过的歌中有多少现在仍在收藏里，无法判断收藏发生的时间。

切换分组可用方向键。按 Esc 收起并把焦点还给展开按钮。选择部分播放后，分母随选区变化。曲库分布不联网补标签，也不触发音频分析。

## 查看播放明细统计

滚到报告底部，点 **播放明细统计 → 查看统计**。先看覆盖时长。图中 100 分钟有 88 分钟能对应到单次播放，其余 12 分钟仅有汇总。已标记的节目占可查时长的 34%（30 ÷ 88），其他音频也可能包含未标记的节目。

![模拟数据的播放明细统计，覆盖 88 分钟，左侧列出播放与片段，右侧按本地、酷狗和网易云比较](../screenshots/listening-coverage.png)

- **按片段查看**　打开播放历史，按收听片段查看有贡献的播放。间隔超过 30 分钟或记录时间顺序异常会另起一段。先按保留的时间轴分段，再筛选日期和选区。每段只累计符合条件的时长。跨午夜的一条播放在整份报告中只计一次。
- **曲目来源、播放入口、歌单与专辑名** 来源指曲目所属平台，入口和专辑名取播放时记录的名称，歌单按编号归组并显示当前名称。各列最多显示前五组，其余合并。来源、已标注的入口和已标记的节目可用明细按钮查看对应播放。
- **仅有汇总或读取失败**　明细可能已到期，早期版本也可能只保留汇总。此时看不到条数或片段。出现不一致提示时，可点 **重试**。切回完整报告后会重新核对覆盖时长。分享截图前留意入口和歌单名称，制作海报不会带上这些明细。

### 读懂播放行为

覆盖和短听只统计已结束并且时长全部计入本期的音频。播放中、失败、中断、视频和只选中一部分时长的记录不参加这两项计算。每项分母达到 10 才显示百分比，样本不足时保留数量。

| 六月示例 | 读法 |
| --- | --- |
| 覆盖至少九成 · 9 / 12 条 | 实际听过的不同部分达到曲长的九成。反复听同一段、拖到结尾或手动标记听完不会补齐覆盖。缺少曲长或实测覆盖的记录不参与 |
| 短听后切换 · 3 / 12 条 | 按当前跳过阈值重算。只看从头播放且曲长超过阈值的记录，未满阈值就切换才算。停止和自然结束不会计作切换。将阈值设为 0 会隐藏此项 |
| 同曲再次开播 · 2 / 10 首 | 可查的 10 首中有 2 首各有至少两条不同播放记录。一次播放跨午夜仍只算一次，手动和自动重播都可能计入 |

![六月模拟报告显示实测覆盖九成的播放占 75%，短听后切换占 25%，再次开播曲目占 20%](../screenshots/listening-measures.png)

*上述截图使用[客户端验收样本](../../tests/e2e/listening-patterns.mjs)。第一季度的 8 首虚构曲目和六月的 10 首分别统计，均与前文的两周样例分开计算。*

## 沉浸回顾

点封面上的 **沉浸回顾**。唱片从正上方开始，按日期顺时针排列刻线。听得越久，刻线越长。单日显示四个时段，超过 366 天时按趋势图的统计周期展示。接下来是日历或单日节奏、常听时段、曲目足迹、常听曲目和海报。

![序章左侧列出日期、总时长与日均时长，右侧的黑胶唱片周围环绕每日刻线](../screenshots/annual-story.png)

- 前五章每章约 9 秒，进入海报页后停下。点左下角可暂停和继续。打开应用或系统的减少动效选项后，由你手动翻页。
- 点章节名称直接跳转，也可以用左右方向键前后翻页。按 Esc 或点右上角关闭，回到报告。回顾使用打开时的数据，翻页和暂停回顾不会改变播放队列或暂停音乐。
- **日历** 的短区间按日期排列，较长区间按周排列。鼠标停在方格上可查看日期或周期及其时长。金色标出峰值。**时段** 的圆盘从顶部零点顺时针读，中心显示最常听时段占所选范围总时长的比例。

![模拟数据的足迹章节，左侧显示高峰季度和跨日时长占比，右侧对比四季收听时长](../screenshots/listening-patterns.png)

## 读懂一张报告

| 指标 | 如何计算 |
| --- | --- |
| 听歌时长 | 按实际播放进度和倍速估计经过的时间。以两倍速播放两分钟的片段，累计约一分钟。计入音频节目和静音播放，排除视频、暂停、停滞和拖动跳过的部分 |
| 听歌天数 | 有播放进度的本地自然日。跨午夜时，时长分给相邻两天 |
| 听歌日均 | 总时长除以有收听记录的天数。封面日期是所选范围的起止日期 |
| 听过曲目 | 同一个曲目编号合计一次。不同来源的同名曲目可以分别上榜 |
| 首次记录 | 曲目在本机保留的最早收听记录落在所选范围内。清空历史后重新起算 |
| 跨日听过 | 所选范围内至少两天有记录的曲目。单日看至少两个时段有记录的曲目。跨过午夜或时段边界的连续播放也会计入，因此不能据此推算完整播放次数 |
| 上期也听过 | 本期和上期都有记录的曲目数。上期无记录或查看全部时，改为显示跨日或跨时段曲目的全部时长占比 |
| 最长连续天数 | 所选区间内连续有记录的最长天数，允许跨年。相同长度的区间显示最早一段 |
| 一周听歌高峰 | 将所选区间内同一星期几的时长相加。达到七天时显示星期分布和周六、周日合计占比 |
| 收听趋势 | 柱高代表播放时间，默认选中时长最高的一栏。点击其他柱可查看对应日期和代表曲目 |
| 常听时段 | 按本地时间从零点起每六小时分组。鼠标停在时段名上可查看范围 |
| 常听单曲与歌手 | 默认按累计时长各取前十。单曲还可按听歌天数或月份数排序，歌手、回顾和海报仍按时长。合唱按完整署名归组，缺少歌手的曲目仍计入总时长 |

点趋势图下的曲名可以单独重播对应时段最常听的歌。**播放榜单** 会用仍可播放的上榜曲目建立队列。也可以点一行从该曲开始。已移出曲库或找不到文件的歌曲仍有统计，但可能无法重播。在线曲目的可用性取决于原站。

## 制作和保存海报

在报告右上角点 **制作海报**，或跳到回顾的 **海报** 章节。默认的 **海岸黑胶** 沿用报告里的灯塔与落日封套，唱片中央印着年份，跨年时同时印出起止年份。更改[卡片背景材质](appearance.md#卡片背景材质)不会改变海报。

**落日星环** 从左到右依次标出趋势图里的各段时间，光点越大，收听越久，白点标出峰值。**极光之夜** 将趋势画成光带，**暮色海岸** 和 **日光纸笺** 用同一组数据描绘山脊。五款海报都显示日期范围、趋势图和分段对比中的收听高峰。

![海报编辑页左侧有五款封面与隐藏曲名开关，右侧为海岸黑胶预览](../screenshots/annual-studio.png)

打开 **隐藏曲名和歌手**，海报下方会换成常听时段、时长占比和听歌日均。日期范围、总时长、听歌天数、曲目数、最长连续天数和收听趋势仍然可见。请在分享前核对右侧预览。本次回顾中切换章节会保留选项。关闭回顾后再次打开时默认显示曲名与歌手。

点 **保存海报**，选择本机可写位置，得到一张 [1200 × 1600 的 PNG](../screenshots/annual-poster.png)。建议文件名包含所选日期或起止区间。取消选择不会写入文件。保存失败时可保留预览，换一个文件夹重试。

## 管理本机记录

- **第一次打开没有数字**　旧版播放历史只有去重后的曲目编号，缺少收听日期与时长。播放一首音频后重新打开报告即可查看新记录。播放期间报告会定期刷新。
- **调整最近播放数量**　在 **设置 → 本地曲库 → 播放历史与隐私** 调整上限。大于零时，上限只控制最近列表长度。较早的曲目从列表自动退出后仍保留累计时长。
- **删除记录**　从最近播放移除或暂停记录都会保留报告。删除时间轴上的播放明细会扣除对应时长。只有删除曲目全部历史与统计时才会移除该曲的旧版累计。点报告标题旁的问号可确认清空所有年份的记录。
- **从统计回到单次播放**　用「查看明细」打开对应的[播放历史](history.md)。日历、时段、趋势、分段对比、上期和排行榜都可查看对应的播放。点返回可回到原来的图表和所选项。早期汇总和到期的明细可能只有统计。
- **只看部分播放**　从历史的筛选结果、所选记录或单曲详情打开报告。统计、对比和回顾只使用这些明细实际计入的时长。海报标出「所选播放」。点「切换到完整报告」可解除限制，「恢复所选范围」可在同一日期范围内重新查看原选择。如果记录只在部分日期有计入时长，顶部会同时显示当前计入条数与所选条数。
- **更换电脑**　退出应用后按[迁移指南](backup.md)复制整个资料目录。统计按曲目、日期、时段汇总在 `library.json` 中。歌单 JSON 不含听歌统计。以前的备份和已经导出的海报需要单独管理。

## Listening report

To hide the shortcut, turn off **Listening report** under **Settings → Appearance → Sidebar & shortcuts**. Hiding it keeps your listening history and statistics.

Choose **Library → Listening report**. Select a day, week, month, quarter, year, all time or a custom range. Weeks begin on Monday. Click the date between the arrows to open the picker. Choose **Custom** to open the calendar without changing your report. Pick the endpoints in either order or choose the last 7, 30 or 90 days, then click **Apply**. The range includes both dates. Press Esc to discard edits. Use the arrow keys to move and Page Up or Page Down to turn pages. Under Day, Week or Month, the pencil lets you type a date or month. Press Enter to jump to it. The previous period is the preceding calendar period or an equally long custom range. A period still in progress only contains time already recorded. Click a chart bar to find and replay its top track. **Tracks** and **Artists** rank up to ten entries by listening time. **Play top tracks** queues available songs.

Compare time slots within a day, weekdays and weekends, three parts of a month, months within a quarter or quarters within a year. Switch from **Time** to **Per active day** or **Tracks** to highlight the highest value. For a single day, choose between time and track count. The story and poster always identify the peak by total listening time.

Custom ranges split into halves, with the middle day in the first half. **All** groups records by year across years, by month for more than 31 days within a year, or by halves for shorter spans. A single day always uses four time slots.

**Track history** counts distinct tracks. First recorded refers to the earliest entry still on this device. A track can span multiple days or time slots during one continuous listen. Repeat share includes all the time spent on those tracks in the selected range.

Under **Tracks**, choose **Days heard** to rank all tracks by distinct dates, then by listening time. A play crossing midnight can count on two dates. When all counts match, the time ranking shows the counts directly. Sorting leaves the queue untouched. **Play top tracks** uses the current order.

Under **Track history**, choose **Group by last record** to compare each track’s first date in this period with its last date before the period. The groups cover first records, gaps of 1–29 days and gaps of 30 days or more. The full **All** report has no earlier period. A selection shows only whether an earlier record exists within that selection.

For ranges of at least 14 days with activity on two or more dates, choose **By weekday → By time of day**. Each cell sums a six-hour slot across matching dates. Move with the arrow keys and press Enter or Space to select. Esc moves focus back to the selected cell. **View plays** opens the available details for that cell. The button beside its top track narrows the results to that track. Going back restores your view and focus.

With five or more active days, **Median** shows the middle daily duration across active days. For a week, month, quarter or year in progress, **Same days elapsed** compares equal numbers of completed dates from the start of each period. Today is excluded. The full previous period remains available.

**Track history** shows the share of distinct tracks heard in both periods when each contains at least five tracks. Full reports also show how many tracks reappeared within seven days of their first record. At least five first records must each have seven complete follow-up days inside the range. A play crossing midnight can count.

For a range spanning three or more calendar months, choose **Tracks → Months heard**. Ties use active days, then time. With more than five tracks, the chart footer shows the time share of the top five by duration. Expand an artist credit with at least two tracks to replay its top track or view plays.

Choose **Library breakdown → Show breakdown** to group all credited time by primary genre, album release, decade, tempo or current favorite status. Check **Known time** before reading the shares. Unknowns stay separate from other known groups. This view uses current tags, even for older totals, and keeps different releases separate by platform and release ID.

Choose **Playback insights → Show insights** at the bottom of the report. Check how much time has play details before reading the counts. **View sessions** groups plays before filtering and starts a new session after a gap over 30 minutes or a clock reversal. **Platform**, **Entry**, **Playlist**, **Album name** and tagged episode shares all use time with details. Album names are from the original plays and may combine different releases. Playlist names reflect the current library. If records disagree, use **Retry**. Entry and playlist names stay off the poster.

Coverage and early changes require finished audio plays credited in full. Coverage uses measured media seconds, regardless of manual completion. **Changed early** counts switches before the current skip threshold among longer tracks started from the beginning. A zero threshold hides it. **Tracks played again** counts tracks with two or more distinct retained plays, including automatic repeats. Each rate needs at least ten eligible samples. Press Esc to collapse a panel and return focus to its button.

Choose **Play my story**. The first five chapters advance every nine seconds and stop at the poster. Pause the story, click a chapter, use the left and right arrow keys or press Esc to return to the report. These controls leave audio playback unchanged. Reduced motion in the app or operating system turns off automatic progression.

The record and calendar show daily totals, four time slots for one day or grouped totals for ranges longer than 366 days. Hover over a tile for details. The daily average uses days with listening activity. A streak can cross New Year within the selected range. Weekday totals and weekend share use that same range.

**Create poster** opens a local preview. The default **Vinyl** design uses the illustrated sleeve from your report, with the year or year range on the record label. The poster keeps its own finish. **Orbit** shows one dot per bar in the trend chart. Larger dots represent longer listening times. You can also choose **Aurora**, **Dusk** or **Sunlight**.

**Hide track and artist** replaces the song credit with your favorite time of day, its share and your daily average. Dates, totals, streak and activity chart remain visible. Check the preview each time you open the editor. **Save poster** writes a 1200 × 1600 PNG to the location you choose. Canceling writes nothing.

Audio and spoken programmes count while their playback clock advances, including when muted. Video, pauses, stalls and skipped sections are excluded. Dates follow local time. The report starts with new playback because older history contains no listening dates or durations.

The player stores totals in the local profile. A positive history limit caps the recent list only. Removing a track from Recent or setting the limit to zero keeps totals. Deleting plays in Timeline removes their contributions. Use View plays to inspect a period, track or artist. Calendar dates, time slots and comparisons also link to plays. Reports opened from a selection, filtered results or a single track use only the credited time in those plays. Choose Show full report to remove this limit and Restore selection to apply it again. When dates exclude some plays, the header shows both counts. Older totals may have no matching detail. Back up the full profile to move them. Playlist exports omit these totals.
