import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import morgan from 'morgan';
import { config, isProd } from './config.js';
import type { DB } from './db/client.js';
import { sessionMiddleware } from './lib/auth.js';
import { errorHandler, HttpError } from './lib/http.js';
import { authRoutes } from './routes/auth.js';
import { billingRoutes } from './routes/billing.js';
import { contentRoutes } from './routes/content.js';
import { journeyRoutes } from './routes/journeys.js';
import { meRoutes } from './routes/me.js';

const hasBody = (req: express.Request) => Number(req.headers['content-length'] ?? 0) > 0 || req.headers['transfer-encoding'] !== undefined;

export function createApp(db: DB) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        'default-src': ["'self'"],
        'style-src': ["'self'", 'https://fonts.googleapis.com', "'unsafe-inline'"],
        'font-src': ["'self'", 'https://fonts.gstatic.com'],
        'img-src': ["'self'", 'data:'],
      },
    },
  }));
  if (config.NODE_ENV !== 'test') app.use(morgan(isProd ? 'combined' : 'dev'));
  app.use(express.json({ limit: '64kb' }));
  app.use(cookieParser());

  if (config.CORS_ORIGIN) {
    app.use((req, res, next) => {
      res.set({ 'Access-Control-Allow-Origin': config.CORS_ORIGIN!, 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type, x-timezone, authorization', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE' });
      if (req.method === 'OPTIONS') return res.status(204).end();
      next();
    });
  }

  // Basic CSRF defence: state-changing API calls must be JSON (forms cannot send that cross-site).
  app.use('/api', (req, _res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && hasBody(req) && !req.is('application/json')) {
      return next(new HttpError(415, 'Send JSON'));
    }
    next();
  });

  app.use(sessionMiddleware(db));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRoutes(db));
  app.use('/api', contentRoutes(db));
  app.use('/api/me', meRoutes(db));
  app.use('/api/journeys', journeyRoutes(db));
  app.use('/api/billing', billingRoutes(db));
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found')));

  // In production the API also serves the built web app.
  const webDist = config.WEB_DIST ? path.resolve(config.WEB_DIST) : undefined;
  if (webDist && fs.existsSync(path.join(webDist, 'index.html'))) {
    app.use(express.static(webDist, { index: false, maxAge: '1y', immutable: true }));
    app.get(/^(?!\/api\/).*/, (_req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(webDist, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
