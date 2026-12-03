import { useQuery } from '@tanstack/react-query'
import { api, type LeaderRow } from '../lib/api'
import { Avatar } from '../components/Avatar'
import { useUser } from '../lib/user'

const medals = ['🥇', '🥈', '🥉']
const podiumOrder = [1, 0, 2] // silver, gold, bronze
const podiumHeight = ['h-36', 'h-24', 'h-16']

function Podium({ rows }: { rows: LeaderRow[] }) {
  return (
    <div className="mb-10 flex items-end justify-center gap-3 sm:gap-6">
      {podiumOrder.map((rank) => {
        const r = rows[rank]
        if (!r) return <div key={rank} className="w-24 sm:w-32" />
        return (
          <div key={r.id} className="animate-fade-up flex w-24 flex-col items-center sm:w-32" style={{ animationDelay: `${(2 - rank) * 120}ms` }}>
            <span className="mb-1 text-3xl">{medals[rank]}</span>
            <Avatar name={r.name} color={r.color} src={r.avatar} size={rank === 0 ? 64 : 52} />
            <div className="mt-2 truncate text-sm font-bold">{r.name}</div>
            <div className="text-xs text-black/50">{r.photoCount} photos</div>
            <div className={`mt-3 w-full rounded-t-2xl ${podiumHeight[rank]}`} style={{ background: `${r.color}33` }} />
          </div>
        )
      })}
    </div>
  )
}

export function Leaderboard() {
  const { data: rows = [] } = useQuery({ queryKey: ['leaderboard'], queryFn: api.leaderboard })
  const { user } = useUser()
  const max = Math.max(1, ...rows.map((r) => r.photoCount))
  const me = rows.findIndex((r) => r.id === user?.id)

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Leaderboard</h1>
      <p className="mt-1 mb-10 text-black/50">
        {me >= 0 ? (me === 0 ? "You're on top. Legend. 👑" : `You're #${me + 1} — ${rows[me - 1].photoCount - rows[me].photoCount + 1} more to pass ${rows[me - 1].name}.`) : 'Who shares the most?'}
      </p>

      <Podium rows={rows} />

      <ol className="space-y-2">
        {rows.map((r, i) => (
          <li key={r.id} className={`animate-fade-up flex items-center gap-4 rounded-2xl p-3 ${r.id === user?.id ? 'bg-butter ring-2 ring-sun' : 'bg-white/80 ring-1 ring-black/5'}`}
            style={{ animationDelay: `${300 + i * 40}ms` }}>
            <span className="w-6 text-center font-extrabold text-black/40">{i + 1}</span>
            <Avatar name={r.name} color={r.color} src={r.avatar} size={36} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate font-bold">{r.name}</span>
                <span className="text-sm font-extrabold tabular-nums">{r.photoCount}</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-black/5">
                <div className="h-full rounded-full transition-all duration-700" style={{ width: `${(r.photoCount / max) * 100}%`, background: r.color }} />
              </div>
              <div className="mt-1 text-xs text-black/45">
                {r.albumCount} album{r.albumCount === 1 ? '' : 's'}{r.thisWeek > 0 && ` · +${r.thisWeek} this week 🔥`}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}
