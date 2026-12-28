export const tuneCharacters = {
  original: ['原版', 'Original'],
  chatgpt: ['ChatGPT', 'ChatGPT'],
  claude: ['Claude', 'Claude'],
  deepseek: ['DeepSeek', 'DeepSeek'],
  gemini: ['Gemini', 'Gemini'],
  folia: ['Folia', 'Folia'],
  kimi: ['Kimi', 'Kimi'],
  glm: ['GLM', 'GLM']
}
export const tuneScenes = {
  auto: ['跟随歌曲', 'Automatic'],
  flight: ['飞行', 'Flight'],
  hills: ['山丘', 'Hills'],
  room: ['屋里', 'Room'],
  snow: ['雪地', 'Snow']
}

// Folia 接收关键词与颜色的字面配对，限制数据量且只在本地处理。
export function tuneColors(words: string) {
  const palette = ['#e56868', '#479de1', '#bd79d9', '#d68c2b', '#389e85']
  const list = words
    .split(/[,，、\n]/)
    .map((word) => word.trim())
    .filter((word) => word && word.length <= 24)
  return [...new Set(list)].slice(0, 16).map((word, i) => ({ word, color: palette[i % palette.length] }))
}
