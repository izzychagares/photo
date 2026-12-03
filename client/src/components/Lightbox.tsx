import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Download, Eye, EyeOff, MessageCircle, Plus, Trash2, X } from 'lucide-react'
import { api, type AlbumRole, type Photo } from '../lib/api'
import { useUser } from '../lib/user'
import { useConfirmTap } from '../lib/useConfirmTap'
import { Avatar } from './Avatar'
import { useToast } from './Toast'

/** `role` is the viewer's role in the photo's album, when known (album page): hosts get moderation tools. */
export function Lightbox({ photos, index, onIndex, onClose, role, onChat }: {
  photos: Photo[]; index: number; onIndex: (i: number) => void; onClose: () => void
  role?: AlbumRole; onChat?: (photo: Photo) => void
}) {
  const photo = photos[index]
  const { user } = useUser()
  const isHost = role === 'host'
  const canDelete = isHost || photo?.uploaderId === user?.id
  const qc = useQueryClient()
  const toast = useToast()
  const [tagName, setTagName] = useState('')
  const refresh = () => qc.invalidateQueries()

  const tag = useMutation({
    mutationFn: (name: string) => api.tagPerson(photo.id, name),
    onSuccess: (p) => { setTagName(''); refresh(); toast(`Tagged ${p.name}`, '🏷️') },
  })
  const untag = useMutation({ mutationFn: (personId: string) => api.untagPerson(photo.id, personId), onSuccess: refresh })
  const del = useMutation({
    mutationFn: () => api.deletePhoto(photo.id),
    onSuccess: () => { onClose(); refresh(); toast('Photo deleted') },
  })
  const confirmDelete = useConfirmTap(() => del.mutate())
  const moderate = useMutation({
    mutationFn: (hidden: boolean) => api.hidePhoto(photo.id, hidden),
    onSuccess: (_r, hidden) => { refresh(); toast(hidden ? 'Hidden from everyone but you and the uploader' : 'Visible again', hidden ? '🙈' : '👀') },
  })
  const download = useMutation({
    mutationFn: () => api.download(photo),
    onError: (e) => toast(e.message, '⚠️'),
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight' && index < photos.length - 1) onIndex(index + 1)
      if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [index, photos.length, onIndex, onClose])

  if (!photo) return null
  const nav = 'absolute top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-3 text-white backdrop-blur hover:bg-white/20 disabled:opacity-0'

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-black/95 lg:flex-row" onClick={onClose}>
      <div className="relative flex min-h-0 flex-1 items-center justify-center p-4">
        <img key={photo.id} src={photo.url} alt="" className="animate-pop max-h-full max-w-full rounded-xl object-contain" onClick={(e) => e.stopPropagation()} />
        <button className={`${nav} left-4`} disabled={index === 0} onClick={(e) => { e.stopPropagation(); onIndex(index - 1) }}><ChevronLeft /></button>
        <button className={`${nav} right-4`} disabled={index === photos.length - 1} onClick={(e) => { e.stopPropagation(); onIndex(index + 1) }}><ChevronRight /></button>
        <button className="absolute left-4 top-4 rounded-full bg-white/10 p-2 text-white hover:bg-white/20" onClick={onClose}><X /></button>
      </div>

      <aside className="w-full space-y-6 bg-white p-6 lg:w-80 lg:rounded-l-3xl" onClick={(e) => e.stopPropagation()}>
        {photo.uploaderName && (
          <div className="flex items-center gap-3">
            <Avatar name={photo.uploaderName} color={photo.uploaderColor!} src={photo.uploaderAvatar} size={40} />
            <div>
              <div className="text-sm font-bold">{photo.uploaderName}</div>
              <div className="text-xs text-black/50">{new Date(photo.createdAt * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</div>
            </div>
          </div>
        )}

        {photo.hidden && (
          <p className="flex items-center gap-1.5 rounded-2xl bg-butter/70 p-3 text-sm font-semibold"><EyeOff className="size-4 text-pink" /> Hidden by the host</p>
        )}

        <div>
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-black/40">In this photo</h3>
          <div className="flex flex-wrap gap-2">
            {photo.people.map((p) => (
              <span key={p.id} className="flex items-center gap-1 rounded-full bg-blush py-1 pl-3 pr-1 text-sm font-semibold">
                {p.name}
                <button onClick={() => untag.mutate(p.id)} className="rounded-full p-0.5 hover:bg-black/10"><X className="size-3.5" /></button>
              </span>
            ))}
            {photo.people.length === 0 && <span className="text-sm text-black/40">Nobody tagged yet</span>}
          </div>
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (tagName.trim()) tag.mutate(tagName.trim()) }}>
            <input value={tagName} onChange={(e) => setTagName(e.target.value)} placeholder="Who's in it?"
              className="min-w-0 flex-1 rounded-full border border-black/10 px-4 py-2 text-sm outline-none focus:border-pink" />
            <button className="rounded-full bg-pink p-2 text-white disabled:opacity-30" disabled={!tagName.trim()}><Plus className="size-5" /></button>
          </form>
        </div>

        <div className="flex gap-2">
          <button onClick={() => download.mutate()} disabled={download.isPending}
            className="flex flex-1 items-center justify-center gap-2 rounded-full bg-pink px-4 py-3 text-sm font-bold text-white shadow-lg shadow-pink/30 transition hover:scale-[1.02] active:scale-95 disabled:opacity-60">
            <Download className="size-4" /> Download
          </button>
          {onChat && (
            <button onClick={() => onChat(photo)} title="Chat about this photo" aria-label="Chat about this photo"
              className="rounded-full border border-black/10 p-3 text-ink/60 transition hover:border-pink hover:text-pink"><MessageCircle className="size-4" /></button>
          )}
          {isHost && (
            <button onClick={() => moderate.mutate(!photo.hidden)} title={photo.hidden ? 'Unhide' : 'Hide'}
              className="flex items-center gap-1 rounded-full border border-black/10 p-3 text-sm font-bold text-ink/60 transition hover:border-pink hover:text-pink">
              {photo.hidden ? <Eye className="size-4" /> : <EyeOff className="size-4" />}<span className="sr-only">{photo.hidden ? 'Unhide' : 'Hide'}</span>
            </button>
          )}
          {canDelete && <button onClick={confirmDelete.onClick} title="Delete"
            className={`flex items-center gap-1 rounded-full border p-3 text-sm font-bold transition ${confirmDelete.armed ? 'border-coral bg-coral px-4 text-white' : 'border-black/10 text-black/50 hover:border-coral hover:text-coral'}`}>
            <Trash2 className="size-4" />{confirmDelete.armed && 'Delete?'}
          </button>}
        </div>
      </aside>
    </div>
  )
}
