"use client";
import { useEffect, useState } from "react";
const API = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5101") + "/api/v1";
type P = { id: number; name: string; category: string; emoji: string; price_cents: number; stock: number };
type U = { email: string; role: string };
const money = (c: number) => "₹" + (c / 100).toLocaleString("en-IN");
const CATS = ["all", "fashion", "electronics", "home", "grocery", "fitness"];

export default function Home() {
  const [items, setItems] = useState<P[]>([]); const [q, setQ] = useState(""); const [cat, setCat] = useState("all");
  const [cart, setCart] = useState<Record<number, number>>({}); const [tok, setTok] = useState(""); const [user, setUser] = useState<U | null>(null);
  const [orders, setOrders] = useState<any[]>([]); const [recs, setRecs] = useState<any>(null);
  const [msg, setMsg] = useState(""); const [em, setEm] = useState(""); const [pw, setPw] = useState(""); const [role, setRole] = useState("customer");
  const [np, setNp] = useState({ name: "", category: "home", price: "", stock: "" });

  const api = async (p: string, o: any = {}) => {
    const r = await fetch(API + p, { ...o, headers: { "content-type": "application/json", ...(tok && { authorization: "Bearer " + tok }), ...o.headers }, body: o.body && JSON.stringify(o.body) });
    return { ok: r.ok, d: await r.json() };
  };
  const load = async () => { const r = await api(`/products?q=${encodeURIComponent(q)}${cat !== "all" ? "&category=" + cat : ""}`); setItems(r.d.items || []);
    const rc = await api(`/recommendations?category=${cat === "all" ? "" : cat}`); setRecs(rc.d); };
  const loadOrders = async () => { if (tok) setOrders((await api("/orders")).d || []); };
  useEffect(() => { load().catch(() => setMsg("API se connect nahi ho pa raha. Docker chal raha hai?")); }, [q, cat]);
  useEffect(() => { loadOrders(); }, [tok]);

  const auth = async (kind: "login" | "register") => {
    const r = await api(`/auth/${kind}`, { method: "POST", body: { email: em, password: pw, role } });
    if (!r.ok) return setMsg(r.d.error); setTok(r.d.token); setUser(r.d.user); setMsg(`Welcome, ${r.d.user.email}`);
  };
  const checkout = async () => {
    if (!tok) return setMsg("Checkout se pehle login karein.");
    const r = await api("/orders", { method: "POST", headers: { "idempotency-key": crypto.randomUUID() },
      body: { items: Object.entries(cart).map(([id, qty]) => ({ productId: +id, qty })) } });
    if (!r.ok) return setMsg(r.d.error === "out_of_stock" ? "Ek item stock se bahar ho gaya. Cart check karein." : r.d.error);
    setCart({}); setMsg("Order placed! Neeche 'My orders' me payment karein."); load(); loadOrders();
  };
  const pay = async (id: number) => { await api(`/orders/${id}/sandbox-pay`, { method: "POST" }); loadOrders(); };
  const addProduct = async () => {
    const r = await api("/seller/products", { method: "POST", body: { ...np, price: +np.price, stock: +np.stock } });
    setMsg(r.ok ? "Product listed" : r.d.error); load();
  };
  const total = Object.entries(cart).reduce((s, [id, n]) => s + (items.find(i => i.id === +id)?.price_cents || 0) * n, 0);

  return (<main>
    <header className="bg-ink text-white">
      <div className="mx-auto max-w-6xl px-5 py-10 grid md:grid-cols-2 gap-8 items-center">
        <div>
          <h1 className="text-5xl font-extrabold leading-tight">Sellers list it.<br />Shoppers grab it.</h1>
          <p className="mt-4 text-slate-300 max-w-md">Jab sirf ek piece bacha ho, sirf ek khareedaar jeetta hai. Stock real time me guard hota hai.</p>
          <input aria-label="Search products" value={q} onChange={e => setQ(e.target.value)} placeholder="Search kurta, earbuds, diya…"
            className="mt-6 w-full max-w-md rounded-full px-5 py-3 text-ink" />
        </div>
        <div className="rounded-3xl bg-coral p-6 text-white">
          <p className="text-sm font-semibold">Aapka account</p>
          {user ? <p className="mt-2 text-2xl font-bold">{user.email} <span className="text-sm font-normal">({user.role})</span></p> : (
            <div className="mt-3 grid gap-2">
              <input aria-label="Email" placeholder="Email" value={em} onChange={e => setEm(e.target.value)} className="rounded-lg px-3 py-2 text-ink" />
              <input aria-label="Password" type="password" placeholder="Password (8+)" value={pw} onChange={e => setPw(e.target.value)} className="rounded-lg px-3 py-2 text-ink" />
              <select aria-label="Role" value={role} onChange={e => setRole(e.target.value)} className="rounded-lg px-3 py-2 text-ink"><option value="customer">Customer</option><option value="seller">Seller</option></select>
              <div className="flex gap-2"><button onClick={() => auth("login")} className="flex-1 rounded-lg bg-ink py-2 font-semibold">Log in</button>
                <button onClick={() => auth("register")} className="flex-1 rounded-lg bg-white py-2 font-semibold text-coral">Sign up</button></div>
            </div>)}
        </div>
      </div>
    </header>

    {msg && <div role="status" className="mx-auto mt-4 max-w-6xl rounded-xl bg-white px-5 py-3 font-semibold text-sea shadow">{msg}</div>}

    <section className="mx-auto max-w-6xl px-5 py-8">
      <div className="flex flex-wrap gap-2">{CATS.map(c => <button key={c} onClick={() => setCat(c)}
        className={`rounded-full px-4 py-1.5 font-semibold capitalize ${cat === c ? "bg-sea text-white" : "bg-white"}`}>{c}</button>)}</div>
      {items.length === 0 && <p className="mt-8 text-slate-500">Koi product nahi mila. Search ya category badal kar dekhein.</p>}
      <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {items.map(p => <article key={p.id} className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="grid h-28 place-items-center rounded-xl bg-mist text-6xl">{p.emoji}</div>
          <h3 className="mt-3 font-semibold">{p.name}</h3>
          <p className="text-xl font-extrabold">{money(p.price_cents)}</p>
          <p className={`text-sm ${p.stock <= 3 ? "font-bold text-coral" : "text-slate-500"}`}>{p.stock === 0 ? "Sold out" : p.stock <= 3 ? `Sirf ${p.stock} bacha` : `${p.stock} in stock`}</p>
          <button disabled={!p.stock} onClick={() => setCart(c => ({ ...c, [p.id]: Math.min((c[p.id] || 0) + 1, p.stock) }))}
            className="mt-3 w-full rounded-lg bg-ink py-2 font-semibold text-white disabled:opacity-40">Add to cart</button>
        </article>)}
      </div>
    </section>

    <section className="mx-auto grid max-w-6xl gap-6 px-5 pb-10 md:grid-cols-2">
      <div className="rounded-2xl bg-white p-5"><h2 className="text-xl font-bold">Cart</h2>
        {Object.keys(cart).length === 0 ? <p className="mt-2 text-slate-500">Cart khali hai. Koi product add karein.</p> : <>
          {Object.entries(cart).map(([id, n]) => <p key={id} className="mt-1">{items.find(i => i.id === +id)?.name} × {n}</p>)}
          <p className="mt-3 text-lg font-extrabold">Total {money(total)}</p>
          <button onClick={checkout} className="mt-3 rounded-lg bg-coral px-5 py-2 font-semibold text-white">Place order</button></>}
      </div>
      <div className="rounded-2xl bg-white p-5"><h2 className="text-xl font-bold">My orders</h2>
        {orders.length === 0 && <p className="mt-2 text-slate-500">Login karke order karein, yahan dikhega.</p>}
        {orders.map(o => <div key={o.id} className="mt-2 flex items-center justify-between"><span>#{o.id} · {money(o.total_cents)} · <b>{o.status}</b></span>
          {o.status === "pending" && <button onClick={() => pay(o.id)} className="rounded-lg bg-sea px-3 py-1 text-white">Pay (sandbox)</button>}</div>)}
      </div>
      {recs?.items?.length > 0 && <div className="rounded-2xl bg-white p-5 md:col-span-2"><h2 className="text-xl font-bold">Recommended for you</h2>
        <p className="text-sm text-slate-500">{recs.reason}</p>
        <div className="mt-2 flex flex-wrap gap-3">{recs.items.map((r: any) => <span key={r.id} className="rounded-full bg-mist px-4 py-2">{r.emoji} {r.name}</span>)}</div></div>}
      {user && ["seller", "admin"].includes(user.role) && <div className="rounded-2xl bg-white p-5 md:col-span-2"><h2 className="text-xl font-bold">Seller: list a product</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-5">
          <input aria-label="Name" placeholder="Name" value={np.name} onChange={e => setNp({ ...np, name: e.target.value })} className="rounded-lg border px-3 py-2" />
          <select aria-label="Category" value={np.category} onChange={e => setNp({ ...np, category: e.target.value })} className="rounded-lg border px-3 py-2">{CATS.slice(1).map(c => <option key={c}>{c}</option>)}</select>
          <input aria-label="Price" placeholder="Price ₹" value={np.price} onChange={e => setNp({ ...np, price: e.target.value })} className="rounded-lg border px-3 py-2" />
          <input aria-label="Stock" placeholder="Stock" value={np.stock} onChange={e => setNp({ ...np, stock: e.target.value })} className="rounded-lg border px-3 py-2" />
          <button onClick={addProduct} className="rounded-lg bg-sea font-semibold text-white">List product</button></div></div>}
    </section>
  </main>);
}
