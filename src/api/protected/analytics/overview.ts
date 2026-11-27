import { Elysia } from 'elysia';
import { authPlugin } from '@/api/infra/auth';
import { getOverview } from '@/domains/analytics/analytics.api';
import { AnalyticsQuery, OverviewResponse } from '@/domains/analytics/analytics.schema';

export const overviewRoute = new Elysia()
  .use(authPlugin)
  .get('/analytics/overview', ({ user, query }) => getOverview(user.id, query.days), {
    auth: true,
    query: AnalyticsQuery,
    response: { 200: OverviewResponse },
  });
