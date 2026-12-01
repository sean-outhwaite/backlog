import type { Insight, MediaType } from '../types'

export const TYPE_PLURALS: Record<MediaType, string> = {
  movie: 'movies',
  tv: 'TV shows',
  book: 'books',
  game: 'games',
}

const TYPE_SINGULAR: Record<MediaType, string> = {
  movie: 'movie',
  tv: 'show',
  book: 'book',
  game: 'game',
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

// One line about an insight, for the backlog page. Null for cards that don't say much on their own.
export function insightSentence(insight: Insight): string | null {
  switch (insight.kind) {
    case 'oldestWaiting':
      return `${insight.item.title} has been waiting ${formatDays(insight.days)} for you.`
    case 'stalled': {
      const { item, days } = insight.items[0]
      return `You started ${item.title} ${formatDays(days)} ago.`
    }
    case 'closest': {
      const { item, done, total, unit } = insight.items[0]
      return `Only ${plural(total - done, unit)} to go on ${item.title}.`
    }
    case 'flow':
      return `You've finished ${plural(insight.finished, 'title')} since ${monthName(insight.months[0].month)}.`
    case 'decades': {
      const { type, decade } = insight.byType[0]
      return `Your ${TYPE_PLURALS[type]} are mostly from the ${decade}s.`
    }
    case 'finishTime': {
      const { type, medianDays } = insight.byType[0]
      return `You usually finish a ${TYPE_SINGULAR[type]} in ${formatDays(medianDays)}.`
    }
    case 'mix':
      return null
  }
}

// Days since the epoch in local time, so "today" turns over at the user's midnight.
export function localDay(now = new Date()): number {
  return Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / (24 * 60 * 60 * 1000))
}

// The line to show today: changes daily, but stays put while you move around the app.
export function sentenceOfTheDay(insights: Insight[], now = new Date()): string | null {
  const sentences = insights.map(insightSentence).filter((sentence): sentence is string => sentence !== null)
  if (sentences.length === 0) return null
  return sentences[localDay(now) % sentences.length]
}
