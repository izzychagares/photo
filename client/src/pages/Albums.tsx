import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Crown, FolderHeart, Lock, Plus } from 'lucide-react'
import { api, type AlbumSummary, type GroupSummary } from '../lib/api'
import { useUser } from '../lib/user'
import { Modal } from '../components/Modal'
import { useToast } from '../components/Toast'

const EMOJIS = ['📷', '🌊', '🎂', '🥾', '🦃', '🎉', '✈️', '🏖️', '🎄', '🐶', '🍕', '💍']
const GROUP_EMOJIS = ['🌷', '🗂️', '🎓', '🏝️', '💒', '🎪', '⚽', '🎶', '🏕️', '🌙', '🎀', '🧳']

export function Cover({ covers, emoji }: { covers: string[]; emoji: string }) {
  if (covers.length === 0)
    return <div className="flex aspect-square items-center justify-center bg-gradient-to-br from-butter to-blush text-5xl">{emoji}</div>
  if (covers.length < 4) return <img src={covers[0]} alt="" className="aspect-square w-full object-cover" />
  return (
    <div className="grid aspect-square grid-cols-2 grid-rows-2 gap-0.5 overflow-hidden">
      {covers.map((c) => <img key={c} src={c} alt="" className="size-full min-h-0 object-cover" />)}
    </div>
  )
}

export function AlbumCard({ a, i }: { a: AlbumSummary; i: number }) {
  return (
    <Link to={`/albums/${a.id}`} className="group animate-fade-up" style={{ animationDelay: `${i * 50}ms` }}>
      <div className="relative overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-black/5 transition duration-300 group-hover:-translate-y-1 group-hover:shadow-xl">
        <Cover covers={a.covers} emoji={a.emoji} />
        <span className="absolute left-2 top-2 flex gap-1">
          {a.role === 'host' && <span className="flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-extrabold shadow"><Crown className="size-3 text-pink" /> Host</span>}
          {a.locked && <span className="rounded-full bg-white/90 p-1 shadow" title="Locked"><Lock className="size-3" /></span>}
        </span>
        {a.pendingCount > 0 && (
          <span className="absolute right-2 top-2 rounded-full bg-pink px-2 py-0.5 text-[11px] font-extrabold text-white shadow" title="Waiting for your approval">{a.pendingCount} to review</span>
        )}
      </div>
      <div className="mt-3 px-1">
        <div className="font-bold [overflow-wrap:anywhere]">{a.emoji} {a.name}</div>
        <div className="text-sm text-ink/50">
          {a.photoCount} photo{a.photoCount === 1 ? '' : 's'} · {a.memberCount} {a.memberCount === 1 ? 'person' : 'people'}
        </div>
      </div>
    </Link>
  )
}

function GroupCard({ g }: { g: GroupSummary }) {
  return (
    <Link to={`/groups/${g.id}`} className="animate-fade-up flex w-64 shrink-0 snap-start items-center gap-3 rounded-[24px] bg-white/85 p-2.5 ring-1 ring-black/5 transition hover:ring-pink/40">
      <div className="relative size-16 shrink-0 overflow-hidden rounded-[18px]">
        <Cover covers={g.covers} emoji={g.emoji} />
        <span className="absolute -bottom-0.5 -right-0.5 rounded-tl-xl bg-white px-1 text-base">{g.emoji}</span>
      </div>
      <div className="min-w-0">
        <div className="truncate font-extrabold">{g.name}</div>
        <div className="truncate text-xs text-ink/55">{g.albumCount} albums · {g.role === 'host' ? 'yours' : `by ${g.hostName}`}</div>
      </div>
    </Link>
  )
}

