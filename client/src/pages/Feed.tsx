import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bookmark, Heart, Plus } from 'lucide-react'
import { api, type FeedPhoto } from '../lib/api'
import { Avatar } from '../components/Avatar'
import { BirthdayBanner } from '../components/Birthdays'
import { useToast } from '../components/Toast'
import { timeAgo } from '../lib/cheers'

function FeedCard({ photo, index, savedView }: { photo: FeedPhoto; index: number; savedView: boolean }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [burst, setBurst] = useState(0)
  const lastTap = useRef(0)

  // Optimistically patch this photo in every cached feed list, then sync with the server.
  const patch = (fields: Partial<FeedPhoto>) =>
    qc.setQueriesData<FeedPhoto[]>({ queryKey: ['feed'] }, (list) => list?.map((p) => (p.id === photo.id ? { ...p, ...fields } : p)))
  const like = useMutation({
    mutationFn: (on: boolean) => api.setLiked(photo.id, on),
    onMutate: (on) => patch({ liked: on, likeCount: photo.likeCount + (on ? 1 : -1) }),
    onError: () => qc.invalidateQueries({ queryKey: ['feed'] }),
  })
  const save = useMutation({
    mutationFn: (on: boolean) => api.setSaved(photo.id, on),
    onMutate: (on) => { patch({ saved: on }); if (on) toast('Saved to your faves', '💛') },
    onSettled: () => savedView || qc.invalidateQueries({ queryKey: ['feed', 'saved'] }),
  })
  const toggleLike = () => like.mutate(!photo.liked)
  const onImageTap = () => {
    const now = Date.now()
    if (now - lastTap.current < 300) { setBurst((b) => b + 1); if (!photo.liked) like.mutate(true) }
    lastTap.current = now
  }

  return (
    <article className="animate-fade-up overflow-hidden rounded-[28px] bg-white/90 p-3 shadow-[0_8px_30px_-12px_color-mix(in_srgb,var(--color-ink)_18%,transparent)] ring-1 ring-black/5"
      style={{ animationDelay: `${Math.min(index, 6) * 60}ms` }}>
      <header className="flex items-center gap-3 px-1 pb-3">
        {photo.uploaderName && <Avatar name={photo.uploaderName} color={photo.uploaderColor!} src={photo.uploaderAvatar} size={36} />}
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-sm font-bold">{photo.uploaderName ?? 'Someone'}</div>
          <Link to={`/albums/${photo.albumId}`} className="truncate text-xs text-ink/55 hover:text-pink">
            {photo.albumEmoji} {photo.albumName}
          </Link>
        </div>
        <span className="text-xs font-semibold text-ink/40">{timeAgo(photo.createdAt)}</span>
      </header>

      <div className="relative select-none overflow-hidden rounded-[20px] bg-blush/40" onClick={onImageTap}>
        <img src={photo.url} alt={photo.originalName} loading="lazy" className="w-full" draggable={false} />
        {burst > 0 && (
          <Heart key={burst} className="animate-heart pointer-events-none absolute inset-0 m-auto size-28 fill-white text-white drop-shadow-[0_6px_20px_color-mix(in_srgb,var(--color-pink)_60%,transparent)]" />
        )}
      </div>

      <div className="flex items-center gap-1 px-1 pt-2">
        <button onClick={toggleLike} aria-pressed={photo.liked} aria-label="Like"
          className="flex items-center gap-1.5 rounded-full px-2 py-2 text-sm font-bold transition active:scale-90">
          <Heart key={String(photo.liked)} className={`size-6 ${photo.liked ? 'animate-pop fill-pink text-pink' : 'text-ink/70'}`} />
          <span className="tabular-nums">{photo.likeCount}</span>
        </button>
        {photo.people.length > 0 && (
          <span className="ml-1 truncate text-xs font-semibold text-ink/50">with {photo.people.map((p) => p.name).join(', ')}</span>
        )}
        <button onClick={() => save.mutate(!photo.saved)} aria-pressed={photo.saved} aria-label="Save"
          className="ml-auto rounded-full p-2 transition active:scale-90">
          <Bookmark key={String(photo.saved)} className={`size-6 ${photo.saved ? 'animate-pop fill-sun text-[#e0a800]' : 'text-ink/70'}`} />
        </button>
      </div>
    </article>
  )
}

export function Feed() {
  const [tab, setTab] = useState<'latest' | 'saved'>('latest')
  const saved = tab === 'saved'
  const { data: photos, isLoading } = useQuery({ queryKey: ['feed', tab], queryFn: () => api.feed(saved) })

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-5 flex items-center justify-between gap-4">
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Feed</h1>
        <div className="flex rounded-full bg-white/80 p-1 ring-1 ring-black/5">
          {(['latest', 'saved'] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)}
              className={`rounded-full px-4 py-1.5 text-sm font-bold capitalize transition ${tab === t ? 'bg-pink text-white shadow' : 'text-ink/55 hover:text-ink'}`}>
              {t}
            </button>
          ))}
        </div>
      </div>

      {!saved && <BirthdayBanner />}

      <div className="space-y-5">
        {photos?.map((p, i) => <FeedCard key={p.id} photo={p} index={i} savedView={saved} />)}
      </div>

      {!isLoading && photos?.length === 0 && (
        <div className="rounded-[28px] bg-white/70 px-6 py-16 text-center ring-1 ring-black/5">
          <div className="text-4xl">{saved ? '💛' : '📸'}</div>
          <p className="mt-3 font-bold">{saved ? 'No saved pics yet' : 'Nothing here yet'}</p>
          <p className="mt-1 text-sm text-ink/55">{saved ? 'Tap the bookmark on any photo to keep it here.' : 'Be the first to share something.'}</p>
          {!saved && (
            <Link to="/add" className="mt-5 inline-flex items-center gap-2 rounded-full bg-pink px-5 py-3 text-sm font-bold text-white shadow-lg shadow-pink/30">
              <Plus className="size-4" /> Add photos
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
