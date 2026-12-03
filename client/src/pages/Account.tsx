import { useRef, useState, type ReactNode } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Cake, Camera, Check, Loader2, LogOut, Mail, ShieldCheck, Smartphone, UserRound } from 'lucide-react'
import logo from '../assets/logo.svg'
import { api, THEMES, type Me, type Theme } from '../lib/api'
import { daysInMonth, formatBirthday, isBirthdayToday, MONTHS, toMMDD } from '../lib/birthdays'
import { squareJpeg } from '../lib/image'
import { THEME_INFO } from '../lib/themes'
import { useConfirmTap } from '../lib/useConfirmTap'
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
        <div className="rounded-[28px] bg-white/85 p-5 shadow-[0_10px_40px_-12px_color-mix(in_srgb,var(--color-pink)_35%,transparent)] ring-1 ring-pink/10">
          <ContactForm required />
        </div>
        <button onClick={logout} className="mx-auto mt-6 flex items-center gap-1.5 text-sm font-semibold text-ink/45 hover:text-ink">
          <LogOut className="size-4" /> Log out
        </button>
      </div>
    </div>
  )
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-[28px] bg-white/85 p-5 ring-1 ring-pink/10">
      <h2 className="text-sm font-extrabold">{title}</h2>
      {hint && <p className="mt-0.5 text-xs text-ink/55">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

function ProfilePicture() {
  const { user, updateMe } = useUser()
  const toast = useToast()
  const file = useRef<HTMLInputElement>(null)
  const upload = useMutation({
    mutationFn: async (f: File) => api.uploadAvatar(await squareJpeg(f)),
    onSuccess: (me) => { updateMe(me); toast('Looking cute!', '📸') },
    onError: (e) => toast(e.message, '😵'),
  })
  const remove = useMutation({ mutationFn: api.removeAvatar, onSuccess: (me) => { updateMe(me); toast('Photo removed', '👋') } })
  const confirmRemove = useConfirmTap(() => remove.mutate())
  if (!user) return null
  const busy = upload.isPending || remove.isPending
  return (
    <div className="flex flex-col items-center text-center">
      <button type="button" onClick={() => file.current?.click()} disabled={busy} aria-label="Change profile picture"
        className="group relative rounded-full ring-4 ring-white shadow-[0_10px_30px_-10px_color-mix(in_srgb,var(--color-pink)_60%,transparent)] transition active:scale-95">
        <Avatar name={user.name} color={user.color} src={user.avatar} size={104} />
        <span className="absolute -right-1 bottom-0 flex size-9 items-center justify-center rounded-full bg-pink text-white ring-4 ring-paper transition group-hover:scale-110">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />}
        </span>
      </button>
      <input ref={file} id="avatar-input" type="file" accept="image/*" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload.mutate(f) }} />
      <h1 className="mt-4 max-w-full truncate text-3xl font-extrabold tracking-tight">{user.name}</h1>
      <p className="max-w-full truncate text-ink/55">@{user.username}</p>
      {user.avatar && (
        <button type="button" onClick={confirmRemove.onClick} disabled={busy}
          className={`mt-2 text-xs font-bold transition ${confirmRemove.armed ? 'text-coral' : 'text-ink/45 hover:text-ink'}`}>
          {confirmRemove.armed ? 'Tap again to remove photo' : 'Remove photo'}
        </button>
      )}
    </div>
  )
}

function NameForm() {
  const { user, updateMe } = useUser()
  const toast = useToast()
  const [name, setName] = useState(user?.name ?? '')
  const save = useMutation({
    mutationFn: () => api.updateProfile({ name: name.trim() }),
    onSuccess: (me) => { updateMe(me); setName(me.user.name); toast('Name updated', '✨') },
  })
  const ready = name.trim() && name.trim() !== user?.name
  return (
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (ready) save.mutate() }}>
      <div className="flex gap-2">
      <label className="relative block flex-1">
        <UserRound className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-pink" />
        <input id="display-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Your name" className={input} />
      </label>
      <button disabled={!ready || save.isPending}
        className="rounded-full bg-pink px-5 font-extrabold text-white shadow-lg shadow-pink/30 transition active:scale-95 disabled:opacity-40">
        {save.isPending ? <Loader2 className="size-4 animate-spin" /> : 'Save'}
      </button>
      </div>
      {save.error && <p className="px-1 text-sm font-semibold text-coral">{save.error.message}</p>}
    </form>
  )
}

const select = 'w-full appearance-none rounded-2xl border border-pink/20 bg-white px-4 py-3 font-semibold outline-none transition focus:border-pink focus:ring-4 focus:ring-pink/10'

