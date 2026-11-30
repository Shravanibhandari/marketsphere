import express from 'express'; import cors from 'cors'; import pg from 'pg';
import bcrypt from 'bcryptjs'; import jwt from 'jsonwebtoken'; import crypto from 'crypto';
import rateLimit from 'express-rate-limit';
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const SECRET = process.env.JWT_SECRET, WH = process.env.WEBHOOK_SECRET;
const app = express();
app.use(cors());
app.use(express.json({ verify: (req, _r, buf) => { req.raw = buf; } }));
app.use((req, res, next) => { req.id = crypto.randomUUID(); res.setHeader('x-request-id', req.id);
  console.log(JSON.stringify({ rid: req.id, method: req.method, path: req.url })); next(); });
const wrap = f => (q, s, n) => f(q, s, n).catch(n);
const auth = roles => (q, s, n) => { try {
  q.user = jwt.verify((q.headers.authorization || '').slice(7), SECRET);
  if (roles && !roles.includes(q.user.role)) return s.status(403).json({ error: 'forbidden' }); n();
} catch { s.status(401).json({ error: 'unauthorized' }); } };
const token = u => jwt.sign({ id: u.id, role: u.role, email: u.email }, SECRET, { expiresIn: '2h' });
const V = '/api/v1';

app.get('/health', wrap(async (_q, s) => { await pool.query('SELECT 1'); s.json({ ok: true }); }));

// ---- Auth (RBAC: customer / seller / admin) ----
const limiter = rateLimit({ windowMs: 60000, limit: 20 });
app.post(`${V}/auth/register`, limiter, wrap(async (q, s) => {
  const { email, password, role } = q.body;
  if (!/^\S+@\S+\.\S+$/.test(email || '') || (password || '').length < 8) return s.status(400).json({ error: 'Valid email and 8+ char password required' });
  const r = role === 'seller' ? 'seller' : 'customer';
  try {
    const u = await pool.query('INSERT INTO users(email,password_hash,role) VALUES($1,$2,$3) RETURNING id,email,role', [email, await bcrypt.hash(password, 10), r]);
    s.status(201).json({ token: token(u.rows[0]), user: u.rows[0] });
  } catch (e) { if (e.code === '23505') return s.status(409).json({ error: 'Email already registered' }); throw e; }
}));
app.post(`${V}/auth/login`, limiter, wrap(async (q, s) => {
  const u = (await pool.query('SELECT * FROM users WHERE email=$1', [q.body.email])).rows[0];
  if (!u || !(await bcrypt.compare(q.body.password || '', u.password_hash))) return s.status(401).json({ error: 'Wrong email or password' });
  s.json({ token: token(u), user: { id: u.id, email: u.email, role: u.role } });
}));

// ---- Catalog ----
app.get(`${V}/products`, wrap(async (q, s) => {
  const lim = Math.min(+q.query.limit || 20, 50), off = +q.query.offset || 0;
  const r = await pool.query(`SELECT id,name,category,emoji,price_cents,stock FROM products
    WHERE ($1::text IS NULL OR name ILIKE '%'||$1||'%') AND ($2::text IS NULL OR category=$2)
    ORDER BY id LIMIT $3 OFFSET $4`, [q.query.q || null, q.query.category || null, lim, off]);
  s.json({ items: r.rows, limit: lim, offset: off });
}));
app.post(`${V}/seller/products`, auth(['seller', 'admin']), wrap(async (q, s) => {
  const { name, category, emoji, price, stock } = q.body;
  if (!name || !category || !(price > 0) || !Number.isInteger(stock) || stock < 0) return s.status(400).json({ error: 'name, category, price>0, stock>=0 required' });
  const r = await pool.query('INSERT INTO products(seller_id,name,category,emoji,price_cents,stock) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',
    [q.user.id, name, category, emoji || '📦', Math.round(price * 100), stock]);
  s.status(201).json(r.rows[0]);
}));
app.get(`${V}/seller/products`, auth(['seller', 'admin']), wrap(async (q, s) =>   // seller isolation
  s.json((await pool.query('SELECT * FROM products WHERE seller_id=$1 ORDER BY id', [q.user.id])).rows)));
app.patch(`${V}/seller/products/:id/stock`, auth(['seller','admin']), wrap(async (q, s) => {
  if (!Number.isInteger(q.body.stock) || q.body.stock < 0) return s.status(400).json({error:'Invalid stock'});
  const r = await pool.query('UPDATE products SET stock=$1 WHERE id=$2 AND (seller_id=$3 OR $4) RETURNING *', [q.body.stock, q.params.id, q.user.id, q.user.role === "admin"]);
  r.rowCount ? s.json(r.rows[0]) : s.status(404).json({ error: 'Not your product' });
}));

