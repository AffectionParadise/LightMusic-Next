// 内置源码变化时中止构建，不能只改写部分初始化或释放路径。替换内容可能包含美元符号。
export function once(code, from, to) {
  const index = code.indexOf(from)
  if (!from || index === -1 || code.indexOf(from, index + 1) !== -1)
    throw Error('Folia renderer changed at ' + from.slice(0, 52))
  return code.slice(0, index) + to + code.slice(index + from.length)
}
