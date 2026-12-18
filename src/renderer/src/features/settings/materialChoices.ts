// Both settings pages edit a single portable preference. Show an imported
// Mica selection on macOS so it can be cleared even when it is unavailable.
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
