import pino from 'pino';

export function createLogger(config) {
  return pino({
    level: config.LOG_LEVEL,
    redact: [
      'password', 'authorization', 'apiKey', '*.password', '*.authorization', '*.apiKey',
      'req.headers.authorization', 'req.headers.cookie', 'req.headers["x-api-key"]',
      'res.headers["set-cookie"]',
    ],
  });
}
