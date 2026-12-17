import { FormError } from '@/components/shared/form-error';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Spinner } from '@/components/ui/spinner';
import { useAuthProviders, useSocialSignIn } from '@/domains/auth/account.queries';
import { authErrorMessage } from '@/domains/auth/auth-errors';
import { OAUTH_PROVIDER_LABELS, type OAuthProvider } from '@/domains/auth/oauth-providers.shared';

function ProviderIcon({ provider }: { provider: OAuthProvider }) {
  if (provider === 'google') {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4">
        <path
          fill="#4285F4"
          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        />
        <path
          fill="#34A853"
          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        />
        <path
          fill="#FBBC05"
          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        />
        <path
          fill="#EA4335"
          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        />
      </svg>
    );
  }

  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className="size-4">
      <path d="M12 1.27a11 11 0 0 0-3.48 21.46c.55.1.73-.24.73-.53v-1.85c-3.03.66-3.67-1.45-3.67-1.45-.5-1.26-1.21-1.6-1.21-1.6-.99-.68.07-.67.07-.67 1.09.08 1.67 1.12 1.67 1.12.97 1.66 2.54 1.18 3.16.9.1-.7.38-1.18.69-1.45-2.42-.27-4.96-1.21-4.96-5.38 0-1.19.42-2.16 1.12-2.92-.11-.28-.49-1.39.11-2.89 0 0 .92-.3 3 1.12a10.4 10.4 0 0 1 5.46 0c2.09-1.42 3-1.12 3-1.12.6 1.5.22 2.61.11 2.89.7.76 1.12 1.73 1.12 2.92 0 4.18-2.55 5.1-4.98 5.37.39.34.74 1.01.74 2.04v3.02c0 .29.19.63.74.53A11 11 0 0 0 12 1.27" />
    </svg>
  );
}

export function OAuthButtons({
  callbackURL,
  errorCallbackURL,
}: {
  callbackURL: string;
  errorCallbackURL: string;
}) {
  const { data: providers } = useAuthProviders();
  const socialSignIn = useSocialSignIn();

  if (!providers?.length) return null;

  return (
    <div className="mb-4 flex flex-col gap-4">
      <FormError message={socialSignIn.error ? authErrorMessage(socialSignIn.error) : null} />
      <div className="flex flex-col gap-2">
        {providers.map((provider) => {
          const isLoading = socialSignIn.isPending && socialSignIn.variables?.provider === provider;
          return (
            <Button
              key={provider}
              type="button"
              variant="outline"
              disabled={socialSignIn.isPending}
              className="w-full"
              onClick={() =>
                socialSignIn.mutate({
                  provider,
                  callbackURL: new URL(callbackURL, window.location.origin).toString(),
                  errorCallbackURL: new URL(errorCallbackURL, window.location.origin).toString(),
                })
              }
            >
              {isLoading ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <ProviderIcon provider={provider} />
              )}
              Continuar con {OAUTH_PROVIDER_LABELS[provider]}
            </Button>
          );
        })}
      </div>
      <div className="relative flex items-center gap-3">
        <Separator className="flex-1" />
        <span className="shrink-0 text-xs text-muted-foreground">o continúa con email</span>
        <Separator className="flex-1" />
      </div>
    </div>
  );
}
