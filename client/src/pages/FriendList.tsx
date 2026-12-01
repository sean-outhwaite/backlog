import { useEffect, useState } from 'react'
import { Link, NavLink, useParams } from 'react-router-dom'
import { AddToListButton } from '../components/AddToListButton'
import { CollectionCard } from '../components/CollectionCard'
import { CoverArt } from '../components/CoverArt'
import { Avatar } from '../components/Avatar'
import { MediaCard } from '../components/MediaCard'
import { EmptyState, PageHeader } from '../components/PageHeader'
import { LoadingState } from '../components/Spinner'
import { StatusTabs } from '../components/StatusTabs'
import { useStatusParam, type ListTab } from '../hooks/useStatusParam'
import { ApiError, api } from '../lib/api'
import { entryTab, isUpcoming, byReleaseDate } from '../lib/release'
import { plural } from '../lib/insights'
import type { CollectionSummary, ListEntry, ListStatus, Profile, TasteOverlap } from '../types'

const EMPTY_MESSAGES: Record<ListTab, string> = {
  want: 'Nothing in their backlog right now.',
  in_progress: 'Nothing on the go right now.',
  done: "They haven't finished anything yet.",
  upcoming: 'Nothing coming up on their list.',
}

export function FriendList() {
  const { id } = useParams<{ id: string }>()
  // What the last load found, and for which friend: going to another friend's page shows it loading
  // rather than the last one's backlog.
  const [loaded, setLoaded] = useState<
    | { id: string; friend: FriendProfile | null; entries: ListEntry[]; overlap: TasteOverlap | null }
    | { id: string; error: 'not-friends' | 'failed' }
    | null
  >(null)
  const current = loaded?.id === id ? loaded : null
  const loading = !current
  const error = current && 'error' in current ? current.error : null
  const friend = current && 'friend' in current ? current.friend : null
  const entries = current && 'entries' in current ? current.entries : []
  const overlap = current && 'overlap' in current ? current.overlap : null
  const [status, setStatus] = useStatusParam()
  // The status of what's already on your own list, by media item id, so their cards show it.
  const [listed, setListed] = useState<Map<string, ListStatus>>(new Map())

  useEffect(() => {
    if (!id) return
    let cancelled = false
    api
      .get<{ friend: FriendProfile | null; entries: ListEntry[]; overlap: TasteOverlap | null }>(`/api/friends/${id}/list`)
      .then((list) => !cancelled && setLoaded({ id, ...list }))
      .catch(
        (failure) =>
          !cancelled &&
          setLoaded({ id, error: failure instanceof ApiError && failure.status === 403 ? 'not-friends' : 'failed' }),
      )
    return () => {
      cancelled = true
    }
  }, [id])

  useEffect(() => {
    api
      .get<ListEntry[]>('/api/lists')
      .then((own) => setListed((prev) => new Map([...own.map((entry) => [entry.mediaItemId, entry.status] as const), ...prev])))
      .catch(() => {})
  }, [])

  async function addToList(mediaItemId: string, status: ListStatus) {
    await api.post('/api/lists', { mediaItemId, status })
    setListed((prev) => new Map(prev).set(mediaItemId, status))
  }

  const countFor = (tab: ListTab) => entries.filter((entry) => entryTab(entry) === tab).length
  const visible = entries.filter((entry) => entryTab(entry) === status)
  if (status === 'upcoming') visible.sort(byReleaseDate)

  return (
    <div>
      <FriendHeader id={id!} friend={friend} view="backlog" />
      {overlap && <OverlapPanel overlap={overlap} name={friend?.username ?? 'They'} />}

      <div className="list-toolbar">
        <StatusTabs status={status} onChange={setStatus} countFor={countFor} />
      </div>

      {loading && <LoadingState />}
      {error === 'not-friends' && (
        <EmptyState>
          <p>
            You're not friends with them any more. <Link to="/friends">Back to your friends</Link>.
          </p>
        </EmptyState>
      )}
      {error === 'failed' && <p className="error-text">Couldn't load their backlog.</p>}
      {!loading && !error && visible.length === 0 && (
        <EmptyState>
          <p>{EMPTY_MESSAGES[status]}</p>
        </EmptyState>
      )}

      <div className="media-grid">
        {visible.map((entry) => (
          <MediaCard
            key={entry.id}
            mediaItem={entry.mediaItem}
            progress={entry.progress}
            stackCovers={entry.covers}
            actions={
              <AddToListButton
                added={listed.get(entry.mediaItemId) ?? false}
                onAdd={(status) => addToList(entry.mediaItemId, status)}
                upcoming={isUpcoming(entry.mediaItem)}
                label={entry.mediaItem.kind === 'series' ? 'Add series' : undefined}
              />
            }
          />
        ))}
      </div>
    </div>
  )
}

type FriendProfile = Pick<Profile, 'id' | 'username' | 'avatarUrl'>

// How their list lines up with yours, when there's enough of both to compare.
function OverlapPanel({ overlap, name }: { overlap: TasteOverlap; name: string }) {
  const { shared, bothFinished, bothWant } = overlap
  return (
    <section className="overlap-panel">
      <p>
        <strong>You and {name} share {plural(shared, 'title')}</strong>
        {bothFinished > 0 && <>, and you've both finished {bothFinished}</>}.
        {bothWant.length > 0 && <> Neither of you has started:</>}
      </p>
      {bothWant.length > 0 && (
        <ul className="overlap-titles">
          {bothWant.map((item) => (
            <li key={item.id}>
              <span className="insight-cover">
                <CoverArt media={item} />
              </span>
              <span>{item.title}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// Shared by a friend's backlog and lists: who they are, and tabs between the two.
function FriendHeader({
  id,
  friend,
  view,
}: {
  id: string
  friend: Pick<Profile, 'username' | 'avatarUrl'> | null
  view: 'backlog' | 'lists'
}) {
  const name = friend?.username ? `${friend.username}'s` : 'Their'
  return (
    <>
      <Link to="/friends" className="back-link">
        ← Friends
      </Link>
      <PageHeader
        title={
          <span className="friend-heading">
            {friend && <Avatar profile={friend} size="lg" />}
            {name} {view}
          </span>
        }
      />
      <nav className="view-tabs" aria-label="Their backlog or lists">
        <NavLink to={`/friends/${id}`} end>
          Backlog
        </NavLink>
        <NavLink to={`/friends/${id}/lists`}>Lists</NavLink>
      </nav>
    </>
  )
}

export function FriendCollections() {
  const { id } = useParams<{ id: string }>()
  const [data, setData] = useState<{ friend: FriendProfile | null; collections: CollectionSummary[] } | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!id) return
    let cancelled = false
    api
      .get<{ friend: FriendProfile | null; collections: CollectionSummary[] }>(`/api/friends/${id}/collections`)
      .then((found) => !cancelled && setData(found))
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [id])

  return (
    <div>
      <FriendHeader id={id!} friend={data?.friend ?? null} view="lists" />
      {failed && <p className="error-text">Couldn't load their lists.</p>}
      {!data && !failed && <LoadingState />}
      {data?.collections.length === 0 && (
        <EmptyState>
          <p>No lists yet.</p>
        </EmptyState>
      )}
      <div className="media-grid">
        {data?.collections.map((collection) => (
          <CollectionCard key={collection.id} collection={collection} />
        ))}
      </div>
    </div>
  )
}
