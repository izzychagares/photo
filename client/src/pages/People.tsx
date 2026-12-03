import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { api } from '../lib/api'
import { PhotoGrid } from '../components/PhotoGrid'
import { Lightbox } from '../components/Lightbox'
import { UpcomingBirthdays } from '../components/Birthdays'

export function People() {
  const { data: people = [] } = useQuery({ queryKey: ['people'], queryFn: api.people })
  return (
    <>
      <h1 className="mb-6 text-3xl font-extrabold tracking-tight sm:text-4xl">People</h1>
      <UpcomingBirthdays />
      <h2 className="text-lg font-extrabold">Tagged in photos</h2>
      <p className="mt-0.5 mb-6 text-sm text-ink/55">Tag friends in photos to find every shot they're in.</p>
      <div className="grid grid-cols-3 gap-6 sm:grid-cols-4 lg:grid-cols-6">
        {people.map((p, i) => (
          <Link key={p.id} to={`/people/${p.id}`} className="group animate-fade-up text-center" style={{ animationDelay: `${i * 40}ms` }}>
            <div className="mx-auto aspect-square w-full overflow-hidden rounded-full bg-black/5 ring-4 ring-white shadow-md transition group-hover:scale-105">
              {p.coverUrl && <img src={p.coverUrl} alt="" className="size-full object-cover" />}
            </div>
            <div className="mt-2 truncate font-bold">{p.name}</div>
            <div className="text-xs text-black/50">{p.photoCount} photos</div>
          </Link>
        ))}
      </div>
      {people.length === 0 && <div className="py-24 text-center text-black/50">Open a photo and tag who's in it 👀</div>}
    </>
  )
}

export function PersonPage() {
  const { id = '' } = useParams()
  const { data } = useQuery({ queryKey: ['person', id], queryFn: () => api.person(id) })
  const [open, setOpen] = useState<number | null>(null)
  if (!data) return null
  return (
    <>
      <Link to="/people" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-black/50 hover:text-ink">
        <ArrowLeft className="size-4" /> People
      </Link>
      <h1 className="mb-6 text-3xl font-extrabold tracking-tight sm:text-4xl">{data.name} <span className="text-black/30">· {data.photos.length}</span></h1>
      <PhotoGrid photos={data.photos} onOpen={setOpen} />
      {open !== null && data.photos[open] && (
        <Lightbox photos={data.photos} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />
      )}
    </>
  )
}
