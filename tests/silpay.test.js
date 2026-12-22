import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { parseSilpayDate, registerSilpay, silpayReady, validSilpayWebhook } from '../handlers/silpay.js';
import { registerPaymentSettings } from '../handlers/paymentSettings.js';

test('SilPay webhook signature is hex HMAC-SHA256 of the raw body', () => {
  const body = Buffer.from('{"event_type":"transfer.received"}');
  const sig = createHmac('sha256', 'whsec_x').update(body).digest('hex');
  assert.equal(validSilpayWebhook(body, { 'x-paygateway-signature': sig }, 'whsec_x'), true);
  assert.equal(validSilpayWebhook(body, { 'x-paygateway-signature': sig.toUpperCase() }, 'whsec_x'), true);
  assert.equal(validSilpayWebhook(Buffer.from('{"event_type": "transfer.received"}'), { 'x-paygateway-signature': sig }, 'whsec_x'), false);
  assert.equal(validSilpayWebhook(body, { 'x-paygateway-signature': sig }, 'other'), false);
  assert.equal(validSilpayWebhook(body, {}, 'whsec_x'), false);
  assert.equal(validSilpayWebhook(body, { 'x-paygateway-signature': sig }, ''), false);
});

test('SilPay dates parse in both formats', () => {
  assert.equal(parseSilpayDate('Tue 2026-12-22 3:08 PM WAT (UTC+01:00)'), Date.UTC(2026, 11, 22, 14, 8));
  assert.equal(parseSilpayDate('Tue 2026-12-22 12:05 AM WAT (UTC+01:00)'), Date.UTC(2026, 11, 21, 23, 5));
  assert.equal(parseSilpayDate('2026-12-22T14:08:00.000Z'), Date.UTC(2026, 11, 22, 14, 8));
  assert.equal(parseSilpayDate('soon'), null);
});

function harness({ env, fetchImpl }) {
  const routes = new Map();
  const app = Object.fromEntries(['get', 'post', 'put'].map(m => [m, (path, ...h) => {
    const key = m + path;
    routes.set(key, [...(routes.get(key) || []), ...h]);
  }]));
  const db = { webOrder: [], premiumOrder: [], billstackPayment: [], billstackReceipt: [], webPurchase: [] };
  const table = name => ({
    async create({ data }) { const row = { id: db[name].length + 1, createdAt: new Date(), ...data }; db[name].push(row); return row; },
    async findUnique({ where }) {
      if (where.webUserId_filmId) return db[name].find(r => r.webUserId === where.webUserId_filmId.webUserId && r.filmId === where.webUserId_filmId.filmId) ?? null;
      const [k, v] = Object.entries(where)[0];
      return db[name].find(r => r[k] === v) ?? null;
    },
    async update({ where, data }) { const [k, v] = Object.entries(where)[0]; const r = db[name].find(x => x[k] === v); Object.assign(r, data); return r; },
    async updateMany({ where, data }) {
      const rows = db[name].filter(r => Object.entries(where).every(([k, v]) => r[k] === v));
      rows.forEach(r => Object.assign(r, data));
      return { count: rows.length };
    },
    async upsert({ where, create }) { return (await this.findUnique({ where })) ?? this.create({ data: create }); },
  });
  const prisma = {
    film: { async findUnique({ where }) { return where.id === 7 ? { id: 7, title: 'Test', price: 500 } : null; } },
    ...Object.fromEntries(Object.keys(db).map(n => [n, table(n)])),
    premiumSubscription: { async findFirst() { return null; }, async create() {} },
    async $queryRaw() { return []; },
    async $transaction(fn) { return fn(prisma); },
  };
  registerSilpay({
    app, prisma, env, fetchImpl,
    requireWebUser: (req, res, next) => { req.webUser = { id: 3, fullName: 'Ada Obi', phone: '08012345678' }; return next(); },
    plans: () => ({ MONTHLY: { amount: 1500 } }),
    expiry: () => new Date(Date.now() + 1e9),
    baseUrl: 'https://api.nigfilm.test', webUrl: 'https://nigfilm.test/',
  });
  const call = async (key, req) => {
    let out = { status: 200 };
    const res = {
      status(c) { out.status = c; return this; }, set() { return this; }, type() { return this; },
      json(b) { out.body = b; return this; }, send(b) { out.body = b; return this; }, sendStatus(c) { out.status = c; return this; },
    };
    const chain = routes.get(key);
    let i = 0;
    const next = async () => { const h = chain[i++]; if (h) await h(req, res, next); else out.next = true; };
    await next();
    return out;
  };
  return { call, db };
}

