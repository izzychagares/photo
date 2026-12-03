import { EyeOff } from 'lucide-react'
import type { Photo } from '../lib/api'
import { Avatar } from './Avatar'

/** Masonry-style grid using CSS columns — keeps photos at natural aspect ratio. */
export function PhotoGrid({ photos, onOpen }: { photos: Photo[]; onOpen: (index: number) => void }) {
  return (
    <div className="columns-2 gap-3 sm:columns-3 lg:columns-4">
      {photos.map((p, i) => (
        <button key={p.id} onClick={() => onOpen(i)}
          className="group animate-fade-up relative mb-3 block w-full overflow-hidden rounded-2xl bg-black/5"
          style={{ animationDelay: `${Math.min(i, 20) * 25}ms` }}>
          <img src={p.url} alt={p.originalName} loading="lazy"
            className={`w-full transition duration-500 group-hover:scale-[1.03] ${p.hidden ? 'opacity-60 saturate-50' : ''}`} />
          {p.hidden && (
            <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-white/90 px-2 py-1 text-[11px] font-extrabold text-ink shadow">
              <EyeOff className="size-3 text-pink" /> Hidden
            </span>
          )}
          <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-black/50 to-transparent p-3 opacity-0 transition group-hover:opacity-100">
            {p.uploaderName && <Avatar name={p.uploaderName} color={p.uploaderColor!} src={p.uploaderAvatar} size={22} />}
            {p.people.length > 0 && (
              <span className="truncate text-xs font-semibold text-white">{p.people.map((x) => x.name).join(', ')}</span>
            )}
          </div>
        </button>
      ))}
    </div>
  )
}
