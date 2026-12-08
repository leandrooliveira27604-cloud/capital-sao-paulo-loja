'use strict';
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Pool } = require('pg');
const app = express();
const PORT = Number(process.env.PORT || 3000);
const ROOT = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'store.json');
const USE_POSTGRES = Boolean(process.env.DATABASE_URL);
const pool = USE_POSTGRES ? new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSLMODE === 'disable' ? false : (process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : undefined),
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
}) : null;
const CATALOG_FILE = path.join(ROOT, 'public', 'catalog.json');
fs.mkdirSync(DATA_DIR, { recursive: true });

function loadDb() {
  try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); }
  catch { return { orders: {}, deliveries: {}, processedPayments: {} }; }
}
let db = loadDb();
let writeQueue = Promise.resolve();
async function initializeStorage() {
  if (!USE_POSTGRES) {
    if (process.env.NODE_ENV === 'production') throw new Error('DATABASE_URL é obrigatório em produção para proteger os pedidos contra perda de dados.');
    console.warn('[storage] Usando JSON local. Adequado apenas para desenvolvimento/testes.');
    return;
  }
  await pool.query(`CREATE TABLE IF NOT EXISTS csp_store_state (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    data JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  const result = await pool.query('SELECT data FROM csp_store_state WHERE id = 1');
  if (result.rows.length) {
    const saved = result.rows[0].data;
    db = { orders: saved.orders || {}, deliveries: saved.deliveries || {}, processedPayments: saved.processedPayments || {} };
  } else {
    await pool.query('INSERT INTO csp_store_state (id, data) VALUES (1, $1::jsonb) ON CONFLICT (id) DO NOTHING', [JSON.stringify(db)]);
  }
  console.log('[storage] PostgreSQL conectado; pedidos e entregas persistentes.');
}
function saveDb() {
  const snapshot = JSON.stringify(db);
  writeQueue = writeQueue.then(async () => {
    if (USE_POSTGRES) {
      await pool.query('INSERT INTO csp_store_state (id, data, updated_at) VALUES (1, $1::jsonb, NOW()) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()', [snapshot]);
    } else {
      await fs.promises.writeFile(DB_FILE + '.tmp', JSON.stringify(db, null, 2));
      await fs.promises.rename(DB_FILE + '.tmp', DB_FILE);
    }
  });
  return writeQueue;
}
function readCatalog() { return JSON.parse(fs.readFileSync(CATALOG_FILE, 'utf8')); }
function money(value) { return Math.round(Number(value) * 100) / 100; }
function safeEqual(a, b) {
  const aa = Buffer.from(String(a || ''), 'utf8'); const bb = Buffer.from(String(b || ''), 'utf8');
  return aa.length === bb.length && crypto.timingSafeEqual(aa, bb);
}
function validateWebhook(req) {
  const secret = process.env.MP_WEBHOOK_SECRET;
  if (!secret) return false;
  const signature = req.get('x-signature') || '';
  const requestId = req.get('x-request-id') || '';
  const dataId = String(req.query['data.id'] || req.query.id || req.body?.data?.id || '').toLowerCase();
  const parts = Object.fromEntries(signature.split(',').map(part => part.trim().split('=')));
  if (!parts.ts || !parts.v1 || !requestId || !dataId) return false;
  const manifest = `id:${dataId};request-id:${requestId};ts:${parts.ts};`;
  const digest = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
  return safeEqual(digest, parts.v1);
}
async function mpRequest(url, options = {}) {
  const token = process.env.MP_ACCESS_TOKEN;
  if (!token) throw new Error('Mercado Pago ainda não foi configurado no servidor.');
  const response = await fetch(`https://api.mercadopago.com${url}`, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.message || 'Falha ao comunicar com Mercado Pago.');
    error.status = response.status; error.details = data;
    throw error;
  }
  return data;
}

app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(ROOT, 'public')));
app.get('/api/catalog', (_req, res) => res.json(readCatalog()));

