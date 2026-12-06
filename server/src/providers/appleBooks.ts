import { providerFetch } from './types.js'

// Apple Books' top paid chart, for the books shown before searching. It's e-book sales, updated
// daily, and reads much like the NYT Best Sellers this replaced (NYT is retiring its Books API in
// January 2027). The feed is one of Apple's marketing tools: free, no key, no published terms or
// rate limit. Apple has moved it before (rss.itunes.apple.com, then rss.applemarketingtools.com,
// each redirecting to the next); if it ever goes without a redirect, the list falls back to Open
// Library's trending works.
// Only the titles, authors and order are used; covers and details come from Open Library.
const STOREFRONT = 'us'
// 50 is the feed's maximum. Roughly a third drop out (not in Open Library yet, no cover, another
// book of the same series), which still leaves enough for the 20 shown.
const CHART_URL = `https://rss.marketingtools.apple.com/api/v2/${STOREFRONT}/books/top-paid/50/books.json`

export interface Bestseller {
  title: string
  // Possibly several people ("Lee Child & Andrew Child", "Michael Douglas with Shane Salerno").
  author: string
  // None from Apple; kept for matching sources that give them.
  isbns: string[]
}

export interface AppleChart {
  feed: { results: Array<{ name: string; artistName: string }> }
}

// Apple's names carry series and marketing notes: "Sunrise on the Reaping (The Hunger Games)",
// "The Nickel Boys (Winner 2020 Pulitzer Prize for Fiction)", "In Every Future, It's Us: Reese's
// Book Club". The title proper is what's left before any bracket or colon.
export function chartTitle(name: string): string {
  const title = name
    .replace(/\s*[([][^)\]]*[)\]]/g, '')
    .split(':')[0]
    .trim()
  return title || name.trim()
}

export function chartToBestsellers(chart: AppleChart): Bestseller[] {
  return chart.feed.results.map((entry) => ({
    title: chartTitle(entry.name),
    author: entry.artistName,
    isbns: [],
  }))
}

export async function fetchBestsellers(): Promise<Bestseller[]> {
  const response = await providerFetch('Apple Books', CHART_URL)
  return chartToBestsellers((await response.json()) as AppleChart)
}
