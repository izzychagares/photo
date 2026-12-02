import { Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { useUser } from './lib/user'
import { Welcome } from './pages/Welcome'
import { Albums } from './pages/Albums'
import { AlbumPage } from './pages/AlbumPage'
import { Leaderboard } from './pages/Leaderboard'
import { People, PersonPage } from './pages/People'

export default function App() {
  const { user, loading } = useUser()
  if (loading) return null
  if (!user) return <Welcome />
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Albums />} />
        <Route path="albums/:id" element={<AlbumPage />} />
        <Route path="people" element={<People />} />
        <Route path="people/:id" element={<PersonPage />} />
        <Route path="leaderboard" element={<Leaderboard />} />
      </Route>
    </Routes>
  )
}
