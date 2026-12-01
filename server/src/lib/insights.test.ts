import { describe, expect, it } from 'vitest'
import { computeInsights, isLogged, tasteOverlap, type Insight, type InsightEntry, type OverlapEntry } from './insights.js'

const NOW = new Date(Date.UTC(2026, 11, 15))
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000)

let nextId = 0
function entry(overrides: Partial<Omit<InsightEntry, 'media'>> & { media?: Partial<InsightEntry['media']> } = {}): InsightEntry {
  const id = `m${nextId++}`
  const { media, ...rest } = overrides
  return {
    status: 'want',
    addedAt: daysAgo(10),
    startedAt: null,
    completedAt: null,
    released: true,
    ...rest,
    media: { mediaItemId: id, title: `Title ${id}`, type: 'movie', kind: 'title', coverImageUrl: null, releaseYear: null, ...media },
  }
}

// A title that sat on the list, then was started and finished.
function finished(startedDaysAgo: number, completedDaysAgo: number, overrides: Parameters<typeof entry>[0] = {}) {
  return entry({
    status: 'done',
    addedAt: daysAgo(startedDaysAgo + 5),
    startedAt: daysAgo(startedDaysAgo),
    completedAt: daysAgo(completedDaysAgo),
    ...overrides,
  })
}

function find<K extends Insight['kind']>(insights: Insight[], kind: K) {
  return insights.find((insight): insight is Extract<Insight, { kind: K }> => insight.kind === kind)
}

describe('isLogged', () => {
  it('treats a title finished as it was added as logged', () => {
    expect(isLogged({ addedAt: daysAgo(3), completedAt: daysAgo(3) })).toBe(true)
  })
  it('treats a backdated finish as logged', () => {
    expect(isLogged({ addedAt: daysAgo(3), completedAt: daysAgo(300) })).toBe(true)
  })
  it('does not treat a title finished days after it was added as logged', () => {
    expect(isLogged({ addedAt: daysAgo(10), completedAt: daysAgo(3) })).toBe(false)
  })
})