function NewAlbum({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { space } = useUser()
  const [name, setName] = useState('')
  const [emoji, setEmoji] = useState(EMOJIS[0])
  const [everyone, setEveryone] = useState(true)
  const qc = useQueryClient()
  const nav = useNavigate()
  const toast = useToast()
  const create = useMutation({
    mutationFn: () => api.createAlbum(name.trim(), emoji, everyone),
    onSuccess: ({ id }) => {
      qc.invalidateQueries({ queryKey: ['albums'] })
      toast(everyone ? 'Album created' : 'Album created. Invite people from the album', emoji)
      onClose(); setName('')
      nav(`/albums/${id}`)
    },
  })
  return (
    <Modal open={open} onClose={onClose}>
      <h2 className="text-xl font-extrabold">New album</h2>
      <p className="mt-1 text-sm text-ink/55">You'll be the host: only you can invite people.</p>
      <form className="mt-5 space-y-5" onSubmit={(e) => { e.preventDefault(); if (name.trim()) create.mutate() }}>
        <input id="new-album-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Summer in Lisbon"
          className="w-full rounded-2xl border border-black/10 px-4 py-3 outline-none focus:border-pink" />
        <div className="grid grid-cols-6 gap-2">
          {EMOJIS.map((e) => (
            <button type="button" key={e} onClick={() => setEmoji(e)}
              className={`aspect-square rounded-xl text-2xl transition ${emoji === e ? 'scale-110 bg-sun/60' : 'hover:bg-black/5'}`}>{e}</button>
          ))}
        </div>
        <label className="flex cursor-pointer items-center gap-3 rounded-2xl bg-blush/40 p-3">
          <input id="new-album-everyone" type="checkbox" checked={everyone} onChange={(e) => setEveryone(e.target.checked)} className="size-5 accent-[var(--color-pink)]" />
          <span className="text-sm"><b>Invite everyone in {space?.name}</b><br /><span className="text-ink/55">Or leave this off and pick people, share a link or a QR code.</span></span>
        </label>
        <button disabled={!name.trim() || create.isPending}
          className="w-full rounded-full bg-pink py-3 font-bold text-white transition active:scale-95 disabled:opacity-30">
          Create album
        </button>
      </form>
    </Modal>
  )
}

/** Albums you host that can go in a group, as toggle chips. */
export function AlbumPicker({ albums, chosen, onToggle }: { albums: { id: string; name: string; emoji: string }[]; chosen: string[]; onToggle: (id: string) => void }) {
  if (albums.length === 0) return <p className="text-sm text-ink/50">Create an album first. Groups bundle albums you host.</p>
  return (
    <div className="flex flex-wrap gap-2">
      {albums.map((a) => {
        const on = chosen.includes(a.id)
        return (
          <button type="button" key={a.id} onClick={() => onToggle(a.id)} aria-pressed={on}
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-bold transition ${on ? 'bg-pink text-white shadow' : 'bg-white ring-1 ring-black/10 hover:ring-pink/40'}`}>
            {on && <Check className="size-3.5" strokeWidth={3} />} {a.emoji} {a.name}
          </button>
        )
      })}
    </div>
  )
}

function NewGroup({ open, onClose, hosted }: { open: boolean; onClose: () => void; hosted: AlbumSummary[] }) {
  const [name, setName] = useState('')
  const [emoji, setEmoji] = useState(GROUP_EMOJIS[0])
  const [chosen, setChosen] = useState<string[]>([])
  const qc = useQueryClient()
  const nav = useNavigate()
  const toast = useToast()
  const create = useMutation({
    mutationFn: () => api.createGroup(name.trim(), emoji, chosen),
    onSuccess: ({ id }) => { qc.invalidateQueries({ queryKey: ['groups'] }); toast('Group ready. Share one link for all of it', emoji); onClose(); setName(''); setChosen([]); nav(`/groups/${id}`) },
  })
  return (
    <Modal open={open} onClose={onClose}>
      <h2 className="flex items-center gap-2 text-xl font-extrabold"><FolderHeart className="size-5 text-pink" /> New group</h2>
      <p className="mt-1 text-sm text-ink/55">Bundle albums under one link or QR code, for a multi-day event, a trip or a club.</p>
      <form className="mt-5 space-y-5" onSubmit={(e) => { e.preventDefault(); if (name.trim() && chosen.length) create.mutate() }}>
        <input id="new-group-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Spring Weekend"
          className="w-full rounded-2xl border border-black/10 px-4 py-3 outline-none focus:border-pink" />
        <div className="grid grid-cols-6 gap-2">
          {GROUP_EMOJIS.map((e) => (
            <button type="button" key={e} onClick={() => setEmoji(e)}
              className={`aspect-square rounded-xl text-2xl transition ${emoji === e ? 'scale-110 bg-sun/60' : 'hover:bg-black/5'}`}>{e}</button>
          ))}
        </div>
        <div>
          <p className="mb-2 text-xs font-extrabold uppercase tracking-wider text-ink/45">Albums (ones you host)</p>
          <AlbumPicker albums={hosted} chosen={chosen} onToggle={(id) => setChosen((c) => c.includes(id) ? c.filter((x) => x !== id) : [...c, id])} />
        </div>
        {create.error && <p className="text-sm font-semibold text-coral">{create.error.message}</p>}
        <button disabled={!name.trim() || !chosen.length || create.isPending}
          className="w-full rounded-full bg-pink py-3 font-bold text-white transition active:scale-95 disabled:opacity-30">
          Create group{chosen.length > 0 && ` with ${chosen.length} album${chosen.length > 1 ? 's' : ''}`}
        </button>
      </form>
    </Modal>
  )
}

export function Albums() {
  const { space } = useUser()
  const { data: albums = [], isLoading } = useQuery({ queryKey: ['albums'], queryFn: api.albums })
  const { data: groups = [] } = useQuery({ queryKey: ['groups'], queryFn: api.groups })
  const [dialog, setDialog] = useState<'album' | 'group' | null>(null)
  const guest = space?.role === 'guest'
  const hosted = albums.filter((a) => a.role === 'host')

  return (
    <>
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Albums</h1>
          <p className="mt-1 text-ink/50">{albums.reduce((s, a) => s + a.photoCount, 0)} photos shared so far</p>
        </div>
        {!guest && (
          <button onClick={() => setDialog('album')}
            className="flex shrink-0 items-center gap-2 rounded-full bg-pink px-5 py-3 text-sm font-bold text-white shadow-lg shadow-pink/30 transition hover:scale-105 active:scale-95">
            <Plus className="size-4" /> New album
          </button>
        )}
      </div>

      {(groups.length > 0 || hosted.length > 1) && (
        <section className="mb-8">
          <h2 className="mb-3 flex items-center gap-2 text-lg font-extrabold"><FolderHeart className="size-5 text-pink" /> Groups</h2>
          <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
            {groups.map((g) => <GroupCard key={g.id} g={g} />)}
            {!guest && hosted.length > 0 && (
              <button onClick={() => setDialog('group')}
                className="flex w-44 shrink-0 snap-start flex-col items-center justify-center rounded-[24px] border-2 border-dashed border-pink/30 p-3 text-sm font-bold text-pink hover:bg-white/60">
                <Plus className="size-5" /> New group
                <span className="text-xs font-semibold text-ink/45">one link, many albums</span>
              </button>
            )}
          </div>
        </section>
      )}

      <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
        {albums.map((a, i) => <AlbumCard key={a.id} a={a} i={i} />)}
      </div>
      {!isLoading && albums.length === 0 && (
        <div className="rounded-[28px] bg-white/70 px-6 py-14 text-center ring-1 ring-black/5">
          <div className="text-4xl">🔒</div>
          <p className="mt-3 font-bold">No albums yet</p>
          <p className="mt-1 text-sm text-ink/55">
            {guest ? 'Open an album link or scan a QR code from a host to get in.' : "Albums are invite-only. Make your own, or ask a host to add you."}
          </p>
        </div>
      )}

      <NewAlbum open={dialog === 'album'} onClose={() => setDialog(null)} />
      <NewGroup open={dialog === 'group'} onClose={() => setDialog(null)} hosted={hosted} />
    </>
  )
}
