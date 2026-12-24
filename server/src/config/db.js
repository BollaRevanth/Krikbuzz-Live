import pg from 'pg';

export function createPool(config, logger) {
  const url = new URL(config.DATABASE_URL);
  const local = ['localhost', '127.0.0.1', 'postgres'].includes(url.hostname.toLowerCase());
  const verifyTls = ['verify-ca', 'verify-full'].includes(url.searchParams.get('sslmode'));
  const useTls = !verifyTls && (!local || url.searchParams.has('sslmode', 'require'));
  if (useTls) {
    // pg lets TLS parameters in the URL override the Pool's ssl options.
    url.searchParams.set('sslmode', 'no-verify');
    url.searchParams.delete('uselibpqcompat');
  }
  const pool = new pg.Pool({
    connectionString: useTls ? url.href : config.DATABASE_URL,
    ...(useTls ? { ssl: { rejectUnauthorized: false } } : {}),
    max: 10,
    connectionTimeoutMillis: 5000,
  });
  pool.on('error', error => logger.warn({ err: error }, 'Idle database connection failed'));
  return pool;
}

export async function transaction(pool, operation) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await operation(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
