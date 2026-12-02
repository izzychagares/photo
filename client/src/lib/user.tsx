import { createContext, useContext, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { api, type Account, type Me, type SpaceSummary } from './api'
import { getStoredSpaceId, setStoredSpaceId } from './session'

type Ctx = {
  user: Account | null
  spaces: SpaceSummary[]
  space: SpaceSummary | null
  loading: boolean
  /** Call after login/signup/join/create with the fresh account state. */
  setMe: (me: Me | null, switchTo?: string) => void
  switchSpace: (id: string) => void
  logout: () => Promise<void>
}
const AuthCtx = createContext<Ctx>(null!)

export function UserProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const nav = useNavigate()
  const { data: me, isLoading } = useQuery({ queryKey: ['me'], queryFn: api.me, staleTime: 60_000 })
  const [spaceId, setSpaceId] = useState(getStoredSpaceId)
  const spaces = me?.spaces ?? []
  const space = spaces.find((s) => s.id === spaceId) ?? spaces[0] ?? null
  // keep the request header in sync with what's on screen
  if (space && getStoredSpaceId() !== space.id) setStoredSpaceId(space.id)

  /** Drop everything cached for the previous space or account. */
  const clearData = () => qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' })
  const switchSpace = (id: string) => {
    if (id === space?.id) return
    setStoredSpaceId(id); setSpaceId(id); clearData()
  }
  const setMe = (next: Me | null, switchTo?: string) => {
    qc.setQueryData(['me'], next)
    if (switchTo) { setStoredSpaceId(switchTo); setSpaceId(switchTo) }
    clearData()
  }
  const logout = async () => { await api.logout(); setMe(null); nav('/') }

  return (
    <AuthCtx.Provider value={{ user: me?.user ?? null, spaces, space, loading: isLoading, setMe, switchSpace, logout }}>
      {children}
    </AuthCtx.Provider>
  )
}
export const useUser = () => useContext(AuthCtx)
