import { logger } from '../config/logger';
import { redisClient } from '../config/redis';

/**
 * Socket.IO rate limiter backed by Redis (with ioredis-mock fallback in dev).
 * Limits: 30 events per 10 seconds per user.
 */

const MAX_EVENTS = 30;
const WINDOW_SECONDS = 10;

/**
 * Check if a user has exceeded the rate limit for socket events.
 *
 * @param userId - The user's numeric ID
 * @returns true if the event is allowed, false if rate limited
 */
export async function checkSocketRateLimit(userId: number): Promise<boolean> {
  const key = `socket_rate:${userId}`;

  try {
    const count = await redisClient.incr(key);
    if (count === 1) {
      await redisClient.expire(key, WINDOW_SECONDS);
    }

    if (count > MAX_EVENTS) {
      logger.warn('Socket rate limit exceeded', { userId, count });
      return false;
    }

    return true;
  } catch (err) {
    logger.error('Socket rate limiter error', {
      userId,
      error: err instanceof Error ? err.message : 'Unknown error',
    });
    return true;
  }
}
