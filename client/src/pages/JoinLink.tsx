import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import logo from '../assets/logo.svg'
import { api } from '../lib/api'
import { setPendingJoin } from '../lib/links'
import { useUser } from '../lib/user'
import { useToast } from '../components/Toast'

/** Finishes joining from a link or QR code once you're signed in, then opens what you joined. */
export function JoinLink({ code }: { code: string }) {
  const { setMe } = useUser()
  const nav = useNavigate()
  const toast = useToast()
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    ;(async () => {
      try {
        const r = await api.join(code)
        const me = await api.me()
        // leave /j/CODE before clearing the code, so it isn't picked up again
        nav(r.albumId ? `/albums/${r.albumId}` : r.groupId ? `/groups/${r.groupId}` : '/', { replace: true })
        setPendingJoin(null)
        setMe(me, r.spaceId)
        toast(r.albumId ? "You're in! Add your pics 📸" : r.groupId ? "You're in! Here's everything" : `Welcome to ${r.space.name}`, r.space.emoji)
      } catch (e) {
        const me = await api.me()
        nav('/', { replace: true })
        setPendingJoin(null)
        setMe(me)
        toast((e as Error).message, '😵')
      }
    })()
  }, [code, nav, setMe, toast])
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4">
      <img src={logo} alt="" className="size-16 -rotate-6 animate-pulse" />
      <p className="flex items-center gap-2 font-bold text-ink/60"><Loader2 className="size-4 animate-spin" /> Getting you in…</p>
    </div>
  )
}
