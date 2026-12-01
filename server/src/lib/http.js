// Small helpers for Express routes.

// Wrap an async route so thrown errors reach the error handler.
const asyncRoute = handler => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Throw a friendly error for a Supabase/Postgres error, if any.
function check(error, fallback = "Database error.") {
  if (!error) return;
  if (error.code === "23503") throw new HttpError(409, "This item is used by other records, so it can't be deleted.");
  if (error.code === "23514") throw new HttpError(400, "Some values are not allowed (check numbers are not negative).");
  if (error.code === "22P02") throw new HttpError(400, "Invalid value.");
  const wrapped = new HttpError(500, fallback);
  wrapped.cause = error;
  throw wrapped;
}

// Copy only allowed fields from the request body.
// Text: trimmed, empty -> null. Numbers: parsed, empty -> default.
function pick(body, { text = [], numbers = {}, dates = [], optionalDates = [], ids = [] }) {
  const out = {};
  for (const key of text) {
    if (key in body) {
      const value = body[key] == null ? "" : String(body[key]).trim();
      out[key] = value === "" ? null : value;
    }
  }
  for (const [key, fallback] of Object.entries(numbers)) {
    if (key in body) {
      const value = body[key] === "" || body[key] == null ? fallback : Number(body[key]);
      if (value !== null && !Number.isFinite(value)) throw new HttpError(400, `${key} must be a number.`);
      out[key] = value;
    }
  }
  for (const key of dates) {
    if (key in body && body[key]) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(body[key])) throw new HttpError(400, `${key} must be a date.`);
      out[key] = body[key];
    }
  }
  // Like dates, but an empty value clears the date.
  for (const key of optionalDates) {
    if (key in body) {
      if (!body[key]) out[key] = null;
      else if (!/^\d{4}-\d{2}-\d{2}$/.test(body[key])) throw new HttpError(400, `${key} must be a date.`);
      else out[key] = body[key];
    }
  }
  for (const key of ids) {
    if (key in body) out[key] = body[key] || null;
  }
  return out;
}

function required(value, label) {
  if (value == null || value === "") throw new HttpError(400, `${label} is required.`);
}

module.exports = { asyncRoute, HttpError, check, pick, required };
