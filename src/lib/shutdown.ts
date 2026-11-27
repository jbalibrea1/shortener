import { logger } from '@/lib/logger';

type Cleanup = () => Promise<void> | void;

const FORCE_EXIT_MS = 10_000;

/**
 * Runs `cleanup` once on SIGTERM/SIGINT and exits. A second signal or a cleanup that
 * exceeds FORCE_EXIT_MS forces the exit so the process never hangs on shutdown.
 */
export function registerShutdown(name: string, cleanup: Cleanup): void {
  let shuttingDown = false;

  const handler = async (signal: NodeJS.Signals) => {
    if (shuttingDown) {
      logger.warn('Forced exit on repeated signal', { name, signal });
      process.exit(1);
    }
    shuttingDown = true;
    logger.info('Shutting down', { name, signal });

    const force = setTimeout(() => {
      logger.error('Shutdown timed out, forcing exit', { name, timeoutMs: FORCE_EXIT_MS });
      process.exit(1);
    }, FORCE_EXIT_MS);
    force.unref();

    try {
      await cleanup();
      logger.info('Shutdown complete', { name });
      process.exit(0);
    } catch (err) {
      logger.error('Shutdown failed', { name, err });
      process.exit(1);
    }
  };

  process.on('SIGTERM', handler);
  process.on('SIGINT', handler);
}
