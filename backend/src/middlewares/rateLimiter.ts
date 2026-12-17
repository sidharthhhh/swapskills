import rateLimit from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { redisClient } from '../config/redis';

const useRedisStore =
  Boolean(process.env.REDIS_URL) && typeof (redisClient as any).call === 'function';

function createRedisStore(prefix: string): RedisStore | undefined {
  if (!useRedisStore) {
    return undefined;
  }
  return new RedisStore({
    prefix,
    sendCommand: (...args: string[]) => (redisClient as any).call(...args),
  });
}

const isProd = process.env.NODE_ENV === 'production';
const windowMs = parseInt(process.env.RATE_LIMIT_WINDOW_MS || '', 10) || 15 * 60 * 1000;
const globalMax = parseInt(process.env.RATE_LIMIT_MAX || '', 10) || (isProd ? 100 : 1000);
const authMax = parseInt(process.env.AUTH_RATE_LIMIT_MAX || '', 10) || (isProd ? 10 : 100);

/**
 * Global rate limiter: 100 requests per 15 minutes per IP (configurable via env).
 * Uses Redis store when REDIS_URL is configured; falls back to MemoryStore in local dev.
 */
export const globalLimiter = rateLimit({
  windowMs,
  max: globalMax,
  standardHeaders: true,
  legacyHeaders: false,
  ...(useRedisStore ? { store: createRedisStore('rl:global:') } : {}),
  message: { success: false, error: { message: 'Too many requests, please try again later.' } },
});

/**
 * Auth rate limiter: 10 requests per 15 minutes per IP (configurable via env).
 * Applied to authentication endpoints to prevent brute-force attacks.
 */
export const authLimiter = rateLimit({
  windowMs,
  max: authMax,
  standardHeaders: true,
  legacyHeaders: false,
  ...(useRedisStore ? { store: createRedisStore('rl:auth:') } : {}),
  message: { success: false, error: { message: 'Too many authentication attempts, please try again later.' } },
});
