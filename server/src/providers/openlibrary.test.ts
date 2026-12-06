import { afterEach, describe, expect, it, vi } from 'vitest'

// env.ts throws at import without the other providers' API keys, which Open Library doesn't use.
vi.mock('../lib/env.js', () => ({ env: {} }))

const { bestsellerQuery, matchBestsellers, oneByAuthorOrSeries, openLibraryProvider } = await import('./openlibrary.js')

// Answers each request with the first route whose pattern its URL matches.
function stubFetch(routes: [RegExp, unknown][]) {
  const fetchMock = vi.fn(async (url: string | URL) => {
    const route = routes.find(([pattern]) => pattern.test(String(url)))
    return route ? new Response(JSON.stringify(route[1]), { status: 200 }) : new Response('not found', { status: 404 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

// Like stubFetch, with each route's status given, for failures.
function stubRoutes(routes: [RegExp, number, unknown][]) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string | URL) => {
      const route = routes.find(([pattern]) => pattern.test(String(url)))
      return route
        ? new Response(JSON.stringify(route[2]), { status: route[1] })
        : new Response('not found', { status: 404 })
    }),
  )
}

const editions = (title: string, language?: string[]) => ({
  editions: { docs: [{ key: '/books/OL1M', title, ...(language && { language }) }] },
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('openLibraryProvider.search', () => {
  it('titles a translated work after its English edition', async () => {
    stubFetch([
      [
        /search\.json/,
        {
          docs: [
            { key: '/works/OL1W', title: 'Ostatnie Życzenie', ...editions('The Last Wish', ['eng']) },
            { key: '/works/OL2W', title: 'Rich Dad, Poor Dad', ...editions('Rich dad poor dad', ['eng']) },
            { key: '/works/OL3W', title: 'Sezon burz', ...editions('Sezon Burz', ['pol']) },
            { key: '/works/OL4W', title: 'Lalka', ...editions('Lalka') },
            { key: '/works/OL5W', title: 'Dune' },
          ],
        },
      ],
    ])

    const results = await openLibraryProvider.search('anything')

    expect(results.map((result) => result.title)).toEqual([
      'The Last Wish',
      // Same title, so the work's better-cased spelling is kept.
      'Rich Dad, Poor Dad',
      // No English edition matched.
      'Sezon burz',
      'Lalka',
      'Dune',
    ])
  })
})

describe('openLibraryProvider.getById', () => {
  it("takes a translated work's description from its English edition", async () => {
    const fetchMock = stubFetch([
      [/\/works\/OL1W\.json/, { title: 'Ostatnie Życzenie', description: 'Pozycja, która przedstawia…' }],
      [/search\.json/, { docs: [editions('The Last Wish', ['eng'])] }],
      [/\/books\/OL1M\.json/, { description: { value: 'Geralt the Witcher—revered and hated.' } }],
    ])

    const details = await openLibraryProvider.getById('OL1W')

    expect(details?.title).toBe('The Last Wish')
    expect(details?.description).toBe('Geralt the Witcher—revered and hated.')
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('strips Markdown headings, emphasis and rule lines from descriptions', async () => {
    const description = [
      "***He can resist any woman in the world...except for the one he shouldn't want.***",
      '',
      '* * *',
      '',
      '## About the book',
      'Famed **goalkeeper** Noah Wilson reads _Dune_ and __The Hobbit__, not snake_case_names or 2*3*4.',
    ].join('\n')
    stubFetch([
      [/\/works\/OL1W\.json/, { title: 'The Keeper', description }],
      [/search\.json/, { docs: [editions('The Keeper', ['eng'])] }],
    ])
    const details = await openLibraryProvider.getById('OL1W')
    expect(details?.description).toBe(
      [
        "He can resist any woman in the world...except for the one he shouldn't want.",
        '',
        'About the book',
        'Famed goalkeeper Noah Wilson reads Dune and The Hobbit, not snake_case_names or 2*3*4.',
      ].join('\n'),
    )
  })

  it("falls back to the work's description when the edition has none", async () => {
    stubFetch([
      [/\/works\/OL1W\.json/, { title: 'Czas pogardy', description: 'Świat Ciri i wiedźmina…' }],
      [/search\.json/, { docs: [editions('Time of Contempt', ['eng'])] }],
      [/\/books\/OL1M\.json/, {}],
    ])

    const details = await openLibraryProvider.getById('OL1W')

    expect(details?.title).toBe('Time of Contempt')
    expect(details?.description).toBe('Świat Ciri i wiedźmina…')
  })

  it("doesn't fetch the edition of a work already titled in English", async () => {
    const fetchMock = stubFetch([
      [/\/works\/OL1W\.json/, { title: 'Dune', description: 'A desert planet.' }],
      [/search\.json/, { docs: [editions('Dune', ['eng'])] }],
    ])

    const details = await openLibraryProvider.getById('OL1W')

    expect(details?.title).toBe('Dune')
    expect(details?.description).toBe('A desert planet.')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('is null for a work Open Library has no record of', async () => {
    stubFetch([[/search\.json/, { docs: [] }]])

    expect(await openLibraryProvider.getById('OL1W')).toBeNull()
  })

  // The release check stops tracking titles that come back null, so an outage mustn't look like one.
  it('throws when Open Library fails rather than saying the work is gone', async () => {
    stubRoutes([
      [/\/works\/OL1W\.json/, 429, 'rate limited'],
      [/search\.json/, 200, { docs: [] }],
    ])

    await expect(openLibraryProvider.getById('OL1W')).rejects.toThrow('429')
  })

  // The release date comes from the index, so without it an upcoming book would read as out.
  it('throws when only the index lookup fails', async () => {
    stubRoutes([
      [/\/works\/OL1W\.json/, 200, { title: 'Dune' }],
      [/search\.json/, 429, 'rate limited'],
    ])

    await expect(openLibraryProvider.getById('OL1W')).rejects.toThrow('429')
  })
})

describe('openLibraryProvider.getSeries', () => {
  it('is null for a series Open Library has no record of', async () => {
    stubRoutes([
      [/\/series\/OL1L\.json/, 404, 'not found'],
      [/search\.json/, 200, { docs: [] }],
    ])

    expect(await openLibraryProvider.getSeries!('OL1L')).toBeNull()
  })

  it('throws when Open Library fails rather than saying the series is gone', async () => {
    stubRoutes([
      [/\/series\/OL1L\.json/, 503, 'unavailable'],
      [/search\.json/, 200, { docs: [] }],
    ])

    await expect(openLibraryProvider.getSeries!('OL1L')).rejects.toThrow('503')
  })
})

describe('bestsellerQuery', () => {
  it('searches every ISBN at once, then each title with its lead author surname', () => {
    const query = bestsellerQuery([
      { title: "THE KEEPER'S SON", author: 'Michael Douglas with Shane Salerno', isbns: ['111', '222'] },
      { title: 'WTF AMERICA?!', author: 'Ben Meiselas, Brett Meiselas', isbns: ['222'] },
    ])
    expect(query).toBe(
      'isbn:(111 OR 222) OR (title:"the keepers son" AND author:douglas) OR (title:"wtf america" AND author:meiselas)',
    )
  })

  it('drops apostrophes, curly ones too, and takes the first of authors joined by "&"', () => {
    const query = bestsellerQuery([
      { title: 'Mr. Penumbra’s 24-Hour Bookstore', author: 'Robin Sloan', isbns: [] },
      { title: 'Chain Reaction', author: 'Lee Child & Andrew Child', isbns: [] },
      { title: 'The Murder Trial', author: 'James Patterson&Nancy Allen', isbns: [] },
    ])
    expect(query).toBe(
      '(title:"mr penumbras 24 hour bookstore" AND author:sloan) OR (title:"chain reaction" AND author:child) OR ' +
        '(title:"the murder trial" AND author:patterson)',
    )
  })
})

describe('matchBestsellers', () => {
  const book = (title: string, author: string, isbns: string[] = []) => ({ title, author, isbns })

  it('matches by ISBN, else by title and surname, in bestseller order, each work once', () => {
    const docs = [
      { key: '/works/A', title: 'A Court of Thorns and Roses', isbn: ['111'] },
      { key: '/works/B', title: 'The Hollow: A Novel', author_name: ['Michael Connelly'] },
      { key: '/works/C', title: 'The Hollow', author_name: ['Someone Else'] },
    ]
    const matched = matchBestsellers(
      [
        book('THE HOLLOW', 'Michael Connelly'),
        book('A COURT OF THORNS AND ROSES', 'Sarah J. Maas', ['999', '111']),
        book('A COURT OF THORNS AND ROSES', 'Sarah J. Maas', ['111']),
        book('PARTITA', 'Barbara Kingsolver', ['555']),
      ],
      docs,
    )
    expect(matched.map((doc) => doc.key)).toEqual(['/works/B', '/works/A'])
  })

  it('matches a title with an apostrophe', () => {
    const docs = [{ key: '/works/P', title: "Mr. Penumbra's 24-hour bookstore", author_name: ['Robin Sloan'] }]
    expect(matchBestsellers([book('Mr. Penumbra’s 24-Hour Bookstore', 'Robin Sloan')], docs)).toHaveLength(1)
  })
})

describe('oneByAuthorOrSeries', () => {
  it('keeps the first work of each series and of each lead author', () => {
    const docs = [
      { key: '/works/SUNRISE', title: 'Sunrise on the Reaping', author_name: ['Suzanne Collins'] },
      { key: '/works/CALAMITY', title: 'The Calamity Club', author_name: ['Kathryn Stockett'] },
      // No series data, as for The Hunger Games on Open Library: the author catches it.
      { key: '/works/HG', title: 'The Hunger Games', author_name: ['Suzanne Collins'] },
      { key: '/works/RR', title: 'Red Rising', author_name: ['Pierce Brown'], series_key: ['OL2L', 'OL3L'] },
      // Same series under a co-author's name first: the series catches it.
      { key: '/works/GS', title: 'Golden Son', author_name: ['P. Brown'], series_key: ['OL3L'] },
      { key: '/works/ANON', title: 'Anonymous', series_key: [] },
      { key: '/works/ANON2', title: 'Anonymous Two' },
    ]
    expect(oneByAuthorOrSeries(docs).map((doc) => doc.key)).toEqual([
      '/works/SUNRISE',
      '/works/CALAMITY',
      '/works/RR',
      '/works/ANON',
      '/works/ANON2',
    ])
  })
})

describe('openLibraryProvider.popular', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const chart = (...entries: [string, string][]) => ({
    feed: { results: entries.map(([name, artistName]) => ({ name, artistName })) },
  })

  it('uses the Apple Books chart, matched to works with covers in one search, one per author', async () => {
    const fetchMock = stubFetch([
      [
        /rss\.marketingtools\.apple\.com/,
        chart(
          ['Sunrise on the Reaping (The Hunger Games)', 'Suzanne Collins'],
          ['The Hollow', 'Michael Connelly'],
          ['Verity', 'Colleen Hoover'],
          ['The Hunger Games (Hunger Games, Book One)', 'Suzanne Collins'],
        ),
      ],
      [
        /search\.json/,
        {
          docs: [
            {
              key: '/works/OL1W',
              title: 'The Hunger Games',
              author_name: ['Suzanne Collins'],
              cover_i: 1,
              series_key: ['OL9L'],
            },
            { key: '/works/OL2W', title: 'Verity', author_name: ['Colleen Hoover'], cover_i: 2 },
            { key: '/works/OL3W', title: 'The Hollow', author_name: ['Michael Connelly'] },
            {
              key: '/works/OL4W',
              title: 'Sunrise on the Reaping',
              author_name: ['Suzanne Collins'],
              cover_i: 4,
              series_key: ['OL9L'],
            },
          ],
        },
      ],
    ])
    const results = await openLibraryProvider.popular()
    expect(results.map((r) => [r.externalId, r.title])).toEqual([
      ['OL4W', 'Sunrise on the Reaping'],
      ['OL2W', 'Verity'],
    ])
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const search = new URL(String(fetchMock.mock.calls[1][0]))
    expect(search.searchParams.get('q')).toContain('(title:"sunrise on the reaping" AND author:collins)')
  })

  it("falls back to Open Library's trending works when the chart fails", async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    stubRoutes([
      [/rss\.marketingtools\.apple\.com/, 502, { error: 'bad gateway' }],
      [/\/trending\/weekly\.json/, 200, { works: [{ key: '/works/OL1W', title: 'Atomic Habits' }] }],
    ])
    const results = await openLibraryProvider.popular()
    expect(results.map((r) => r.title)).toEqual(['Atomic Habits'])
  })

  it("falls back to Open Library's trending works when nothing on the chart matches", async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    stubFetch([
      [/rss\.marketingtools\.apple\.com/, chart(['Partita', 'Barbara Kingsolver'])],
      [/search\.json/, { docs: [] }],
      [/\/trending\/weekly\.json/, { works: [{ key: '/works/OL1W', title: 'Atomic Habits' }] }],
    ])
    const results = await openLibraryProvider.popular()
    expect(results.map((r) => r.title)).toEqual(['Atomic Habits'])
  })
})
