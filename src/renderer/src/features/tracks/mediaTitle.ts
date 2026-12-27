// A provider can supply a non-empty title made entirely of invisible characters.
// Keep the original string, including joiners in emoji, whenever it has visible text.
export function mediaTitle(title: string, en: boolean, video = false) {
  if (/[^\s\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}]/u.test(title)) return title
  if (video) return en ? 'Untitled video' : '未命名视频'
  return en ? 'Untitled track' : '未命名曲目'
}
