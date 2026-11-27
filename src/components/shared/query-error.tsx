import { AlertCircleIcon } from 'lucide-react';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/errors';

type QueryErrorProps = {
  error: unknown;
  title?: string;
  onRetry?: () => void;
};

/** Inline error state for a failed query, with an optional retry. */
export function QueryError({
  error,
  title = 'No se han podido cargar los datos',
  onRetry,
}: QueryErrorProps) {
  return (
    <Alert variant="destructive">
      <AlertCircleIcon aria-hidden="true" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{errorMessage(error)}</AlertDescription>
      {onRetry && (
        <AlertAction>
          <Button variant="outline" size="sm" onClick={onRetry}>
            Reintentar
          </Button>
        </AlertAction>
      )}
    </Alert>
  );
}
