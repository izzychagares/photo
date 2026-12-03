import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Cake, Check, Gift } from 'lucide-react'
import { api, type Birthday, type User } from '../lib/api'
import { daysUntil, formatBirthday, isBirthdayToday, whenLabel } from '../lib/birthdays'
import { useUser } from '../lib/user'
import { Avatar } from './Avatar'
import { useToast } from './Toast'

export function useBirthdays() {
  const { space } = useUser()
  return useQuery({ queryKey: ['birthdays', space?.id], queryFn: api.birthdays, enabled: !!space, staleTime: 5 * 60_000 })
}
const firstName = (name: string) => name.split(' ')[0]

function Confetti() {
  const bits = ['🎉', '🎂', '💖', '✨', '🎈', '💌', '🥳', '🌸']
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
      {Array.from({ length: 14 }, (_, i) => {
        const angle = (i / 14) * Math.PI * 2
        return (
          <span key={i} className="animate-confetti absolute text-xl"
            style={{ '--dx': `${Math.cos(angle) * 110}px`, '--dy': `${Math.sin(angle) * 70 - 20}px`, '--rot': `${(i % 2 ? 1 : -1) * 160}deg`, animationDelay: `${(i % 4) * 40}ms` } as React.CSSProperties}>
            {bits[i % bits.length]}
          </span>
        )
      })}
    </span>
  )
}

function Wishers({ people, label }: { people: User[]; label: string }) {
  if (people.length === 0) return null
  return (
    <div className="mt-3 flex items-center gap-2">
      <div className="flex -space-x-2">
        {people.slice(0, 5).map((w) => <Avatar key={w.id} name={w.name} color={w.color} src={w.avatar} size={26} ring />)}
      </div>
      <span className="text-xs font-semibold text-ink/60">{label}</span>
    </div>
  )
}

function wishLine(wishers: User[]) {
  const names = wishers.map((w) => firstName(w.name))
  if (names.length === 1) return `${names[0]} sent wishes`
  if (names.length === 2) return `${names[0]} and ${names[1]} sent wishes`
  return `${names[0]}, ${names[1]} and ${names.length - 2} more sent wishes`
}

function BirthdayCard({ b, mine }: { b: Birthday; mine: boolean }) {
  const qc = useQueryClient()
  const toast = useToast()
  const { user, space } = useUser()
  const [party, setParty] = useState(0)
  const wish = useMutation({
    mutationFn: () => api.wishBirthday(b.id),
    onMutate: () => {
      setParty((n) => n + 1)
      qc.setQueryData<Birthday[]>(['birthdays', space?.id], (list) => list?.map((x) =>
        x.id === b.id ? { ...x, wishedByMe: true, wishers: [...x.wishers, { id: user!.id, name: user!.name, color: user!.color, avatar: user!.avatar }] } : x))
    },
    onSuccess: () => toast(`Wishes sent to ${firstName(b.name)}`, '💌'),
    onError: (e) => { toast(e.message, '😵'); qc.invalidateQueries({ queryKey: ['birthdays'] }) },
  })

  return (
    <div className="animate-fade-up relative overflow-hidden rounded-[28px] bg-gradient-to-br from-sun via-butter to-blush p-4 ring-1 ring-pink/15 shadow-[0_10px_30px_-14px_color-mix(in_srgb,var(--color-pink)_55%,transparent)]">
      <span aria-hidden className="absolute -right-3 -top-4 rotate-12 text-7xl opacity-25">🎂</span>
      <div className="relative flex items-center gap-3">
        <span className="relative">
          <Avatar name={b.name} color={b.color} src={b.avatar} size={52} ring />
          <span className="animate-wiggle absolute -right-2 -top-3 text-2xl">🥳</span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="whitespace-nowrap text-[11px] font-extrabold uppercase tracking-wider text-pink">Birthday today</p>
          <p className="text-[17px] font-extrabold leading-snug [overflow-wrap:anywhere]">
            {mine ? `Happy birthday, ${firstName(b.name)}!` : `It's ${firstName(b.name)}'s birthday!`}
          </p>
        </div>
        {!mine && (
          <span className="relative">
            {party > 0 && <Confetti key={party} />}
            <button onClick={() => !b.wishedByMe && wish.mutate()} disabled={b.wishedByMe}
              className={`relative flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2.5 text-sm font-extrabold transition active:scale-95 ${b.wishedByMe ? 'bg-white/80 text-pink' : 'bg-pink text-white shadow-lg shadow-pink/30'}`}>
              {b.wishedByMe ? <><Check className="size-4" strokeWidth={3} /> Sent</> : <><Gift className="size-4" /> Send wishes</>}
            </button>
          </span>
        )}
      </div>
      {mine
        ? b.wishers.length > 0
          ? <Wishers people={b.wishers} label={`${wishLine(b.wishers)} 💖`} />
          : <p className="relative mt-3 text-xs font-semibold text-ink/60">Your space can see it's your day. Wishes will show up here 💌</p>
        : <Wishers people={b.wishers} label={wishLine(b.wishers)} />}
    </div>
  )
}

