import { useMemo } from 'react'
import qrcode from 'qrcode-generator'

/** Marge blanche autour du code, en modules : sans elle, certains téléphones ne le lisent pas. */
const QUIET = 4

/** QR code en un seul tracé : net à toutes les tailles, à l'écran comme à l'impression. */
export function QrCode({ value, label }: { value: string; label: string }) {
  const { size, path } = useMemo(() => {
    const code = qrcode(0, 'M')
    code.addData(value)
    code.make()
    const count = code.getModuleCount()
    let drawn = ''
    for (let row = 0; row < count; row++) {
      for (let column = 0; column < count; column++) {
        if (code.isDark(row, column)) drawn += `M${column + QUIET} ${row + QUIET}h1v1h-1z`
      }
    }
    return { size: count + 2 * QUIET, path: drawn }
  }, [value])
  return (
    <svg className="qr-code" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#ffffff" />
      <path d={path} fill="#1b1d21" />
    </svg>
  )
}
