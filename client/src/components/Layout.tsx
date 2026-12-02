import logo from '../assets/logo.svg'
import { NavLink, Outlet, Link } from 'react-router-dom'
import { Images, Trophy, Users, LogOut } from 'lucide-react'
import { useUser } from '../lib/user'
import { Avatar } from './Avatar'

const tabs = [
  { to: '/', label: 'Albums', icon: Images, end: true },
  { to: '/people', label: 'People', icon: Users },
  { to: '/leaderboard', label: 'Leaderboard', icon: Trophy },
]

export function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2 text-xl font-extrabold tracking-tight">
      <img src={logo} alt="" className="size-8" />
      flock
    </Link>
  )
}

export function Layout() {
  const { user, setUserId } = useUser()
  return (
    <div className="min-h-dvh pb-24 sm:pb-10">
      <header className="sticky top-0 z-30 border-b border-black/5 bg-paper/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <Logo />
          <nav className="hidden gap-1 rounded-full bg-black/5 p-1 sm:flex">
            {tabs.map(({ to, label, icon: Icon, end }) => (
              <NavLink key={to} to={to} end={end}
                className={({ isActive }) => `flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${isActive ? 'bg-white shadow-sm' : 'text-black/55 hover:text-ink'}`}>
                <Icon className="size-4" /> {label}
              </NavLink>
            ))}
          </nav>
          {user && (
            <div className="flex items-center gap-2">
              <span className="hidden text-sm font-semibold sm:inline">{user.name}</span>
              <Avatar name={user.name} color={user.color} />
              <button onClick={() => setUserId(null)} title="Switch profile" className="rounded-full p-2 text-black/40 hover:bg-black/5 hover:text-ink">
                <LogOut className="size-4" />
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6 sm:pt-10">
        <Outlet />
      </main>

      {/* mobile tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-black/5 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md sm:hidden">
        {tabs.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end}
            className={({ isActive }) => `flex flex-1 flex-col items-center gap-1 py-3 text-[11px] font-semibold ${isActive ? 'text-ink' : 'text-black/40'}`}>
            <Icon className="size-5" /> {label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
