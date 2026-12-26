export function haokanVideoId(input: string) {
  const url = URL.parse(input)
  if (
    !url ||
    !['https://haokan.baidu.com', 'https://hksp.baidu.com'].includes(url.origin) ||
    url.pathname !== '/v' ||
    url.username ||
    url.password
  )
    return
  const ids = url.searchParams.getAll('vid')
  return ids.length === 1 && /^[1-9]\d{0,22}$/.test(ids[0]) ? ids[0] : undefined
}
