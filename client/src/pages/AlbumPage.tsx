import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Trash2 } from 'lucide-react'
import { api } from '../lib/api'
import { PhotoGrid } from '../components/PhotoGrid'
import { Lightbox } from '../components/Lightbox'
import { UploadZone } from '../components/UploadZone'
import { Avatar } from '../components/Avatar'
import { useConfirmTap } from '../lib/useConfirmTap'

export function AlbumPage() {
  const { id = '' } = useParams()
  const { data: album, isError } = useQuery({ queryKey: ['album', id], queryFn: () => api.album(id) })
  const [open, setOpen] = useState<number | null>(null)
  const qc = useQueryClient()
  const nav = useNavigate()
  const del = useMutation({ mutationFn: () => api.deleteAlbum(id), onSuccess: () => { qc.invalidateQueries(); nav('/albums') } })
  const confirmDelete = useConfirmTap(() => del.mutate())

  if (isError) return <div className="py-24 text-center text-black/50">Album not found.</div>
  if (!album) return null

  const contributors = [...new Map(album.photos.filter((p) => p.uploaderId).map((p) => [p.uploaderId, p])).values()]

  return (
    <>
      <Link to="/albums" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-black/50 hover:text-ink">
        <ArrowLeft className="size-4" /> Albums
      </Link>
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{album.emoji} {album.name}</h1>
          <div className="mt-2 flex items-center gap-3">
            <div className="flex -space-x-2">
              {contributors.slice(0, 6).map((p) => <Avatar key={p.uploaderId} name={p.uploaderName!} color={p.uploaderColor!} src={p.uploaderAvatar} size={26} ring />)}
            </div>
            <span className="text-sm text-black/50">{album.photos.length} photos</span>
          </div>
        </div>
        <button onClick={confirmDelete.onClick} title="Delete album"
          className={`flex shrink-0 items-center gap-1 rounded-full p-2 text-sm font-bold transition ${confirmDelete.armed ? 'bg-coral px-4 text-white' : 'text-black/30 hover:bg-coral/10 hover:text-coral'}`}>
          <Trash2 className="size-5" />{confirmDelete.armed && 'Delete album?'}
        </button>
      </div>

      <div className="mb-6"><UploadZone albumId={album.id} /></div>
      <PhotoGrid photos={album.photos} onOpen={setOpen} />

      {open !== null && album.photos[open] && (
        <Lightbox photos={album.photos} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />
      )}
    </>
  )
}
