import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CoverArt } from '../components/CoverArt'
import { ChartIcon, MediaTypeIcon } from '../components/icons'
import { EmptyState, PageHeader } from '../components/PageHeader'
import { LoadingState } from '../components/Spinner'
import { api } from '../lib/api'
import { formatDays, monthName, plural, TYPE_PLURALS } from '../lib/insights'
import { MEDIA_TYPE_LABELS } from '../lib/mediaTypes'
import type { Insight, InsightItem, MediaType } from '../types'

export function Insights() {
  const [insights, setInsights] = useState<Insight[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    api
      .get<Insight[]>('/api/insights')
      .then(setInsights)
      .catch(() => setFailed(true))
  }, [])

  return (
    <div>
      <PageHeader title="Insights" subtitle="Have you been staying on top of your backlog?" />
      {failed && <p className="error-text">Couldn't load your insights.</p>}
      {!insights && !failed && <LoadingState />}
      {insights?.length === 0 && (
        <EmptyState icon={<ChartIcon />}>
          <p>
            Not much to go on yet. Add a few titles to <Link to="/">your backlog</Link>, and mark them started and
            finished as you go.
          </p>
        </EmptyState>
      )}
      <div className="insight-grid">
        {insights?.map((insight) => (
          <InsightCard key={insight.kind} insight={insight} />
        ))}
      </div>
    </div>
  )
}

function InsightCard({ insight }: { insight: Insight }) {
  switch (insight.kind) {
    case 'mix':
      return <MixCard insight={insight} />
    case 'oldestWaiting':
      return (
        <Card label="Waiting the longest">
          <TitleRow item={insight.item} detail={`On your list for ${formatDays(insight.days)}, not started yet.`} />
        </Card>
      )
    case 'stalled':
      return (
        <Card label="Started a while ago">
          {insight.items.map(({ item, days }) => (
            <TitleRow key={item.mediaItemId} item={item} detail={`Started ${formatDays(days)} ago`} />
          ))}
        </Card>
      )
    case 'closest':
      return (
        <Card label="Nearly there">
          {insight.items.map(({ item, done, total, unit }) => (
            <TitleRow key={item.mediaItemId} item={item} detail={`${done} of ${plural(total, unit)}`}>
              <div className="insight-progress" aria-hidden="true">
                <span style={{ width: `${(done / total) * 100}%` }} />
              </div>
            </TitleRow>
          ))}
        </Card>
      )
    case 'flow':
      return <FlowCard insight={insight} />
    case 'decades':
      return (
        <Card label="Your eras">
          {insight.byType.map(({ type, decade, count, share }) => (
            <TypeRow key={type} type={type}>
              <strong>The {decade}s</strong>
              <span>
                {share >= 0.995 ? 'all' : `${count} of`} your {TYPE_PLURALS[type]}
                {share < 0.995 && ` (${Math.round(share * 100)}%)`}
              </span>
            </TypeRow>
          ))}
        </Card>
      )
    case 'finishTime':
      return (
        <Card label="Start to finish">
          {insight.byType.map(({ type, medianDays, count }) => (
            <TypeRow key={type} type={type}>
              <strong>{formatDays(medianDays)}</strong>
              <span>
                typically, for {TYPE_PLURALS[type]} (from {count})
              </span>
            </TypeRow>
          ))}
        </Card>
      )
  }
}

function Card({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <section className={`insight-card${wide ? ' insight-card--wide' : ''}`}>
      <h2 className="insight-label">{label}</h2>
      {children}
    </section>
  )
}

function TitleRow({ item, detail, children }: { item: InsightItem; detail: string; children?: ReactNode }) {
  return (
    <div className="insight-title-row">
      <div className="insight-cover">
        <CoverArt media={item} />
      </div>
      <div className="insight-title-text">
        <strong>{item.title}</strong>
        <span>{detail}</span>
        {children}
      </div>
    </div>
  )
}

function TypeRow({ type, children }: { type: MediaType; children: ReactNode }) {
  return (
    <div className="insight-type-row">
      <span className="insight-type-icon" title={MEDIA_TYPE_LABELS[type]}>
        <MediaTypeIcon type={type} />
      </span>
      <div className="insight-title-text">{children}</div>
    </div>
  )
}

const TYPE_ORDER: MediaType[] = ['movie', 'tv', 'book', 'game']

function MixCard({ insight }: { insight: Extract<Insight, { kind: 'mix' }> }) {
  const types = TYPE_ORDER.filter((type) => insight.byType[type] > 0)
  return (
    <Card label="Your list" wide>
      <p className="insight-headline">
        {plural(insight.total, 'title')}, {insight.finished} finished
      </p>
      <div
        className="insight-mix-bar"
        role="img"
        aria-label={types.map((t) => `${insight.byType[t]} ${TYPE_PLURALS[t]}`).join(', ')}
      >
        {types.map((type) => (
          <span key={type} className={`insight-mix--${type}`} style={{ flexGrow: insight.byType[type] }} />
        ))}
      </div>
      <ul className="insight-legend">
        {types.map((type) => (
          <li key={type}>
            <span className={`insight-swatch insight-mix--${type}`} />
            {insight.byType[type]} {TYPE_PLURALS[type]}
          </li>
        ))}
      </ul>
    </Card>
  )
}

function FlowCard({ insight }: { insight: Extract<Insight, { kind: 'flow' }> }) {
  const max = Math.max(1, ...insight.months.flatMap((month) => [month.added, month.finished]))
  const net = insight.added - insight.finished
  const verdict =
    net > 0 ? `Your backlog grew by ${net}` : net < 0 ? `Your backlog shrank by ${-net}` : 'Your backlog held steady'
  return (
    <Card label="In and out" wide>
      <p className="insight-headline">
        {verdict} since {monthName(insight.months[0].month)}
      </p>
      <p className="insight-sub">
        {insight.added} added, {insight.finished} finished. Titles added as already finished aren't counted.
      </p>
      <div
        className="insight-flow"
        role="img"
        aria-label={insight.months
          .map((m) => `${monthName(m.month)}: ${m.added} added, ${m.finished} finished`)
          .join('; ')}
      >
        {insight.months.map((month) => (
          <div key={month.month} className="insight-flow-month">
            <div className="insight-flow-bars">
              <span className="insight-flow-added" style={{ height: `${(month.added / max) * 100}%` }}>
                {month.added > 0 && <em>{month.added}</em>}
              </span>
              <span className="insight-flow-finished" style={{ height: `${(month.finished / max) * 100}%` }}>
                {month.finished > 0 && <em>{month.finished}</em>}
              </span>
            </div>
            <span className="insight-flow-label">{monthName(month.month, 'short')}</span>
          </div>
        ))}
      </div>
      <ul className="insight-legend">
        <li>
          <span className="insight-swatch insight-flow-added" />
          Added
        </li>
        <li>
          <span className="insight-swatch insight-flow-finished" />
          Finished
        </li>
      </ul>
    </Card>
  )
}
