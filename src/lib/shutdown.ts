import { logger } from '@/lib/logger';

type Cleanup = () => Promise<void> | void;

const FORCE_EXIT_MS = 10_000;

/** A second signal or a cleanup past FORCE_EXIT_MS forces the exit. */
export function registerShutdown(name: string, cleanup: Cleanup): void {
  let shuttingDown = false;

  const handler = async (signal: NodeJS.Signals) => {
    if (shuttingDown) {
      safeLog(() => logger.warn('Forced exit on repeated signal', { name, signal }));
      process.exit(1);
    }
    shuttingDown = true;

    // Armed before anything that can throw: logging to a dead parent's stdout throws.
    const force = setTimeout(() => {
      safeLog(() =>
        logger.error('Shutdown timed out, forcing exit', { name, timeoutMs: FORCE_EXIT_MS }),
      );
      process.exit(1);
    }, FORCE_EXIT_MS);
    force.unref();

    safeLog(() => logger.info('Shutting down', { name, signal }));

    try {
      await cleanup();
      safeLog(() => logger.info('Shutdown complete', { name }));
      process.exit(0);
    } catch (err) {
      safeLog(() => logger.error('Shutdown failed', { name, err }));
      process.exit(1);
    }
  };

  process.on('SIGTERM', handler);
  process.on('SIGINT', handler);
}

function safeLog(write: () => void): void {
  try {
    write();
  } catch {
    // Nothing useful to do: the output stream is gone.
  }
}
