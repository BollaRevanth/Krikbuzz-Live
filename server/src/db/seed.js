import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { transaction } from '../config/db.js';
import { demoFanEmail } from '../config/env.js';
import { createScorecard, demoTeams } from '../domain/cricketEngine.js';

export async function seed(pool, config) {
  const email = config.ADMIN_EMAIL.toLowerCase();
  const passwordHash = config.ADMIN_PASSWORD ? await bcrypt.hash(config.ADMIN_PASSWORD, 12) : null;
  await transaction(pool, async db => {
    await db.query('SELECT pg_advisory_xact_lock(85999032)');
    if (passwordHash) {
      await db.query(
        `INSERT INTO users (id, email, name, role, password_hash, demo_login)
         VALUES ($1, $2, 'Match Admin', 'admin', $3, true)
         ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, demo_login = true
         WHERE users.role = 'admin'`,
        [randomUUID(), email, passwordHash],
      );
      const { rows: [admin] } = await db.query('SELECT role FROM users WHERE email = $1', [email]);
      if (admin.role !== 'admin') throw new Error('ADMIN_EMAIL is already registered to a fan');
    }
    if (!(await db.query('SELECT 1 FROM users WHERE email = $1', [demoFanEmail])).rowCount) {
      const fanHash = await bcrypt.hash(randomUUID(), 12);
      await db.query(
        `INSERT INTO users (id, email, name, role, password_hash, demo_login)
         VALUES ($1, $2, 'Demo Fan', 'fan', $3, true) ON CONFLICT (email) DO NOTHING`,
        [randomUUID(), demoFanEmail, fanHash],
      );
    }
    await db.query(
      "INSERT INTO matches (id, teams, scorecard, total_overs, simulator_running) VALUES ('demo', $1, $2, 5, $3) ON CONFLICT (id) DO NOTHING",
      [JSON.stringify(demoTeams), createScorecard(1, 5), config.SIMULATOR_ENABLED],
    );
  });
}
