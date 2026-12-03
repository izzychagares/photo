import { Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { useUser } from './lib/user'
import { Welcome } from './pages/Welcome'
import { Feed } from './pages/Feed'
import { Albums } from './pages/Albums'
import { AlbumPage } from './pages/AlbumPage'
import { AddPhotos } from './pages/AddPhotos'
import { Leaderboard } from './pages/Leaderboard'
import { People, PersonPage } from './pages/People'
import { JoinSpace } from './pages/JoinSpace'
import { SpaceSettings } from './pages/SpaceSettings'
import { Account, AddContact } from './pages/Account'
import { GroupPage } from './pages/GroupPage'
import { JoinLink } from './pages/JoinLink'
import { getPendingJoin } from './lib/links'

export default function App() {
  const { user, space, loading } = useUser()
  if (loading) return null
  if (!user) return <Welcome />
  if (!user.email && !user.phone) return <AddContact />
  // opened from an invite link (/j/CODE, see lib/links.ts): join, then show what you joined
  const pending = getPendingJoin()
  if (pending) return <JoinLink code={pending} />
  if (!space) return <JoinSpace standalone />
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Feed />} />
        <Route path="albums" element={<Albums />} />
        <Route path="albums/:id" element={<AlbumPage />} />
        <Route path="groups/:id" element={<GroupPage />} />
        <Route path="add" element={<AddPhotos />} />
        <Route path="people" element={<People />} />
        <Route path="people/:id" element={<PersonPage />} />
        <Route path="leaderboard" element={<Leaderboard />} />
        <Route path="join" element={<JoinSpace />} />
        <Route path="space" element={<SpaceSettings />} />
        <Route path="account" element={<Account />} />
      </Route>
    </Routes>
  )
}
