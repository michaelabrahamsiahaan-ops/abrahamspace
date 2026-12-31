// Visitor notes for the "Leave your notes" jar.
// GET  /api/notes  -> { notes: [...] }   newest first, up to 200
// POST /api/notes  { text, name, color, stickers: [{ i, x, y, r }] } -> { note }
// Stored in Upstash Redis (same database as the visitor counter).
const KEY = 'abrahamspace:notes';
const COLORS = ['pink', 'lilac', 'blue', 'mint', 'green', 'yellow', 'peach', 'grey', 'white'];
const BAD = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;
const clean = (s, n) => String(s == null ? '' : s).replace(BAD, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.round(Math.max(lo, Math.min(hi, n))) : lo; };

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return res.status(503).json({ error: 'notes not configured' });
  const run = async (cmds) => {
    const r = await fetch(`${url}/pipeline`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cmds) });
    if (!r.ok) throw new Error('upstash ' + r.status);
    return r.json();
  };
  try {
    if (req.method === 'GET') {
      const [r] = await run([['LRANGE', KEY, '0', '199']]);
      const notes = (r && r.result || []).map((x) => { try { return JSON.parse(x); } catch (e) { return null; } }).filter(Boolean);
      return res.status(200).json({ notes });
    }
    if (req.method === 'POST') {
      let b = req.body;
      if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = null; } }
      b = b && typeof b === 'object' ? b : {};
      const text = clean(b.text, 90);
      if (!text) return res.status(400).json({ error: 'text required' });
      const ip = clean(String(req.headers['x-forwarded-for'] || '').split(',')[0], 64) || 'anon';
      const rl = 'abrahamspace:notes:rl:' + ip;
      const [cnt] = await run([['INCR', rl], ['EXPIRE', rl, '600']]);
      if (cnt && Number(cnt.result) > 5) return res.status(429).json({ error: 'too many notes' });
      const note = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
        text,
        name: clean(b.name, 28),
        color: COLORS.includes(b.color) ? b.color : 'pink',
        stickers: (Array.isArray(b.stickers) ? b.stickers : []).slice(0, 8).map((s) => ({ i: num(s && s.i, 0, 6), x: num(s && s.x, 24, 216), y: num(s && s.y, 24, 216), r: num(s && s.r, -15, 15) })),
        t: Date.now()
      };
      await run([['LPUSH', KEY, JSON.stringify(note)], ['LTRIM', KEY, '0', '499']]);
      return res.status(201).json({ note });
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method not allowed' });
  } catch (e) {
    return res.status(502).json({ error: 'notes unavailable' });
  }
};
