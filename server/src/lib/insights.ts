import type { ListStatus, MediaKind, MediaType } from '@prisma/client'

// The cards on the Insights page, worked out from one user's list. Pure, so it can be tested
// without a database. Every card has its own threshold and is left out until there's enough to say
// something: a card never shows a zero, an empty chart or an average of one title.

const DAY_MS = 24 * 60 * 60 * 1000

// A title finished within this long of being added was logged as already finished (adding a title
// as done sets its finish date to then), so its date says when it was added, not when it was
// finished. Those count towards what's on your list, but not towards pace.
export const LOGGED_GAP_MS = 60 * 60 * 1000

export const MIN_ENTRIES_FOR_MIX = 5
export const MIN_WAITING_DAYS = 30
export const MIN_STALLED_DAYS = 60
export const FLOW_MONTHS = 6
export const MIN_FLOW_FINISHED = 3
export const MIN_FLOW_ACTIVE_MONTHS = 2
export const MIN_TITLES_FOR_DECADE = 5
// A type only has an era if most of it is from one decade.
export const MIN_DECADE_SHARE = 0.5
export const MIN_TITLES_FOR_FINISH_TIME = 3
export const MAX_LISTED = 3

export interface InsightEntry {
  status: ListStatus
  addedAt: Date
  startedAt: Date | null
  completedAt: Date | null
  // Whether the title is out yet (see isOut): something still to come can't be waiting on you.
  released: boolean
  // Volumes or seasons/episodes done, for series and TV tracked by season or episode.
  progress?: { done: number; total: number; unit?: 'season' | 'episode' }
  media: InsightItem & { releaseYear: number | null }
}

export interface InsightItem {
  mediaItemId: string
  title: string
  type: MediaType
  kind: MediaKind
  coverImageUrl: string | null
}

export type Insight =
  | { kind: 'mix'; total: number; finished: number; byType: Record<MediaType, number> }
  | { kind: 'oldestWaiting'; item: InsightItem; days: number }
  | { kind: 'stalled'; items: Array<{ item: InsightItem; days: number }> }
  | {
      kind: 'flow'
      // Oldest first, 'YYYY-MM' in UTC, ending with the current month.
      months: Array<{ month: string; added: number; finished: number }>
      added: number
      finished: number
    }
  | { kind: 'decades'; byType: Array<{ type: MediaType; decade: number; count: number; share: number }> }
  | { kind: 'finishTime'; byType: Array<{ type: MediaType; medianDays: number; count: number }> }
  | {
      kind: 'closest'
      items: Array<{ item: InsightItem; done: number; total: number; unit: 'volume' | 'season' | 'episode' }>
    }

const MEDIA_TYPES: MediaType[] = ['movie', 'tv', 'book', 'game']

export function isLogged(entry: Pick<InsightEntry, 'addedAt' | 'completedAt'>): boolean {
  return entry.completedAt !== null && entry.completedAt.getTime() - entry.addedAt.getTime() < LOGGED_GAP_MS
}

const daysBetween = (from: Date, to: Date) => Math.floor((to.getTime() - from.getTime()) / DAY_MS)

const toItem = ({ releaseYear: _, ...item }: InsightEntry['media']): InsightItem => item

// Series and TV tracked by season move along through their parts, not their start date, so a long
// series being read slowly isn't stalled.
const hasParts = (entry: InsightEntry) => entry.progress !== undefined || entry.media.kind === 'series'

export function computeInsights(entries: InsightEntry[], now = new Date()): Insight[] {
  return [
    mix(entries),
    oldestWaiting(entries, now),
    stalled(entries, now),
    flow(entries, now),
    decades(entries),
    finishTime(entries),
    closest(entries),
  ].filter((insight): insight is Insight => insight !== null)
}

function mix(entries: InsightEntry[]): Insight | null {
  if (entries.length < MIN_ENTRIES_FOR_MIX) return null
  const byType = Object.fromEntries(MEDIA_TYPES.map((type) => [type, 0])) as Record<MediaType, number>
  for (const entry of entries) byType[entry.media.type]++
  return {
    kind: 'mix',
    total: entries.length,
    finished: entries.filter((entry) => entry.status === 'done').length,
    byType,
  }
}

function oldestWaiting(entries: InsightEntry[], now: Date): Insight | null {
  const waiting = entries
    .filter((entry) => entry.status === 'want' && entry.released)
    .sort((a, b) => a.addedAt.getTime() - b.addedAt.getTime())[0]
  if (!waiting) return null
  const days = daysBetween(waiting.addedAt, now)
  return days >= MIN_WAITING_DAYS ? { kind: 'oldestWaiting', item: toItem(waiting.media), days } : null
}

function stalled(entries: InsightEntry[], now: Date): Insight | null {
  const items = entries
    .filter((entry) => entry.status === 'in_progress' && !hasParts(entry))
    .map((entry) => ({ item: toItem(entry.media), days: daysBetween(entry.startedAt ?? entry.addedAt, now) }))
    .filter(({ days }) => days >= MIN_STALLED_DAYS)
    .sort((a, b) => b.days - a.days)
    .slice(0, MAX_LISTED)
  return items.length > 0 ? { kind: 'stalled', items } : null
}

