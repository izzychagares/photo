import { useState } from 'react'

type Props = { name: string; color: string; src?: string | null; size?: number; ring?: boolean }

/** Profile picture, falling back to a coloured initial. */
export function Avatar({ name, color, src, size = 32, ring = false }: Props) {
  const [broken, setBroken] = useState<string | null>(null)
  const showImg = src && broken !== src
  return (
    <span
      title={name}
      className={`inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full font-bold text-white ${ring ? 'ring-2 ring-paper' : ''}`}
      style={{ width: size, height: size, background: color, fontSize: size * 0.42 }}
    >
      {showImg
        ? <img src={src} alt="" className="h-full w-full object-cover" draggable={false} onError={() => setBroken(src)} />
        : name.slice(0, 1).toUpperCase()}
    </span>
  )
}
