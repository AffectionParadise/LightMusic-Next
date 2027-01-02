export function adaptTechniquePanel(adapt) {
  // updateCutInfo 已经按当前播放位置调用 followCutPick。提前填充会在同一次点击创建两遍全部画布。
  adapt("cutPickClose.addEventListener('click', () => { closeCutPick(); updateCutInfo(); });",
    "cutPickClose.addEventListener('click', () => J.closeShot(closeCutPick, updateCutInfo));")
  adapt('  fillCutPick();\n  lastCutIdx = -2; updateCutInfo();', '  lastCutIdx = -2; updateCutInfo(); J.focusCut();')
  adapt("if (typeof cutPick !== 'undefined' && cutPick.g) fillCutPick();",
    "if (typeof cutPick !== 'undefined' && cutPick.g) updateCutInfo();")
  adapt("const onKey = forced || cur;\n  grid.innerHTML = '';",
    `const onKey = forced || cur;
  if (J.reuseShot(grid, g, S.project.aspect, onKey, forced)) return;
  const restoreCard = grid.contains(document.activeElement);
  releaseShotGrid();`)
  adapt('  queueThumbs(grid);', `  queueThumbs(grid);
  if (restoreCard && document.activeElement === document.body) J.focusCut();`)
  // 关闭面板、移入无镜头区域或换组时只解除本组观察，右侧手法库仍共用同一个观察器。
  adapt('function closeCutPick() {', `function releaseShotGrid() {
  const grid = $('cutPickGrid');
  if (!grid?.firstChild) return;
  for (const cv of grid.querySelectorAll('canvas[data-g]')) {
    previewObs?.unobserve(cv);
    previewLive.delete(cv);
  }
  grid.replaceChildren();
}
function closeCutPick() {
  releaseShotGrid();`)
  adapt('    if (p) p.hidden = true;\n    return;\n  }\n  cutPick.line = cut.line;',
    '    if (p) p.hidden = true;\n    releaseShotGrid();\n    return;\n  }\n  cutPick.line = cut.line;')
  adapt('previewObs = new IntersectionObserver((ents) => {',
    'previewObs = new IntersectionObserver((ents, observer) => {\n    if (observer !== previewObs) return;')
  adapt('      const cv = e.target;\n      if (e.isIntersecting',
    '      const cv = e.target;\n      if (!cv.isConnected) return;\n      if (e.isIntersecting')
  // 筛选手法库会重建共享观察器，不能让仍在显示的镜头缩略图停在旧帧。
  adapt('  resetPreviewWatch();', "  resetPreviewWatch();\n  if (cutPick.g) queueThumbs($('cutPickGrid'));")

  // 复用编辑器原有的帧循环。导出中它暂停绘制、结束后自然恢复，原来独立的缩略图
  // 循环会在导出时永久退出，直到下次滚动或换页。保留首帧直绘和原有的 70 毫秒间隔。
  adapt('let previewObs = null, previewRaf = 0, previewLast = 0;', 'let previewObs = null, previewLast = 0;')
  adapt('  if (S.need) { S.need = false; draw(); }',
    '  if (S.need) { S.need = false; draw(); }\n  if (previewLive.size && now - previewLast >= 70 && !document.hidden && techPaneOpen()) drawThumbs(now);')
  adapt('    kickPreviewLoop();\n', '')
  adapt("    if (b.dataset.tab === 'tech') kickPreviewLoop();\n", '')
  adapt("document.addEventListener('visibilitychange', () => { if (!document.hidden) kickPreviewLoop(); });\n", '')
  adapt(/function kickPreviewLoop\(\) \{[\s\S]*?\n\}/, `function drawThumbs(now) {
  previewLast = now;
  for (const cv of previewLive) {
    if (!cv.isConnected) { previewLive.delete(cv); continue; }
    const g = cv.dataset.g, k = cv.dataset.k;
    if (g && k) paintTechCanvas(cv, g, k, now);
  }
}`)
  // 每张卡每帧只取一次编排。就绪是状态，重复写同一个值仍会触发属性观察器。
  adapt('function paintTechCanvas(cv, g, k, t) {\n  const plan = getPreviewPlan(g, k);',
    'function paintTechCanvas(cv, g, k, now) {\n  const plan = getPreviewPlan(g, k);\n  const t = previewTime(plan, g, now);')
  adapt('if (!cv.dataset.ready && cv.dataset.g && cv.dataset.k) paintTechCanvas(cv, cv.dataset.g, cv.dataset.k, previewTime(getPreviewPlan(cv.dataset.g, cv.dataset.k), cv.dataset.g, now));',
    'if (!cv.dataset.ready && !S.exporting && !document.hidden && cv.dataset.g && cv.dataset.k) paintTechCanvas(cv, cv.dataset.g, cv.dataset.k, now);')
  adapt("  cv.dataset.ready = '1';", "  if (cv.dataset.ready !== '1') cv.dataset.ready = '1';")

  // 筛选只临时展开命中的组。替换列表前读取上一屏的真实展开状态，避免异步 toggle 迟到或尚未触发。
  adapt('const openGroups = new Set();', 'const openGroups = new Set();\nlet filteringTech = false;')
  adapt("J.resetChecks(); box.innerHTML = '';", `
  if (!filteringTech) {
    openGroups.clear();
    for (const lock of box.querySelectorAll('details[open] summary .lk')) openGroups.add(lock.dataset.lk);
  }
  J.resetChecks(); box.innerHTML = '';`)
  adapt('let total = 0, onAll = 0, random = 0;',
    'filteringTech = !!(q || J.manualOnly);\n  let total = 0, onAll = 0, random = 0;')
  adapt('d.open = J.manualOnly || !!q || openGroups.has(g);', 'd.open = filteringTech || openGroups.has(g);')
  adapt("d.addEventListener('toggle', () => { if (d.open) { openGroups.add(g); build(); queueThumbs(list); } else openGroups.delete(g); });",
    "d.addEventListener('toggle', () => { if (d.isConnected && d.open) { build(); queueThumbs(list); } });")
  adapt('S.project.mood = null; openGroups.add(g);', 'S.project.mood = null;')

  // 锁定只改变随机编排的保护状态。沿用原来的历史和保存逻辑，保留分组、缩略图和键盘焦点。
  adapt('commit(); autosave(); renderTech();', 'commit(); autosave(); return !!L.tech[g];')
  adapt(' title="${lked ? LOCK_TITLE_OFF : TECH_LOCK_ON}"', '')
  adapt("d.querySelector('summary .lk').addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); toggleTechLock(g); });",
    `const lock = d.querySelector('summary .lk');
    lock.ariaLabel = (isEn() ? 'Lock selection · ' : '锁定勾选 · ') + J.uiLabel(label);
    const showLock = on => {
      lock.ariaPressed = String(on);
      lock.dataset.tip = isEn()
        ? (on ? 'Unlock this group' : 'Keep this selection when generating a variation')
        : (on ? LOCK_TITLE_OFF : TECH_LOCK_ON);
    };
    showLock(lked);
    lock.addEventListener('click', e => {
      e.preventDefault(); e.stopPropagation();
      showLock(toggleTechLock(g));
    });`)
}
