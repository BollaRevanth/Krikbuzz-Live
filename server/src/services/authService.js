import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { HttpError } from '../middleware/errorHandler.js';
import { tokenFor } from '../middleware/auth.js';

const missingUserHash = '$2b$12$RE0sMIjhuGGxBX5yP91dSOpXBWY5oq.GNCl9ip6IrU0jmDu5kTgma';

export function createAuthService(pool, secret) {
  const session = user => ({ user, token: tokenFor(user, secret) });
  return {
    async signup({ email, password, name }) {
      if (Buffer.byteLength(password) > 72) throw new HttpError(400, 'Password exceeds 72 UTF-8 bytes');
      const passwordHash = await bcrypt.hash(password, 12);
      const { rows: [user] } = await pool.query(
        "INSERT INTO users (id,email,name,role,password_hash) VALUES ($1,$2,$3,'fan',$4) ON CONFLICT (email) DO NOTHING RETURNING id,email,name,role",
        [randomUUID(), email.toLowerCase(), name, passwordHash],
      );
      if (!user) throw new HttpError(409, 'This email is already registered');
      return session(user);
    },
    async login({ email, password }) {
      if (Buffer.byteLength(password) > 72) throw new HttpError(401, 'Invalid email or password');
      const { rows: [record] } = await pool.query('SELECT * FROM users WHERE email = $1', [email.toLowerCase()]);
      const valid = await bcrypt.compare(password, record?.password_hash ?? missingUserHash);
      if (!record || !valid) throw new HttpError(401, 'Invalid email or password');
      const { password_hash, ...user } = record;
      return session(user);
    },
  };
}
