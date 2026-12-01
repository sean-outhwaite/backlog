import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { localDay, sentenceOfTheDay } from '../lib/insights'
import type { Insight } from '../types'
import { ChartIcon, CloseIcon } from './icons'

// The local day the line was last dismissed on. Per device, and only a convenience: if storage
// isn't available it just comes back.
const DISMISSED_KEY = 'insightLineDismissedDay'

function dismissedToday(): boolean {
  try {
    return localStorage.getItem(DISMISSED_KEY) === String(localDay())
  } catch {
    return false
  }
}

// One line from the Insights page beside the backlog's heading, a different one each day. Shows
// nothing until there's something to say, or if it can't load. Dismissing it hides it until the
// next day's line.
export function InsightLine() {
  const [dismissed, setDismissed] = useState(dismissedToday)
  const [sentence, setSentence] = useState<string | null>(null)

  useEffect(() => {
    if (dismissed) return
    let cancelled = false
    api
      .get<Insight[]>('/api/insights')
      .then((insights) => !cancelled && setSentence(sentenceOfTheDay(insights)))
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [dismissed])

  function dismiss() {
    setDismissed(true)
    try {
      localStorage.setItem(DISMISSED_KEY, String(localDay()))
    } catch {
      // Hidden for now; it'll be back next visit.
    }
  }

  if (dismissed || !sentence) return null
  return (
    <div className="insight-line">
      <ChartIcon />
      <Link to="/insights" className="insight-line-text">
        {sentence}
        <span className="insight-line-more">More insights →</span>
      </Link>
      <button className="btn-quiet btn-icon insight-line-dismiss" aria-label="Hide until tomorrow" title="Hide until tomorrow" onClick={dismiss}>
        <CloseIcon />
      </button>
    </div>
  )
}
