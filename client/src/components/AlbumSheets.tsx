import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Crown, Loader2, Lock, MessageCircleHeart, Trash2, UserPlus, Users } from 'lucide-react'
import { api, type Album, type AlbumPatch } from '../lib/api'
import { useUser } from '../lib/user'
import { useConfirmTap } from '../lib/useConfirmTap'
import { Avatar } from './Avatar'
import { Modal } from './Modal'
import { ShareLink } from './ShareLink'
import { useToast } from './Toast'

const sectionTitle = 'mb-2 mt-6 text-xs font-extrabold uppercase tracking-wider text-ink/45'

function RemoveButton({ label, onConfirm }: { label: string; onConfirm: () => void }) {
  const c = useConfirmTap(onConfirm)
  return (
    <button onClick={c.onClick} className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${c.armed ? 'bg-coral text-white' : 'text-ink/45 hover:bg-coral/10 hover:text-coral'}`}>
      {c.armed ? 'Sure?' : label}
    </button>
  )
}

/** Who's in the album. Only the host sees the link/QR and can add or remove people. */
export function AlbumPeopleSheet({ album, open, onClose }: { album: Album; open: boolean; onClose: () => void }) {
  const { user, space } = useUser()
  const qc = useQueryClient()
  const nav = useNavigate()
  const toast = useToast()
  const isHost = album.role === 'host'
  const { data } = useQuery({ queryKey: ['album-members', album.id], queryFn: () => api.albumMembers(album.id), enabled: open })
  const refresh = () => { qc.invalidateQueries({ queryKey: ['album-members', album.id] }); qc.invalidateQueries({ queryKey: ['album', album.id] }); qc.invalidateQueries({ queryKey: ['albums'] }) }
  const add = useMutation({
    mutationFn: (ids: string[]) => api.addAlbumMembers(album.id, ids),
    onSuccess: ({ added }) => { refresh(); toast(`Added ${added} ${added === 1 ? 'person' : 'people'}`, '💌') },
  })
  const remove = useMutation({
    mutationFn: (uid: string) => api.removeAlbumMember(album.id, uid),
    onSuccess: (_r, uid) => {
      if (uid === user?.id) { qc.invalidateQueries(); toast(`You left ${album.name}`, '👋'); nav('/albums') } else refresh()
    },
  })
  const reset = useMutation({ mutationFn: () => api.resetAlbumLink(album.id), onSuccess: () => { refresh(); toast('New link ready. The old one stopped working.', '🔒') } })
  const candidates = data?.candidates ?? []

  return (
    <Modal open={open} onClose={onClose}>
      <h2 className="flex items-center gap-2 text-xl font-extrabold"><Users className="size-5 text-pink" /> People in {album.name}</h2>
      <p className="mt-1 text-sm text-ink/55">
        {isHost ? 'You host this album. Only you can invite people.' : `Only ${album.host?.name ?? 'the host'} can invite people to this album.`}
      </p>

      {isHost && data?.inviteCode && (
        <>
          <h3 className={sectionTitle}>Invite with a link or QR</h3>
          <ShareLink code={data.inviteCode} title={album.name} onReset={() => reset.mutate()} />
        </>
      )}

      {isHost && candidates.length > 0 && (
        <>
          <div className="mt-6 mb-2 flex items-center justify-between">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink/45">Add from {space?.name}</h3>
            {candidates.length > 1 && (
              <button onClick={() => add.mutate(candidates.map((c) => c.id))} disabled={add.isPending} className="text-xs font-extrabold text-pink">Add all {candidates.length}</button>
            )}
          </div>
          <ul className="space-y-1">
            {candidates.map((c) => (
              <li key={c.id} className="flex items-center gap-3 rounded-2xl px-2 py-1.5 hover:bg-blush/30">
                <Avatar name={c.name} color={c.color} src={c.avatar} size={36} />
                <span className="min-w-0 flex-1 truncate font-semibold">{c.name}{c.spaceRole === 'guest' && <span className="ml-1.5 text-xs text-ink/45">guest</span>}</span>
                <button onClick={() => add.mutate([c.id])} disabled={add.isPending} aria-label={`Add ${c.name}`}
                  className="flex items-center gap-1 rounded-full bg-pink/10 px-3 py-1.5 text-xs font-extrabold text-pink transition hover:bg-pink hover:text-white">
                  <UserPlus className="size-3.5" /> Add
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <h3 className={sectionTitle}>{data?.members.length ?? album.memberCount} in this album</h3>
      <ul className="space-y-1">
        {(data?.members ?? []).map((m) => (
          <li key={m.id} className="flex items-center gap-3 rounded-2xl px-2 py-1.5">
            <Avatar name={m.name} color={m.color} src={m.avatar} size={36} />
            <span className="min-w-0 flex-1 truncate font-semibold">{m.id === user?.id ? 'You' : m.name}</span>
            {m.role === 'host'
              ? <span className="flex items-center gap-1 rounded-full bg-sun/70 px-2.5 py-1 text-[11px] font-extrabold"><Crown className="size-3" /> Host</span>
              : isHost
                ? <RemoveButton label="Remove" onConfirm={() => remove.mutate(m.id)} />
                : m.id === user?.id && <RemoveButton label="Leave" onConfirm={() => remove.mutate(m.id)} />}
          </li>
        ))}
        {!data && <li className="flex justify-center py-4"><Loader2 className="size-5 animate-spin text-pink" /></li>}
      </ul>
    </Modal>
  )
}

function Toggle({ id, icon: Icon, title, hint, on, onChange }: {
  id: string; icon: typeof Lock; title: string; hint: string; on: boolean; onChange: (v: boolean) => void
}) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-3 rounded-2xl p-3 transition hover:bg-blush/30">
      <Icon className="mt-0.5 size-5 shrink-0 text-pink" />
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{title}</span>
        <span className="block text-xs text-ink/55">{hint}</span>
      </span>
      <input id={id} type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className={`relative mt-0.5 h-7 w-12 shrink-0 rounded-full transition peer-focus-visible:ring-4 peer-focus-visible:ring-pink/20 ${on ? 'bg-pink' : 'bg-ink/15'}`}>
        <span className={`absolute top-1 size-5 rounded-full bg-white shadow transition-all ${on ? 'left-6' : 'left-1'}`} />
      </span>
    </label>
  )
}

/** Host-only: privacy and moderation, rename, delete. */
export function AlbumSettingsSheet({ album, open, onClose }: { album: Album; open: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const nav = useNavigate()
  const toast = useToast()
  const [name, setName] = useState(album.name)
  const save = useMutation({
    mutationFn: (patch: AlbumPatch) => api.updateAlbum(album.id, patch),
    onMutate: (patch) => qc.setQueryData<Album>(['album', album.id], (a) => a && { ...a, name: patch.name ?? a.name, settings: { ...a.settings, ...patch } }),
    onSettled: () => { qc.invalidateQueries({ queryKey: ['album', album.id] }); qc.invalidateQueries({ queryKey: ['albums'] }) },
    onError: (e) => toast(e.message, '😵'),
  })
  const del = useMutation({ mutationFn: () => api.deleteAlbum(album.id), onSuccess: () => { qc.invalidateQueries(); toast('Album deleted', '🗑️'); nav('/albums') } })
  const confirmDelete = useConfirmTap(() => del.mutate())
  const s = album.settings

  return (
    <Modal open={open} onClose={onClose}>
      <h2 className="text-xl font-extrabold">Album settings</h2>
      <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim() && name.trim() !== album.name) { save.mutate({ name: name.trim() }); toast('Renamed', '✏️') } }}>
        <input id="album-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)}
          className="min-w-0 flex-1 rounded-2xl border border-pink/20 px-4 py-2.5 font-semibold outline-none focus:border-pink" />
        <button disabled={!name.trim() || name.trim() === album.name} className="rounded-full bg-pink px-4 text-sm font-extrabold text-white disabled:opacity-30">Save</button>
      </form>

      <h3 className={sectionTitle}>Privacy & moderation</h3>
      <div className="-mx-1 space-y-1">
        <Toggle id="set-locked" icon={Lock} title="Lock album" on={s.locked} onChange={(v) => save.mutate({ locked: v })}
          hint="Nobody else can add photos or chat. Everyone can still look." />
        <Toggle id="set-approve-comments" icon={MessageCircleHeart} title="Approve chat messages first" on={s.approveComments} onChange={(v) => save.mutate({ approveComments: v })}
          hint="Messages show up for everyone once you approve them." />
      </div>
      <p className="mt-2 px-1 text-xs text-ink/50">Photos go up right away. To hide one, open it and tap Hide.</p>

      <button onClick={confirmDelete.onClick}
        className={`mt-6 flex w-full items-center justify-center gap-2 rounded-full py-3 text-sm font-extrabold transition ${confirmDelete.armed ? 'bg-coral text-white' : 'text-coral ring-1 ring-coral/30 hover:bg-coral/10'}`}>
        <Trash2 className="size-4" /> {confirmDelete.armed ? 'Tap again to delete everything' : 'Delete album'}
      </button>
    </Modal>
  )
}
