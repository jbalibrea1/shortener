import { Elysia } from 'elysia';
import { deleteLinkRoute } from '@/api/protected/links/delete-link';
import { getLinkRoute } from '@/api/protected/links/get-link';
import { listLinksRoute } from '@/api/protected/links/list-links';
import { updateLinkRoute } from '@/api/protected/links/update-link';

export const linksProtectedRoutes = new Elysia({ name: 'api.protected.links' })
  .use(listLinksRoute)
  .use(getLinkRoute)
  .use(updateLinkRoute)
  .use(deleteLinkRoute);
