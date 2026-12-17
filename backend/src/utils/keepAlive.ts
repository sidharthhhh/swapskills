import http from 'node:http';
import https from 'node:https';
import { logger } from '../config/logger';

const DEFAULT_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
const REQUEST_TIMEOUT_MS = 10_000;

/**
 * Resolves the target keep-alive endpoint URL.
 * Prefers explicit SELF_PING_URL, then Render's injected RENDER_EXTERNAL_URL,
 * and falls back to the local loopback /api/ping endpoint.
 */
export function resolveSelfPingUrl(port: number): string {
  const explicit = process.env.SELF_PING_URL?.trim();
  if (explicit) return explicit;

  const renderUrl = process.env.RENDER_EXTERNAL_URL?.trim();
  if (renderUrl) {
    return `${renderUrl.replace(/\/+$/, '')}/api/ping`;
  }

  return `http://127.0.0.1:${port}/api/ping`;
}

/**
 * Performs a single non-blocking HTTP(S) GET request to keep the service warm.
 */
export function pingUrl(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https://') ? https : http;
    const req = client.get(url, { timeout: REQUEST_TIMEOUT_MS }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });

    req.on('timeout', () => {
      req.destroy(new Error(`Self-ping timed out after ${REQUEST_TIMEOUT_MS}ms`));
    });
    req.on('error', reject);
  });
}

/**
 * Starts a recurring self-ping timer (every 5 minutes by default) and returns a cleanup callback.
 */
export function startSelfPing(port: number): () => void {
  if (process.env.NODE_ENV === 'test' || process.env.ENABLE_SELF_PING === 'false') {
    return () => {};
  }

  const parsedInterval = Number(process.env.SELF_PING_INTERVAL_MS);
  const intervalMs =
    Number.isFinite(parsedInterval) && parsedInterval >= 10_000
      ? parsedInterval
      : DEFAULT_INTERVAL_MS;
  const targetUrl = resolveSelfPingUrl(port);

  const runPing = async () => {
    try {
      const status = await pingUrl(targetUrl);
      logger.debug('Keep-alive self-ping completed', { targetUrl, status });
    } catch (err) {
      logger.warn('Keep-alive self-ping failed', {
        targetUrl,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const timer = setInterval(() => {
    void runPing();
  }, intervalMs);

  // Do not keep the event loop alive during graceful shutdown
  timer.unref();

  logger.info('Keep-alive self-ping scheduled', {
    targetUrl,
    intervalMinutes: Number((intervalMs / 60_000).toFixed(2)),
  });

  return () => {
    clearInterval(timer);
  };
}
