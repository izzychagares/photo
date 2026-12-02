import logo from '../assets/logo.svg'
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowRight } from 'lucide-react'
import { api, isPreview } from '../lib/api'
import { useUser } from '../lib/user'
import { Avatar } from '../components/Avatar'

/** Lightweight profile picker — stands in for real auth while we're local-only. */
export function Welcome() {
  const { users, setUserId } = useUser()
  const [name, setName] = useState('')
  const qc = useQueryClient()
  const create = useMutation({
    mutationFn: api.createUser,
    onSuccess: async (u) => { await qc.invalidateQueries({ queryKey: ['users'] }); setUserId(u.id) },
  })
  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <div className="animate-fade-up w-full max-w-sm text-center">
        <img src={logo} alt="" className="mx-auto mb-6 size-20 rotate-[-6deg] drop-shadow-[0_10px_20px_rgba(255,79,154,0.35)]" />
        <h1 className="text-4xl font-extrabold tracking-tight">myphoto</h1>
        <p className="mt-2 text-black/55">Every pic from every friend, all in one place 💛</p>
        {isPreview && (
          <p className="mx-auto mt-4 w-fit rounded-full bg-sun/50 px-3 py-1 text-xs font-semibold">
            Preview · photos stay in this browser
          </p>
        )}

        {users.length > 0 && (
          <div className="mt-10">
            <p className="mb-3 text-xs font-bold uppercase tracking-wider text-black/40">Continue as</p>
            <div className="flex flex-wrap justify-center gap-3">
              {users.map((u) => (
                <button key={u.id} onClick={() => setUserId(u.id)}
                  className="flex flex-col items-center gap-1 rounded-2xl p-2 transition hover:-translate-y-0.5 hover:bg-white/70">
                  <Avatar name={u.name} color={u.color} size={48} />
                  <span className="text-xs font-semibold">{u.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <form className="mt-10 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) create.mutate(name.trim()) }}>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name"
            className="min-w-0 flex-1 rounded-full border border-black/10 bg-white px-5 py-3 outline-none focus:border-pink" />
          <button disabled={!name.trim() || create.isPending}
            className="rounded-full bg-pink px-5 text-white shadow-lg shadow-pink/30 transition active:scale-95 disabled:opacity-30">
            <ArrowRight className="size-5" />
          </button>
        </form>
      </div>
    </div>
  )
}
