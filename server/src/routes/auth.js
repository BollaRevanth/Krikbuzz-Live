import { z } from 'zod';
import { storedText, validate } from '../middleware/validate.js';

const credentials = z.object({ email: z.string().trim().max(254).pipe(z.email()), password: z.string().min(1).max(72) });
const registration = credentials.extend({ password: z.string().min(6).max(72), name: storedText.trim().min(1).max(80) });

export function authRoutes(app, auth, limit) {
  const throttle = limit('auth', 30, 60000, req => req.ip);
  app.post('/api/auth/signup', throttle, async (req, res) => {
    res.status(201).json(await auth.signup(validate(registration, req.body)));
  });
  app.post('/api/auth/login', throttle, async (req, res) => {
    res.json(await auth.login(validate(credentials, req.body)));
  });
}
