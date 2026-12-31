// 筛选只临时展开命中的组。替换列表前读取上一屏的真实展开状态，避免异步 toggle 迟到或尚未触发。
export function adaptTechniquePanel(adapt) {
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
