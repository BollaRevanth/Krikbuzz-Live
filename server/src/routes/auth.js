import { z } from 'zod';
import { HttpError } from '../middleware/errorHandler.js';
import { storedText, validate } from '../middleware/validate.js';

const credentials = z.object({ email: z.string().trim().max(254).pipe(z.email()), password: z.string().min(1).max(72) });
const registration = credentials.extend({ password: z.string().min(6).max(72), name: storedText.trim().min(1).max(80) });
const demoLogin = z.strictObject({ role: z.enum(['fan', 'admin']) });

export function authRoutes(app, auth, limit, config) {
  const throttle = limit('auth', 30, 60000, req => req.ip);
  app.get('/api/auth/config', (_req, res) => {
    res.json({ demoLoginEnabled: Boolean(config.DEMO_LOGIN_ENABLED) });
  });
  app.post(['/api/auth/signup', '/api/auth/register'], throttle, async (req, res) => {
    res.status(201).json(await auth.signup(validate(registration, req.body)));
  });
  app.post('/api/auth/login', throttle, async (req, res) => {
    res.json(await auth.login(validate(credentials, req.body)));
  });
  app.post('/api/auth/demo', throttle, async (req, res) => {
    if (!config.DEMO_LOGIN_ENABLED) throw new HttpError(403, 'Demo login is disabled');
    const { role } = validate(demoLogin, req.body);
    res.json(await auth.demo(role));
  });
}