describe('computeInsights', () => {
  it('shows nothing for an empty list', () => {
    expect(computeInsights([], NOW)).toEqual([])
  })

  it('counts the mix once there are enough titles', () => {
    const few = [entry(), entry(), entry(), entry()]
    expect(find(computeInsights(few, NOW), 'mix')).toBeUndefined()
    const enough = [...few, entry({ status: 'done', media: { type: 'book' } })]
    expect(find(computeInsights(enough, NOW), 'mix')).toEqual({
      kind: 'mix',
      total: 5,
      finished: 1,
      byType: { movie: 4, tv: 0, book: 1, game: 0 },
    })
  })

  it('finds the oldest released title still waiting', () => {
    const insights = computeInsights(
      [
        entry({ addedAt: daysAgo(40) }),
        entry({ addedAt: daysAgo(90), media: { title: 'Dune' } }),
        entry({ addedAt: daysAgo(200), released: false }),
        entry({ addedAt: daysAgo(300), status: 'done', completedAt: daysAgo(1) }),
      ],
      NOW,
    )
    expect(find(insights, 'oldestWaiting')).toMatchObject({ days: 90, item: { title: 'Dune' } })
  })

  it("doesn't call a recent addition the oldest waiting", () => {
    expect(find(computeInsights([entry({ addedAt: daysAgo(20) })], NOW), 'oldestWaiting')).toBeUndefined()
  })

  it('lists stalled titles, but not series moving through their parts', () => {
    const insights = computeInsights(
      [
        entry({ status: 'in_progress', startedAt: daysAgo(70), media: { title: 'A' } }),
        entry({ status: 'in_progress', startedAt: daysAgo(120), media: { title: 'B' } }),
        entry({ status: 'in_progress', startedAt: daysAgo(10) }),
        entry({ status: 'in_progress', startedAt: daysAgo(200), media: { kind: 'series' } }),
        entry({ status: 'in_progress', startedAt: daysAgo(200), progress: { done: 1, total: 4, unit: 'season' } }),
      ],
      NOW,
    )
    expect(find(insights, 'stalled')?.items.map(({ item, days }) => [item.title, days])).toEqual([
      ['B', 120],
      ['A', 70],
    ])
  })

  describe('flow', () => {
    it('needs finishes in more than one month', () => {
      const sameMonth = [finished(10, 2), finished(10, 3), finished(10, 4)]
      expect(find(computeInsights(sameMonth, NOW), 'flow')).toBeUndefined()
    })

    it('leaves out titles logged as already finished', () => {
      const logged = Array.from({ length: 5 }, (_, i) =>
        entry({ status: 'done', addedAt: daysAgo(i * 30), completedAt: daysAgo(i * 30) }),
      )
      expect(find(computeInsights(logged, NOW), 'flow')).toBeUndefined()
    })

    it('counts added and finished per month from the first active one', () => {
      const insights = computeInsights(
        [
          finished(40, 35), // added 45 days ago (Oct 31), finished Nov 10
          finished(10, 5), // added Nov 30, finished Dec 10
          finished(10, 2), // added Nov 30, finished Dec 13
          entry({ addedAt: daysAgo(3) }),
          entry({ status: 'done', addedAt: daysAgo(1), completedAt: daysAgo(1) }), // logged
        ],
        NOW,
      )
      expect(find(insights, 'flow')).toEqual({
        kind: 'flow',
        months: [
          { month: '2026-10', added: 1, finished: 0 },
          { month: '2026-11', added: 2, finished: 1 },
          { month: '2026-12', added: 1, finished: 2 },
        ],
        added: 4,
        finished: 3,
      })
    })
  })

  it("finds each type's era once it has enough titles, mostly from one decade", () => {
    const years = [1965, 1968, 1971, 2012, 1962]
    const insights = computeInsights(
      [
        ...years.map((releaseYear) => entry({ media: { type: 'book', releaseYear } })),
        ...[2015, 2016, 2001].map((releaseYear) => entry({ media: { releaseYear } })),
        ...[2015, 2016, 2001, 1999, 1980].map((releaseYear) => entry({ media: { type: 'game', releaseYear } })),
      ],
      NOW,
    )
    expect(find(insights, 'decades')?.byType).toEqual([{ type: 'book', decade: 1960, count: 3, share: 0.6 }])
  })

  it('gives the median time to finish per type with at least three timed titles', () => {
    const insights = computeInsights(
      [
        finished(30, 20, { media: { type: 'game' } }),
        finished(50, 10, { media: { type: 'game' } }),
        finished(5, 3, { media: { type: 'game' } }),
        finished(9, 2, { media: { type: 'book' } }),
        finished(9, 2, { media: { type: 'book' } }),
        entry({ status: 'done', completedAt: daysAgo(1), media: { type: 'book' } }),
      ],
      NOW,
    )
    expect(find(insights, 'finishTime')?.byType).toEqual([{ type: 'game', medianDays: 10, count: 3 }])
  })

  it('ranks series by how little is left', () => {
    const insights = computeInsights(
      [
        entry({ status: 'in_progress', progress: { done: 2, total: 10 }, media: { kind: 'series', title: 'Long' } }),
        entry({ status: 'in_progress', progress: { done: 5, total: 6, unit: 'season' }, media: { type: 'tv', title: 'Near' } }),
        entry({ status: 'in_progress', progress: { done: 0, total: 3 }, media: { kind: 'series', title: 'Unstarted' } }),
        entry({ status: 'done', progress: { done: 3, total: 3 }, media: { kind: 'series', title: 'Done' } }),
      ],
      NOW,
    )
    expect(find(insights, 'closest')?.items.map(({ item, unit }) => [item.title, unit])).toEqual([
      ['Near', 'season'],
      ['Long', 'volume'],
    ])
  })
})

describe('tasteOverlap', () => {
  const list = (ids: string[], status: OverlapEntry['status'] = 'want') => ids.map((mediaItemId) => ({ mediaItemId, status }))
  const filler = (prefix: string) => list(Array.from({ length: 10 }, (_, i) => `${prefix}${i}`))

  it('needs both lists to be long enough', () => {
    expect(tasteOverlap(list(['a', 'b', 'c']), [...list(['a', 'b', 'c']), ...filler('x')])).toBeNull()
  })

  it('needs enough in common', () => {
    expect(tasteOverlap([...list(['a', 'b']), ...filler('m')], [...list(['a', 'b']), ...filler('t')])).toBeNull()
  })

  it('counts shared titles, ones you both finished and ones neither of you has started', () => {
    const mine = [...list(['a', 'b']), ...list(['c', 'd'], 'done'), ...filler('m')]
    const theirs = [...list(['b', 'a']), ...list(['c'], 'done'), ...list(['d'], 'in_progress'), ...filler('t')]
    expect(tasteOverlap(mine, theirs)).toEqual({ shared: 4, bothFinished: 1, bothWant: ['b', 'a'] })
  })
})
