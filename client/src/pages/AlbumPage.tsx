import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Crown, Images, Lock, MessageCircle, Settings2, UserPlus } from 'lucide-react'
import { api, type Photo } from '../lib/api'
import { PhotoGrid } from '../components/PhotoGrid'
import { Lightbox } from '../components/Lightbox'
import { UploadZone } from '../components/UploadZone'
import { Avatar } from '../components/Avatar'
import { Chat } from '../components/Chat'
import { AlbumPeopleSheet, AlbumSettingsSheet } from '../components/AlbumSheets'

export function AlbumPage() {
  const { id = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'chat' ? 'chat' : 'photos'
  const setTab = (t: 'photos' | 'chat') => setParams(t === 'chat' ? { tab: 'chat' } : {}, { replace: true })
  const { data: album, isError } = useQuery({ queryKey: ['album', id], queryFn: () => api.album(id) })
  const [open, setOpen] = useState<number | null>(null)
  const [sheet, setSheet] = useState<'people' | 'settings' | null>(null)
  const [attach, setAttach] = useState<Photo | null>(null)

  if (isError) return <div className="py-24 text-center text-ink/50">This album doesn't exist or you haven't been invited. 🔒</div>
  if (!album) return null

  const isHost = album.role === 'host'
  const canUpload = !album.settings.locked || isHost
  const openPhoto = (photoId: string) => { const i = album.photos.findIndex((p) => p.id === photoId); if (i >= 0) { setTab('photos'); setOpen(i) } }
  const chatAbout = (p: Photo) => { setAttach(p); setOpen(null); setTab('chat') }
  const pill = (on: boolean) => `flex flex-1 items-center justify-center gap-1.5 rounded-full py-2 text-sm font-extrabold transition ${on ? 'bg-pink text-white shadow' : 'text-ink/55 hover:text-ink'}`

  return (
    <>
      <Link to="/albums" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-ink/50 hover:text-ink">
        <ArrowLeft className="size-4" /> Albums
      </Link>
      <div className="mb-5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-extrabold tracking-tight [overflow-wrap:anywhere] sm:text-4xl">
            {album.emoji} {album.name} {album.settings.locked && <Lock className="inline size-6 align-[-2px] text-ink/40" aria-label="Locked" />}
          </h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-ink/55">
            <Crown className="size-3.5 text-pink" /> {isHost ? 'You host this album' : `Hosted by ${album.host?.name ?? 'someone'}`}
          </p>
        </div>
        {isHost && (
          <button onClick={() => setSheet('settings')} aria-label="Album settings" title="Album settings"
            className="shrink-0 rounded-full bg-white/80 p-2.5 text-ink/60 ring-1 ring-black/5 transition hover:text-pink"><Settings2 className="size-5" /></button>
        )}
      </div>

      <button onClick={() => setSheet('people')} aria-label="People in this album"
        className="mb-5 flex w-full items-center gap-3 rounded-[22px] bg-white/80 p-2.5 pr-4 text-left ring-1 ring-black/5 transition hover:ring-pink/30">
        <span className="flex -space-x-2 pl-1">
          {album.members.slice(0, 5).map((m) => <Avatar key={m.id} name={m.name} color={m.color} src={m.avatar} size={30} ring />)}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-bold">{album.memberCount} {album.memberCount === 1 ? 'person' : 'people'}</span>
        {isHost
          ? <span className="flex items-center gap-1 rounded-full bg-pink px-3 py-1.5 text-xs font-extrabold text-white"><UserPlus className="size-3.5" /> Invite</span>
          : <span className="text-xs font-bold text-ink/45">See who's here</span>}
      </button>

      <div className="mb-5 flex rounded-full bg-white/80 p-1 ring-1 ring-black/5">
        <button onClick={() => setTab('photos')} className={pill(tab === 'photos')}><Images className="size-4" /> Photos · {album.photos.length}</button>
        <button onClick={() => setTab('chat')} className={pill(tab === 'chat')}>
          <MessageCircle className="size-4" /> Chat
          {album.pendingMessages > 0 && <span className={`rounded-full px-1.5 text-[11px] ${tab === 'chat' ? 'bg-white text-pink' : 'bg-pink text-white'}`}>{album.pendingMessages}</span>}
        </button>
      </div>

      {tab === 'photos' ? (
        <>
          {canUpload ? (
            <div className="mb-6"><UploadZone albumId={album.id} /></div>
          ) : (
            <p className="mb-6 flex items-center justify-center gap-2 rounded-full bg-white/70 py-3 text-sm font-bold text-ink/55 ring-1 ring-black/5">
              <Lock className="size-4" /> Locked by the host. No new photos for now.
            </p>
          )}
          <PhotoGrid photos={album.photos} onOpen={setOpen} />
        </>
      ) : (
        <Chat album={album} attach={attach} onClearAttach={() => setAttach(null)} onOpenPhoto={openPhoto} />
      )}

      {open !== null && album.photos[open] && (
        <Lightbox photos={album.photos} index={open} onIndex={setOpen} onClose={() => setOpen(null)} role={album.role} onChat={chatAbout} />
      )}
      <AlbumPeopleSheet album={album} open={sheet === 'people'} onClose={() => setSheet(null)} />
      {isHost && <AlbumSettingsSheet key={album.name} album={album} open={sheet === 'settings'} onClose={() => setSheet(null)} />}
    </>
  )
}