// O navegador envia apenas IDs/quantidades. Nome e preço sempre vêm do catálogo do servidor.
app.post('/api/checkout', async (req, res) => {
  try {
    const { items, email, gameId } = req.body || {};
    if (!Array.isArray(items) || items.length < 1 || items.length > 20) return res.status(400).json({ error: 'Sacola inválida.' });
    if (typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email) || email.length > 160) return res.status(400).json({ error: 'Informe um e-mail válido.' });
    if ((typeof gameId !== 'string' && typeof gameId !== 'number') || !/^[a-zA-Z0-9_-]{2,40}$/.test(String(gameId))) return res.status(400).json({ error: 'Informe seu ID/identificador da cidade.' });

    const catalog = readCatalog();
    const normalized = [];
    for (const item of items) {
      const product = catalog.products.find(p => p.id === item.id);
      const qty = Number(item.qty);
      if (!product || !Number.isInteger(qty) || qty < 1 || qty > 5) return res.status(400).json({ error: 'Produto ou quantidade inválida.' });
      normalized.push({ id: product.id, name: product.name, quantity: qty, unit_price: money(product.price), delivery: product.delivery || { type: 'manual' } });
    }
    const total = money(normalized.reduce((sum, item) => sum + item.unit_price * item.quantity, 0));
    if (!Number.isFinite(total) || total <= 0) return res.status(400).json({ error: 'Valor do pedido inválido.' });
    const orderId = `CSP-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const baseUrl = process.env.PUBLIC_BASE_URL;
    if (!baseUrl || !/^https:\/\//i.test(baseUrl)) return res.status(503).json({ error: 'A loja precisa de um domínio público com HTTPS para ativar o checkout.' });

    const order = { id: orderId, email, gameId: String(gameId), items: normalized, total, currency: 'BRL', status: 'pending', createdAt: new Date().toISOString(), paymentId: null };
    db.orders[orderId] = order; await saveDb();
    const preference = await mpRequest('/checkout/preferences', {
      method: 'POST',
      body: JSON.stringify({
        items: normalized.map(item => ({ id: item.id, title: item.name, quantity: item.quantity, currency_id: 'BRL', unit_price: item.unit_price })),
        payer: { email }, external_reference: orderId,
        notification_url: `${baseUrl}/api/webhooks/mercadopago`,
        back_urls: { success: `${baseUrl}/pedido.html?status=success&order=${encodeURIComponent(orderId)}`, pending: `${baseUrl}/pedido.html?status=pending&order=${encodeURIComponent(orderId)}`, failure: `${baseUrl}/pedido.html?status=failure&order=${encodeURIComponent(orderId)}` },
        auto_return: 'approved', statement_descriptor: 'CAPITAL SAO PAULO'
      })
    });
    order.preferenceId = preference.id; order.checkoutUrl = preference.init_point; await saveDb();
    res.json({ orderId, checkoutUrl: preference.init_point });
  } catch (error) {
    console.error('[checkout]', error.message, error.details || '');
    res.status(error.status || 500).json({ error: error.status ? 'Não foi possível criar o pagamento.' : error.message });
  }
});

app.get('/api/orders/:id/status', (req, res) => {
  const order = db.orders[req.params.id];
  if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });
  res.json({ orderId: order.id, status: order.status, total: order.total });
});

app.post('/api/webhooks/mercadopago', async (req, res) => {
  try {
    if (!validateWebhook(req)) return res.sendStatus(401);
    const type = req.body?.type || req.query.topic;
    const paymentId = String(req.body?.data?.id || req.query['data.id'] || req.query.id || '');
    if (type !== 'payment' || !/^\d+$/.test(paymentId)) return res.sendStatus(200);
    const payment = await mpRequest(`/v1/payments/${encodeURIComponent(paymentId)}`);
    const orderId = payment.external_reference;
    const order = db.orders[orderId];
    if (!order) return res.sendStatus(200);
    if (payment.currency_id !== 'BRL' || money(payment.transaction_amount) !== order.total) return res.sendStatus(422);
    order.paymentId = paymentId; order.paymentStatus = payment.status; order.updatedAt = new Date().toISOString();
    if (payment.status === 'approved' && order.status !== 'paid') {
      order.status = 'paid';
      for (const item of order.items) {
        const deliveryId = `${order.id}:${item.id}`;
        if (!db.deliveries[deliveryId]) db.deliveries[deliveryId] = { id: deliveryId, orderId: order.id, gameId: order.gameId, productId: item.id, productName: item.name, quantity: item.quantity, config: item.delivery, status: 'pending', createdAt: new Date().toISOString() };
      }
    } else if (payment.status === 'rejected' || payment.status === 'cancelled') order.status = payment.status;
    db.processedPayments[paymentId] = { orderId, status: payment.status, receivedAt: new Date().toISOString() };
    await saveDb();
    res.sendStatus(200);
  } catch (error) {
    console.error('[webhook]', error.message);
    res.sendStatus(500);
  }
});

// Endpoints privados consumidos pelo resource FiveM. Use um segredo longo e exclusivo.
function requireFiveM(req, res, next) {
  const secret = process.env.FIVEM_DELIVERY_SECRET;
  if (!secret || !safeEqual(req.get('x-store-secret'), secret)) return res.sendStatus(401);
  next();
}
app.get('/api/fivem/deliveries', requireFiveM, (_req, res) => {
  const pending = Object.values(db.deliveries).filter(d => d.status === 'pending').slice(0, 25);
  res.json(pending);
});
app.post('/api/fivem/deliveries/:id/ack', requireFiveM, async (req, res) => {
  const delivery = db.deliveries[req.params.id];
  if (!delivery) return res.sendStatus(404);
  if (delivery.status !== 'delivered') {
    delivery.status = 'delivered'; delivery.deliveredAt = new Date().toISOString();
    delivery.result = String(req.body?.result || 'ok').slice(0, 300);
    await saveDb();
  }
  res.sendStatus(204);
});

async function start() {
  try {
    await initializeStorage();
    const server = app.listen(PORT, '0.0.0.0', () => console.log(`Capital São Paulo Loja disponível na porta ${PORT}`));
    const shutdown = async () => {
      server.close(async () => {
        try { if (pool) await pool.end(); } finally { process.exit(0); }
      });
    };
    process.once('SIGTERM', shutdown);
    process.once('SIGINT', shutdown);
  } catch (error) {
    console.error('[startup] Não foi possível iniciar a loja:', error.message);
    if (pool) await pool.end().catch(() => {});
    process.exit(1);
  }
}
start();
