// Retain the Folia settings kit's inline wrapper and optional label.
export function Tooltip({ className, text, children }) {
  return (
    <span className={className} data-tip={text || undefined}>
      {children}
    </span>
  )
}

export default Tooltip
