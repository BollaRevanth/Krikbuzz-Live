import jwt from 'jsonwebtoken';
import { HttpError } from './errorHandler.js';

export function tokenFor(user, secret) {
  return jwt.sign({ role: user.role }, secret, { subject: user.id, algorithm: 'HS256', expiresIn: '7d', issuer: 'krikbuzz-live' });
}

export function identity(token, secret) {
  try {
    const verified = jwt.verify(token, secret, { algorithms: ['HS256'], issuer: 'krikbuzz-live' });
    if (typeof verified.sub === 'string' && ['fan', 'admin'].includes(verified.role)) {
      return { id: verified.sub, role: verified.role };
    }
  } catch {
    return null;
  }
  return null;
}

export function requireAuth(secret) {
  return (req, _res, next) => {
    const bearer = /^Bearer (\S+)$/i.exec(req.get('authorization') ?? '');
    req.user = identity(bearer?.[1], secret);
    if (!req.user) throw new HttpError(401, 'Sign in to continue');
    next();
  };
}

export function requireAdmin(req, _res, next) {
  if (req.user.role !== 'admin') throw new HttpError(403, 'Admin access required');
  next();
}
