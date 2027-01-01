// Tiny in-memory fixed-window limiter, usable for HTTP requests and socket events.
const createLimiter = ({ windowMs, max }) => {
  const hits = new Map();

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) {
      if (entry.reset <= now) hits.delete(key);
    }
  }, windowMs);
  sweep.unref();

  // Returns true while the key is within its allowance.
  const allow = (key) => {
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || entry.reset <= now) {
      entry = { count: 0, reset: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    return entry.count <= max;
  };

  const middleware = (message = 'Too many requests, please slow down.') => (req, res, next) => {
    if (allow(req.ip)) return next();
    res.status(429).json({ message });
  };

  return { allow, middleware };
};

module.exports = createLimiter;