test('SilPay checkout returns the Flutterwave-shaped response and unlocks only after SilPay confirms', async () => {
  const env = { SILPAY_SECRET_KEY: 'sk_live_example', SILPAY_WEBHOOK_SECRET: 'whsec_x', WEB_PAYMENT_PROVIDER: 'silpay' };
  assert.equal(silpayReady({ baseUrl: 'https://api.nigfilm.test', env }), true);
  assert.equal(silpayReady({ baseUrl: 'http://api.nigfilm.test', env }), false);
  let txStatus = 'PENDING';
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts });
    const va = { id: 'va_1', accountNumber: '6905000059', accountName: 'Ada Obi', bankName: '9PSB', type: 'DYNAMIC', amountMinor: 50000, status: 'ACTIVE', expiresAt: 'Tue 2026-12-22 3:08 PM WAT (UTC+01:00)' };
    if (opts.method === 'POST') return { ok: true, status: 201, json: async () => ({ status: true, data: { virtualAccount: va } }) };
    return { ok: true, status: 200, json: async () => ({ status: true, data: { ...va, transactions: [{ id: 'txn_9', amountMinor: 50000, currency: 'NGN', status: txStatus }] } }) };
  };
  const { call, db } = harness({ env, fetchImpl });

  const init = await call('post/api/web/payments/initialize', { body: { filmId: 7, returnTo: 'app' }, headers: {} });
  assert.equal(init.body.success, true);
  assert.equal(init.body.provider, 'silpay');
  assert.match(init.body.reference, /^SLP_FILM_[a-f0-9]{32}$/);
  assert.match(init.body.authorizationUrl, /^https:\/\/api\.nigfilm\.test\/silpay\/checkout\/[a-f0-9]{64}$/);
  const sent = JSON.parse(calls[0].opts.body);
  assert.equal(sent.amount, '500');
  assert.equal(sent.accountType, 'dynamic');
  assert.equal(sent.bankCode, '120001');
  assert.equal(calls[0].opts.headers['Idempotency-Key'], init.body.reference);
  assert.equal(db.billstackPayment[0].status, 'PENDING');
  assert.equal(db.billstackPayment[0].accountReference, 'va_1');

  const token = init.body.authorizationUrl.split('/').pop();
  const page = await call('get/silpay/checkout/:token', { params: { token } });
  assert.match(page.body, /6905000059/);
  assert.doesNotMatch(page.body, /[\u2600-\u27BF\u{1F300}-\u{1FAFF}]/u);

  const payload = Buffer.from(JSON.stringify({ event_id: 'evt_1', event_type: 'transfer.received', data: { id: 'txn_9', virtual_account: { id: 'va_1' } } }));
  const sig = createHmac('sha256', 'whsec_x').update(payload).digest('hex');
  const hook = req => call('post/silpay/webhook', { rawBody: payload, body: JSON.parse(payload), headers: { 'x-paygateway-signature': sig }, ...req });
  assert.equal((await hook({ headers: {} })).status, 401);
  // SilPay has not marked it successful yet: ask for retry, do not unlock.
  assert.equal((await hook()).status, 503);
  assert.equal(db.webPurchase.length, 0);
  txStatus = 'SUCCESSFUL';
  assert.equal((await hook()).status, 200);
  assert.equal((await hook()).status, 200);
  assert.equal(db.webPurchase.length, 1);
  assert.equal(db.webOrder[0].status, 'paid');
  assert.equal(db.billstackPayment[0].status, 'PAID');
  assert.equal(db.billstackReceipt.length, 1);

  const status = await call('get/silpay/status/:token', { params: { token } });
  assert.equal(status.body.status, 'PAID');
});

test('Other providers pass through and the admin can choose SilPay', async () => {
  const { call } = harness({ env: { SILPAY_SECRET_KEY: 'sk_live_example', SILPAY_WEBHOOK_SECRET: 'x' }, fetchImpl: async () => { throw Error('no'); } });
  const passed = await call('post/api/web/payments/initialize', { body: { filmId: 7 }, headers: {}, checkoutProvider: 'paystack' });
  assert.equal(passed.next, true);

  const routes = new Map();
  const app = { get: (p, ...h) => routes.set('get' + p, h), put: (p, ...h) => routes.set('put' + p, h) };
  let saved = null;
  registerPaymentSettings({
    app, env: {}, isReady: p => p === 'silpay', requireAdmin: (req, res, next) => next(),
    prisma: { checkoutPaymentSettings: { async findUnique() { return saved; }, async upsert({ create }) { saved = create; } } },
  });
  let body;
  const res = { set() { return this; }, status() { return this; }, json(b) { body = b; return this; } };
  await routes.get('put/api/admin/payment-provider')[1]({ body: { provider: 'silpay' }, webUser: { id: 1 } }, res);
  assert.equal(body.provider, 'silpay');
  assert.equal(body.available.silpay, true);
});
