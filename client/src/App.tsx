import { Navigate, Route, Routes } from 'react-router-dom'
import './App.css'
import { Layout } from './components/Layout'
import { RequireAuth } from './components/RequireAuth'
import { AuthCallback } from './pages/AuthCallback'
import { CollectionPage } from './pages/CollectionPage'
import { Dashboard } from './pages/Dashboard'
import { DemoStart } from './pages/DemoStart'
import { Friends } from './pages/Friends'
import { FriendCollections, FriendList } from './pages/FriendList'
import { Insights } from './pages/Insights'
import { InviteRedeem } from './pages/InviteRedeem'
import { Lists } from './pages/Lists'
import { Notifications } from './pages/Notifications'
import { Onboarding } from './pages/Onboarding'
import { Privacy } from './pages/Privacy'
import { Recommendations } from './pages/Recommendations'
import { Search } from './pages/Search'
import { SignIn } from './pages/SignIn'
import { Trending } from './pages/Trending'

export default function App() {
  return (
    <Routes>
      <Route path="/sign-in" element={<SignIn />} />
      <Route path="/demo" element={<DemoStart />} />
      <Route path="/auth/callback" element={<AuthCallback />} />
      <Route path="/invite/:token" element={<InviteRedeem />} />
      <Route path="/onboarding" element={<Onboarding />} />
      <Route path="/privacy" element={<Privacy />} />

      <Route element={<RequireAuth />}>
        <Route element={<Layout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/search" element={<Search />} />
          <Route path="/search/trending" element={<Trending />} />
          <Route path="/friends" element={<Friends />} />
          <Route path="/friends/:id" element={<FriendList />} />
          <Route path="/friends/:id/lists" element={<FriendCollections />} />
          <Route path="/lists" element={<Lists />} />
          <Route path="/lists/:id" element={<CollectionPage />} />
          <Route path="/recommendations" element={<Recommendations />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/insights" element={<Insights />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