// ---- Orders: row-lock reservation + idempotency key ----
app.post(`${V}/orders`, auth(['customer', 'seller', 'admin']), wrap(async (q, s) => {
  const key = q.headers['idempotency-key'], items = q.body.items;
  if (!key || !Array.isArray(items) || !items.length || items.some(i => !Number.isInteger(i.productId) || !Number.isInteger(i.qty) || i.qty < 1 || i.qty > 10))
    return s.status(400).json({ error: 'Idempotency-Key header and valid items required' });
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const dup = await c.query('SELECT * FROM orders WHERE user_id=$1 AND idem_key=$2', [q.user.id, key]);
    if (dup.rowCount) { await c.query('ROLLBACK'); return s.json(dup.rows[0]); }
    let total = 0; const lines = [];
    for (const i of [...items].sort((a, b) => a.productId - b.productId)) {   // sorted => no deadlocks
      const r = await c.query('SELECT price_cents,stock FROM products WHERE id=$1 FOR UPDATE', [i.productId]);
      if (!r.rowCount || r.rows[0].stock < i.qty) { await c.query('ROLLBACK'); return s.status(409).json({ error: 'out_of_stock', productId: i.productId }); }
      await c.query('UPDATE products SET stock=stock-$1 WHERE id=$2', [i.qty, i.productId]);
      total += r.rows[0].price_cents * i.qty; lines.push([i.productId, i.qty, r.rows[0].price_cents]);
    }
    const o = (await c.query('INSERT INTO orders(user_id,total_cents,idem_key) VALUES($1,$2,$3) RETURNING *', [q.user.id, total, key])).rows[0];
    for (const l of lines) await c.query('INSERT INTO order_items(order_id,product_id,qty,price_cents) VALUES($1,$2,$3,$4)', [o.id, ...l]);
    await c.query('COMMIT'); s.status(201).json(o);
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}));
app.get(`${V}/orders`, auth(), wrap(async (q, s) =>    // customers only see their own orders
  s.json((await pool.query('SELECT * FROM orders WHERE user_id=$1 ORDER BY id DESC', [q.user.id])).rows)));

// ---- Payments: signed + deduplicated webhook ----
async function applyPayment(eventId, orderId) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const ins = await c.query('INSERT INTO payment_events(event_id,order_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [eventId, orderId]);
    if (!ins.rowCount) { await c.query('ROLLBACK'); return { duplicate: true }; }
    await c.query("UPDATE orders SET status='paid' WHERE id=$1 AND status='pending'", [orderId]);
    await c.query('COMMIT'); return { duplicate: false };
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}
app.post(`${V}/webhooks/payment`, wrap(async (q, s) => {
  const sig = crypto.createHmac('sha256', WH).update(q.raw || '').digest('hex');
  const got = Buffer.from(q.headers['x-signature'] || '');
  if (got.length !== sig.length || !crypto.timingSafeEqual(got, Buffer.from(sig))) return s.status(401).json({ error: 'bad signature' });
  s.json(await applyPayment(q.body.event_id, q.body.order_id));
}));
app.post(`${V}/orders/:id/sandbox-pay`, auth(), wrap(async (q, s) => {   // simulates the provider (sandbox only)
  const o = (await pool.query('SELECT id FROM orders WHERE id=$1 AND user_id=$2', [q.params.id, q.user.id])).rows[0];
  if (!o) return s.status(404).json({ error: 'Order not found' });
  s.json(await applyPayment(`sandbox_${o.id}`, o.id));
}));

// ---- Refund: once only, restocks ----
app.post(`${V}/orders/:id/refund`, auth(['admin']), wrap(async (q, s) => {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const ins = await c.query("INSERT INTO refunds(order_id) SELECT id FROM orders WHERE id=$1 AND status='paid' ON CONFLICT DO NOTHING", [q.params.id]);
    if (!ins.rowCount) { await c.query('ROLLBACK'); return s.status(409).json({ error: 'Not refundable or already refunded' }); }
    await c.query("UPDATE orders SET status='refunded' WHERE id=$1", [q.params.id]);
    await c.query('UPDATE products p SET stock=stock+i.qty FROM order_items i WHERE i.order_id=$1 AND i.product_id=p.id', [q.params.id]);
    await c.query('COMMIT'); s.json({ refunded: true });
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}));

// ---- Recommendations via FastAPI (timeout + fallback) ----
app.get(`${V}/recommendations`, wrap(async (q, s) => {
  let cats = ['electronics', 'home'], reason = 'Trending (fallback)';
  try {
    const r = await fetch(`${process.env.AI_URL}/recommend?category=${encodeURIComponent(q.query.category || '')}`, { signal: AbortSignal.timeout(1500) });
    ({ categories: cats, reason } = await r.json());
  } catch { /* AI service down -> fallback above */ }
  const items = (await pool.query('SELECT id,name,emoji,price_cents,stock FROM products WHERE category=ANY($1) AND stock>0 LIMIT 4', [cats])).rows;
  s.json({ reason, items });
}));


// Demo fulfillment: persisted separately from payment status.
app.get(`${V}/operations`, auth(['admin']), wrap(async (_q,s) => {
  const products = (await pool.query('SELECT * FROM products ORDER BY id')).rows;
  const orders = (await pool.query('SELECT id,total_cents,status,shipping_status,created_at FROM orders ORDER BY id DESC LIMIT 100')).rows;
  s.json({products,orders});
}));
app.patch(`${V}/orders/:id/shipping`, auth(['admin']), wrap(async (q,s) => {
  const previous = {packed:'awaiting',shipped:'packed',delivered:'shipped'}[q.body.status];
  if (!previous) return s.status(400).json({error:'Invalid shipping status'});
  const r = await pool.query("UPDATE orders SET shipping_status=$1 WHERE id=$2 AND status='paid' AND shipping_status=$3 RETURNING *",[q.body.status,q.params.id,previous]);
  r.rowCount ? s.json(r.rows[0]) : s.status(409).json({error:'Order must be paid and follow fulfillment sequence'});
}));

app.use((err, req, res, _n) => { console.error(JSON.stringify({ rid: req.id, err: err.message })); res.status(500).json({ error: 'Internal error', requestId: req.id }); });
await pool.query("ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_status TEXT NOT NULL DEFAULT 'awaiting' CHECK (shipping_status IN ('awaiting','packed','shipped','delivered'))");
const server = app.listen(process.env.PORT || 5101, () => console.log('API up'));
process.on('SIGTERM', () => server.close(() => pool.end()));
