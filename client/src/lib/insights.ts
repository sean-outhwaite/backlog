import type { MediaType } from '../types'

export const TYPE_PLURALS: Record<MediaType, string> = {
  movie: 'movies',
  tv: 'TV shows',
  book: 'books',
  game: 'games',
}

// "3 days", "about 4 months", "over a year".
export function formatDays(days: number): string {
  if (days < 1) return 'under a day'
  if (days === 1) return '1 day'
  if (days < 60) return `${days} days`
  if (days < 365) return `about ${Math.round(days / 30)} months`
  const years = Math.floor(days / 365)
  return years === 1 ? 'over a year' : `over ${years} years`
}

export function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`
}

// "2026-10" → "October" (or "October 2025" outside the current year).
export function monthName(month: string, style: 'long' | 'short' = 'long'): string {
  const [year, index] = month.split('-').map(Number)
  const date = new Date(Date.UTC(year, index - 1, 1))
  const thisYear = new Date().getUTCFullYear() === year
  return date.toLocaleDateString(undefined, {
    month: style,
    year: thisYear || style === 'short' ? undefined : 'numeric',
    timeZone: 'UTC',
  })
}
