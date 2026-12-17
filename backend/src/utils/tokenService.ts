import jwt, { JwtPayload } from 'jsonwebtoken';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { redisClient } from '../config/redis';
import { logger } from '../config/logger';

const privateKeyPath = process.env.JWT_PRIVATE_KEY || './keys/private.pem';
const publicKeyPath = process.env.JWT_PUBLIC_KEY || './keys/public.pem';
const DEFAULT_REVOCATION_TTL_SECONDS = 15 * 60; // 15 minutes

let privateKey: string;
let publicKey: string;

/**
 * Load a PEM key either from an inline env string (for PaaS like Render) or from disk.
 */
function loadPemKey(valueOrPath: string): string {
  const trimmed = valueOrPath.trim();
  if (trimmed.includes('-----BEGIN')) {
    return trimmed.replace(/\\n/g, '\n');
  }
  return fs.readFileSync(path.resolve(trimmed), 'utf8');
}

/**
 * Lazily load the private key from env or file system.
 */
function getPrivateKey(): string {
  if (!privateKey) {
    privateKey = loadPemKey(process.env.JWT_PRIVATE_KEY_PEM || privateKeyPath);
  }
  return privateKey;
}

/**
 * Lazily load the public key from env or file system.
 */
function getPublicKey(): string {
  if (!publicKey) {
    publicKey = loadPemKey(process.env.JWT_PUBLIC_KEY_PEM || publicKeyPath);
  }
  return publicKey;
}

export interface TokenPayload extends JwtPayload {
  sub: string;
  jti: string;
  deviceId?: string;
}

/**
 * Fallback in-memory set if Redis is temporarily unavailable.
 */
const revokedTokensFallback: Set<string> = new Set();

/**
 * Generate a unique JTI (JWT ID) for token identification.
 */
function generateJti(): string {
  return crypto.randomUUID();
}

/**
 * Generate an RS256-signed access token (15 minute expiry).
 */
export function generateAccessToken(userId: string): string {
  return jwt.sign({ sub: userId, jti: generateJti() }, getPrivateKey(), {
    algorithm: 'RS256',
    expiresIn: '15m',
  });
}

/**
 * Generate an RS256-signed refresh token (7 day expiry).
 */
export function generateRefreshToken(userId: string, deviceId?: string): string {
  const payload: Record<string, string> = { sub: userId, jti: generateJti() };
  if (deviceId) {
    payload.deviceId = deviceId;
  }
  return jwt.sign(payload, getPrivateKey(), {
    algorithm: 'RS256',
    expiresIn: '7d',
  });
}

/**
 * Verify an RS256-signed JWT signature and expiry and return the decoded payload.
 */
export function verifyToken(token: string): TokenPayload {
  const payload = jwt.verify(token, getPublicKey(), {
    algorithms: ['RS256'],
  }) as TokenPayload;

  if (payload.jti && revokedTokensFallback.has(payload.jti)) {
    throw new Error('Token has been revoked');
  }

  return payload;
}

/**
 * Verify an RS256-signed JWT and check Redis revocation status.
 */
export async function verifyTokenWithRevocation(token: string): Promise<TokenPayload> {
  const payload = verifyToken(token);
  if (payload.jti && (await isRevoked(payload.jti))) {
    throw new Error('Token has been revoked');
  }
  return payload;
}

/**
 * Revoke a token by storing its JTI in Redis with TTL.
 */
export async function revokeToken(
  jti: string,
  ttlSeconds: number = DEFAULT_REVOCATION_TTL_SECONDS
): Promise<void> {
  revokedTokensFallback.add(jti);
  try {
    await redisClient.set(`revoked:${jti}`, '1', 'EX', Math.max(1, ttlSeconds));
  } catch (err) {
    logger.warn('Failed to store revoked token in Redis, using memory fallback', {
      error: err instanceof Error ? err.message : 'Unknown error',
    });
  }
}

/**
 * Check if a token JTI has been revoked in Redis or fallback memory set.
 */
export async function isRevoked(jti: string): Promise<boolean> {
  if (revokedTokensFallback.has(jti)) {
    return true;
  }
  try {
    const exists = await redisClient.get(`revoked:${jti}`);
    return exists === '1';
  } catch {
    return false;
  }
}
