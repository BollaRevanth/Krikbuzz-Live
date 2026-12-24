export function healthRoutes(app) {
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
}