/** Top-of-feed celebration for anyone in the space whose birthday is today. */
export function BirthdayBanner() {
  const { user } = useUser()
  const { data = [] } = useBirthdays()
  const today = data.filter((b) => isBirthdayToday(b.birthday))
    .sort((a, b) => Number(b.id === user?.id) - Number(a.id === user?.id)) // yours first
  if (today.length === 0) return null
  return <div className="mb-5 space-y-3">{today.map((b) => <BirthdayCard key={b.id} b={b} mine={b.id === user?.id} />)}</div>
}

/** People page: who's celebrating soon, plus a nudge to add your own. */
export function UpcomingBirthdays() {
  const { user } = useUser()
  const { data = [] } = useBirthdays()
  const soon = data.map((b) => ({ ...b, days: daysUntil(b.birthday) })).filter((b) => b.days <= 45).sort((a, b) => a.days - b.days)
  return (
    <section className="mb-10">
      <h2 className="mb-3 flex items-center gap-2 text-lg font-extrabold"><Cake className="size-5 text-pink" /> Birthdays coming up</h2>
      <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2">
        {soon.map((b, i) => (
          <div key={b.id} style={{ animationDelay: `${i * 40}ms` }}
            className={`animate-fade-up flex w-36 shrink-0 snap-start flex-col items-center rounded-[24px] p-3 text-center ring-1 ${b.days === 0 ? 'bg-gradient-to-b from-sun to-blush ring-pink/30' : 'bg-white/85 ring-pink/10'}`}>
            <Avatar name={b.name} color={b.color} src={b.avatar} size={48} />
            <div className="mt-2 w-full truncate text-sm font-bold">{b.id === user?.id ? 'You' : b.name}</div>
            <div className="text-xs text-ink/55">{formatBirthday(b.birthday)}</div>
            <div className={`mt-1 rounded-full px-2 py-0.5 text-[11px] font-extrabold ${b.days === 0 ? 'bg-pink text-white' : 'bg-butter text-ink/70'}`}>
              {b.days === 0 ? '🎉 today' : whenLabel(b.days)}
            </div>
          </div>
        ))}
        {!user?.birthday && (
          <Link to="/account" className="flex w-36 shrink-0 snap-start flex-col items-center justify-center rounded-[24px] border-2 border-dashed border-pink/30 p-3 text-center text-sm font-bold text-pink hover:bg-white/60">
            <span className="text-2xl">🎂</span>Add your birthday
          </Link>
        )}
        {soon.length === 0 && user?.birthday && (
          <p className="py-4 text-sm text-ink/50">No birthdays in the next few weeks.</p>
        )}
      </div>
    </section>
  )
}
