export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function errorHandler(logger) {
  return (error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error instanceof HttpError ? error.status
      : error.type === 'entity.parse.failed' || (error instanceof URIError && error.status === 400) ? 400
      : error.type === 'entity.too.large' ? 413 : 500;
    if (status === 500) logger.error({ err: error, requestId: req.id }, 'Request failed');
    res.status(status).json({ error: status === 500 ? 'Internal server error' : error.message });
  };
}
