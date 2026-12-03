import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { KeyRound, Loader2, LogOut, Sparkles } from 'lucide-react'
import logo from '../assets/logo.svg'
import { api, isPreview } from '../lib/api'
import { useUser } from '../lib/user'
import { useToast } from '../components/Toast'

const EMOJIS = ['💗', '🎀', '✨', '🌸', '🦋', '🌊', '🏡', '🎓', '⚽', '🎶']

/** Join a space with an invite code, or start a new one. Shown on its own when you're in no spaces yet. */
export function JoinSpace({ standalone = false }: { standalone?: boolean }) {
  const { user, setMe, logout } = useUser()
  const nav = useNavigate()
  const toast = useToast()
  const [code, setCode] = useState('')
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [emoji, setEmoji] = useState(EMOJIS[0])

  const enter = async (space: { id: string; name: string; emoji: string }, msg: string) => {
    setMe(await api.me(), space.id)
    toast(msg, space.emoji)
    nav('/')
  }
  const join = useMutation({
    mutationFn: () => api.join(code),
    onSuccess: async (r) => {
      setMe(await api.me(), r.spaceId)
      toast(r.albumId ? "You're in! Here's the album" : r.groupId ? "You're in! Here's the group" : `You're in! Welcome to ${r.space.name}`, r.space.emoji)
      nav(r.albumId ? `/albums/${r.albumId}` : r.groupId ? `/groups/${r.groupId}` : '/')
    },
  })
  const create = useMutation({
    mutationFn: () => api.createSpace(name.trim(), emoji),
    onSuccess: (s) => enter(s, `${s.name} is ready. Share your invite code!`),
  })

  return (
    <div className={standalone ? 'flex min-h-dvh items-center justify-center p-4' : 'mx-auto max-w-md'}>
      <div className="animate-fade-up w-full max-w-md">
        {standalone && (
          <div className="mb-8 text-center">
            <img src={logo} alt="" className="mx-auto mb-4 size-16 -rotate-6" />
            <h1 className="text-3xl font-extrabold tracking-tight">Hey {user?.name} 👋</h1>
            <p className="mt-2 text-ink/60">Everything on myphoto is invite-only. Got a code or a link?</p>
          </div>
        )}
        {!standalone && <h1 className="mb-6 text-3xl font-extrabold tracking-tight sm:text-4xl">Join with a code</h1>}

        <form className="rounded-[28px] bg-white/85 p-5 shadow-[0_10px_40px_-12px_color-mix(in_srgb,var(--color-pink)_35%,transparent)] ring-1 ring-pink/10"
          onSubmit={(e) => { e.preventDefault(); if (code.trim()) join.mutate() }}>
          <label htmlFor="invite-code" className="mb-2 flex items-center gap-2 text-sm font-extrabold"><KeyRound className="size-4 text-pink" /> Invite code</label>
          <p className="-mt-1 mb-2 text-xs text-ink/55">Works for a space, an album or a group. Got a link instead? Just open it.</p>
          <input id="invite-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12))}
            placeholder="ABC123" autoCapitalize="characters" autoComplete="off" spellCheck={false}
            className="w-full rounded-2xl border border-pink/20 bg-butter/40 px-4 py-4 text-center font-mono text-2xl font-bold tracking-[0.35em] outline-none placeholder:text-ink/20 focus:border-pink focus:ring-4 focus:ring-pink/10" />
          {join.error && <p className="mt-2 text-sm font-semibold text-coral">{join.error.message}</p>}
          <button disabled={!code.trim() || join.isPending}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-pink py-3.5 font-extrabold text-white shadow-lg shadow-pink/30 transition active:scale-[0.98] disabled:opacity-40">
            {join.isPending && <Loader2 className="size-4 animate-spin" />} Join
          </button>
          {isPreview && <p className="mt-3 text-center text-xs font-semibold text-ink/45">Preview: try <b>SISTER</b>, <b>LISBON</b> or the group code <b>SPRING26</b></p>}
        </form>

        <div className="my-5 flex items-center gap-3 text-xs font-bold text-ink/35"><span className="h-px flex-1 bg-ink/10" /> or <span className="h-px flex-1 bg-ink/10" /></div>

        {!creating ? (
          <button onClick={() => setCreating(true)}
            className="flex w-full items-center justify-center gap-2 rounded-full border-2 border-dashed border-pink/35 py-3.5 font-extrabold text-pink transition hover:border-pink">
            <Sparkles className="size-4" /> Start a new space
          </button>
        ) : (
          <form className="animate-pop rounded-[28px] bg-white/85 p-5 ring-1 ring-pink/10" onSubmit={(e) => { e.preventDefault(); if (name.trim()) create.mutate() }}>
            <label htmlFor="space-name" className="mb-2 block text-sm font-extrabold">Name your space</label>
            <input id="space-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. our sorority, the group chat"
              className="w-full rounded-2xl border border-pink/20 bg-white px-4 py-3 outline-none focus:border-pink" />
            <div className="mt-3 grid grid-cols-5 gap-2">
              {EMOJIS.map((e) => (
                <button type="button" key={e} onClick={() => setEmoji(e)}
                  className={`aspect-square rounded-xl text-2xl transition ${emoji === e ? 'scale-110 bg-blush' : 'hover:bg-blush/50'}`}>{e}</button>
              ))}
            </div>
            {create.error && <p className="mt-2 text-sm font-semibold text-coral">{create.error.message}</p>}
            <button disabled={!name.trim() || create.isPending}
              className="mt-4 w-full rounded-full bg-ink py-3.5 font-extrabold text-white transition active:scale-[0.98] disabled:opacity-40">
              Create {emoji} {name.trim() || 'space'}
            </button>
            <p className="mt-2 text-center text-xs text-ink/50">You'll be the owner and get an invite code to share.</p>
          </form>
        )}

        {standalone && (
          <button onClick={logout} className="mx-auto mt-8 flex items-center gap-1.5 text-sm font-semibold text-ink/45 hover:text-ink">
            <LogOut className="size-4" /> Log out
          </button>
        )}
      </div>
    </div>
  )
}
