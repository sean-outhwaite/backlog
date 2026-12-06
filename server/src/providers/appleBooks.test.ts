import { describe, expect, it } from 'vitest'
import { chartTitle, chartToBestsellers } from './appleBooks.js'

describe('chartTitle', () => {
  it.each([
    ['Sunrise on the Reaping (The Hunger Games)', 'Sunrise on the Reaping'],
    ['The Nickel Boys (Winner 2020 Pulitzer Prize for Fiction)', 'The Nickel Boys'],
    ["In Every Future, It's Us: Reese's Book Club", "In Every Future, It's Us"],
    ['Yesteryear: A GMA Book Club Pick', 'Yesteryear'],
    ['The Believers [Large Print] (1)', 'The Believers'],
    ['Mr. Penumbra’s 24-Hour Bookstore', 'Mr. Penumbra’s 24-Hour Bookstore'],
  ])('%s -> %s', (name, title) => {
    expect(chartTitle(name)).toBe(title)
  })

  it('keeps the whole name rather than leaving nothing', () => {
    expect(chartTitle('(Untitled)')).toBe('(Untitled)')
  })
})

describe('chartToBestsellers', () => {
  it('keeps chart order and the artist as the author, with no ISBNs', () => {
    const books = chartToBestsellers({
      feed: {
        results: [
          { name: 'Chain Reaction', artistName: 'Lee Child & Andrew Child' },
          { name: 'Catching Fire (Hunger Games, Book Two)', artistName: 'Suzanne Collins' },
        ],
      },
    })
    expect(books).toEqual([
      { title: 'Chain Reaction', author: 'Lee Child & Andrew Child', isbns: [] },
      { title: 'Catching Fire', author: 'Suzanne Collins', isbns: [] },
    ])
  })
})
