// macOS 上即使不支持 Mica 也显示导入的选择，以便清除。
export function materialChoices(en: boolean, current: string): [string, string][] {
  const choices: [string, string][] = [['none', en ? 'Off' : '关闭']]
  if (/Macintosh/.test(navigator.userAgent)) {
    if (current === 'mica') choices.push(['mica', en ? 'Mica (unavailable)' : 'Mica（不可用）'])
    choices.push(['acrylic', en ? 'Vibrancy' : '原生模糊'])
  } else {
    choices.push(['mica', 'Mica'], ['acrylic', 'Acrylic'])
  }
  return choices
}
