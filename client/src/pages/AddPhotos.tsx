import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, Check, Images, Loader2, Plus, X } from 'lucide-react'
import { api } from '../lib/api'
import { useToast } from '../components/Toast'
import { cheer } from '../lib/cheers'
import { useUser } from '../lib/user'

type Picked = { file: File; url: string }

export function AddPhotos() {
  const { data: all = [] } = useQuery({ queryKey: ['albums'], queryFn: api.albums })
  const albums = all.filter((a) => !a.locked || a.role === 'host') // locked albums only take the host's photos
  const { space } = useUser()
  const [albumId, setAlbumId] = useState<string | null>(null)
  const [picked, setPicked] = useState<Picked[]>([])
  const [newName, setNewName] = useState<string | null>(null)
  const rollInput = useRef<HTMLInputElement>(null)
  const cameraInput = useRef<HTMLInputElement>(null)
  const qc = useQueryClient()
  const nav = useNavigate()
  const toast = useToast()

  const selected = albums.find((a) => a.id === albumId) ?? albums[0]
  const pickedRef = useRef(picked)
  pickedRef.current = picked
  useEffect(() => () => pickedRef.current.forEach((p) => URL.revokeObjectURL(p.url)), [])

  const addFiles = (list: FileList | null) => {
    const files = Array.from(list ?? []).filter((f) => f.type.startsWith('image/'))
    setPicked((cur) => [...cur, ...files.map((file) => ({ file, url: URL.createObjectURL(file) }))])
  }
  const remove = (i: number) => setPicked((cur) => { URL.revokeObjectURL(cur[i].url); return cur.filter((_, j) => j !== i) })

  const createAlbum = useMutation({
    mutationFn: (name: string) => api.createAlbum(name, '📸'),
    onSuccess: ({ id }) => { qc.invalidateQueries({ queryKey: ['albums'] }); setAlbumId(id); setNewName(null) },
  })
  const upload = useMutation({
    mutationFn: () => api.upload(selected!.id, picked.map((p) => p.file)),
    onSuccess: ({ uploaded }) => {
      qc.invalidateQueries()
      toast(`+${uploaded} to ${selected!.name} · ${cheer()}`, '🎉')
      picked.forEach((p) => URL.revokeObjectURL(p.url))
      setPicked([])
      nav(`/albums/${selected!.id}`)
    },
    onError: (e) => toast(e.message, '⚠️'),
  })

  const step = 'mb-3 flex items-center gap-2 text-sm font-extrabold'
  const num = 'flex size-6 items-center justify-center rounded-full bg-pink text-xs text-white'

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Add photos</h1>
      <p className="mt-1 mb-7 text-ink/55">Pick an album, then pick your faves.</p>

      <section className="mb-8">
        <h2 className={step}><span className={num}>1</span> Which album?</h2>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
          {albums.map((a) => {
            const on = selected?.id === a.id
            return (
              <button key={a.id} onClick={() => setAlbumId(a.id)}
                className={`flex shrink-0 items-center gap-2 rounded-full py-2 pl-2 pr-4 text-sm font-bold transition ${on ? 'bg-pink text-white shadow-lg shadow-pink/30' : 'bg-white/80 ring-1 ring-black/5 hover:ring-pink/40'}`}>
                {a.covers[0]
                  ? <img src={a.covers[0]} alt="" className="size-8 rounded-full object-cover" />
                  : <span className="flex size-8 items-center justify-center rounded-full bg-butter">{a.emoji}</span>}
                {a.name}
                {on && <Check className="size-4" strokeWidth={3} />}
              </button>
            )
          })}
          {space?.role === 'guest' ? null : newName === null ? (
            <button onClick={() => setNewName('')}
              className="flex shrink-0 items-center gap-1 rounded-full border-2 border-dashed border-pink/40 px-4 py-2 text-sm font-bold text-pink hover:border-pink">
              <Plus className="size-4" /> New album
            </button>
          ) : (
            <form className="flex shrink-0 gap-1" onSubmit={(e) => { e.preventDefault(); if (newName.trim()) createAlbum.mutate(newName.trim()) }}>
              <input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Album name"
                className="w-40 rounded-full border border-pink/40 bg-white px-4 py-2 text-sm outline-none focus:border-pink" />
              <button disabled={!newName.trim()} className="rounded-full bg-pink px-3 text-white disabled:opacity-30"><Check className="size-4" /></button>
              <button type="button" onClick={() => setNewName(null)} className="rounded-full px-2 text-ink/40"><X className="size-4" /></button>
            </form>
          )}
        </div>
      </section>

      <section>
        <h2 className={step}><span className={num}>2</span> Pick photos</h2>
        <input ref={rollInput} type="file" accept="image/*" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
        <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
        <div className="grid grid-cols-2 gap-3">
          <button onClick={() => rollInput.current?.click()}
            className="flex flex-col items-center gap-2 rounded-[24px] bg-gradient-to-br from-butter to-sun/70 px-4 py-6 font-extrabold shadow-sm transition hover:-translate-y-0.5 active:scale-95">
            <Images className="size-8" /> Camera roll
          </button>
          <button onClick={() => cameraInput.current?.click()}
            className="flex flex-col items-center gap-2 rounded-[24px] bg-gradient-to-br from-blush to-pink-soft/60 px-4 py-6 font-extrabold shadow-sm transition hover:-translate-y-0.5 active:scale-95">
            <Camera className="size-8" /> Take a photo
          </button>
        </div>

        {picked.length > 0 && (
          <>
            <div className="mt-5 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {picked.map((p, i) => (
                <div key={p.url} className="animate-pop relative aspect-square overflow-hidden rounded-2xl bg-blush/40">
                  <img src={p.url} alt="" className="size-full object-cover" />
                  <button onClick={() => remove(i)} aria-label="Remove"
                    className="absolute right-1.5 top-1.5 rounded-full bg-ink/60 p-1 text-white backdrop-blur hover:bg-ink">
                    <X className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <button onClick={() => upload.mutate()} disabled={!selected || upload.isPending}
              className="sticky bottom-28 z-20 mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-pink py-4 font-extrabold text-white shadow-lg shadow-pink/30 transition active:scale-[0.98] disabled:opacity-50">
              {upload.isPending
                ? <><Loader2 className="size-5 animate-spin" /> Uploading…</>
                : <>Add {picked.length} photo{picked.length > 1 ? 's' : ''} to {selected?.emoji} {selected?.name ?? '…'}</>}
            </button>
          </>
        )}
        {picked.length === 0 && (
          <p className="mt-4 text-center text-xs font-semibold text-ink/45">On your phone, Camera roll opens your photo library, and you can pick lots at once.</p>
        )}
      </section>
    </div>
  )
}
