// 内嵌参数页只需回顶和清空等少量图标，按文档传入所需图标，避免把主窗口的整套图标打进歌词舞台。
export function createIcon<Name extends string>(art: Record<Name, string>) {
  return function Icon({
    name,
    cls = '',
    size,
    label
  }: {
    name: Name
    cls?: string
    size?: number
    /** 仅用于独立状态，按钮自行提供无障碍名称。 */
    label?: string
  }) {
    return (
      <i
        aria-hidden={label ? undefined : true}
        role={label ? 'img' : undefined}
        aria-label={label}
        data-icon={name}
        className={'control-icon ' + cls}
        style={{ maskImage: 'url("' + art[name] + '")', width: size, height: size }}
      />
    )
  }
}
