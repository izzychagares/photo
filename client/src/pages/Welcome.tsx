import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import logo from '../assets/logo.svg'
import { api, isPreview } from '../lib/api'
import { useUser } from '../lib/user'

const input = 'w-full rounded-2xl border border-pink/20 bg-white px-4 py-3 outline-none transition focus:border-pink focus:ring-4 focus:ring-pink/10'

/** Log in or create an account. */
export function Welcome() {
  const { setMe } = useUser()
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const submit = useMutation({
    mutationFn: () => (mode === 'login' ? api.login(username, password) : api.signup(name, username, password)),
    onSuccess: (me) => setMe(me),
  })
  const ready = username.trim() && password && (mode === 'login' || name.trim())

  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <div className="animate-fade-up w-full max-w-sm">
        <div className="text-center">
          <img src={logo} alt="" className="mx-auto mb-5 size-20 -rotate-6 drop-shadow-[0_10px_20px_rgba(255,79,154,0.35)]" />
          <h1 className="text-4xl font-extrabold tracking-tight">myphoto</h1>
          <p className="mt-2 text-ink/60">Private photo spaces for your people 💛</p>
        </div>

        <div className="mt-8 rounded-[28px] bg-white/85 p-5 shadow-[0_10px_40px_-12px_rgba(255,79,154,0.35)] ring-1 ring-pink/10">
          <div className="mb-5 flex rounded-full bg-blush/50 p-1">
            {(['login', 'signup'] as const).map((m) => (
              <button key={m} type="button" onClick={() => { setMode(m); submit.reset() }}
                className={`flex-1 rounded-full py-2 text-sm font-bold transition ${mode === m ? 'bg-white text-ink shadow' : 'text-ink/55'}`}>
                {m === 'login' ? 'Log in' : 'Sign up'}
              </button>
            ))}
          </div>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (ready) submit.mutate() }}>
            {mode === 'signup' && (
              <input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" className={input} />
            )}
            <input id="username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username"
              autoComplete="username" autoCapitalize="none" spellCheck={false} className={input} />
            <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'signup' ? 'Password (8+ characters)' : 'Password'}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} className={input} />
            {submit.error && <p className="px-1 text-sm font-semibold text-coral">{submit.error.message}</p>}
            <button disabled={!ready || submit.isPending}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-pink py-3.5 font-extrabold text-white shadow-lg shadow-pink/30 transition active:scale-[0.98] disabled:opacity-40">
              {submit.isPending && <Loader2 className="size-4 animate-spin" />}
              {mode === 'login' ? 'Log in' : 'Create account'}
            </button>
          </form>
        </div>
        {isPreview && (
          <p className="mt-4 text-center text-xs font-semibold text-ink/50">
            Preview: data stays in this browser. Demo login: <b>maya</b> / <b>password123</b>
          </p>
        )}
      </div>
    </div>
  )
}
