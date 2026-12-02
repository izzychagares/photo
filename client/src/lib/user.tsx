import { createContext, useContext, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, getStoredUserId, setStoredUserId, type User } from './api'

type Ctx = { user: User | null; users: User[]; loading: boolean; setUserId: (id: string | null) => void }
const UserCtx = createContext<Ctx>(null!)

export function UserProvider({ children }: { children: ReactNode }) {
  const [userId, setId] = useState(getStoredUserId)
  const { data: users = [], isLoading } = useQuery({ queryKey: ['users'], queryFn: api.users })
  const user = users.find((u) => u.id === userId) ?? null
  const setUserId = (id: string | null) => { setStoredUserId(id); setId(id) }
  return <UserCtx.Provider value={{ user, users, loading: isLoading, setUserId }}>{children}</UserCtx.Provider>
}
export const useUser = () => useContext(UserCtx)