const monthKey = (date: Date) => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`

function flow(entries: InsightEntry[], now: Date): Insight | null {
  const months = Array.from({ length: FLOW_MONTHS }, (_, i) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (FLOW_MONTHS - 1 - i), 1))
    return { month: monthKey(date), added: 0, finished: 0 }
  })
  const byMonth = new Map(months.map((month) => [month.month, month]))
  for (const entry of entries) {
    if (isLogged(entry)) continue
    const added = byMonth.get(monthKey(entry.addedAt))
    if (added) added.added++
    if (entry.status === 'done' && entry.completedAt) {
      const finished = byMonth.get(monthKey(entry.completedAt))
      if (finished) finished.finished++
    }
  }
  const finished = months.reduce((sum, month) => sum + month.finished, 0)
  const activeMonths = months.filter((month) => month.finished > 0).length
  if (finished < MIN_FLOW_FINISHED || activeMonths < MIN_FLOW_ACTIVE_MONTHS) return null
  // Start at the first month with anything in it, so a new user's chart isn't mostly empty months.
  const first = months.findIndex((month) => month.added > 0 || month.finished > 0)
  const shown = months.slice(first)
  return {
    kind: 'flow',
    months: shown,
    added: shown.reduce((sum, month) => sum + month.added, 0),
    finished,
  }
}

function decades(entries: InsightEntry[]): Insight | null {
  const byType = MEDIA_TYPES.flatMap((type) => {
    const years = entries
      .filter((entry) => entry.media.type === type && entry.media.kind === 'title' && entry.media.releaseYear !== null)
      .map((entry) => entry.media.releaseYear!)
    if (years.length < MIN_TITLES_FOR_DECADE) return []
    const counts = new Map<number, number>()
    for (const year of years) {
      const decade = Math.floor(year / 10) * 10
      counts.set(decade, (counts.get(decade) ?? 0) + 1)
    }
    // Ties go to the later decade.
    const [decade, count] = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]
    const share = count / years.length
    return share >= MIN_DECADE_SHARE ? [{ type, decade, count, share }] : []
  })
  return byType.length > 0 ? { kind: 'decades', byType } : null
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2)
}

function finishTime(entries: InsightEntry[]): Insight | null {
  const byType = MEDIA_TYPES.flatMap((type) => {
    const days = entries
      .filter(
        (entry) =>
          entry.media.type === type &&
          entry.media.kind === 'title' &&
          entry.status === 'done' &&
          entry.startedAt !== null &&
          entry.completedAt !== null &&
          entry.completedAt >= entry.startedAt,
      )
      .map((entry) => daysBetween(entry.startedAt!, entry.completedAt!))
    return days.length >= MIN_TITLES_FOR_FINISH_TIME ? [{ type, medianDays: median(days), count: days.length }] : []
  })
  return byType.length > 0 ? { kind: 'finishTime', byType } : null
}

function closest(entries: InsightEntry[]): Insight | null {
  const items = entries
    .filter(
      (entry): entry is InsightEntry & { progress: NonNullable<InsightEntry['progress']> } =>
        entry.status === 'in_progress' &&
        entry.progress !== undefined &&
        entry.progress.total >= 2 &&
        entry.progress.done >= 1 &&
        entry.progress.done < entry.progress.total,
    )
    .map((entry) => ({
      item: toItem(entry.media),
      done: entry.progress.done,
      total: entry.progress.total,
      unit: entry.progress.unit ?? ('volume' as const),
    }))
    // Fewest left to go first, then furthest through.
    .sort((a, b) => a.total - a.done - (b.total - b.done) || b.done / b.total - a.done / a.total)
    .slice(0, MAX_LISTED)
  return items.length > 0 ? { kind: 'closest', items } : null
}

// How a friend's list lines up with yours, or null when either list is too short, or they share
// too little, for it to mean anything.
export const MIN_ENTRIES_FOR_OVERLAP = 10
export const MIN_SHARED_FOR_OVERLAP = 3

export interface OverlapEntry {
  mediaItemId: string
  status: ListStatus
}

export interface TasteOverlap {
  shared: number
  bothFinished: number
  // Titles neither of you has started, in the friend's list order.
  bothWant: string[]
}

export function tasteOverlap(mine: OverlapEntry[], theirs: OverlapEntry[]): TasteOverlap | null {
  if (mine.length < MIN_ENTRIES_FOR_OVERLAP || theirs.length < MIN_ENTRIES_FOR_OVERLAP) return null
  const myStatus = new Map(mine.map((entry) => [entry.mediaItemId, entry.status]))
  const shared = theirs.filter((entry) => myStatus.has(entry.mediaItemId))
  if (shared.length < MIN_SHARED_FOR_OVERLAP) return null
  return {
    shared: shared.length,
    bothFinished: shared.filter((entry) => entry.status === 'done' && myStatus.get(entry.mediaItemId) === 'done').length,
    bothWant: shared
      .filter((entry) => entry.status === 'want' && myStatus.get(entry.mediaItemId) === 'want')
      .map((entry) => entry.mediaItemId),
  }
}
