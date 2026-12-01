import { Router } from 'express'
import type { AuthedRequest } from '../middleware/auth.js'
import { asyncHandler } from '../lib/asyncHandler.js'
import { prisma } from '../lib/prisma.js'
import { computeInsights } from '../lib/insights.js'
import { isOut } from '../lib/releases.js'
import { withProgress } from '../lib/series.js'

export const insightsRouter = Router()

// The Insights page's cards, each only when there's enough on the list for it (see computeInsights).
// Two round trips: the list, then series and season progress in parallel when there are any.
insightsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { userId } = req as unknown as AuthedRequest
    const entries = await withProgress(
      await prisma.listEntry.findMany({ where: { userId }, include: { mediaItem: true } }),
    )
    const insights = computeInsights(
      entries.map((entry) => ({
        status: entry.status,
        addedAt: entry.addedAt,
        startedAt: entry.startedAt,
        completedAt: entry.completedAt,
        released: isOut(entry.mediaItem),
        progress: entry.progress,
        media: {
          mediaItemId: entry.mediaItem.id,
          title: entry.mediaItem.title,
          type: entry.mediaItem.type,
          kind: entry.mediaItem.kind,
          coverImageUrl: entry.mediaItem.coverImageUrl,
          releaseYear: entry.mediaItem.releaseYear,
        },
      })),
    )
    res.json(insights)
  }),
)
