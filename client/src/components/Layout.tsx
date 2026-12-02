import { NavLink, Outlet, Link } from 'react-router-dom'
import { Home, Images, Plus, Trophy, Users, LogOut } from 'lucide-react'
import logo from '../assets/logo.svg'
import { useUser } from '../lib/user'
import { Avatar } from './Avatar'

const left = [
  { to: '/', label: 'Feed', icon: Home, end: true },
  { to: '/albums', label: 'Albums', icon: Images },
]
const right = [
  { to: '/people', label: 'People', icon: Users },
  { to: '/leaderboard', label: 'Leaders', icon: Trophy },
]

export function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2 text-xl font-extrabold tracking-tight">
      <img src={logo} alt="" className="size-9 -rotate-6" />
      myphoto
    </Link>
  )
}

function Tab({ to, label, icon: Icon, end }: (typeof left)[number]) {
  return (
    <NavLink to={to} end={end}
      className={({ isActive }) => `flex flex-1 flex-col items-center gap-1 py-3 text-[11px] font-bold transition ${isActive ? 'text-pink' : 'text-ink/45 hover:text-ink'}`}>
      {({ isActive }) => (<><Icon className="size-[22px]" strokeWidth={isActive ? 2.5 : 2} /> {label}</>)}
    </NavLink>
  )
}

export function Layout() {
  const { user, setUserId } = useUser()
  return (
    <div className="min-h-dvh pb-32">
      <header className="sticky top-0 z-30 bg-paper/70 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <Logo />
          {user && (
            <div className="flex items-center gap-2">
              <span className="hidden text-sm font-semibold sm:inline">{user.name}</span>
              <Avatar name={user.name} color={user.color} />
              <button onClick={() => setUserId(null)} title="Switch profile" className="rounded-full p-2 text-ink/40 hover:bg-white hover:text-ink">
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
      <nav className="fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md items-center rounded-[28px] bg-white/85 px-2 shadow-[0_10px_40px_-10px_rgba(255,79,154,0.45)] ring-1 ring-pink/10 backdrop-blur-xl">
        {left.map((t) => <Tab key={t.to} {...t} />)}
        <NavLink to="/add" aria-label="Add photos" className="group flex flex-1 justify-center">
          {({ isActive }) => (
            <span className={`-mt-9 flex size-16 items-center justify-center rounded-full bg-gradient-to-br from-[#ff8fc0] to-pink text-white shadow-lg shadow-pink/40 ring-4 ring-paper transition group-hover:scale-105 group-active:scale-95 ${isActive ? 'scale-105' : ''}`}>
              <Plus className="size-8" strokeWidth={3} />
            </span>
          )}
        </NavLink>
        {right.map((t) => <Tab key={t.to} {...t} />)}
      </nav>
    </div>
  )
}
