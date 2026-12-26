import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { createAuthService } from './services/authService.js';
import { requireAuth } from './middleware/auth.js';
import { createLimiter } from './middleware/rateLimiter.js';
import { errorHandler, HttpError } from './middleware/errorHandler.js';
import { matchId, validate } from './middleware/validate.js';
import { healthRoutes } from './routes/health.js';
import { authRoutes } from './routes/auth.js';
import { matchRoutes } from './routes/matches.js';
import { predictionRoutes } from './routes/predictions.js';
import { chatRoutes } from './routes/chat.js';
import { askRoutes } from './routes/ask.js';
import { metricsRoutes } from './routes/metrics.js';

const dist = fileURLToPath(new URL('../../client/dist/', import.meta.url));
const index = fileURLToPath(new URL('../../client/dist/index.html', import.meta.url));

export function createApp(dependencies) {
  const { pool, config, logger, redis, queue } = dependencies;
  const app = express();
  const shell = existsSync(index) ? readFileSync(index, 'utf8') : '';
  const bootstrap = shell.match(/<script id="theme-bootstrap">([\s\S]*?)<\/script>/)?.[1];
  // Authorize the bootstrap from the built shell while keeping the rest of the policy intact.
  const scriptSrc = ["'self'"];
  if (bootstrap) scriptSrc.push(`'sha256-${createHash('sha256').update(bootstrap.replace(/\r\n?/g, '\n')).digest('base64')}'`);
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.param('id', (_req, _res, next, value) => {
    validate(matchId, value);
    next();
  });
  app.use(helmet({
    contentSecurityPolicy: { directives: { scriptSrc, upgradeInsecureRequests: config.PUBLIC_ORIGIN?.startsWith('https:') ? [] : null } },
    strictTransportSecurity: config.PUBLIC_ORIGIN?.startsWith('https:') ? undefined : false,
  }));
  if (config.PUBLIC_ORIGIN) app.use(cors({ origin: config.PUBLIC_ORIGIN }));
  app.use(pinoHttp({
    logger,
    autoLogging: { ignore: req => req.url === '/api/health' },
    serializers: { req: req => ({ id: req.id, method: req.method, url: req.url?.split('?')[0] }) },
  }));

  healthRoutes(app);
  const limit = createLimiter(redis);
  const authenticate = requireAuth(config.JWT_SECRET);
  const context = { ...dependencies, authenticate, limit };
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    queue.markActivity();
    next();
  });
  app.use('/api', limit('api', 300, 60000, req => req.ip), express.json({ limit: '16kb', strict: true }));
  authRoutes(app, createAuthService(pool, config), limit, config);
  matchRoutes(app, context);
  predictionRoutes(app, context);
  chatRoutes(app, context);
  askRoutes(app, context);
  metricsRoutes(app, context);
  app.use('/api', () => { throw new HttpError(404, 'API route not found'); });

  app.use(express.static(dist, {
    index: false,
    setHeaders(res, path) {
      if (path.includes('assets')) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      if (path.endsWith('sw.js')) res.setHeader('Cache-Control', 'no-cache');
    },
  }));
  app.get('/{*splat}', (req, res) => {
    if (/^\/(?:assets|icons|licenses)\/|^\/(?:sw\.js|manifest\.webmanifest)$/.test(req.path)) {
      throw new HttpError(404, 'Static asset not found');
    }
    if (!existsSync(index)) throw new HttpError(503, 'Build the client with npm run build');
    res.set('Cache-Control', 'no-cache').sendFile(index);
  });
  app.use(errorHandler(logger));
  return app;
}
