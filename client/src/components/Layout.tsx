import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, Link, useNavigate } from 'react-router-dom'
import { Check, ChevronDown, Home, Images, KeyRound, Plus, Settings, Trophy, Users, LogOut } from 'lucide-react'
import logo from '../assets/logo.svg'
import { useUser } from '../lib/user'
import { Avatar } from './Avatar'
import { useBirthdays } from './Birthdays'
import { isBirthdayToday } from '../lib/birthdays'

const left = [
  { to: '/', label: 'Feed', icon: Home, end: true },
  { to: '/albums', label: 'Albums', icon: Images },
]
const right = [
  { to: '/people', label: 'People', icon: Users },
  { to: '/leaderboard', label: 'Leaders', icon: Trophy },
]

/** Header pill showing the current space; opens a menu to switch, join or manage spaces. */
function SpaceSwitcher() {
  const { spaces, space, switchSpace } = useUser()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const nav = useNavigate()
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => ref.current?.contains(e.target as Node) || setOpen(false)
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [open])
  const go = (to: string) => { setOpen(false); nav(to) }
  const item = 'flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm font-bold hover:bg-blush/60'

  return (
    <div ref={ref} className="relative min-w-0">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="flex max-w-full items-center gap-2 rounded-full bg-white/85 py-1.5 pl-2 pr-3 font-extrabold shadow-sm ring-1 ring-pink/15 transition hover:ring-pink/40">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-blush text-lg">{space?.emoji}</span>
        <span className="truncate">{space?.name}</span>
        <ChevronDown className={`size-4 shrink-0 text-ink/50 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="animate-pop absolute left-0 top-full z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] origin-top-left rounded-[24px] bg-white p-2 shadow-2xl ring-1 ring-black/5">
          <p className="px-3 pb-1 pt-2 text-xs font-bold text-ink/40">Your spaces</p>
          {spaces.map((s) => (
            <button key={s.id} onClick={() => { switchSpace(s.id); go('/') }} className={item}>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-butter text-lg">{s.emoji}</span>
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate">{s.name}</span>
                <span className="block text-xs font-semibold text-ink/45">{s.memberCount} member{s.memberCount === 1 ? '' : 's'}{s.role === 'owner' ? ' · owner' : ''}</span>
              </span>
              {s.id === space?.id && <Check className="size-4 text-pink" strokeWidth={3} />}
            </button>
          ))}
          <div className="my-1 h-px bg-ink/5" />
          <button onClick={() => go('/space')} className={item}><Settings className="size-4 text-pink" /> Members & invite code</button>
          <button onClick={() => go('/join')} className={item}><KeyRound className="size-4 text-pink" /> Join or start a space</button>
        </div>
      )}
    </div>
  )
}

function Tab({ to, label, icon: Icon, end, dot }: (typeof left)[number] & { dot?: boolean }) {
  return (
    <NavLink to={to} end={end} aria-label={dot ? `${label} (birthday today)` : undefined}
      className={({ isActive }) => `flex flex-1 flex-col items-center gap-1 py-3 text-[11px] font-bold transition ${isActive ? 'text-pink' : 'text-ink/45 hover:text-ink'}`}>
      {({ isActive }) => (<>
        <span className="relative">
          <Icon className="size-[22px]" strokeWidth={isActive ? 2.5 : 2} />
          {dot && <span className="absolute -right-1 -top-0.5 size-2.5 rounded-full bg-pink ring-2 ring-white" />}
        </span>
        {label}
      </>)}
    </NavLink>
  )
}

export function Layout() {
  const { user, logout } = useUser()
  const { data: birthdays } = useBirthdays()
  const birthdayToWish = !!birthdays?.some((b) => b.id !== user?.id && !b.wishedByMe && isBirthdayToday(b.birthday))
  return (
    <div className="min-h-dvh pb-32">
      <header className="sticky top-0 z-30 bg-paper/70 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4">
          <div className="flex min-w-0 items-center gap-3">
            <Link to="/" className="shrink-0" aria-label="myphoto home"><img src={logo} alt="" className="size-9 -rotate-6" /></Link>
            <SpaceSwitcher />
          </div>
          {user && (
            <div className="flex shrink-0 items-center gap-1 pl-2">
              <Link to="/account" title="Your account" className="flex items-center gap-2 rounded-full p-0.5 transition hover:ring-2 hover:ring-pink/30">
                <span className="hidden pl-2 text-sm font-semibold sm:inline">{user.name}</span>
                <Avatar name={user.name} color={user.color} src={user.avatar} />
              </Link>
              <button onClick={logout} title="Log out" className="rounded-full p-2 text-ink/40 hover:bg-white hover:text-ink">
                <LogOut className="size-4" />
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-4 sm:pt-8">
        <Outlet />
      </main>

      {/* Floating tab bar: Feed · Albums · [Add] · People · Leaders */}
      <nav className="fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md items-center rounded-[28px] bg-white/85 px-2 shadow-[0_10px_40px_-10px_color-mix(in_srgb,var(--color-pink)_45%,transparent)] ring-1 ring-pink/10 backdrop-blur-xl">
        {left.map((t) => <Tab key={t.to} {...t} dot={t.to === '/' && birthdayToWish} />)}
        <NavLink to="/add" aria-label="Add photos" className="group flex flex-1 justify-center">
          {({ isActive }) => (
            <span className={`-mt-9 flex size-16 items-center justify-center rounded-full bg-gradient-to-br from-pink-soft to-pink text-white shadow-lg shadow-pink/40 ring-4 ring-paper transition group-hover:scale-105 group-active:scale-95 ${isActive ? 'scale-105' : ''}`}>
              <Plus className="size-8" strokeWidth={3} />
            </span>
          )}
        </NavLink>
        {right.map((t) => <Tab key={t.to} {...t} />)}
      </nav>
    </div>
  )
}
