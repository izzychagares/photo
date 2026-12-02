import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { api, type AlbumSummary } from '../lib/api'
import { Modal } from '../components/Modal'
import { useToast } from '../components/Toast'

const EMOJIS = ['📷', '🌊', '🎂', '🥾', '🦃', '🎉', '✈️', '🏖️', '🎄', '🐶', '🍕', '💍']

function Cover({ covers, emoji }: { covers: string[]; emoji: string }) {
  if (covers.length === 0)
    return <div className="flex aspect-square items-center justify-center bg-gradient-to-br from-butter to-blush text-5xl">{emoji}</div>
  if (covers.length < 4) return <img src={covers[0]} alt="" className="aspect-square w-full object-cover" />
  return (
    <div className="grid aspect-square grid-cols-2 grid-rows-2 gap-0.5 overflow-hidden">
      {covers.map((c) => <img key={c} src={c} alt="" className="size-full min-h-0 object-cover" />)}
    </div>
  )
}

function AlbumCard({ a, i }: { a: AlbumSummary; i: number }) {
  return (
    <Link to={`/albums/${a.id}`} className="group animate-fade-up" style={{ animationDelay: `${i * 50}ms` }}>
      <div className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-black/5 transition duration-300 group-hover:-translate-y-1 group-hover:shadow-xl">
        <Cover covers={a.covers} emoji={a.emoji} />
      </div>
      <div className="mt-3 px-1">
        <div className="font-bold">{a.emoji} {a.name}</div>
        <div className="text-sm text-black/50">
          {a.photoCount} photo{a.photoCount === 1 ? '' : 's'}
          {a.contributorCount > 0 && ` · ${a.contributorCount} contributor${a.contributorCount === 1 ? '' : 's'}`}
        </div>
      </div>
    </Link>
  )
}

export function Albums() {
  const { data: albums = [] } = useQuery({ queryKey: ['albums'], queryFn: api.albums })
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [emoji, setEmoji] = useState(EMOJIS[0])
  const qc = useQueryClient()
  const nav = useNavigate()
  const toast = useToast()
  const create = useMutation({
    mutationFn: () => api.createAlbum(name.trim(), emoji),
    onSuccess: ({ id }) => {
      qc.invalidateQueries({ queryKey: ['albums'] })
      toast('Album created', emoji)
      setOpen(false); setName('')
      nav(`/albums/${id}`)
    },
  })

  return (
    <>
      <div className="mb-8 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Albums</h1>
          <p className="mt-1 text-black/50">{albums.reduce((s, a) => s + a.photoCount, 0)} photos shared so far</p>
        </div>
        <button onClick={() => setOpen(true)}
          className="flex items-center gap-2 rounded-full bg-pink px-5 py-3 text-sm font-bold text-white shadow-lg shadow-pink/30 transition hover:scale-105 active:scale-95">
          <Plus className="size-4" /> New album
        </button>
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
        {albums.map((a, i) => <AlbumCard key={a.id} a={a} i={i} />)}
      </div>
      {albums.length === 0 && (
        <div className="py-24 text-center text-black/50">No albums yet — make the first one ✨</div>
      )}

      <Modal open={open} onClose={() => setOpen(false)}>
        <h2 className="text-xl font-extrabold">New album</h2>
        <form className="mt-5 space-y-5" onSubmit={(e) => { e.preventDefault(); if (name.trim()) create.mutate() }}>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Summer in Lisbon"
            className="w-full rounded-2xl border border-black/10 px-4 py-3 outline-none focus:border-pink" />
          <div className="grid grid-cols-6 gap-2">
            {EMOJIS.map((e) => (
              <button type="button" key={e} onClick={() => setEmoji(e)}
                className={`aspect-square rounded-xl text-2xl transition ${emoji === e ? 'scale-110 bg-sun/60' : 'hover:bg-black/5'}`}>{e}</button>
            ))}
          </div>
          <button disabled={!name.trim() || create.isPending}
            className="w-full rounded-full bg-pink py-3 font-bold text-white transition active:scale-95 disabled:opacity-30">
            Create album
          </button>
        </form>
      </Modal>
    </>
  )
}