function BirthdayForm() {
  const { user, updateMe } = useUser()
  const toast = useToast()
  const [m0, d0] = user?.birthday?.split('-').map(Number) ?? [0, 0]
  const [month, setMonth] = useState(m0)
  const [day, setDay] = useState(d0)
  const save = useMutation({
    mutationFn: (birthday: string | null) => api.updateProfile({ birthday }),
    onSuccess: (me) => {
      updateMe(me)
      if (me.user.birthday) toast(isBirthdayToday(me.user.birthday) ? 'Happy birthday!!' : `Saved: ${formatBirthday(me.user.birthday)}`, '🎂')
      else { setMonth(0); setDay(0); toast('Birthday removed', '👋') }
    },
  })
  const value = month && day ? toMMDD(month, day) : null
  const ready = value && value !== user?.birthday
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (ready) save.mutate(value) }}>
      <div className="grid grid-cols-[3fr_2fr] gap-2">
        <select id="birthday-month" aria-label="Birthday month" value={month} className={select}
          onChange={(e) => { const m = Number(e.target.value); setMonth(m); if (day > daysInMonth(m)) setDay(daysInMonth(m)) }}>
          <option value={0} disabled>Month</option>
          {MONTHS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
        </select>
        <select id="birthday-day" aria-label="Birthday day" value={day} className={select} onChange={(e) => setDay(Number(e.target.value))}>
          <option value={0} disabled>Day</option>
          {Array.from({ length: month ? daysInMonth(month) : 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
        </select>
      </div>
      {save.error && <p className="px-1 text-sm font-semibold text-coral">{save.error.message}</p>}
      <div className="flex gap-2">
        <button disabled={!ready || save.isPending}
          className="flex flex-1 items-center justify-center gap-2 rounded-full bg-pink py-3 font-extrabold text-white shadow-lg shadow-pink/30 transition active:scale-[0.98] disabled:opacity-40">
          {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Cake className="size-4" />} Save birthday
        </button>
        {user?.birthday && (
          <button type="button" onClick={() => save.mutate(null)} disabled={save.isPending}
            className="rounded-full px-4 text-sm font-bold text-ink/55 ring-1 ring-black/10 hover:bg-white">Clear</button>
        )}
      </div>
    </form>
  )
}

function ThemePicker() {
  const { user, updateMe } = useUser()
  const qc = useQueryClient()
  const pick = useMutation({
    mutationFn: (theme: Theme) => api.updateProfile({ theme }),
    // switch instantly; roll back if the save fails
    onMutate: (theme) => {
      const prev = qc.getQueryData<Me>(['me'])
      if (prev) qc.setQueryData<Me>(['me'], { ...prev, user: { ...prev.user, theme } })
      return prev
    },
    onSuccess: (me) => updateMe(me),
    onError: (_e, _t, prev) => prev && qc.setQueryData(['me'], prev),
  })
  return (
    <div className="grid grid-cols-3 gap-2.5">
      {THEMES.map((t) => {
        const { label, emoji, swatch } = THEME_INFO[t]
        const on = user?.theme === t
        return (
          <button key={t} type="button" onClick={() => !on && pick.mutate(t)} aria-pressed={on} data-theme-option={t}
            className={`relative rounded-[20px] p-2 text-center transition active:scale-95 ${on ? 'bg-white ring-2 ring-pink shadow-md' : 'ring-1 ring-black/5 hover:bg-white'}`}>
            <span className="flex h-12 overflow-hidden rounded-[14px]" style={{ background: swatch[0] }}>
              <span className="m-auto flex -space-x-2">
                {swatch.map((c, i) => <span key={i} className="size-6 rounded-full ring-2 ring-white" style={{ background: c }} />)}
              </span>
            </span>
            <span className="mt-1.5 block text-xs font-bold">{emoji} {label}</span>
            {on && <Check className="absolute right-1.5 top-1.5 size-4 rounded-full bg-pink p-0.5 text-white" strokeWidth={3} />}
          </button>
        )
      })}
    </div>
  )
}

export function Account() {
  const { user, logout } = useUser()
  if (!user) return null
  return (
    <div className="mx-auto max-w-md space-y-4">
      <div className="mb-6"><ProfilePicture /></div>

      <Section title="Theme" hint="Make it yours. Only you see your theme.">
        <ThemePicker />
      </Section>

      <Section title="Birthday 🎂" hint="Your spaces get a heads-up on the day so they can send you wishes. No year needed.">
        <BirthdayForm />
      </Section>

      <Section title="Display name" hint="What everyone in your spaces sees.">
        <NameForm />
      </Section>

      <Section title="Linked email & phone" hint="Use either one to log in, along with your username.">
        <ContactForm />
      </Section>

      <button onClick={logout}
        className="mt-2 flex w-full items-center justify-center gap-2 rounded-full py-3 text-sm font-bold text-ink/60 ring-1 ring-black/10 hover:bg-white">
        <LogOut className="size-4" /> Log out
      </button>
    </div>
  )
}
