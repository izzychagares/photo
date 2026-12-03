import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Crown, FolderHeart, Plus, Trash2, X } from 'lucide-react'
import { api } from '../lib/api'
import { useConfirmTap } from '../lib/useConfirmTap'
import { ShareLink } from '../components/ShareLink'
import { Modal } from '../components/Modal'
import { useToast } from '../components/Toast'
import { AlbumCard, AlbumPicker } from './Albums'

/** A bundle of albums behind one link. Only its creator can share, change or delete it. */
export function GroupPage() {
  const { id = '' } = useParams()
  const qc = useQueryClient()
  const nav = useNavigate()
  const toast = useToast()
  const { data: g, isError } = useQuery({ queryKey: ['group', id], queryFn: () => api.group(id) })
  const [adding, setAdding] = useState(false)
  const [chosen, setChosen] = useState<string[]>([])
  const refresh = () => { qc.invalidateQueries({ queryKey: ['group', id] }); qc.invalidateQueries({ queryKey: ['groups'] }) }
  const setAlbums = useMutation({
    mutationFn: (albumIds: string[]) => api.updateGroup(id, { albumIds }),
    onSuccess: () => { refresh(); qc.invalidateQueries({ queryKey: ['albums'] }) },
    onError: (e) => toast(e.message, '😵'),
  })
  const reset = useMutation({ mutationFn: () => api.resetGroupLink(id), onSuccess: () => { refresh(); toast('New link ready. The old one stopped working.', '🔒') } })
  const del = useMutation({ mutationFn: () => api.deleteGroup(id), onSuccess: () => { refresh(); toast('Group deleted. The albums are still here', '🗂️'); nav('/albums') } })
  const confirmDelete = useConfirmTap(() => del.mutate())

  if (isError) return <div className="py-24 text-center text-ink/50">This group doesn't exist or you haven't joined it. 🔒</div>
  if (!g) return null
  const isHost = g.role === 'host'
  const ids = g.albums.map((a) => a.id)

  return (
    <>
      <Link to="/albums" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-ink/50 hover:text-ink">
        <ArrowLeft className="size-4" /> Albums
      </Link>
      <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-pink"><FolderHeart className="size-4" /> Group</p>
      <h1 className="mt-1 text-3xl font-extrabold tracking-tight [overflow-wrap:anywhere] sm:text-4xl">{g.emoji} {g.name}</h1>
      <p className="mt-1 mb-6 flex items-center gap-1.5 text-sm text-ink/55">
        <Crown className="size-3.5 text-pink" /> {isHost ? `Yours · ${g.memberCount} joined with the link` : `By ${g.host?.name ?? 'someone'}`}
      </p>

      {isHost && g.inviteCode && (
        <div className="mb-8 max-w-sm">
          <h2 className="mb-2 text-sm font-extrabold">One link for every album here</h2>
          <ShareLink code={g.inviteCode} title={g.name} onReset={() => reset.mutate()} />
          <p className="mt-2 text-xs text-ink/50">People who join with it also get albums you add to this group later.</p>
        </div>
      )}

      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-extrabold">{g.albums.length} album{g.albums.length === 1 ? '' : 's'}</h2>
        {isHost && g.candidates.length > 0 && (
          <button onClick={() => { setChosen([]); setAdding(true) }} className="flex items-center gap-1 rounded-full bg-pink/10 px-3 py-1.5 text-sm font-extrabold text-pink">
            <Plus className="size-4" /> Add albums
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
        {g.albums.map((a, i) => (
          <div key={a.id} className="relative">
            <AlbumCard a={a} i={i} />
            {isHost && (
              <button onClick={() => setAlbums.mutate(ids.filter((x) => x !== a.id))} aria-label={`Remove ${a.name} from group`}
                className="absolute -right-1.5 -top-1.5 rounded-full bg-white p-1.5 text-ink/50 shadow ring-1 ring-black/5 hover:text-coral"><X className="size-3.5" /></button>
            )}
          </div>
        ))}
      </div>

      {isHost && (
        <button onClick={confirmDelete.onClick}
          className={`mt-10 flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold transition ${confirmDelete.armed ? 'bg-coral text-white' : 'text-ink/45 hover:text-coral'}`}>
          <Trash2 className="size-4" /> {confirmDelete.armed ? 'Tap again. Albums stay, the link stops working' : 'Delete group'}
        </button>
      )}

      <Modal open={adding} onClose={() => setAdding(false)}>
        <h2 className="text-xl font-extrabold">Add albums to {g.name}</h2>
        <p className="mt-1 mb-4 text-sm text-ink/55">Everyone who joined with the group link gets these too.</p>
        <AlbumPicker albums={g.candidates} chosen={chosen} onToggle={(x) => setChosen((c) => c.includes(x) ? c.filter((y) => y !== x) : [...c, x])} />
        <button disabled={!chosen.length} onClick={() => { setAlbums.mutate([...ids, ...chosen]); setAdding(false) }}
          className="mt-5 w-full rounded-full bg-pink py-3 font-bold text-white disabled:opacity-30">Add {chosen.length || ''}</button>
      </Modal>
    </>
  )
}
