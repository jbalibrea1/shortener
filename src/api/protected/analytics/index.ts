import { Elysia } from 'elysia';
import { linkAnalyticsRoute } from '@/api/protected/analytics/link-analytics';
import { overviewRoute } from '@/api/protected/analytics/overview';

export const analyticsRoutes = new Elysia({ name: 'api.protected.analytics' })
  .use(overviewRoute)
  .use(linkAnalyticsRoute);
