export function fileStem(pattern: string, fields: { title: string; artist: string; id: string }) {
  if (!pattern.includes('{title}')) throw Error('标题占位符缺失')
  const value =
    pattern
      .replace(/\{(title|artist|id)}/g, (_, k: keyof typeof fields) => fields[k])
      .replace(/[\p{Cc}<>:"/\\|?*]/gu, '_')
      .trim()
      .slice(0, 150)
      .replace(/[ .]+$/, '') || 'LightMusic'
  return /^(aux|nul|prn|con|lpt[1-9]|com[1-9])(?:\.|$)/i.test(value) ? '_' + value : value
}
