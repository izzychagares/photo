import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Crown, UserMinus } from 'lucide-react'
import { api, type Member } from '../lib/api'
import { useUser } from '../lib/user'
import { useToast } from '../components/Toast'
import { Avatar } from '../components/Avatar'
import { ShareLink } from '../components/ShareLink'
import { useConfirmTap } from '../lib/useConfirmTap'

function MemberRow({ m, canRemove, onRemove }: { m: Member; canRemove: boolean; onRemove: () => void }) {
  const confirm = useConfirmTap(onRemove)
  return (
    <li className="flex items-center gap-3 rounded-2xl bg-white/80 p-3 ring-1 ring-black/5">
      <Avatar name={m.name} color={m.color} src={m.avatar} size={36} />
      <div className="min-w-0 flex-1 leading-tight">
        <div className="flex items-center gap-1.5 truncate font-bold">{m.name}{m.role === 'owner' && <Crown className="size-3.5 text-[#e0a800]" />}</div>
        <div className="truncate text-xs text-ink/50">@{m.username}{m.role === 'guest' && ' · guest'}</div>
      </div>
      {canRemove && (
        <button onClick={confirm.onClick}
          className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold transition ${confirm.armed ? 'bg-coral text-white' : 'text-ink/40 hover:bg-coral/10 hover:text-coral'}`}>
          <UserMinus className="size-4" />{confirm.armed && 'Remove?'}
        </button>
      )}
    </li>
  )
}

export function SpaceSettings() {
  const { space, user, setMe } = useUser()
  const qc = useQueryClient()
  const nav = useNavigate()
  const toast = useToast()
  const { data } = useQuery({ queryKey: ['space', space?.id], queryFn: () => api.space(space!.id), enabled: !!space })
  const owner = data?.role === 'owner'

  const reset = useMutation({
    mutationFn: () => api.resetInviteCode(space!.id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['space'] }); toast('New code made. The old one no longer works.', '🔒') },
  })
  const remove = useMutation({
    mutationFn: (userId: string) => api.removeMember(space!.id, userId),
    onSuccess: async (_d, userId) => {
      if (userId === user?.id) { setMe(await api.me()); toast(`You left ${space!.name}`, '👋'); nav('/') }
      else { qc.invalidateQueries({ queryKey: ['space'] }); qc.invalidateQueries({ queryKey: ['me'] }) }
    },
  })
  const confirmLeave = useConfirmTap(() => remove.mutate(user!.id))

  if (!space || !data) return null
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{data.emoji} {data.name}</h1>
      <p className="mt-1 mb-7 text-ink/55">{data.role === 'guest' ? 'Guest' : `${data.members.length} member${data.members.length === 1 ? '' : 's'}`} · invite-only</p>

      {owner ? (
        <section className="mb-8">
          <h2 className="text-sm font-extrabold">Invite to the space</h2>
          <p className="mt-0.5 mb-3 text-xs text-ink/60">Code <b className="font-mono tracking-wider">{data.inviteCode}</b>. Joining the space doesn't open any albums: each album's host decides who's in.</p>
          <ShareLink code={data.inviteCode!} title={data.name} onReset={() => reset.mutate()} />
        </section>
      ) : data.role === 'guest' ? (
        <p className="mb-8 rounded-2xl bg-white/70 p-4 text-sm text-ink/60 ring-1 ring-black/5">
          You're a guest here: you joined through an album or group link, so you only see the albums you were invited to.
        </p>
      ) : (
        <p className="mb-8 rounded-2xl bg-white/70 p-4 text-sm text-ink/60 ring-1 ring-black/5">
          Want to invite someone? Ask the space owner for the invite code. To bring someone into an album, ask that album's host.
        </p>
      )}

      {data.role !== 'guest' && <>
      <h2 className="mb-3 text-sm font-extrabold">Members</h2>
      <ul className="space-y-2">
        {data.members.map((m) => (
          <MemberRow key={m.id} m={m} canRemove={owner && m.role !== 'owner'} onRemove={() => remove.mutate(m.id)} />
        ))}
      </ul>
      </>}

      {!owner && (
        <button onClick={confirmLeave.onClick}
          className={`mt-8 w-full rounded-full py-3 text-sm font-bold transition ${confirmLeave.armed ? 'bg-coral text-white' : 'text-coral ring-1 ring-coral/30 hover:bg-coral/10'}`}>
          {confirmLeave.armed ? `Tap again to leave ${data.name}` : 'Leave space'}
        </button>
      )}
    </div>
  )
}
