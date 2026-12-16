// Imported Java collections and live results use the same provider allowlist.
export function picture(value: unknown) {
  if (typeof value !== 'string' || value.length > 1700) return
  const u = URL.parse(
    value
      .replace(/^\/\//, 'https://')
      .replace(/^http:/, 'https:')
      .replace('{size}', '400')
  )
  if (
    !u ||
    u.protocol !== 'https:' ||
    u.username ||
    u.password ||
    u.port ||
    !/(^|\.)(music\.126\.net|kgimg\.com|kugou\.com|gtimg\.cn|y\.qq\.com|kuwo\.cn|migu\.cn|missevan\.com|hdslb\.com|xmcdn\.com|lizhinb\.com|doubanio\.com|duitang\.com|dtstatic\.com|91q\.com|yinyuetai\.com|bdstatic\.com|douyinpic\.com)$/i.test(
      u.hostname
    )
  )
    return
  return u.origin + u.pathname
}
