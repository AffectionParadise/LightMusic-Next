// 排序命令、设置兼容值和列表表头共用同一份定义。
export const sorts = [
  ['name', 50, '歌曲名或文件名', 'Display name'],
  ['title', 100, '歌曲名', 'Song title'],
  ['artist', 200, '歌手', 'Artist'],
  ['album', 300, '专辑', 'Album'],
  ['filename', 400, '文件名', 'File name'],
  ['duration', 500, '时长', 'Duration'],
  ['created', 600, '创建时间', 'Created'],
  ['modified', 700, '修改时间', 'Modified'],
  ['accessed', 800, '访问时间', 'Last accessed'],
  ['bytes', 900, '文件大小', 'File size']
] as const
