// 音源标题可能全是不可见字符。只要存在可见文字就保留原字符串，包括表情中的连接符。
export function mediaTitle(title: string, en: boolean, video = false) {
  if (/[^\s\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}]/u.test(title)) return title
  if (video) return en ? 'Untitled video' : '未命名视频'
  return en ? 'Untitled track' : '未命名曲目'
}
