export function Avatar({ name, color, size = 32, ring = false }: { name: string; color: string; size?: number; ring?: boolean }) {
  return (
    <span
      title={name}
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-bold text-white ${ring ? 'ring-2 ring-paper' : ''}`}
      style={{ width: size, height: size, background: color, fontSize: size * 0.42 }}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  )
}
