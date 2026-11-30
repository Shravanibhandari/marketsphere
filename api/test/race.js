// Run: npm run test:race (API must be up). Two customers buy the LAST item at once -> exactly one succeeds.
const B = process.env.API || 'http://localhost:5101/api/v1';
const j = (p, o = {}) => fetch(B + p, { ...o, headers: { 'content-type': 'application/json', ...o.headers }, body: o.body && JSON.stringify(o.body) }).then(async r => ({ s: r.status, b: await r.json() }));
const t = async n => (await j('/auth/register', { method: 'POST', body: { email: `${n}${Date.now()}@t.test`, password: 'password123' } })).b.token;
const [a, b] = await Promise.all([t('a'), t('b')]);
const p = (await j('/products?q=LAST')).b.items[0];
const buy = (tk, k) => j('/orders', { method: 'POST', headers: { authorization: 'Bearer ' + tk, 'idempotency-key': k }, body: { items: [{ productId: p.id, qty: 1 }] } });
const res = await Promise.all([buy(a, 'k1'), buy(b, 'k2')]);
const ok = res.filter(r => r.s === 201).length;
console.log(res.map(r => r.s), ok === 1 ? 'PASS: exactly one order' : 'FAIL (reset DB stock to 1 and retry)');
process.exit(ok === 1 ? 0 : 1);
