import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Loader2, Mail, Smartphone } from 'lucide-react'
import logo from '../assets/logo.svg'
import { api, isPreview } from '../lib/api'
import { useUser } from '../lib/user'
import { getPendingJoin, setPendingJoin } from '../lib/links'

const input = 'w-full rounded-2xl border border-pink/20 bg-white px-4 py-3 outline-none transition focus:border-pink focus:ring-4 focus:ring-pink/10'

/** Log in or create an account. */
export function Welcome() {
  const { setMe } = useUser()
  const code = getPendingJoin()
  const { data: invite, isError: badInvite } = useQuery({ queryKey: ['invite', code], queryFn: () => api.invite(code!), enabled: !!code, retry: false })
  const [mode, setMode] = useState<'login' | 'signup'>(code ? 'signup' : 'login')
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [via, setVia] = useState<'email' | 'phone'>('email')
  const [contact, setContact] = useState('')
  const submit = useMutation({
    mutationFn: () => (mode === 'login'
      ? api.login(username, password)
      : api.signup(name, username, password, { [via]: contact })),
    onSuccess: (me) => setMe(me),
  })
  const ready = username.trim() && password && (mode === 'login' || (name.trim() && contact.trim()))

  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <div className="animate-fade-up w-full max-w-sm">
        <div className="text-center">
          <img src={logo} alt="" className="mx-auto mb-5 size-20 -rotate-6 drop-shadow-[0_10px_20px_color-mix(in_srgb,var(--color-pink)_35%,transparent)]" />
          <h1 className="text-4xl font-extrabold tracking-tight">myphoto</h1>
          <p className="mt-2 text-ink/60">Private photo spaces for your people 💛</p>
        </div>

        {invite && (
          <div className="animate-pop mt-6 rounded-[24px] bg-gradient-to-br from-butter to-blush p-4 text-center ring-1 ring-pink/20" id="invite-banner">
            <div className="text-3xl">{invite.emoji}</div>
            <p className="mt-1 text-sm font-semibold text-ink/65">{invite.hostName ?? 'Someone'} invited you to</p>
            <p className="text-xl font-extrabold leading-tight">{invite.name}</p>
            <p className="mt-1 text-xs font-semibold text-ink/55">
              {invite.kind === 'group' ? `${invite.albumCount} albums · ` : invite.kind === 'album' ? 'Album · ' : ''}{invite.spaceName}
            </p>
            <p className="mt-2 text-xs text-ink/60">Make an account (or log in) to see and add photos, right here in your browser. No app needed.</p>
          </div>
        )}
        {code && badInvite && (
          <div className="mt-6 rounded-[24px] bg-white/80 p-4 text-center text-sm ring-1 ring-coral/30">
            <p className="font-bold">That invite link doesn't work anymore.</p>
            <p className="mt-1 text-ink/55">Ask the host for a new one.</p>
            <button onClick={() => { setPendingJoin(null); location.reload() }} className="mt-2 text-xs font-bold text-pink">Dismiss</button>
          </div>
        )}

        <div className="mt-8 rounded-[28px] bg-white/85 p-5 shadow-[0_10px_40px_-12px_color-mix(in_srgb,var(--color-pink)_35%,transparent)] ring-1 ring-pink/10">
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
            <input id="username" value={username} onChange={(e) => setUsername(e.target.value)}
              placeholder={mode === 'login' ? 'Username, email or phone' : 'Username'}
              autoComplete="username" autoCapitalize="none" spellCheck={false} className={input} />
            {mode === 'signup' && (
              <div className="rounded-2xl bg-butter/50 p-2">
                <div className="mb-2 flex items-center justify-between gap-2 px-1">
                  <span className="text-xs font-bold text-ink/70">Link your account to</span>
                  <div className="flex rounded-full bg-white p-0.5 ring-1 ring-black/5">
                    {(['email', 'phone'] as const).map((v) => (
                      <button key={v} type="button" onClick={() => { setVia(v); setContact('') }}
                        className={`flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold transition ${via === v ? 'bg-pink text-white' : 'text-ink/55'}`}>
                        {v === 'email' ? <Mail className="size-3.5" /> : <Smartphone className="size-3.5" />}
                        {v === 'email' ? 'Email' : 'Phone'}
                      </button>
                    ))}
                  </div>
                </div>
                <input id="contact" value={contact} onChange={(e) => setContact(e.target.value)}
                  type={via === 'email' ? 'email' : 'tel'} inputMode={via === 'email' ? 'email' : 'tel'}
                  autoComplete={via === 'email' ? 'email' : 'tel'} autoCapitalize="none" spellCheck={false}
                  placeholder={via === 'email' ? 'you@example.com' : '(555) 555-0123'} className={input} />
                <p className="mt-1.5 px-1 text-[11px] font-semibold text-ink/50">Required. It's how you'll get back into your account.</p>
              </div>
            )}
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
            Preview: data stays in this browser. Demo login: <b>maya</b> or <b>maya@example.com</b> / <b>password123</b>
          </p>
        )}
      </div>
    </div>
  )
}
