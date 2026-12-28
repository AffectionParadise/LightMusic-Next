// 保留 Folia 设置组件的行内容器和可选标签。
export function Tooltip({ className, text, children }) {
  return (
    <span className={className} data-tip={text || undefined}>
      {children}
    </span>
  )
}

export default Tooltip
