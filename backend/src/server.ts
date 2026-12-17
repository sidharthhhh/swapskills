import dotenv from 'dotenv';
dotenv.config();

import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import app from './app';
import prisma from './config/prisma';
import { redisClient } from './config/redis';
import { logger } from './config/logger';
import { registerChatHandler } from './sockets/chatHandler';
import { startSelfPing } from './utils/keepAlive';

const PORT = parseInt(process.env.PORT || '3000', 10);

// Create HTTP server
const server = http.createServer(app);

// Initialize Socket.IO on the HTTP server
const isDev = process.env.NODE_ENV !== 'production';
const allowedOrigins: string[] = process.env.CORS_ORIGINS
  ? process.env.CORS_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean)
  : [];

const io = new SocketIOServer(server, {
  cors: {
    origin: isDev ? true : allowedOrigins,
    credentials: true,
  },
  pingTimeout: 20000,
  pingInterval: 25000,
});

// Make io accessible to route handlers
app.set('io', io);

// Register Socket.IO chat handler (/chat namespace)
registerChatHandler(io);

// Start server and 5-minute keep-alive self-ping
let stopSelfPing: () => void = () => {};
server.listen(PORT, () => {
  logger.info(`Server running on port ${PORT} in ${process.env.NODE_ENV || 'development'} mode`);
  stopSelfPing = startSelfPing(PORT);
});

// Graceful shutdown for zero-downtime restarts (Docker / Render / PM2)
let isShuttingDown = false;
async function gracefulShutdown(signal: string) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logger.info(`Received ${signal}, shutting down gracefully...`);

  const forceTimer = setTimeout(() => {
    logger.error('Forced shutdown after 10s timeout');
    process.exit(1);
  }, 10000);
  forceTimer.unref();

  try {
    stopSelfPing();
    await new Promise<void>((resolve) => io.close(() => resolve()));
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.$disconnect();
    if (typeof redisClient.quit === 'function') {
      await redisClient.quit().catch(() => {});
    }
    logger.info('Graceful shutdown complete');
    process.exit(0);
  } catch (err) {
    logger.error('Error during shutdown', {
      error: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  }
}

process.on('SIGTERM', () => void gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => void gracefulShutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled Promise Rejection', {
    reason: reason instanceof Error ? reason.stack : String(reason),
  });
});
process.on('uncaughtException', (err) => {
  logger.error('Uncaught Exception', { error: err.stack || err.message });
  void gracefulShutdown('uncaughtException');
});

export { server, io };
