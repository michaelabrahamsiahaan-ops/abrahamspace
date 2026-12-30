// Total visitor counter for the desk LCD.
// GET /api/visits        -> { total }
// GET /api/visits?hit=1  -> counts this visit, then { total }
const KEY = 'abrahamspace:visits';
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|pingdom|monitor/i;

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return res.status(503).json({ error: 'counter not configured' });
  const hit = req.query && (req.query.hit === '1');
  const ua = String(req.headers['user-agent'] || '');
  const cmd = hit && !BOT.test(ua) ? 'incr' : 'get';
  try {
    const r = await fetch(`${url}/${cmd}/${encodeURIComponent(KEY)}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) throw new Error('upstash ' + r.status);
    const data = await r.json();
    return res.status(200).json({ total: Number(data.result) || 0 });
  } catch (e) {
    return res.status(502).json({ error: 'counter unavailable' });
  }
};
