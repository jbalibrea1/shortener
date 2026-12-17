import { t } from 'elysia';

export const OAuthProviderSchema = t.Union([t.Literal('google'), t.Literal('github')]);

export const AuthProvidersResponseSchema = t.Object({
  providers: t.Array(OAuthProviderSchema),
});
