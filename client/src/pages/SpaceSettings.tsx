import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Crown, RefreshCw, UserMinus } from 'lucide-react'
import { api, type Member } from '../lib/api'
import { useUser } from '../lib/user'
import { useToast } from '../components/Toast'
import { Avatar } from '../components/Avatar'
import { useConfirmTap } from '../lib/useConfirmTap'

function MemberRow({ m, canRemove, onRemove }: { m: Member; canRemove: boolean; onRemove: () => void }) {
  const confirm = useConfirmTap(onRemove)
  return (
    <li className="flex items-center gap-3 rounded-2xl bg-white/80 p-3 ring-1 ring-black/5">
      <Avatar name={m.name} color={m.color} src={m.avatar} size={36} />
      <div className="min-w-0 flex-1 leading-tight">
        <div className="flex items-center gap-1.5 truncate font-bold">{m.name}{m.role === 'owner' && <Crown className="size-3.5 text-[#e0a800]" />}</div>
        <div className="truncate text-xs text-ink/50">@{m.username}</div>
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
  const [copied, setCopied] = useState(false)
  const owner = data?.role === 'owner'

  const reset = useMutation({
    mutationFn: () => api.resetInviteCode(space!.id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['space'] }); toast('New code made. The old one no longer works.', '🔒') },
  })
  const confirmReset = useConfirmTap(() => reset.mutate())
  const remove = useMutation({
    mutationFn: (userId: string) => api.removeMember(space!.id, userId),
    onSuccess: async (_d, userId) => {
      if (userId === user?.id) { setMe(await api.me()); toast(`You left ${space!.name}`, '👋'); nav('/') }
      else { qc.invalidateQueries({ queryKey: ['space'] }); qc.invalidateQueries({ queryKey: ['me'] }) }
    },
  })
  const confirmLeave = useConfirmTap(() => remove.mutate(user!.id))

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`Join ${space!.name} on myphoto with invite code ${data!.inviteCode}`)
      setCopied(true); setTimeout(() => setCopied(false), 1800)
    } catch { toast('Copy didn’t work here. Read the code out instead.', '📋') }
  }

  if (!space || !data) return null
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{data.emoji} {data.name}</h1>
      <p className="mt-1 mb-7 text-ink/55">{data.members.length} member{data.members.length === 1 ? '' : 's'} · invite-only</p>

      {owner ? (
        <section className="mb-8 rounded-[28px] bg-gradient-to-br from-butter to-blush p-5 shadow-sm">
          <h2 className="text-sm font-extrabold">Invite code</h2>
          <p className="mt-0.5 text-xs text-ink/60">Only people with this code can join. Share it with members only.</p>
          <div className="mt-4 flex items-center gap-2">
            <code className="flex-1 select-all rounded-2xl bg-white/90 py-3 text-center font-mono text-3xl font-bold tracking-[0.3em]">{data.inviteCode}</code>
            <button onClick={copy} className="flex h-14 items-center gap-1.5 rounded-2xl bg-pink px-4 text-sm font-bold text-white shadow-lg shadow-pink/30 active:scale-95">
              <Copy className="size-4" /> {copied ? 'Copied!' : 'Copy'}
            </button>
          </div>
          <button onClick={confirmReset.onClick} disabled={reset.isPending}
            className={`mt-3 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${confirmReset.armed ? 'bg-ink text-white' : 'text-ink/60 hover:bg-white/60'}`}>
            <RefreshCw className="size-3.5" /> {confirmReset.armed ? 'Tap again: old code stops working' : 'Make a new code'}
          </button>
        </section>
      ) : (
        <p className="mb-8 rounded-2xl bg-white/70 p-4 text-sm text-ink/60 ring-1 ring-black/5">
          Want to invite someone? Ask the space owner for the invite code.
        </p>
      )}

      <h2 className="mb-3 text-sm font-extrabold">Members</h2>
      <ul className="space-y-2">
        {data.members.map((m) => (
          <MemberRow key={m.id} m={m} canRemove={owner && m.role !== 'owner'} onRemove={() => remove.mutate(m.id)} />
        ))}
      </ul>

      {!owner && (
        <button onClick={confirmLeave.onClick}
          className={`mt-8 w-full rounded-full py-3 text-sm font-bold transition ${confirmLeave.armed ? 'bg-coral text-white' : 'text-coral ring-1 ring-coral/30 hover:bg-coral/10'}`}>
          {confirmLeave.armed ? `Tap again to leave ${data.name}` : 'Leave space'}
        </button>
      )}
    </div>
  )
}
