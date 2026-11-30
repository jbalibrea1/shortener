import { Elysia } from 'elysia';
import { authPlugin } from '@/api/infra/auth';
import { getLinkAnalytics } from '@/domains/analytics/analytics.api';
import { AnalyticsQuery, LinkAnalyticsResponse } from '@/domains/analytics/analytics.schema';
import { LinkCodeParams } from '@/domains/links/links.schema';
import { ErrorBody } from '@/lib/error.schema';

export const linkAnalyticsRoute = new Elysia().use(authPlugin).get(
  '/analytics/links/:code',
  async ({ user, params, query, status }) => {
    const analytics = await getLinkAnalytics(user.id, params.code, query.days);
    if (!analytics) return status(404, { error: 'Link not found', code: 'NOT_FOUND' });
    return analytics;
  },
  {
    auth: true,
    params: LinkCodeParams,
    query: AnalyticsQuery,
    response: { 200: LinkAnalyticsResponse, 404: ErrorBody },
  },
);
