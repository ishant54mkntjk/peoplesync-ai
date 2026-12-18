class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Consistent error shape: { error: { message, details? } }. Never leaks stack traces or paths.
function errorHandler(err, _req, res, next) {
  if (res.headersSent) return next(err); // e.g. a client aborted a file stream mid-way
  let status = err.status || 500;
  let message = err.message;
  if (err.name === "MulterError") {
    status = 400;
    message = err.code === "LIMIT_FILE_SIZE" ? "File is larger than the 20 MB limit" : err.message;
  } else if (err.name === "CastError") {
    status = 404;
    message = "Not found";
  } else if (err.name === "ValidationError") {
    status = 400;
  }
  if (status >= 500) {
    // Deliberate HttpErrors (e.g. 503 "database unavailable") carry safe messages; anything else is hidden.
    if (!(err instanceof HttpError)) {
      console.error(err);
      message = "Internal server error";
    }
    return res.status(status).json({ error: { message } });
  }
  res.status(status).json({ error: { message, ...(err.details && typeof err.details === "object" ? { details: err.details } : {}) } });
}

module.exports = { HttpError, asyncHandler, errorHandler };
