// 连续谚文填充符即使允许任意换行也可能形成不可拆分字素，保留真实音节中的单个填充符。
export function detailDescription(value?: string) {
  if (!value || /^[\s\u115f\u1160\u3164\uffa0]+$/u.test(value)) return
  return value.replace(/([\u115f\u1160\u3164\uffa0])\1+/gu, ' ').trim()
}
