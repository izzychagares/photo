import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Check, Loader2, LogOut, Mail, ShieldCheck, Smartphone } from 'lucide-react'
import logo from '../assets/logo.svg'
import { api } from '../lib/api'
import { formatPhone } from '../lib/contact'
import { useUser } from '../lib/user'
import { Avatar } from '../components/Avatar'
import { useToast } from '../components/Toast'

const input = 'w-full rounded-2xl border border-pink/20 bg-white py-3 pl-11 pr-4 outline-none transition focus:border-pink focus:ring-4 focus:ring-pink/10'

/** Edit the linked email/phone. With `required`, it's the gate for accounts that have neither. */
function ContactForm({ required = false }: { required?: boolean }) {
  const { user, setMe } = useUser()
  const toast = useToast()
  const [email, setEmail] = useState(user?.email ?? '')
  const [phone, setPhone] = useState(user?.phone ? formatPhone(user.phone) : '')
  const [password, setPassword] = useState('')
  const save = useMutation({
    mutationFn: () => api.updateContact(password, { email: email.trim(), phone: phone.trim() }),
    onSuccess: (me) => {
      setMe(me); setPassword('')
      setEmail(me.user.email ?? ''); setPhone(me.user.phone ? formatPhone(me.user.phone) : '')
      toast(required ? "You're all set" : 'Contact info saved', '✅') },
  })
  const changed = email.trim() !== (user?.email ?? '') || phone.trim() !== (user?.phone ? formatPhone(user.phone) : '')
  const ready = (email.trim() || phone.trim()) && password && (changed || required)

  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (ready) save.mutate() }}>
      <label className="relative block">
        <Mail className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-pink" />
        <input id="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
          value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className={input} />
      </label>
      <label className="relative block">
        <Smartphone className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-pink" />
        <input id="phone" type="tel" inputMode="tel" autoComplete="tel"
          value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone number" className={input} />
      </label>
      <p className="px-1 text-xs text-ink/55">You need at least one. Outside the US? Start your number with + and the country code.</p>
      <label className="relative block">
        <ShieldCheck className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-ink/40" />
        <input id="confirm-password" type="password" autoComplete="current-password" value={password}
          onChange={(e) => setPassword(e.target.value)} placeholder="Your password, to confirm" className={input} />
      </label>
      {save.error && <p className="px-1 text-sm font-semibold text-coral">{save.error.message}</p>}
      <button disabled={!ready || save.isPending}
        className="flex w-full items-center justify-center gap-2 rounded-full bg-pink py-3.5 font-extrabold text-white shadow-lg shadow-pink/30 transition active:scale-[0.98] disabled:opacity-40">
        {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" strokeWidth={3} />}
        {required ? 'Continue' : 'Save'}
      </button>
    </form>
  )
}

/** Full-screen step for older accounts with no email or phone linked. */
export function AddContact() {
  const { user, logout } = useUser()
  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <div className="animate-fade-up w-full max-w-sm">
        <div className="mb-6 text-center">
          <img src={logo} alt="" className="mx-auto mb-4 size-16 -rotate-6" />
          <h1 className="text-3xl font-extrabold tracking-tight">One quick thing, {user?.name}</h1>
          <p className="mt-2 text-ink/60">Link an email or phone number to your account so you can always get back in.</p>
        </div>
        <div className="rounded-[28px] bg-white/85 p-5 shadow-[0_10px_40px_-12px_rgba(255,79,154,0.35)] ring-1 ring-pink/10">
          <ContactForm required />
        </div>
        <button onClick={logout} className="mx-auto mt-6 flex items-center gap-1.5 text-sm font-semibold text-ink/45 hover:text-ink">
          <LogOut className="size-4" /> Log out
        </button>
      </div>
    </div>
  )
}

export function Account() {
  const { user, logout } = useUser()
  if (!user) return null
  return (
    <div className="mx-auto max-w-md">
      <div className="mb-8 flex items-center gap-4">
        <Avatar name={user.name} color={user.color} size={64} />
        <div className="min-w-0">
          <h1 className="truncate text-3xl font-extrabold tracking-tight">{user.name}</h1>
          <p className="truncate text-ink/55">@{user.username}</p>
        </div>
      </div>

      <section className="rounded-[28px] bg-white/85 p-5 ring-1 ring-pink/10">
        <h2 className="text-sm font-extrabold">Linked email & phone</h2>
        <p className="mt-0.5 mb-4 text-xs text-ink/55">Use either one to log in, along with your username.</p>
        <ContactForm />
      </section>

      <button onClick={logout}
        className="mt-6 flex w-full items-center justify-center gap-2 rounded-full py-3 text-sm font-bold text-ink/60 ring-1 ring-black/10 hover:bg-white">
        <LogOut className="size-4" /> Log out
      </button>
    </div>
  )
}
